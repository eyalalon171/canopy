import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  CHECKS,
  lightAt,
  recordings,
  renderChecks,
  replayLight,
  SCENARIOS,
  scoreChecks,
  type MarkRecord,
  type ScenarioRecording,
} from './checks.ts';
import type { ReceivedEvent, ReceivedStatus } from './listener.ts';
import type { RegistryRecord } from './registry.ts';

/**
 * Recordings cut from the sprint's first real runs (Claude Code 2.1.337, Haiku, 2026-12-06): times rebased to each
 * scenario's start, payloads trimmed to the fields the checks read (no folders or transcript paths).
 */
interface Fixture {
  readonly marks: MarkRecord[];
  readonly events: ReceivedEvent[];
  readonly registry: RegistryRecord[];
  readonly statuses: ReceivedStatus[];
}
const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(readFileSync(join(HERE, 'checks.fixture.json'), 'utf8')) as Record<
  string,
  Fixture
>;

function recordingOf(
  scenario: string,
  change: (f: Fixture) => Fixture = (f) => f,
): ScenarioRecording {
  const base = FIXTURE[scenario];
  if (base === undefined) throw new Error(`no fixture for ${scenario}`);
  const f = change(structuredClone(base));
  const [rec] = recordings(f.marks, f.events, f.registry, f.statuses);
  if (rec === undefined) throw new Error(`no recording for ${scenario}`);
  return rec;
}

function resultOf(name: string, rec: ScenarioRecording) {
  const result = scoreChecks([rec]).find((r) => r.check.name === name);
  if (result === undefined) throw new Error(`no result for ${name}`);
  return result;
}

const failed = (name: string, rec: ScenarioRecording) =>
  resultOf(name, rec)
    .assertions.filter((a) => a.verdict === 'FAIL')
    .map((a) => a.what);

const mark = (f: Fixture, key: string): number => {
  const value = f.marks.find((m) => m.key === key)?.value;
  if (typeof value !== 'number') throw new Error(`no mark ${key}`);
  return value;
};

describe('the checks on a real run', () => {
  it('every scenario has a fixture and every check a scenario', () => {
    expect(Object.keys(FIXTURE).sort()).toEqual([...SCENARIOS].sort());
    for (const check of CHECKS) expect(SCENARIOS).toContain(check.scenario);
  });

  it('passes every check', () => {
    const results = scoreChecks(SCENARIOS.map((s) => recordingOf(s)));
    expect(results.map((r) => r.check.name)).toEqual(CHECKS.map((c) => c.name));
    expect(results.filter((r) => r.verdict !== 'PASS').map((r) => r.check.name)).toEqual([]);
  });
});

describe('the checks fail, naming what differed', () => {
  it('resume-keeps-id: a resume that came back under another id', () => {
    const rec = recordingOf('resume', (f) => {
      const resumeAt = mark(f, 'resumeAt');
      const secondAt = mark(f, 'secondAt');
      for (const e of f.events)
        if (e.at >= resumeAt && e.at < secondAt)
          (e.payload as { session_id: string }).session_id = 'another-id';
      return f;
    });
    expect(failed('resume-keeps-id', rec)).toEqual([
      '`--resume <id>` sends `SessionStart` with `source: resume` and that id',
      "the resumed session's hooks all carry the id, a prompt's included",
    ]);
  });

  it('resume-unknown-id: an exit code other than 1', () => {
    const rec = recordingOf('resume', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === 'unknownExitCode' ? { ...m, value: 0 } : m)),
    }));
    expect(failed('resume-unknown-id', rec)).toEqual(['it exits with code 1']);
  });

  it('compact-keeps-id: a /compact that ended the session', () => {
    const rec = recordingOf('switch', (f) => {
      const compactAt = mark(f, 'compactAt');
      const start = f.events.find((e) => e.at > compactAt && e.payload.source === 'compact');
      if (start === undefined) throw new Error('fixture has no compact SessionStart');
      f.events.push({
        ...start,
        at: start.at - 1,
        payload: { ...start.payload, hook_event_name: 'SessionEnd', reason: 'other' },
      });
      return f;
    });
    expect(failed('compact-keeps-id', rec)).toContain(
      '`PreCompact` (manual), then `SessionStart` with `source: compact`, both with the same id; no `SessionEnd`',
    );
  });

  it("compact-keeps-id: the rule's light stuck on working when the registry never goes idle", () => {
    const rec = recordingOf('switch', (f) => {
      const compactAt = mark(f, 'compactAt');
      const resumeAt = mark(f, 'resumeAt');
      return {
        ...f,
        registry: f.registry.filter(
          (r) => !(r.at > compactAt && r.at < resumeAt && r.status === 'idle'),
        ),
      };
    });
    const light = resultOf('compact-keeps-id', rec).assertions.find((a) =>
      a.what.startsWith("Canopy's light"),
    );
    expect(light?.verdict).toBe('FAIL');
    expect(light?.measured).toMatch(/working at \d+ ms$/);
  });

  it('statusline-shape: no report with a context after the reply', () => {
    const rec = recordingOf('statusline', (f) => {
      for (const s of f.statuses)
        (s.status as { context_window?: unknown }).context_window = { used_percentage: null };
      return f;
    });
    expect(failed('statusline-shape', rec)).toEqual([
      "within 2 s of the reply's `Stop`: `used_percentage` a number and a cost above 0",
    ]);
  });

  it('statusline-shape: missing rate limits are a WARN, not a FAIL', () => {
    const rec = recordingOf('statusline', (f) => {
      for (const s of f.statuses) delete (s.status as { rate_limits?: unknown }).rate_limits;
      return f;
    });
    expect(resultOf('statusline-shape', rec).verdict).toBe('WARN');
    expect(resultOf('statusline-refresh', rec).verdict).toBe('WARN');
  });

  it("statusline-replaces: the folder's own status line ran", () => {
    const rec = recordingOf('statusline', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === 'folderStatusLineRan' ? { ...m, value: 'yes' } : m)),
    }));
    expect(resultOf('statusline-replaces', rec).verdict).toBe('FAIL');
  });

  it('statusline-cost-switch: a /resume that started from 0, a /clear that kept counting', () => {
    const rec = recordingOf('switch', (f) => {
      const resumeAt = mark(f, 'resumeAt');
      const clearAt = mark(f, 'clearAt');
      for (const s of f.statuses)
        if (s.at >= resumeAt) {
          const cost = s.status as { cost: { total_cost_usd: number } };
          cost.cost.total_cost_usd = s.at < clearAt ? 0 : 0.5;
        }
      return f;
    });
    expect(failed('statusline-cost-switch', rec)).toEqual([
      "`/resume <id>` reports that conversation's own total, as it last reported it",
      '`/clear` reports 0 under the new id',
    ]);
  });

  it('statusline-cost-switch: a /compact that reset the cost', () => {
    const rec = recordingOf('switch', (f) => {
      const compactAt = mark(f, 'compactAt');
      const resumeAt = mark(f, 'resumeAt');
      for (const s of f.statuses)
        if (s.at >= compactAt && s.at < resumeAt)
          (s.status as { cost: { total_cost_usd: number } }).cost.total_cost_usd = 0;
      return f;
    });
    expect(failed('statusline-cost-switch', rec)).toEqual([
      '`/compact` keeps the id and its cost never drops below the last before it',
    ]);
  });

  it('statusline-cost-resume: a --resume that started from 0', () => {
    const rec = recordingOf('resume', (f) => {
      const resumeAt = mark(f, 'resumeAt');
      for (const s of f.statuses)
        if (s.at >= resumeAt)
          (s.status as { cost: { total_cost_usd: number } }).cost.total_cost_usd = 0;
      return f;
    });
    expect(failed('statusline-cost-resume', rec)).toEqual([
      "`--resume <id>` first reports at least the conversation's last cost, not 0",
    ]);
  });

  it('background: a Stop that lists nothing, so the light never shows background', () => {
    const rec = recordingOf('background', (f) => {
      for (const e of f.events)
        if (e.payload.hook_event_name === 'Stop')
          delete (e.payload as { background_tasks?: unknown }).background_tasks;
      return f;
    });
    expect(failed('background', rec)).toEqual([
      "the turn's `Stop` lists the running shell in `background_tasks`",
      "Canopy's light: *background* after the first `Stop`, *finished* after the second",
    ]);
  });

  it('esc-on-dialog: the registry never leaves waiting, so needs you sticks', () => {
    const rec = recordingOf('dialogs', (f) => {
      const esc1At = mark(f, 'esc1At');
      const q = f.marks.find((m) => m.key === 'esc2At');
      if (q === undefined) throw new Error('no esc2At');
      return {
        ...f,
        registry: f.registry.filter(
          (r) => !(r.at > esc1At && r.status === 'idle' && r.at < esc1At + 3000),
        ),
      };
    });
    expect(failed('esc-on-dialog', rec)).toEqual([
      'the registry goes `waiting` → `idle` within 2 s',
      "Canopy's light: *needs you* before Esc, not 2 s after",
    ]);
  });

  it('approved-slow-tool: PostToolUse at once (the command never ran long)', () => {
    const rec = recordingOf('dialogs', (f) => {
      const approveAt = mark(f, 'approveAt');
      const post = f.events.find(
        (e) => e.at > approveAt && e.payload.hook_event_name === 'PostToolUse',
      );
      if (post === undefined) throw new Error('no PostToolUse');
      (post as { at: number }).at = approveAt + 500;
      return f;
    });
    expect(failed('approved-slow-tool', rec)).toEqual([
      '`PostToolUse` arrives only when the command ends (8 s or more after the approval)',
    ]);
  });

  it('flags-and-hooks: --bare sending hooks after all', () => {
    const rec = recordingOf('flags', (f) => {
      const id = f.marks.find((m) => m.key === 'id:--bare')?.value;
      const start = mark(f, 'start:--bare');
      if (typeof id !== 'string') throw new Error('no id');
      f.events.push({
        at: start + 2000,
        transport: 'command',
        tag: 'flags',
        payload: { hook_event_name: 'SessionStart', session_id: id, source: 'startup' },
      });
      return f;
    });
    expect(failed('flags-and-hooks', rec)).toEqual([
      '`--bare`: it starts (a registry entry with its id), and no `SessionStart` arrives',
    ]);
  });

  // Sprint 2.9.
  it('drop-paste: a pasted image path that stayed text, and a typed one that became an image', () => {
    const rec = recordingOf('paste', (f) => ({
      ...f,
      marks: f.marks.map((m) =>
        m.key === 'pastedImage'
          ? { ...m, value: '❯ <cwd>/dot.png' }
          : m.key === 'typedImage'
            ? { ...m, value: '❯ [Image #1]' }
            : m,
      ),
    }));
    expect(failed('drop-paste', rec)).toEqual([
      'an image path, bracketed-pasted, becomes `[Image #N]`',
      'the same path typed stays text',
    ]);
  });

  it('a scenario that stopped early fails the checks it never reached, with its error', () => {
    const rec = recordingOf('switch', (f) => ({
      ...f,
      marks: [
        ...f.marks.filter((m) => !['clearAt', 'zPromptAt', 'exitAt'].includes(m.key)),
        { scenario: 'switch', key: 'error', value: 'no matching hook event within 30000 ms' },
      ],
    }));
    const result = resultOf('clear-switches', rec);
    expect(result.verdict).toBe('FAIL');
    expect(result.assertions[0]?.measured).toBe(
      'never reached `clearAt`: no matching hook event within 30000 ms',
    );
    expect(resultOf('resume-in-session', rec).verdict).toBe('FAIL');
    expect(resultOf('compact-keeps-id', rec).verdict).toBe('PASS');
  });
});

describe('replayLight', () => {
  const ev = (
    at: number,
    hook_event_name: string,
    extra: Record<string, unknown> = {},
  ): ReceivedEvent => ({
    at,
    transport: 'command',
    payload: { hook_event_name, session_id: 's', ...extra },
  });
  const reg = (at: number, status: string, entrySessionId = 's'): RegistryRecord => ({
    at,
    label: 'x',
    sessionId: 'x',
    pid: 1,
    status,
    entrySessionId,
  });

  it('reads the registry only while a turn is open, from a baseline, as the adapter polls', () => {
    // A busy read before the prompt is the baseline when polling starts; idle afterwards ends the turn (an interrupt).
    const points = replayLight(
      [ev(100, 'UserPromptSubmit')],
      [reg(50, 'busy'), reg(300, 'idle')],
      's',
      1,
    );
    expect(points).toEqual([
      { at: 100, state: 'working' },
      { at: 300, state: 'turn_ended' },
    ]);
  });

  it('ignores registry changes while idle, and the first read after polling starts', () => {
    const points = replayLight(
      [ev(100, 'UserPromptSubmit')],
      [reg(10, 'busy'), reg(20, 'idle'), reg(200, 'idle')],
      's',
      1,
    );
    expect(points).toEqual([{ at: 100, state: 'working' }]);
  });

  it("ignores another conversation's hooks and registry entries", () => {
    const points = replayLight(
      [
        ev(100, 'UserPromptSubmit'),
        { ...ev(150, 'Stop'), payload: { hook_event_name: 'Stop', session_id: 'other' } },
      ],
      [reg(50, 'busy'), reg(300, 'idle', 'other')],
      's',
      1,
    );
    expect(lightAt(points, 1000)).toBe('working');
  });
});

describe('renderChecks', () => {
  it('lists each check with its verdict, then each assertion with what was measured', () => {
    const text = renderChecks(scoreChecks([recordingOf('flags')]), '# Checks');
    expect(text).toContain('| `flags-and-hooks` | PASS |');
    expect(text).toContain(
      '- PASS: `--bare`: it starts (a registry entry with its id), and no `SessionStart` arrives. Measured: started, no SessionStart.',
    );
  });
});
