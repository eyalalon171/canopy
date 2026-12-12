/**
 * First-run checks (sprint 4.3, P3): whether the agent is installed and signed in, and whether git and `gh` are there.
 * The window asks for them only while no repo is listed, and on *Check again* (P4).
 *
 * Each check is a fixed command with fixed arguments, never run through a shell, in Canopy's environment with Claude
 * Code's own variables removed, and makes no network call (P1). Canopy never installs anything: a failed check comes
 * with what the user runs. What the agent needs is the adapter's (ADR 0004).
 *
 * git on macOS: `/usr/bin/git` is a shim that opens Apple's installer when the developer tools are missing, so it is
 * never run. A `git` elsewhere on the PATH (Homebrew's, say) is; otherwise `xcode-select -p`, which only prints the
 * selected developer folder (its man page: only `--install` opens a dialog), and that folder's own `usr/bin/git`.
 */
import { join } from 'node:path';

import type { IpcMainInvokeEvent } from 'electron';

import { FIRST_RUN_CHANNELS } from '../shared/api';

import {
  isFirstRunCheckId,
  type FirstRunCheck,
  type FirstRunChecks,
  type FirstRunFix,
} from '../shared/first-run';
import type { AgentAdapter } from './agents';
import type { RunCli, RunResult } from './issues/cli';

const TIMEOUT_MS = 10_000;
/** macOS's git shim, which asks to install the developer tools when they're missing. */
export const MAC_GIT_SHIM = '/usr/bin/git';
export const XCODE_SELECT = '/usr/bin/xcode-select';
export const GH_URL = 'https://cli.github.com';

export interface FirstRunDeps {
  readonly platform: NodeJS.Platform;
  /** Canopy's environment; Claude Code's own variables are removed by `shellEnv` before it's given here. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The agent sessions would run: the one Settings name, else its command found on the PATH. */
  readonly agentExecutable: () => Promise<string | undefined>;
  /** A command found on the login shell's PATH. */
  readonly find: (command: string) => Promise<string | undefined>;
  readonly run: RunCli;
  readonly isExecutableFile: (path: string) => Promise<boolean>;
  /** `xcode-select`, by default macOS's own (`XCODE_SELECT`); tests name a fake. */
  readonly xcodeSelect?: string;
}

type Agent = Pick<AgentAdapter, 'name' | 'command' | 'firstRun'>;

/** The first line of a command's output, short enough for one line of the pane. */
function firstLine(text: string): string {
  return (text.trim().split('\n')[0] ?? '').trim().slice(0, 100);
}

/** Why a run failed, in a few words. */
function failure(command: string, result: RunResult): string {
  if (result.failed === 'missing') return `${command} couldn't be run.`;
  if (result.failed === 'timeout')
    return `${command} didn't answer in ${String(TIMEOUT_MS / 1000)} s.`;
  const said = firstLine(result.stderr) || firstLine(result.stdout);
  return `${command} failed (exit ${String(result.code)})${said === '' ? '.' : `: ${said}`}`;
}

/** The environment for `gh`: its update check, prompts and telemetry off (P1 (c); ADR 0020). */
export function ghEnv(env: Readonly<Record<string, string | undefined>>): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) if (value !== undefined) out[key] = value;
  out['GH_NO_UPDATE_NOTIFIER'] = '1';
  out['GH_PROMPT_DISABLED'] = '1';
  out['GH_TELEMETRY'] = 'false';
  out['NO_COLOR'] = '1';
  return out;
}

function plainEnv(env: Readonly<Record<string, string | undefined>>): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) if (value !== undefined) out[key] = value;
  out['NO_COLOR'] = '1';
  return out;
}

async function agentChecks(agent: Agent, deps: FirstRunDeps): Promise<FirstRunCheck[]> {
  const install = agent.firstRun?.install(deps.platform);
  const installed = (state: FirstRunCheck['state'], detail: string): FirstRunCheck => ({
    id: 'agent',
    label: `${agent.name} installed`,
    state,
    detail,
    ...(state === 'ok' || install === undefined ? {} : { fix: install }),
  });
  const signIn = (
    state: FirstRunCheck['state'],
    detail: string,
    fix?: FirstRunFix,
  ): FirstRunCheck => ({
    id: 'signIn',
    label: `${agent.name} signed in`,
    state,
    detail,
    ...(fix === undefined ? {} : { fix }),
  });
  const notYet = signIn('unknown', `Checked once ${agent.name} is installed.`);

  const file = await deps.agentExecutable();
  if (file === undefined)
    return [installed('failed', `${agent.command} wasn't found on your PATH.`), notYet];
  const env = plainEnv(deps.env);
  const versionArgs = agent.firstRun?.versionArgs ?? ['--version'];
  const version = await deps.run(file, versionArgs, { env, timeoutMs: TIMEOUT_MS });
  if (version.failed !== undefined || version.code !== 0)
    return [installed('failed', failure(file, version)), notYet];
  const checks = [installed('ok', firstLine(version.stdout) || file)];
  const firstRun = agent.firstRun;
  if (firstRun === undefined) return checks;
  const status = await deps.run(file, firstRun.signInArgs, { env, timeoutMs: TIMEOUT_MS });
  const signedIn =
    status.failed === undefined ? firstRun.signedIn(status.stdout, status.code) : undefined;
  if (signedIn === true) checks.push(signIn('ok', 'Signed in.'));
  else if (signedIn === false) checks.push(signIn('failed', 'Not signed in.', firstRun.signIn));
  else
    checks.push(
      signIn(
        'unknown',
        `Canopy couldn't tell: ${agent.command} ${firstRun.signInArgs.join(' ')} gave an answer it doesn't read.`,
        firstRun.signIn,
      ),
    );
  return checks;
}

function gitFix(platform: NodeJS.Platform): FirstRunFix {
  return platform === 'darwin'
    ? {
        text: "Install Apple's command line developer tools: run this in a terminal and follow Apple's installer, then check again.",
        command: 'xcode-select --install',
      }
    : {
        text: 'Install git with your package manager (this is the line for Debian and Ubuntu), then check again.',
        command: 'sudo apt install git',
        url: 'https://git-scm.com/downloads',
      };
}

async function gitCheck(deps: FirstRunDeps): Promise<FirstRunCheck> {
  const check = (state: FirstRunCheck['state'], detail: string): FirstRunCheck => ({
    id: 'git',
    label: 'git installed',
    state,
    detail,
    ...(state === 'ok' ? {} : { fix: gitFix(deps.platform) }),
  });
  const env = plainEnv(deps.env);
  const version = async (file: string) =>
    deps.run(file, ['--version'], { env, timeoutMs: TIMEOUT_MS });
  const found = await deps.find('git');
  if (found !== undefined && !(deps.platform === 'darwin' && found === MAC_GIT_SHIM)) {
    const result = await version(found);
    if (result.failed === undefined && result.code === 0)
      return check('ok', firstLine(result.stdout) || found);
    if (deps.platform !== 'darwin') return check('failed', failure(found, result));
  }
  if (deps.platform !== 'darwin') return check('failed', "git wasn't found on your PATH.");
  const selected = await deps.run(deps.xcodeSelect ?? XCODE_SELECT, ['-p'], {
    env,
    timeoutMs: TIMEOUT_MS,
  });
  const folder =
    selected.failed === undefined && selected.code === 0 ? firstLine(selected.stdout) : '';
  const git = folder.startsWith('/') ? join(folder, 'usr', 'bin', 'git') : undefined;
  if (git === undefined || !(await deps.isExecutableFile(git)))
    return check('failed', "Apple's command line developer tools aren't installed.");
  const result = await version(git);
  return check(
    'ok',
    result.failed === undefined && result.code === 0
      ? `${firstLine(result.stdout)}, from Apple's developer tools`
      : `Apple's developer tools, in ${folder}`,
  );
}

async function ghCheck(deps: FirstRunDeps): Promise<FirstRunCheck> {
  const fix: FirstRunFix =
    deps.platform === 'darwin'
      ? {
          text: 'Install it with Homebrew, or from its page.',
          command: 'brew install gh',
          url: GH_URL,
        }
      : { text: 'Install it from its page.', url: GH_URL };
  const check = (state: FirstRunCheck['state'], detail: string): FirstRunCheck => ({
    id: 'gh',
    label: 'GitHub CLI (gh) installed',
    state,
    detail,
    optional: true,
    ...(state === 'ok' ? {} : { fix }),
  });
  const needs =
    "Optional: only a repo's Issues in Plans, and the merged pull request a session's worktree removal checks, use it.";
  const found = await deps.find('gh');
  if (found === undefined) return check('failed', `Not found on your PATH. ${needs}`);
  const result = await deps.run(found, ['--version'], {
    env: ghEnv(deps.env),
    timeoutMs: TIMEOUT_MS,
  });
  return result.failed === undefined && result.code === 0
    ? check('ok', firstLine(result.stdout) || found)
    : check('failed', `${failure(found, result)} ${needs}`);
}

/** Runs every check, at the same time, and gives them in the window's order. */
export async function firstRunChecks(agent: Agent, deps: FirstRunDeps): Promise<FirstRunChecks> {
  const [agentResults, git, gh] = await Promise.all([
    agentChecks(agent, deps),
    gitCheck(deps),
    ghCheck(deps),
  ]);
  return { checks: [...agentResults, git, gh] };
}

/** The command a check's fix copies, as main has it; undefined when the check passed or has none. */
export function fixCommand(
  checks: FirstRunChecks | undefined,
  id: FirstRunCheck['id'],
): string | undefined {
  const check = checks?.checks.find((c) => c.id === id);
  return check === undefined || check.state === 'ok' ? undefined : check.fix?.command;
}

export interface FirstRunIpcDeps {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent) => boolean;
  /** Runs the checks (`firstRunChecks` with this machine's deps). */
  readonly run: () => Promise<FirstRunChecks>;
  /** Puts text on the clipboard: the window's own `navigator.clipboard` is denied, as every web permission is. */
  readonly writeClipboard: (text: string) => Promise<void>;
}

/**
 * The window's two calls (P3, P4): run the checks, and copy a failed check's command. The window names a check, never
 * a command: the text copied is the one main's last run gave that check.
 */
export function registerFirstRun(deps: FirstRunIpcDeps): void {
  let last: FirstRunChecks | undefined;
  deps.handle(FIRST_RUN_CHANNELS.checks, async (event) => {
    if (!deps.fromOurWindow(event)) return { checks: [] };
    last = await deps.run();
    return last;
  });
  deps.handle(FIRST_RUN_CHANNELS.copyFix, async (event, id) => {
    if (!deps.fromOurWindow(event) || !isFirstRunCheckId(id)) return false;
    const command = fixCommand(last, id);
    if (command === undefined) return false;
    try {
      await deps.writeClipboard(command);
      return true;
    } catch {
      return false;
    }
  });
}
