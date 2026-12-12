/**
 * Reading a repo's issues through the user's own `gh` or `glab` (sprint 5.8, P2; issues brief, decision 4). Each is
 * run with fixed arguments, never through a shell; the repo is named with `-R` as `remote.ts` built it. Canopy never
 * reads or stores a token: the CLI uses its own login. What each prints, and how it fails, is what the P1 trial
 * measured on `gh` 2.106.1 and `glab` 1.131.0 (sprint Log).
 */
import { execFile } from 'node:child_process';

import type { Issue, IssueCli, IssueProblem, NamedIssue } from '../../shared/issues';
import type { IssueRemote } from './remote';

/** Most issues read in one go: `cli/cli`'s 1,000 open ones took 11.5 s through `gh` (P1). */
export const ISSUE_LIMIT = 1000;
/** `glab issue list` gives at most 100 a page, whatever `--per-page` asks (P1). */
export const GLAB_PAGE = 100;
const LIST_TIMEOUT_MS = 60_000;
const VIEW_TIMEOUT_MS = 20_000;

export interface RunResult {
  /** The exit code, or null when the program didn't run to its end. */
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  /** Why it didn't run to its end: not found, or killed after its time. */
  readonly failed?: 'missing' | 'timeout';
}

export type RunCli = (
  file: string,
  args: readonly string[],
  options: { readonly env: NodeJS.ProcessEnv; readonly timeoutMs: number },
) => Promise<RunResult>;

export const runCli: RunCli = (file, args, { env, timeoutMs }) =>
  new Promise((resolve) => {
    execFile(
      file,
      args,
      { env, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ code: 0, stdout, stderr });
          return;
        }
        const e = error as NodeJS.ErrnoException & { killed?: boolean; code?: unknown };
        if (e.code === 'ENOENT') resolve({ code: null, stdout, stderr, failed: 'missing' });
        else if (e.killed === true) resolve({ code: null, stdout, stderr, failed: 'timeout' });
        else resolve({ code: typeof e.code === 'number' ? e.code : 1, stdout, stderr });
      },
    );
  });

export interface IssueDeps {
  /** The CLI's absolute path, or undefined when it isn't installed. */
  readonly find: (cli: IssueCli) => Promise<string | undefined>;
  readonly run: RunCli;
  /** The environment the CLI starts with, before `cliEnv`. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform: NodeJS.Platform;
}

/**
 * The CLI's environment: Canopy's, with the CLIs' own update checks and prompts off. `glab` otherwise checks for a
 * new version on a run, a call to gitlab.com nobody asked for (P1); `gh` sends telemetry unless `GH_TELEMETRY` is off,
 * on by default in gh 2.106 (`gh help environment`; T5-56, found by sprint 4.3).
 */
export function cliEnv(base: Readonly<Record<string, string | undefined>>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(base)) if (value !== undefined) env[key] = value;
  env['GH_NO_UPDATE_NOTIFIER'] = '1';
  env['GH_PROMPT_DISABLED'] = '1';
  env['GH_TELEMETRY'] = 'false';
  env['GLAB_CHECK_UPDATE'] = 'false';
  env['NO_COLOR'] = '1';
  env['GIT_TERMINAL_PROMPT'] = '0';
  return env;
}

export function listArgs(remote: IssueRemote, page = 1): string[] {
  return remote.cli === 'gh'
    ? [
        'issue',
        'list',
        '-R',
        remote.repoUrl,
        '--state',
        'open',
        '--limit',
        String(ISSUE_LIMIT),
        '--json',
        'number,title,labels,assignees,createdAt,url',
      ]
    : [
        'issue',
        'list',
        '-R',
        remote.repoUrl,
        '--output',
        'json',
        '--per-page',
        String(GLAB_PAGE),
        '--page',
        String(page),
      ];
}

export function viewArgs(remote: IssueRemote, number: number): string[] {
  return remote.cli === 'gh'
    ? ['issue', 'view', String(number), '-R', remote.repoUrl, '--json', 'number,state,url']
    : ['issue', 'view', String(number), '-R', remote.repoUrl, '--output', 'json'];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function strings(list: unknown, key: string): string[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const v = typeof item === 'string' ? item : record(item)?.[key];
    return typeof v === 'string' ? [v] : [];
  });
}

/**
 * An issue's page, only when it's `https`. Not tied to `origin`'s host: a self-hosted GitLab may serve its pages on
 * another name than its SSH one. It opens only through ADR 0019's rule.
 */
function issueUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** `gh issue list --json …` or `glab issue list --output json`, as issues; undefined when it isn't such a list. */
export function parseIssues(stdout: string, remote: IssueRemote): Issue[] | undefined {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!Array.isArray(data)) return undefined;
  const gh = remote.cli === 'gh';
  return data.flatMap((item): Issue[] => {
    const r = record(item);
    if (r === undefined) return [];
    const number = gh ? r['number'] : r['iid'];
    const title = r['title'];
    const createdAt = gh ? r['createdAt'] : r['created_at'];
    const url = issueUrl(gh ? r['url'] : r['web_url']);
    if (typeof number !== 'number' || !Number.isInteger(number) || number < 1) return [];
    if (typeof title !== 'string' || typeof createdAt !== 'string' || url === undefined) return [];
    return [
      {
        number,
        title,
        labels: strings(r['labels'], 'name'),
        assignees: strings(r['assignees'], gh ? 'login' : 'username'),
        createdAt,
        url,
      },
    ];
  });
}

/** `glab` prints its errors as `{"error":{"message":…}}` on stdout, with a banner on stderr (P1). */
function glabMessage(stdout: string): string | undefined {
  try {
    const message = record(record(JSON.parse(stdout))?.['error'])?.['message'];
    return typeof message === 'string' ? message : undefined;
  } catch {
    return undefined;
  }
}

function fixLogin(remote: IssueRemote): string {
  if (remote.cli === 'gh') return 'gh auth login';
  return remote.host === 'gitlab.com'
    ? 'glab auth login'
    : `glab auth login --hostname ${remote.host}`;
}

function fixInstall(cli: IssueCli, platform: NodeJS.Platform): string {
  if (platform === 'darwin') return `brew install ${cli}`;
  return cli === 'gh' ? 'https://cli.github.com' : 'https://gitlab.com/gitlab-org/cli';
}

const LOGGED_OUT = /\b401\b|Unauthorized|Bad credentials|gh auth login|known GitLab host/i;
const OFFLINE =
  /dial tcp|no such host|connection refused|connection reset|i\/o timeout|network is unreachable|TLS handshake timeout|error connecting to|check your internet connection/i;

/** The CLI's words for a failed run: `glab`'s JSON message, or the first lines of stderr. */
function failureText(cli: IssueCli, result: RunResult): string {
  const text = (cli === 'glab' ? glabMessage(result.stdout) : undefined) ?? result.stderr;
  return text.trim().split('\n').slice(0, 3).join(' ').slice(0, 400);
}

/**
 * Why a run gave no list, from what the CLI printed (P1):
 * - `gh` logged out exits 4; a refused login says `HTTP 401: Bad credentials`;
 * - `glab` with a refused login says `401 Unauthorized`; with `-R` on a host it has no login for, the host answers
 *   `404 Not Found` (a private project is hidden), which is read as logged out too, since a list read with `-R`
 *   names a project `origin` points at;
 * - unreachable, either says so in Go's words (`dial tcp`, `no such host`, `connection refused`), or `gh` says
 *   `error connecting to <host>`.
 */
export function problemFrom(
  remote: IssueRemote,
  result: RunResult,
  platform: NodeJS.Platform,
): IssueProblem {
  const cli = remote.cli;
  if (result.failed === 'missing') return { kind: 'missing', cli, fix: fixInstall(cli, platform) };
  if (result.failed === 'timeout')
    return { kind: 'offline', message: `No answer from ${remote.host}.` };
  const text = failureText(cli, result);
  if (OFFLINE.test(text)) return { kind: 'offline', message: text };
  if ((cli === 'gh' && result.code === 4) || LOGGED_OUT.test(text))
    return { kind: 'logged-out', cli, fix: fixLogin(remote) };
  if (cli === 'glab' && /\b404 Not Found\b/.test(text))
    return { kind: 'logged-out', cli, fix: fixLogin(remote) };
  return {
    kind: 'error',
    message: text === '' ? `${cli} exited with ${String(result.code)}.` : text,
  };
}

export type OpenIssuesRead =
  | { readonly kind: 'ok'; readonly issues: readonly Issue[]; readonly truncated: boolean }
  | { readonly kind: 'problem'; readonly problem: IssueProblem };

/** Every open issue of the repo, up to `ISSUE_LIMIT`, newest first as the host lists them. */
export async function readOpenIssues(
  remote: IssueRemote,
  deps: IssueDeps,
): Promise<OpenIssuesRead> {
  const file = await deps.find(remote.cli);
  if (file === undefined)
    return {
      kind: 'problem',
      problem: { kind: 'missing', cli: remote.cli, fix: fixInstall(remote.cli, deps.platform) },
    };
  const env = cliEnv(deps.env);
  const issues: Issue[] = [];
  const pages = remote.cli === 'gh' ? 1 : ISSUE_LIMIT / GLAB_PAGE;
  for (let page = 1; page <= pages; page++) {
    const result = await deps.run(file, listArgs(remote, page), {
      env,
      timeoutMs: LIST_TIMEOUT_MS,
    });
    if (result.failed !== undefined || result.code !== 0)
      return { kind: 'problem', problem: problemFrom(remote, result, deps.platform) };
    const read = parseIssues(result.stdout, remote);
    if (read === undefined)
      return {
        kind: 'problem',
        problem: {
          kind: 'error',
          message: `${remote.cli} printed something other than a list of issues.`,
        },
      };
    issues.push(...read);
    if (remote.cli === 'glab' && read.length < GLAB_PAGE)
      return { kind: 'ok', issues, truncated: false };
  }
  return { kind: 'ok', issues, truncated: issues.length >= ISSUE_LIMIT };
}

export type NamedIssueRead =
  | { readonly kind: 'ok'; readonly issue: NamedIssue }
  | { readonly kind: 'problem'; readonly problem: IssueProblem };

/**
 * One issue the plan names that isn't in the open list (P6). `gh issue view` answers for a pull request's number
 * too, with `MERGED` or a `/pull/` page; a number that's neither says `Could not resolve to an issue or pull
 * request`. `glab` answers `404 Not Found` (P1).
 */
export async function readNamedIssue(
  remote: IssueRemote,
  number: number,
  deps: IssueDeps,
): Promise<NamedIssueRead> {
  const file = await deps.find(remote.cli);
  if (file === undefined)
    return {
      kind: 'problem',
      problem: { kind: 'missing', cli: remote.cli, fix: fixInstall(remote.cli, deps.platform) },
    };
  const result = await deps.run(file, viewArgs(remote, number), {
    env: cliEnv(deps.env),
    timeoutMs: VIEW_TIMEOUT_MS,
  });
  return namedIssueFrom(remote, number, result, deps.platform);
}

/** What one `issue view` run says of issue `number` (pure, so `pnpm e1 checks` scores a saved run with it). */
export function namedIssueFrom(
  remote: IssueRemote,
  number: number,
  result: RunResult,
  platform: NodeJS.Platform,
): NamedIssueRead {
  if (result.failed === undefined && result.code !== 0) {
    const text = failureText(remote.cli, result);
    if (
      /Could not resolve to an issue or pull request/i.test(text) ||
      /\b404 Not Found\b/.test(text)
    )
      return { kind: 'ok', issue: { number, state: 'not-found' } };
  }
  if (result.failed !== undefined || result.code !== 0)
    return { kind: 'problem', problem: problemFrom(remote, result, platform) };
  let data: Record<string, unknown> | undefined;
  try {
    data = record(JSON.parse(result.stdout));
  } catch {
    data = undefined;
  }
  const url = issueUrl(data?.[remote.cli === 'gh' ? 'url' : 'web_url']);
  const state = typeof data?.['state'] === 'string' ? data['state'].toLowerCase() : '';
  const base = url === undefined ? { number } : { number, url };
  if (remote.cli === 'gh' && (state === 'merged' || url?.includes('/pull/') === true))
    return { kind: 'ok', issue: { ...base, state: 'pull-request' } };
  if (state === 'open' || state === 'opened')
    return { kind: 'ok', issue: { ...base, state: 'open' } };
  if (state === 'closed') return { kind: 'ok', issue: { ...base, state: 'closed' } };
  return {
    kind: 'problem',
    problem: { kind: 'error', message: `${remote.cli} printed no state for #${String(number)}.` },
  };
}
