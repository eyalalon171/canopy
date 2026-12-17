/**
 * One car of a full-auto batch's train merged through the user's own `gh` or `glab` (sprint 7.4, P7; ADR 0020 and ADR
 * 0024, amended), when its lead calls `merge`: with fixed arguments, the environment `cliEnv` sets, the repo named with
 * `-R` from `origin`, never through a shell, and never a token read. Exit codes and the pull request's state are read,
 * never the text a run prints.
 *
 * Measured on `gh` 2.106.1 (the sprint's Log, P1 (a)), in a throwaway repo:
 * - `pr list --head <branch> --state open --json …` prints a JSON array, `[]` once it merged;
 * - `mergeable` reads `UNKNOWN` straight after another pull request merged into the same base, then `MERGEABLE` or
 *   `CONFLICTING` about 2 s later: read again a few times;
 * - a draft can't merge (exit 1), so it's marked ready first, as the lead marked each car by hand before 7.4;
 * - `pr merge <n> --merge --match-head-commit <sha>` exits 0 with no output; exit 1 when the head moved, on a conflict,
 *   for a draft and for none; exit 0 with a warning for one merged before;
 * - `pr view <n> --json state` reads `MERGED` after.
 * `glab`'s are read from `glab mr merge --help` (1.131.0) and GitLab's API fields, with no GitLab repo to measure on:
 * `--auto-merge=false`, as it's on by default while a pipeline runs, and `--sha` for the head.
 */
import { cliEnv, type IssueDeps, type RunResult } from './cli';
import type { IssueRemote } from './remote';

const TIMEOUT_MS = 60_000;
/** How often `UNKNOWN` is read again, and how long apart (P1 (a): it settled within about 2 s). */
export const UNKNOWN_TRIES = 5;
export const UNKNOWN_WAIT_MS = 2_000;

/** A car to merge: its branch and the head the train was built from. */
export interface MergeCar {
  readonly branch: string;
  readonly head: string;
}

export type CarMerge =
  { readonly ok: true; readonly number: number } | { readonly ok: false; readonly reason: string };

/** An open pull request of a branch, as the merge reads it. */
interface OpenPr {
  readonly number: number;
  readonly head: string;
  readonly draft: boolean;
  readonly mergeable: 'yes' | 'no' | 'unknown';
}

export function openArgs(remote: IssueRemote, branch: string): string[] {
  return remote.cli === 'gh'
    ? [
        'pr',
        'list',
        '-R',
        remote.repoUrl,
        '--head',
        branch,
        '--state',
        'open',
        '--json',
        'number,headRefOid,isDraft,mergeable',
        '-L',
        '5',
      ]
    : ['mr', 'list', '-R', remote.repoUrl, '--source-branch', branch, '-F', 'json', '-P', '5'];
}

export function readyArgs(remote: IssueRemote, number: number): string[] {
  return remote.cli === 'gh'
    ? ['pr', 'ready', String(number), '-R', remote.repoUrl]
    : ['mr', 'update', String(number), '-R', remote.repoUrl, '--ready'];
}

export function mergeArgs(remote: IssueRemote, number: number, head: string): string[] {
  return remote.cli === 'gh'
    ? ['pr', 'merge', String(number), '-R', remote.repoUrl, '--merge', '--match-head-commit', head]
    : [
        'mr',
        'merge',
        String(number),
        '-R',
        remote.repoUrl,
        '--sha',
        head,
        '--auto-merge=false',
        '--yes',
      ];
}

export function viewArgs(remote: IssueRemote, number: number): string[] {
  return remote.cli === 'gh'
    ? ['pr', 'view', String(number), '-R', remote.repoUrl, '--json', 'state']
    : ['mr', 'view', String(number), '-R', remote.repoUrl, '-F', 'json'];
}

function parse(result: RunResult): unknown {
  if (result.failed !== undefined || result.code !== 0) return undefined;
  try {
    return JSON.parse(result.stdout) as unknown;
  } catch {
    return undefined;
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** The open pull requests one `openArgs` run lists; undefined when it couldn't be read. */
export function openFrom(remote: IssueRemote, result: RunResult): OpenPr[] | undefined {
  const list = parse(result);
  if (!Array.isArray(list)) return undefined;
  const out: OpenPr[] = [];
  for (const item of list) {
    const pr = record(item);
    if (pr === undefined) continue;
    if (remote.cli === 'gh') {
      if (typeof pr['number'] !== 'number' || typeof pr['headRefOid'] !== 'string') continue;
      const m = pr['mergeable'];
      out.push({
        number: pr['number'],
        head: pr['headRefOid'],
        draft: pr['isDraft'] === true,
        mergeable: m === 'MERGEABLE' ? 'yes' : m === 'CONFLICTING' ? 'no' : 'unknown',
      });
    } else {
      if (typeof pr['iid'] !== 'number' || typeof pr['sha'] !== 'string') continue;
      if (pr['state'] !== undefined && pr['state'] !== 'opened') continue;
      const status = pr['detailed_merge_status'] ?? pr['merge_status'];
      out.push({
        number: pr['iid'],
        head: pr['sha'],
        draft: pr['draft'] === true || pr['work_in_progress'] === true,
        mergeable:
          status === 'mergeable' || status === 'can_be_merged'
            ? 'yes'
            : status === 'conflict' || status === 'cannot_be_merged' || pr['has_conflicts'] === true
              ? 'no'
              : 'unknown',
      });
    }
  }
  return out;
}

/** Whether one `viewArgs` run reads the pull request merged. */
export function mergedFrom(remote: IssueRemote, result: RunResult): boolean {
  const pr = record(parse(result));
  return remote.cli === 'gh' ? pr?.['state'] === 'MERGED' : pr?.['state'] === 'merged';
}

function failed(result: RunResult): string {
  if (result.failed === 'missing') return 'the CLI is not installed';
  if (result.failed === 'timeout') return 'it took too long';
  return `it exited ${String(result.code)}`;
}

export interface MergeDeps extends IssueDeps {
  /** Waits `ms` (a test passes one that doesn't). */
  readonly wait: (ms: number) => Promise<void>;
}

/**
 * Merges one car: its branch's one open pull request, at the head the train was built from, ready if a draft, once
 * GitHub reads it mergeable, with a merge commit; then reads it merged. The first step that fails stops it, and says
 * why in a line for the lead and the repo's log.
 */
export async function mergeCar(
  remote: IssueRemote,
  car: MergeCar,
  deps: MergeDeps,
): Promise<CarMerge> {
  const file = await deps.find(remote.cli);
  if (file === undefined) return { ok: false, reason: `\`${remote.cli}\` isn't installed` };
  const run = (args: readonly string[]) =>
    deps.run(file, args, { env: cliEnv(deps.env), timeoutMs: TIMEOUT_MS });
  const noun = remote.cli === 'gh' ? 'pull request' : 'merge request';

  let pr: OpenPr | undefined;
  let readied = false;
  for (let tries = 0; ; tries++) {
    const listed = await run(openArgs(remote, car.branch));
    const open = openFrom(remote, listed);
    if (open === undefined)
      return { ok: false, reason: `its ${noun} couldn't be read: ${failed(listed)}` };
    if (open.length === 0) return { ok: false, reason: `it has no open ${noun}` };
    if (open.length > 1)
      return { ok: false, reason: `it has ${String(open.length)} open ${noun}s` };
    pr = open[0];
    if (pr === undefined) return { ok: false, reason: `it has no open ${noun}` };
    if (pr.head !== car.head) {
      return {
        ok: false,
        reason: `its ${noun} #${String(pr.number)}'s head is ${pr.head.slice(0, 7)}, not ${car.head.slice(0, 7)} as the train was built`,
      };
    }
    if (pr.draft) {
      if (readied) return { ok: false, reason: `#${String(pr.number)} stayed a draft` };
      readied = true;
      const ready = await run(readyArgs(remote, pr.number));
      if (ready.failed !== undefined || ready.code !== 0) {
        return {
          ok: false,
          reason: `its draft #${String(pr.number)} couldn't be marked ready: ${failed(ready)}`,
        };
      }
      continue; // read again: marking it ready sets `mergeable` back to unknown (P1 (a))
    }
    if (pr.mergeable === 'no')
      return { ok: false, reason: `#${String(pr.number)} conflicts with its base` };
    if (pr.mergeable === 'yes') break;
    if (tries >= UNKNOWN_TRIES) {
      return { ok: false, reason: `#${String(pr.number)}'s mergeable state stayed unknown` };
    }
    await deps.wait(UNKNOWN_WAIT_MS);
  }

  const merged = await run(mergeArgs(remote, pr.number, car.head));
  if (merged.failed !== undefined || merged.code !== 0) {
    return { ok: false, reason: `merging #${String(pr.number)} failed: ${failed(merged)}` };
  }
  const view = await run(viewArgs(remote, pr.number));
  if (!mergedFrom(remote, view)) {
    return { ok: false, reason: `#${String(pr.number)} doesn't read merged after its merge` };
  }
  return { ok: true, number: pr.number };
}
