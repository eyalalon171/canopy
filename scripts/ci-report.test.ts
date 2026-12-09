import { describe as group, expect, it } from 'vitest';
import {
  describe,
  formatDuration,
  LINUX_CACHE_DIR,
  LINUX_SCRIPT,
  LINUX_STORE_DIR,
  lockRefusal,
  nodeRefusal,
  parseArgs,
  parseLsRemote,
  refusal,
  scrubbedEnv,
  statusContext,
  type TreeState,
} from './ci-report';

const head = 'a'.repeat(40);
const clean: TreeState = { porcelain: '', branch: 'task-t4-8-x', head, remoteTip: head };

group('refusal', () => {
  it('lets a clean tree run when origin has HEAD', () => {
    expect(refusal(clean)).toBeUndefined();
  });

  it('refuses a change or an untracked file', () => {
    expect(refusal({ ...clean, porcelain: ' M src/a.ts\n' })).toMatch(
      /isn't clean[\s\S]*src\/a\.ts/,
    );
    expect(refusal({ ...clean, porcelain: '?? notes.txt\n' })).toMatch(/notes\.txt/);
  });

  it('refuses a detached HEAD', () => {
    expect(refusal({ ...clean, branch: '', remoteTip: undefined })).toMatch(/detached/);
  });

  it("refuses a branch origin hasn't got, or a HEAD it hasn't got", () => {
    expect(refusal({ ...clean, remoteTip: undefined })).toMatch(/isn't on origin/);
    expect(refusal({ ...clean, remoteTip: 'b'.repeat(40) })).toMatch(
      /bbbbbbb, not HEAD \(aaaaaaa\)/,
    );
  });
});

group('parseLsRemote', () => {
  it("finds the branch's own ref only", () => {
    const out = `${'c'.repeat(40)}\trefs/heads/task-t4-8-x-old\n${head}\trefs/heads/task-t4-8-x\n`;
    expect(parseLsRemote(out, 'task-t4-8-x')).toBe(head);
    expect(parseLsRemote('', 'task-t4-8-x')).toBeUndefined();
  });
});

group('the status', () => {
  it('names where it ran', () => {
    expect(statusContext('darwin')).toBe('ci:local (macOS)');
    expect(statusContext('linux')).toBe('ci:local (Linux)');
  });

  it('says how long the run took', () => {
    expect(formatDuration(42_400)).toBe('42s');
    expect(formatDuration(252_000)).toBe('4m12s');
    expect(formatDuration(305_000)).toBe('5m05s');
  });

  it("keeps a description within GitHub's 140 characters", () => {
    expect(describe('success', 'pnpm ci:local', '4m12s, macOS arm64')).toBe(
      'pnpm ci:local passed (4m12s, macOS arm64)',
    );
    expect(describe('failure', 'pnpm check', '1m02s, Linux amd64 (Docker)')).toBe(
      'pnpm check failed (1m02s, Linux amd64 (Docker))',
    );
    expect(describe('error', 'pnpm check', 'x'.repeat(200))).toHaveLength(140);
  });
});

group('nodeRefusal', () => {
  it("lets a node of .nvmrc's major run", () => {
    expect(nodeRefusal('24\n', 'v24.23.0')).toBeUndefined();
    expect(nodeRefusal('v24.1.0', 'v24.23.0')).toBeUndefined();
  });

  it('refuses another major, or an .nvmrc with none', () => {
    expect(nodeRefusal('24\n', 'v22.11.0')).toBe('node is v22.11.0, and .nvmrc wants 24');
    expect(nodeRefusal('lts/*', 'v24.23.0')).toMatch(/names no major version/);
  });
});

group('scrubbedEnv', () => {
  it("keeps what finds the tools, and drops a Claude session's and Canopy's variables", () => {
    const env = scrubbedEnv({
      PATH: '/usr/bin',
      HOME: '/home/someone',
      LANG: 'en_US.UTF-8',
      TMPDIR: '/tmp/x/',
      CANOPY_HOOK_SOCKET: '/tmp/hook.sock',
      CANOPY_SESSION: 's1',
      CLAUDE_PID: '123',
      CLAUDE_EFFORT: 'high',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      ELECTRON_RENDERER_URL: 'http://localhost:5173',
      GH_TOKEN: 'secret',
      npm_config_user_agent: 'pnpm',
      CI: 'true',
    });
    expect(env).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/someone',
      LANG: 'en_US.UTF-8',
      TMPDIR: '/tmp/x/',
    });
  });
});

group('lockRefusal', () => {
  const owner = { pid: 4242, branch: 'sprint-2.14-x', sha: head, started: '2026-12-09T18:00:00Z' };

  it('runs when nobody holds the lock, or its holder died', () => {
    expect(lockRefusal(undefined, false)).toBeUndefined();
    expect(lockRefusal(owner, false)).toBeUndefined();
  });

  it('refuses while a live run holds it, naming that run', () => {
    expect(lockRefusal(owner, true)).toBe(
      'another ci:report is running: sprint-2.14-x at aaaaaaa, pid 4242, since 2026-12-09T18:00:00Z',
    );
  });
});

group('parseArgs', () => {
  it('runs macOS and Linux by default on a Mac, Linux only elsewhere', () => {
    expect(parseArgs([], 'darwin')).toEqual({
      dryRun: false,
      noPost: false,
      macos: true,
      linux: true,
      linuxE2e: false,
      linuxPlatform: 'amd64',
    });
    expect(parseArgs([], 'linux')).toMatchObject({ macos: false, linux: true });
  });

  it('takes --only, --linux-platform, --linux-e2e and the no-post flags', () => {
    expect(parseArgs(['--only', 'macos'], 'darwin')).toMatchObject({ macos: true, linux: false });
    expect(parseArgs(['--only', 'linux', '--linux-e2e'], 'darwin')).toMatchObject({
      macos: false,
      linux: true,
      linuxE2e: true,
    });
    expect(parseArgs(['--linux-platform', 'arm64'], 'darwin')).toMatchObject({
      linuxPlatform: 'arm64',
    });
    expect(parseArgs(['--dry-run'], 'darwin')).toMatchObject({ dryRun: true, noPost: true });
    expect(parseArgs(['--no-post'], 'darwin')).toMatchObject({ dryRun: false, noPost: true });
  });

  it('refuses what it would get wrong', () => {
    expect(parseArgs(['--only', 'windows'], 'darwin')).toBe('--only takes macos or linux');
    expect(parseArgs(['--only'], 'darwin')).toBe('--only needs a value');
    expect(parseArgs(['--only', 'macos'], 'linux')).toBe('macOS runs only on a Mac');
    expect(parseArgs(['--only', 'macos', '--linux-e2e'], 'darwin')).toBe(
      '--linux-e2e needs the Linux run',
    );
    expect(parseArgs(['--linux-platform', 'riscv64'], 'darwin')).toMatch(/amd64 or arm64/);
    expect(parseArgs(['--force'], 'darwin')).toBe('unknown argument --force');
  });
});

group('LINUX_SCRIPT', () => {
  it('stops at the first failing step, and installs from the lockfile only', () => {
    const lines = LINUX_SCRIPT.split('\n');
    expect(lines[0]).toBe('set -e');
    expect(lines).toContain(
      `pnpm install --frozen-lockfile --prefer-offline --store-dir ${LINUX_STORE_DIR}`,
    );
    expect(lines.indexOf('pnpm check')).toBeGreaterThan(lines.indexOf('cd work'));
  });

  it("keeps pnpm's store in the cache volume, so a second run downloads nothing (T4-10)", () => {
    expect(LINUX_STORE_DIR.startsWith(`${LINUX_CACHE_DIR}/`)).toBe(true);
  });
});
