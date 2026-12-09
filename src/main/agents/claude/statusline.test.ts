import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { listenForHooks, type HookListener, type HookPayload } from '../../hook-listener';
import {
  AUTOCOMPACT_PCT_ENV,
  compactOverride,
  compactPercent,
  pullRequestFrom,
  sessionCompactOverride,
  settingsFiles,
  STATUSLINE_SCRIPT,
  statusLineSetting,
  statusOf,
  usageFrom,
  USER_STATUSLINE_ENV,
  userStatusLine,
} from './statusline';

/** Runs `sh <script>` with `input` on stdin, as Claude Code runs a status line command. */
function runScript(script: string, input: string, env: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile('sh', [script], { env, timeout: 5000 }, (error, stdout) => {
      if (error !== null) reject(new Error(error.message));
      else resolve(stdout);
    });
    child.stdin?.end(input);
  });
}

describe("Canopy's status line script, against the real sh and nc", () => {
  let dir = '';
  let listener: HookListener | undefined;
  let received: HookPayload[] = [];

  beforeEach(async () => {
    // Short: Unix socket paths are limited to ~104 bytes.
    dir = mkdtempSync(join(tmpdir(), 'cnp-sl-'));
    received = [];
    listener = await listenForHooks(join(dir, 'h.sock'), (p) => received.push(p));
    writeFileSync(join(dir, 'sl.sh'), STATUSLINE_SCRIPT);
  });

  afterEach(async () => {
    await listener?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const STATUS = JSON.stringify({ session_id: 's1', cost: { total_cost_usd: 0.5 } });

  it("sends the status wrapped to Canopy's socket, and prints the user's own line", async () => {
    const out = await runScript(join(dir, 'sl.sh'), STATUS, {
      PATH: '/usr/bin:/bin',
      CANOPY_HOOK_SOCKET: join(dir, 'h.sock'),
      CANOPY_SESSION: 'k1',
      [USER_STATUSLINE_ENV]: 'read -r json; echo "mine: $json"',
    });
    expect(out).toBe(`mine: ${STATUS}\n`);
    await expect
      .poll(() => received)
      .toEqual([{ canopy_session: 'k1', canopy_status: JSON.parse(STATUS) as unknown }]);
  });

  it('prints nothing without a user status line, and never fails without a socket', async () => {
    const env = { PATH: '/usr/bin:/bin', CANOPY_HOOK_SOCKET: join(dir, 'none.sock') };
    expect(await runScript(join(dir, 'sl.sh'), STATUS, env)).toBe('');
  });
});

describe('userStatusLine', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-sl-settings-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const write = (path: string, value: unknown) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
  };
  const line = (command: string, extra: Record<string, unknown> = {}) => ({
    statusLine: { type: 'command', command, ...extra },
  });

  it("looks in the folder's local, then project, then the user's settings", () => {
    const folder = join(dir, 'repo');
    const env = { CLAUDE_CONFIG_DIR: join(dir, 'config') };
    const [local, project, user] = settingsFiles(folder, env);
    expect([local, project, user]).toEqual([
      join(folder, '.claude', 'settings.local.json'),
      join(folder, '.claude', 'settings.json'),
      join(dir, 'config', 'settings.json'),
    ]);
    const files = settingsFiles(folder, env);
    expect(userStatusLine(files)).toBeUndefined();
    write(user ?? '', line('user-line', { padding: 2, refreshInterval: 10 }));
    expect(userStatusLine(files)).toEqual({
      command: 'user-line',
      padding: 2,
      refreshInterval: 10,
    });
    write(project ?? '', line('project-line'));
    expect(userStatusLine(files)).toEqual({ command: 'project-line' });
    write(local ?? '', line('local-line'));
    expect(userStatusLine(files)?.command).toBe('local-line');
  });

  it('skips files without a statusLine or that are not JSON, and ignores a malformed one', () => {
    const a = join(dir, 'a.json');
    const b = join(dir, 'b.json');
    const c = join(dir, 'c.json');
    write(a, 'not json');
    write(b, { model: 'opus' });
    write(c, line('from-c', { refreshInterval: 0 }));
    expect(userStatusLine([a, b, c])).toEqual({ command: 'from-c' });
    write(b, { statusLine: { type: 'static', text: 'x' } });
    expect(userStatusLine([a, b, c])).toBeUndefined();
  });
});

/** T2-26: the trial on 2.1.340 found a settings file's `env` beats the launch environment, merged key by key. */
describe('sessionCompactOverride', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-sl-override-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const write = (path: string, value: unknown) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
  };
  const env = (value: unknown, extra: Record<string, unknown> = {}) => ({
    env: { ...extra, [AUTOCOMPACT_PCT_ENV]: value },
  });

  it("takes the folder's local, then project, then the user's settings over the launch environment", () => {
    const folder = join(dir, 'repo');
    const launch = { CLAUDE_CONFIG_DIR: join(dir, 'config'), [AUTOCOMPACT_PCT_ENV]: '90' };
    const files = settingsFiles(folder, launch);
    const [local, project, user] = files;
    expect(sessionCompactOverride(files, launch)).toBe(90);
    expect(sessionCompactOverride(files, {})).toBeUndefined();
    write(user ?? '', env('80'));
    expect(sessionCompactOverride(files, launch)).toBe(80);
    write(project ?? '', env('70', { OTHER: 'x' }));
    expect(sessionCompactOverride(files, launch)).toBe(70);
    // The trial's own values: a number counts as its string, and wins over the project's "70".
    write(local ?? '', env(55));
    expect(sessionCompactOverride(files, launch)).toBe(55);
  });

  it('merges key by key: a file whose env lacks the key, or is not JSON, is passed over', () => {
    const a = join(dir, 'a.json');
    const b = join(dir, 'b.json');
    const c = join(dir, 'c.json');
    write(a, 'not json');
    write(b, { env: { OTHER: '1' }, statusLine: { type: 'command', command: 'x' } });
    write(c, env('60'));
    expect(sessionCompactOverride([a, b, c], { [AUTOCOMPACT_PCT_ENV]: '90' })).toBe(60);
    write(c, { env: { [AUTOCOMPACT_PCT_ENV]: true } });
    expect(sessionCompactOverride([a, b, c], { [AUTOCOMPACT_PCT_ENV]: '90' })).toBe(90);
  });

  it("an out-of-range value still wins, as Claude Code's session runs with it: no override", () => {
    const a = join(dir, 'a.json');
    write(a, env('0'));
    expect(sessionCompactOverride([a], { [AUTOCOMPACT_PCT_ENV]: '90' })).toBeUndefined();
  });
});

describe('statusLineSetting', () => {
  it("runs Canopy's script, carrying the user's padding and refresh interval", () => {
    expect(statusLineSetting('/run/sl.sh', undefined)).toEqual({
      type: 'command',
      command: 'sh "/run/sl.sh"',
    });
    expect(
      statusLineSetting('/run/sl.sh', { command: 'x', padding: 0, refreshInterval: 5 }),
    ).toEqual({ type: 'command', command: 'sh "/run/sl.sh"', padding: 0, refreshInterval: 5 });
  });
});

describe('statusOf and usageFrom', () => {
  it('knows a wrapped status from a hook payload', () => {
    expect(statusOf({ canopy_status: { session_id: 's1' } })?.sessionId).toBe('s1');
    expect(statusOf({ session_id: 's1', hook_event_name: 'Stop' })).toBeUndefined();
    expect(statusOf({ canopy_status: { session_id: 3 } })).toBeUndefined();
  });

  it('reads nothing but the cost before the first reply (measured on 2.1.337)', () => {
    expect(
      usageFrom({
        context_window: { used_percentage: null, total_input_tokens: 0 },
        cost: { total_cost_usd: 0 },
      }),
    ).toEqual({ usage: { costUsd: 0 }, limits: undefined });
  });

  it('reads context, cost and the plan windows after it', () => {
    expect(
      usageFrom({
        context_window: { used_percentage: 10 },
        cost: { total_cost_usd: 0.15544 },
        rate_limits: {
          five_hour: { used_percentage: 65, resets_at: 1796464200 },
          seven_day: { used_percentage: 9, resets_at: 1797033600 },
        },
      }),
    ).toEqual({
      usage: { contextPercent: 10, costUsd: 0.15544 },
      limits: {
        fiveHour: { usedPercent: 65, resetsAt: 1796464200_000 },
        week: { usedPercent: 9, resetsAt: 1797033600_000 },
      },
    });
  });

  it('drops a window that is missing or malformed', () => {
    expect(
      usageFrom({
        rate_limits: {
          five_hour: { used_percentage: 'x' },
          seven_day: { used_percentage: 3, resets_at: 2 },
        },
      }).limits,
    ).toEqual({ week: { usedPercent: 3, resetsAt: 2000 } });
  });
});

/**
 * Sprint 2.11, P9: reports cut from real runs on 2.1.339 (Haiku 5.5): the trial's two auto-compact windows (the
 * reports just before `PreCompact`, sprint Log; `checks.fixture.json`'s `autocompact`) and a session on the default
 * window (`pnpm e1 checks`, T1-12).
 */
describe('compactPercent', () => {
  it('puts the point 33k tokens below the window the report implies', () => {
    // CLAUDE_CODE_AUTO_COMPACT_WINDOW=100000: compacted between 66.2k and 70.3k tokens.
    expect(compactPercent({ used_percentage: 66, total_input_tokens: 66245 })).toBeCloseTo(67.1, 1);
    // 150000: compacted between 115.8k and 119.9k.
    expect(compactPercent({ used_percentage: 77, total_input_tokens: 115697 })).toBeCloseTo(
      78.0,
      1,
    );
    // The default window of a 1M model (about 400k, docs): about 92%.
    expect(compactPercent({ used_percentage: 10, total_input_tokens: 39247 })).toBeCloseTo(91.6, 1);
  });

  it("can't tell before the first reply, or from the report at 0 after a compaction", () => {
    expect(compactPercent({ used_percentage: null, total_input_tokens: 0 })).toBeUndefined();
    expect(compactPercent({ used_percentage: 0, total_input_tokens: 0 })).toBeUndefined();
    expect(compactPercent({ used_percentage: 12 })).toBeUndefined();
  });

  it('lowers the point to an override, never raises it', () => {
    const report = { used_percentage: 10, total_input_tokens: 39247 };
    expect(compactPercent(report, 75)).toBe(75);
    expect(compactPercent(report, 99)).toBeCloseTo(91.6, 1);
  });

  it('reads the override from the environment, 1–100 only', () => {
    expect(compactOverride({ [AUTOCOMPACT_PCT_ENV]: '80' })).toBe(80);
    expect(compactOverride({ [AUTOCOMPACT_PCT_ENV]: '0' })).toBeUndefined();
    expect(compactOverride({ [AUTOCOMPACT_PCT_ENV]: '150' })).toBeUndefined();
    expect(compactOverride({ [AUTOCOMPACT_PCT_ENV]: 'x' })).toBeUndefined();
    expect(compactOverride({ [AUTOCOMPACT_PCT_ENV]: ' ' })).toBeUndefined();
    expect(compactOverride({})).toBeUndefined();
  });

  it('comes with the usage', () => {
    expect(
      usageFrom({ context_window: { used_percentage: 10, total_input_tokens: 39247 } }, 75).usage,
    ).toEqual({ contextPercent: 10, compactPercent: 75 });
  });
});

/** Sprint 2.11, P6: the trial's `pr` on 2.1.339 (this sprint's draft PR), and the docs' other shapes. */
describe('pullRequestFrom', () => {
  const TRIAL = {
    number: 29,
    url: 'https://github.com/eyalalon171/canopy/pull/29',
    review_state: 'draft',
  };

  it('reads the pull request the trial saw, its URL apart', () => {
    expect(pullRequestFrom({ pr: TRIAL })).toEqual({
      pullRequest: { number: 29, kind: 'pr', reviewState: 'draft' },
      url: 'https://github.com/eyalalon171/canopy/pull/29',
    });
    const { usage, pullRequestUrl } = usageFrom({ pr: TRIAL });
    expect(usage).toEqual({ pullRequest: { number: 29, kind: 'pr', reviewState: 'draft' } });
    expect(pullRequestUrl).toBe(TRIAL.url);
  });

  it('reads a GitLab merge request, and a PR whose review state is absent or unknown', () => {
    expect(
      pullRequestFrom({
        pr: {
          number: 8,
          url: 'https://gitlab.example.com/a/b/-/merge_requests/8',
          kind: 'mr',
          review_state: 'approved',
        },
      })?.pullRequest,
    ).toEqual({ number: 8, kind: 'mr', reviewState: 'approved' });
    expect(pullRequestFrom({ pr: { number: 3, url: TRIAL.url } })?.pullRequest).toEqual({
      number: 3,
      kind: 'pr',
    });
    expect(pullRequestFrom({ pr: { ...TRIAL, review_state: 'merged' } })?.pullRequest).toEqual({
      number: 29,
      kind: 'pr',
    });
  });

  it('has none when `pr` is absent, malformed, or its URL not one the browser may open', () => {
    expect(pullRequestFrom({})).toBeUndefined();
    expect(usageFrom({}).pullRequestUrl).toBeUndefined();
    expect(pullRequestFrom({ pr: null })).toBeUndefined();
    expect(pullRequestFrom({ pr: { ...TRIAL, number: '29' } })).toBeUndefined();
    expect(pullRequestFrom({ pr: { ...TRIAL, number: 0 } })).toBeUndefined();
    expect(pullRequestFrom({ pr: { ...TRIAL, url: 'file:///etc/passwd' } })).toBeUndefined();
    expect(pullRequestFrom({ pr: { ...TRIAL, url: 'javascript:alert(1)' } })).toBeUndefined();
    expect(pullRequestFrom({ pr: { ...TRIAL, url: 3 } })).toBeUndefined();
  });
});
