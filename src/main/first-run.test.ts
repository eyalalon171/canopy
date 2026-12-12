import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FIRST_RUN_CHANNELS } from '../shared/api';

import { defaultAdapter } from './agents';
import {
  fixCommand,
  firstRunChecks,
  ghEnv,
  MAC_GIT_SHIM,
  registerFirstRun,
  type FirstRunDeps,
} from './first-run';
import { runCli, type RunCli } from './issues/cli';
import { isExecutableFile } from './editor';

/** The checks run real programs: small shell scripts standing in for `claude`, `git`, `gh` and `xcode-select`. */
let dir = '';
const calls: string[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cnp-first-run-'));
  calls.length = 0;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function program(name: string, body: string): string {
  const file = join(dir, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return file;
}

/** `claude` as P1 measured it on 2.1.346: `--version`, and `auth status --json` signed in or out. */
function claude(auth: 'in' | 'out' | 'garbled'): string {
  const reply = {
    in: `echo '{"loggedIn": true, "authMethod": "claude.ai"}'; exit 0`,
    out: `echo '{"loggedIn": false, "authMethod": "none"}'; exit 1`,
    garbled: `echo 'Not logged in'; exit 1`,
  }[auth];
  return program(
    'claude',
    `case "$1" in --version) echo '2.1.346 (Claude Code)' ;; auth) ${reply} ;; *) exit 2 ;; esac`,
  );
}

const recording: RunCli = (file, args, options) => {
  calls.push([file, ...args].join(' '));
  return runCli(file, args, options);
};

function deps(found: Record<string, string>, more: Partial<FirstRunDeps> = {}): FirstRunDeps {
  return {
    platform: 'linux',
    env: { PATH: '/usr/bin:/bin' },
    agentExecutable: () => Promise.resolve(found['claude']),
    find: (command) => Promise.resolve(found[command]),
    run: recording,
    isExecutableFile,
    ...more,
  };
}

const agent = defaultAdapter();
const byId = async (d: FirstRunDeps) =>
  Object.fromEntries((await firstRunChecks(agent, d)).checks.map((c) => [c.id, c]));

/** Each test runs several real programs: on a loaded machine they take seconds, not milliseconds (T4-14). */
describe('first-run checks', { timeout: 30_000 }, () => {
  it('lists claude installed and signed in, git and gh, in that order, when everything is there', async () => {
    const git = program('git', `echo 'git version 2.54.0'`);
    const gh = program(
      'gh',
      `echo 'gh version 2.106.1 (2026-12-03)'; echo 'https://github.com/cli/cli'`,
    );
    const result = await firstRunChecks(agent, deps({ claude: claude('in'), git, gh }));
    expect(result.checks.map((c) => [c.id, c.state, c.detail])).toEqual([
      ['agent', 'ok', '2.1.346 (Claude Code)'],
      ['signIn', 'ok', 'Signed in.'],
      ['git', 'ok', 'git version 2.54.0'],
      ['gh', 'ok', 'gh version 2.106.1 (2026-12-03)'],
    ]);
    expect(result.checks.every((c) => c.fix === undefined)).toBe(true);
    expect(calls).toContain(`${join(dir, 'claude')} auth status --json`);
  });

  it('says claude is missing, with its install command, and leaves the sign-in unchecked', async () => {
    const checks = await byId(deps({}));
    expect(checks['agent']).toMatchObject({
      state: 'failed',
      detail: "claude wasn't found on your PATH.",
      fix: { command: 'curl -fsSL https://claude.ai/install.sh | bash' },
    });
    expect(checks['signIn']?.state).toBe('unknown');
    expect(checks['signIn']?.fix).toBeUndefined();
  });

  it('says claude is installed but signed out, with the sign-in command', async () => {
    const checks = await byId(deps({ claude: claude('out') }));
    expect(checks['agent']?.state).toBe('ok');
    expect(checks['signIn']).toMatchObject({
      state: 'failed',
      detail: 'Not signed in.',
      fix: { command: 'claude auth login' },
    });
  });

  it("can't tell from an `auth status` reply that isn't JSON, and says so", async () => {
    const checks = await byId(deps({ claude: claude('garbled') }));
    expect(checks['signIn']?.state).toBe('unknown');
    expect(checks['signIn']?.detail).toContain("gave an answer it doesn't read");
    expect(checks['signIn']?.fix?.command).toBe('claude auth login');
  });

  it('fails claude whose --version fails, as a broken install', async () => {
    const broken = program('claude', `echo 'boom' >&2; exit 3`);
    const checks = await byId(deps({ claude: broken }));
    expect(checks['agent']?.state).toBe('failed');
    expect(checks['agent']?.detail).toContain('failed (exit 3): boom');
    expect(checks['agent']?.fix?.command).toContain('install.sh');
  });

  it('on Linux, says git is missing with the package manager line', async () => {
    const checks = await byId(deps({ claude: claude('in') }));
    expect(checks['git']).toMatchObject({
      state: 'failed',
      fix: { command: 'sudo apt install git' },
    });
  });

  it("on macOS, never runs /usr/bin/git: it reads xcode-select's folder and runs that folder's git", async () => {
    const tools = join(dir, 'CommandLineTools');
    mkdirSync(join(tools, 'usr', 'bin'), { recursive: true });
    writeFileSync(
      join(tools, 'usr', 'bin', 'git'),
      "#!/bin/sh\necho 'git version 2.54.0 (Apple Git-157)'\n",
    );
    chmodSync(join(tools, 'usr', 'bin', 'git'), 0o755);
    const xcodeSelect = program('xcode-select', `echo '${tools}'`);
    const checks = await byId(
      deps({ claude: claude('in'), git: MAC_GIT_SHIM }, { platform: 'darwin', xcodeSelect }),
    );
    expect(checks['git']).toMatchObject({
      state: 'ok',
      detail: "git version 2.54.0 (Apple Git-157), from Apple's developer tools",
    });
    expect(calls.some((c) => c.startsWith(MAC_GIT_SHIM))).toBe(false);
    expect(calls).toContain(`${xcodeSelect} -p`);
  });

  it('on macOS without the developer tools, says so with xcode-select --install, and runs no git', async () => {
    // As `xcode-select -p` fails with no developer folder selected.
    const xcodeSelect = program(
      'xcode-select',
      `echo 'xcode-select: error: unable to get active developer directory' >&2; exit 2`,
    );
    const checks = await byId(
      deps({ claude: claude('in'), git: MAC_GIT_SHIM }, { platform: 'darwin', xcodeSelect }),
    );
    expect(checks['git']).toMatchObject({
      state: 'failed',
      detail: "Apple's command line developer tools aren't installed.",
      fix: { command: 'xcode-select --install' },
    });
    expect(calls.some((c) => c.includes('git --version'))).toBe(false);
  });

  it('on macOS, takes a git outside /usr/bin, such as Homebrew’s, without asking xcode-select', async () => {
    const git = program('git', `echo 'git version 2.55.0'`);
    const xcodeSelect = program('xcode-select', 'exit 2');
    const checks = await byId(
      deps({ claude: claude('in'), git }, { platform: 'darwin', xcodeSelect }),
    );
    expect(checks['git']?.detail).toBe('git version 2.55.0');
    expect(calls).not.toContain(`${xcodeSelect} -p`);
  });

  it('marks gh optional, and says what needs it when it is missing', async () => {
    const checks = await byId(
      deps({ claude: claude('in') }, { platform: 'darwin', xcodeSelect: program('x', 'exit 2') }),
    );
    expect(checks['gh']).toMatchObject({
      state: 'failed',
      optional: true,
      fix: { command: 'brew install gh', url: 'https://cli.github.com' },
    });
    expect(checks['gh']?.detail).toContain('Issues');
  });

  it('runs gh --version with its update check, prompts and telemetry off', async () => {
    const gh = program(
      'gh',
      `echo "gh version 2.106.1 $GH_NO_UPDATE_NOTIFIER$GH_PROMPT_DISABLED$GH_TELEMETRY"`,
    );
    const checks = await byId(deps({ claude: claude('in'), gh }));
    expect(checks['gh']?.detail).toBe('gh version 2.106.1 11false');
    expect(ghEnv({ A: 'b' })).toMatchObject({ A: 'b', GH_TELEMETRY: 'false' });
  });

  it("copies only a failed check's own command", async () => {
    const result = await firstRunChecks(agent, deps({}));
    expect(fixCommand(result, 'agent')).toBe('curl -fsSL https://claude.ai/install.sh | bash');
    expect(fixCommand(result, 'signIn')).toBeUndefined();
    expect(fixCommand(undefined, 'agent')).toBeUndefined();
  });
});

describe('registerFirstRun', () => {
  function register(ours = true) {
    const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
    const copied: string[] = [];
    registerFirstRun({
      handle: (channel, listener) => handlers.set(channel, listener),
      fromOurWindow: () => ours,
      run: () =>
        Promise.resolve({
          checks: [
            {
              id: 'agent',
              label: 'Claude Code installed',
              state: 'failed',
              detail: 'not found',
              fix: { text: 'Install it.', command: 'install-claude' },
            },
            { id: 'git', label: 'git installed', state: 'ok', detail: 'git 2' },
          ],
        }),
      writeClipboard: (text) => {
        copied.push(text);
        return Promise.resolve();
      },
    });
    const event = {} as IpcMainInvokeEvent;
    const call = (channel: string, ...args: unknown[]) => handlers.get(channel)?.(event, ...args);
    return { call, copied };
  }

  it("copies a failed check's own command from main's last run, and nothing else", async () => {
    const { call, copied } = register();
    expect(await call(FIRST_RUN_CHANNELS.copyFix, 'agent')).toBe(false); // no run yet
    await call(FIRST_RUN_CHANNELS.checks);
    expect(await call(FIRST_RUN_CHANNELS.copyFix, 'agent')).toBe(true);
    expect(await call(FIRST_RUN_CHANNELS.copyFix, 'git')).toBe(false);
    expect(await call(FIRST_RUN_CHANNELS.copyFix, 'rm -rf ~')).toBe(false);
    expect(copied).toEqual(['install-claude']);
  });

  it('answers only its own window', async () => {
    const { call, copied } = register(false);
    expect(await call(FIRST_RUN_CHANNELS.checks)).toEqual({ checks: [] });
    expect(await call(FIRST_RUN_CHANNELS.copyFix, 'agent')).toBe(false);
    expect(copied).toEqual([]);
  });
});
