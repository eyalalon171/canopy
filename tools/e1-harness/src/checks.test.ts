import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { AUTOCOMPACT_BUFFER_TOKENS } from '../../../src/main/agents/claude/statusline.ts';
import {
  CHECKS,
  COMPACT_BUFFER_TOKENS,
  lightAt,
  probeReplied,
  recordings,
  renderChecks,
  replayLight,
  SCENARIOS,
  scoreChecks,
  telemetryCommands,
  flagsOf, // sprint 7.4
  helpNames,
  jsonFields,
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

  it('resume-clear-before-prompt: a /clear that kept the resumed id', () => {
    const rec = recordingOf('resume', (f) => {
      const id = f.marks.find((m) => m.key === 'idA')?.value as string;
      for (const e of f.events)
        if (e.payload.hook_event_name === 'SessionStart' && e.payload.source === 'clear')
          (e.payload as { session_id: string }).session_id = id;
      return f;
    });
    expect(failed('resume-clear-before-prompt', rec)).toEqual([
      '`/clear` in a `--resume`d session before any prompt sends `SessionStart` with `source: clear` and a new id',
    ]);
  });

  it('resume-clear-before-prompt: a /clear that said it resumed', () => {
    const rec = recordingOf('resume', (f) => {
      for (const e of f.events)
        if (e.payload.hook_event_name === 'SessionStart' && e.payload.source === 'clear')
          (e.payload as { source: string }).source = 'resume';
      return f;
    });
    expect(failed('resume-clear-before-prompt', rec)).toEqual([
      '`/clear` in a `--resume`d session before any prompt sends `SessionStart` with `source: clear` and a new id',
      "the adapter's `conversationStart` reads both `--resume`s' `SessionStart` as `resumed` and the `/clear`'s as `new`",
    ]);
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

  it('statusline-windows: a window the reference doesn’t name is a WARN (T2-32)', () => {
    const rec = recordingOf('statusline', (f) => {
      for (const s of f.statuses) {
        const limits = (s.status as { rate_limits?: Record<string, unknown> }).rate_limits;
        if (limits !== undefined) limits['extra_usage'] = { used_percentage: 12 };
      }
      return f;
    });
    const result = resultOf('statusline-windows', rec);
    expect(result.verdict).toBe('WARN');
    expect(result.assertions[0]?.measured).toContain('new: extra_usage');
  });

  it('statusline-windows: no rate limits is a WARN, not a FAIL', () => {
    const rec = recordingOf('statusline', (f) => {
      for (const s of f.statuses) delete (s.status as { rate_limits?: unknown }).rate_limits;
      return f;
    });
    expect(resultOf('statusline-windows', rec).verdict).toBe('WARN');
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

  it('statusline-cost-switch: a resumed conversation whose last report /exit beat is a WARN, not a FAIL (T2-18)', () => {
    // The 2026-12-07 run: x exited 1 s after its Stop, before the report of the turn's full cost, so the last one
    // seen was from mid-turn (0.000123) and `/resume x` reported its total.
    const lost = recordingOf('switch', (f) => {
      const x = f.marks.find((m) => m.key === 'idX')?.value;
      const stopAt = f.events.find(
        (e) => e.payload.session_id === x && e.payload.hook_event_name === 'Stop',
      )?.at;
      const compactAt = mark(f, 'compactAt');
      return {
        ...f,
        statuses: f.statuses.filter(
          (s) => !(s.status['session_id'] === x && s.at > (stopAt ?? 0) && s.at < compactAt),
        ),
      };
    });
    const resumed = resultOf('statusline-cost-switch', lost).assertions[1];
    expect(resumed?.verdict).toBe('WARN');
    expect(resumed?.measured).toMatch(/last 0\.000123, on resume 0\.00396.*lost to `\/exit`/);
    // A resume that reports less than the last report seen is still a FAIL, lost report or not.
    const dropped = recordingOf('switch', (f) => {
      const x = f.marks.find((m) => m.key === 'idX')?.value;
      const resumeAt = mark(f, 'resumeAt');
      const stopAt = f.events.find(
        (e) => e.payload.session_id === x && e.payload.hook_event_name === 'Stop',
      )?.at;
      return {
        ...f,
        statuses: f.statuses
          .filter((s) => !(s.status['session_id'] === x && s.at > (stopAt ?? 0) && s.at < resumeAt))
          .map((s) =>
            s.status['session_id'] === x && s.at >= resumeAt
              ? { ...s, status: { ...s.status, cost: { total_cost_usd: 0 } } }
              : s,
          ),
      };
    });
    expect(failed('statusline-cost-switch', dropped)).toEqual([
      "`/resume <id>` reports that conversation's own total, as it last reported it",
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

  it("background-agent: the agent's hooks without agent_id, so they turn the light working (T1-9)", () => {
    const rec = recordingOf('background-agent', (f) => {
      for (const e of f.events) {
        const p = e.payload as { agent_id?: unknown; agent_type?: unknown };
        delete p.agent_id;
        delete p.agent_type;
      }
      return f;
    });
    expect(failed('background-agent', rec)).toEqual([
      "the agent's tool hooks after it carry `agent_id` and `agent_type`",
      "the agent's `PermissionRequest` carries `agent_id` and `agent_type`",
      "Canopy's light: *background* through the agent's tool hooks, *needs you* at its prompt, *background* 2 s after the approval, *finished* after the second `Stop`",
    ]);
  });

  it('background-agent: the registry going idle while the agent runs', () => {
    const rec = recordingOf('background-agent', (f) => {
      const stop1At = mark(f, 'stop1At');
      const pid = f.marks.find((m) => m.key === 'pid')?.value;
      const entry = f.registry.find((r) => r.entrySessionId !== undefined);
      if (typeof pid !== 'number' || entry === undefined) throw new Error('no pid');
      f.registry.push({ ...entry, at: stop1At + 300, status: 'idle' });
      f.registry.sort((a, b) => a.at - b.at);
      return f;
    });
    expect(failed('background-agent', rec)).toContain(
      'the registry never goes `idle` while the agent runs, before its prompt',
    );
  });

  it('esc-early: a Stop after all, and a registry still busy', () => {
    const rec = recordingOf('esc-early', (f) => {
      const escAt = mark(f, 'escAt');
      const prompt = f.events.find((e) => e.payload.hook_event_name === 'UserPromptSubmit');
      const entry = f.registry.find((r) => r.entrySessionId !== undefined);
      if (prompt === undefined || entry === undefined) throw new Error('no prompt');
      f.events.push({
        ...prompt,
        at: escAt + 800,
        payload: { ...prompt.payload, hook_event_name: 'Stop' },
      });
      f.registry.push({ ...entry, at: escAt + 50, status: 'busy' });
      f.registry.sort((a, b) => a.at - b.at);
      return f;
    });
    expect(failed('esc-early', rec)).toEqual([
      'Esc 20 ms after Enter: no `Stop`',
      'the registry reads `idle` 0.5 s after the Esc',
    ]);
  });

  it("esc-early: without the held idle, the light would stay working (the fixture is T1-6's case)", () => {
    const rec = recordingOf('esc-early');
    const id = rec.marks.get('id');
    const pid = rec.marks.get('pid');
    const escAt = rec.marks.get('escAt');
    if (typeof id !== 'string' || typeof pid !== 'number' || typeof escAt !== 'number')
      throw new Error('marks');
    const light = replayLight(rec.events, rec.registry, id, pid);
    // Working from the prompt's hook until the held idle ends it: no registry change came after the hook.
    expect(lightAt(light, escAt + 900)).toBe('working');
    expect(lightAt(light, escAt + 1500)).toBe('turn_ended');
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

  // T1-10: the fixture is a run where the first prompt's `PreToolUse` came 72 ms after its `PermissionRequest`.
  it('permission-order: a late PreToolUse for another call ends needs you', () => {
    const rec = recordingOf('dialogs', (f) => {
      const esc1At = mark(f, 'esc1At');
      const pre = f.events.find((e) => e.at < esc1At && e.payload.hook_event_name === 'PreToolUse');
      if (pre === undefined) throw new Error('no PreToolUse');
      (pre.payload as { tool_input?: unknown }).tool_input = { command: 'ls' };
      return f;
    });
    expect(failed('permission-order', rec)).toEqual([
      'each `PermissionRequest` names its `PreToolUse`’s tool call (`tool_name` and `tool_input`; it carries no `tool_use_id`)',
      "Canopy's light: *needs you* from each prompt until it's answered",
    ]);
  });

  it('permission-order: a WARN when every PreToolUse came first (the race not tested)', () => {
    const rec = recordingOf('dialogs', (f) => {
      const esc1At = mark(f, 'esc1At');
      const asked = f.events.find(
        (e) => e.at < esc1At && e.payload.hook_event_name === 'PermissionRequest',
      );
      const pre = f.events.find((e) => e.at < esc1At && e.payload.hook_event_name === 'PreToolUse');
      if (asked === undefined || pre === undefined) throw new Error('no prompt');
      (pre as { at: number }).at = asked.at - 40;
      return f;
    });
    const result = resultOf('permission-order', rec);
    expect(result.verdict).toBe('WARN');
    expect(result.assertions.map((a) => a.verdict)).toEqual(['PASS', 'WARN', 'PASS']);
  });

  // Sprint 2.11: the fixtures are the opening trials' runs, in this repo on its draft PR and with a 100k window.
  it('statusline-pr: a WARN, not a FAIL, when gh finds no PR', () => {
    const rec = recordingOf('pr', (f) => ({
      ...f,
      marks: f.marks.map((m) =>
        m.key === 'ghPr' ? { ...m, value: 'none: no pull requests found for branch "x"' } : m,
      ),
    }));
    const result = resultOf('statusline-pr', rec);
    expect(result.verdict).toBe('WARN');
    expect(result.assertions).toHaveLength(1);
  });

  it('statusline-pr: a PR other than gh’s, or one that comes only after the prompt', () => {
    const other = recordingOf('pr', (f) => {
      for (const s of f.statuses) {
        const pr = (s.status as { pr?: { number: number } }).pr;
        if (pr !== undefined) pr.number = 30;
      }
      return f;
    });
    expect(failed('statusline-pr', other)).toEqual([
      'before the first prompt, a report carries `pr.number` and `pr.url` as `gh pr view` gives them',
    ]);
    const late = recordingOf('pr', (f) => {
      const promptAt = mark(f, 'promptAt');
      for (const s of f.statuses) if (s.at < promptAt) delete (s.status as { pr?: unknown }).pr;
      return f;
    });
    expect(failed('statusline-pr', late)).toEqual([
      'before the first prompt, a report carries `pr.number` and `pr.url` as `gh pr view` gives them',
    ]);
  });

  it('autocompact-point: a compaction a turn early, or none', () => {
    const early = recordingOf('autocompact', (f) => {
      const pre = f.events.find((e) => e.payload.hook_event_name === 'PreCompact');
      if (pre === undefined) throw new Error('no PreCompact');
      (pre as { at: number }).at = mark(f, 'stop5At') + 1;
      return f;
    });
    expect(failed('autocompact-point', early)).toEqual([
      "it compacts on its own in the turn that reaches the tick, 33k below that window: the last % before `PreCompact` is under it, within one turn's growth",
    ]);
    const none = recordingOf('autocompact', (f) => ({
      ...f,
      events: f.events.filter((e) => e.payload.hook_event_name !== 'PreCompact'),
    }));
    expect(failed('autocompact-point', none)).toHaveLength(3);
  });

  it("autocompact-point: the buffer is Canopy's own", () => {
    expect(COMPACT_BUFFER_TOKENS).toBe(AUTOCOMPACT_BUFFER_TOKENS);
  });

  it('ready-after-trust: keys that moved the trust prompt, and an entry before the input box', () => {
    const rec = recordingOf('ready', (f) => ({
      ...f,
      marks: f.marks.map((m) =>
        m.key === 'freshAfterTyping'
          ? { ...m, value: 'trust prompt gone' }
          : m.key === 'typedAt'
            ? { ...m, value: mark(f, 'inputBoxAt') - 300 }
            : m.key === 'promptLine'
              ? { ...m, value: '❯' }
              : m,
      ),
      registry: f.registry.map((r) => (r.sessionId === 'fresh' ? { ...r, status: 'idle' } : r)),
    }));
    expect(failed('ready-after-trust', rec)).toEqual([
      'its registry entry stays missing while the prompt shows',
      'text typed into the prompt is dropped, leaving it shown',
      'in a trusted folder the entry appears once the input box is drawn, not before',
      'text typed on its first status lands in the input box',
    ]);
  });

  it('ready-after-trust: a fresh folder with no trust prompt is a WARN, not a FAIL', () => {
    const rec = recordingOf('ready', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === 'freshTrust' ? { ...m, value: 'no prompt' } : m)),
    }));
    expect(resultOf('ready-after-trust', rec).verdict).toBe('WARN');
  });

  it('trust-needs-you: reworded words, a hook and an entry while it shows, an exit that never came, words when trusted', () => {
    const rec = recordingOf('trust', (f) => {
      const launchAt = mark(f, 'freshLaunchAt');
      return {
        ...f,
        marks: f.marks.map((m) =>
          m.key === 'freshWordsAt' || m.key === 'freshExitAt'
            ? { ...m, value: -1 }
            : m.key === 'trustedWords'
              ? { ...m, value: 'yes' }
              : m,
        ),
        events: [
          ...f.events,
          {
            at: launchAt + 300,
            transport: 'command',
            payload: { hook_event_name: 'SessionStart', session_id: 'x', source: 'startup' },
            tag: 'trust',
          },
        ],
        registry: f.registry.map((r) => (r.sessionId === 'fresh' ? { ...r, status: 'idle' } : r)),
      };
    });
    expect(failed('trust-needs-you', rec)).toEqual([
      "the adapter's `showsTrustPrompt` finds its words in the output",
      'no hook comes while it shows, nor once No, exit ends it',
      'its registry entry stays missing while it shows',
      'No, exit ends the process, saying the folder isn’t trusted',
      'in a trusted folder the words don’t show before its SessionStart',
    ]);
  });

  it('trust-needs-you: a fresh repo with no trust prompt is a WARN, not a FAIL', () => {
    const rec = recordingOf('trust', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === 'freshTrust' ? { ...m, value: 'no prompt' } : m)),
    }));
    expect(resultOf('trust-needs-you', rec).verdict).toBe('WARN');
  });

  it('canopy-folder: an entry while the prompt shows, a later start that met it, no entry after (sprint 7.3)', () => {
    const rec = recordingOf('canopy', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === 'secondTrust' ? { ...m, value: 'prompt' } : m)),
      registry: f.registry
        .filter((r) => r.sessionId !== 'B' || r.status === 'missing')
        .map((r) => (r.sessionId === 'A' && r.status === 'missing' ? { ...r, status: 'idle' } : r)),
    }));
    expect(failed('canopy-folder', rec)).toEqual([
      "while the first start's folder-trust prompt shows, its registry entry stays missing, so the ready signal waits",
      'a later start in the same folder meets no folder-trust prompt',
      "a later start's registry entry appears, the adapter's ready signal",
    ]);
  });

  it('canopy-folder: a first start with no prompt, the folder trusted on an earlier run, passes', () => {
    const rec = recordingOf('canopy', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === 'firstTrust' ? { ...m, value: 'no prompt' } : m)),
    }));
    expect(resultOf('canopy-folder', rec).verdict).toBe('PASS');
  });

  it('canopy-resume: a resume under a new id that forgot the word (sprint 7.3)', () => {
    const rec = recordingOf('canopy', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === 'recalled' ? { ...m, value: 'I don’t know.' } : m)),
      events: f.events.map((e) =>
        e.payload.source === 'resume' ? { ...e, payload: { ...e.payload, source: 'startup' } } : e,
      ),
    }));
    expect(failed('canopy-resume', rec)).toEqual([
      '`--resume <id>` sends `SessionStart` with `source: resume` and that id',
      'the resumed conversation recalls a word said before the quit',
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
    // A hook every 0.8 s keeps the held idle below (T1-6) from ending the turn.
    const points = replayLight(
      [ev(100, 'UserPromptSubmit'), ev(900, 'PreToolUse'), ev(1700, 'PostToolUse')],
      [reg(10, 'busy'), reg(20, 'idle'), reg(200, 'idle'), reg(2000, 'busy')],
      's',
      1,
    );
    expect(points).toEqual([{ at: 100, state: 'working' }]);
  });

  it('ends a turn whose first read was idle once idle has held for a second after the last hook (T1-6)', () => {
    // Esc 50 ms after Enter (sprint 1.6 Log): busy → idle before the prompt's hook arrives.
    const points = replayLight(
      [ev(150, 'UserPromptSubmit'), ev(5000, 'SessionEnd', { reason: 'other' })],
      [reg(80, 'busy'), reg(140, 'idle')],
      's',
      1,
    );
    expect(points).toEqual([
      { at: 150, state: 'working' },
      { at: 1150, state: 'turn_ended' },
      { at: 5000, state: 'exited' },
    ]);
  });

  it("keeps a background agent's light through its own hooks, and after its prompt is answered (T1-9)", () => {
    const agent = { agent_id: 'a1', agent_type: 'general-purpose' };
    const points = replayLight(
      [
        ev(100, 'UserPromptSubmit'),
        ev(500, 'Stop', { background_tasks: [{ type: 'subagent', status: 'running' }] }),
        ev(800, 'PreToolUse', { tool_name: 'Bash', ...agent }),
        ev(3800, 'PostToolUse', { tool_name: 'Bash', ...agent }),
        ev(4000, 'PermissionRequest', { tool_name: 'Bash', ...agent }),
        ev(7200, 'PostToolUse', { tool_name: 'Bash', ...agent }),
      ],
      [reg(50, 'busy'), reg(3900, 'waiting'), reg(7000, 'busy')],
      's',
      1,
    );
    expect(points).toEqual([
      { at: 100, state: 'working' },
      { at: 500, state: 'background' },
      { at: 4000, state: 'needs_you' },
      { at: 7000, state: 'background' },
    ]);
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

// Sprint 5.3: the workflow plugin (fixture: the sprint's run on Claude Code 2.1.339, Haiku, 2026-12-08).
describe('the workflow plugin checks', () => {
  const setMark = (f: Fixture, key: string, value: number | string): Fixture => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });

  it('pass on the real run', () => {
    expect(resultOf('plugin-loads', recordingOf('plugin-loads')).verdict).toBe('PASS');
    expect(resultOf('plugin-survives', recordingOf('plugin-survives')).verdict).toBe('PASS');
  });

  it('plugin-loads: a dialog at launch, a lost skill or server, or the repo’s command not winning fails', () => {
    expect(
      failed(
        'plugin-loads',
        recordingOf('plugin-loads', (f) =>
          setMark(f, 'launchScreen', 'Do you want to use this plugin?'),
        ),
      ),
    ).toEqual(['the session starts with no prompt of the plugin’s own']);
    expect(
      failed(
        'plugin-loads',
        recordingOf('plugin-loads', (f) => setMark(f, 'skillsWith', 20)),
      ),
    ).toEqual(["the user's own skills still load: the plugins' skills are added to them"]);
    expect(
      failed(
        'plugin-loads',
        recordingOf('plugin-loads', (f) => setMark(f, 'serversWith', 29)),
      ),
    ).toEqual(["the user's MCP servers still load"]);
    expect(
      failed(
        'plugin-loads',
        recordingOf('plugin-loads', (f) => setMark(f, 'bareClash', '⏺ PLUGIN-PROBE 9.9')),
      ),
    ).toEqual(["a bare command the repo also has runs the repo's own"]);
  });

  it('plugin-loads: every skill the plugin ships is listed, eight in a run from before it recorded how many (sprint 5.9)', () => {
    const shipped = (f: Fixture, n: number): Fixture => ({
      ...f,
      marks: [...f.marks, { scenario: 'plugin-loads', key: 'canopyShipped', value: n }],
    });
    expect(
      failed(
        'plugin-loads',
        recordingOf('plugin-loads', (f) => shipped(f, 9)),
      ),
    ).toEqual(["Canopy's skills are all listed as `canopy:<name>`"]);
    expect(
      resultOf(
        'plugin-loads',
        recordingOf('plugin-loads', (f) => shipped(setMark(f, 'canopySkills', 9), 9)),
      ).verdict,
    ).toBe('PASS');
  });

  it('plugin-loads: a bare skill name that stops reaching the plugin is a WARN, since nothing relies on it', () => {
    const result = resultOf(
      'plugin-loads',
      recordingOf('plugin-loads', (f) => setMark(f, 'bareSolo', '∷ Unknown command: /solo')),
    );
    expect(result.verdict).toBe('WARN');
  });

  it('plugin-survives: a reply missing after /compact fails that step only', () => {
    expect(
      failed(
        'plugin-survives',
        recordingOf('plugin-survives', (f) => setMark(f, 'compact', '⏺ PLUGIN-PROBE 2')),
      ),
    ).toEqual(['a plugin command runs after `/compact`']);
  });

  it('plugin-survives: a reply that keeps the colon of "followed by:" passes, as on 2.1.340 after /compact', () => {
    for (const reply of ['⏺ PLUGIN-PROBE 3', '⏺ PLUGIN-PROBE: 3']) {
      expect(
        failed(
          'plugin-survives',
          recordingOf('plugin-survives', (f) => setMark(f, 'compact', reply)),
        ),
      ).toEqual([]);
    }
    expect(
      failed(
        'plugin-loads',
        recordingOf('plugin-loads', (f) => setMark(f, 'prefixedClash', '⏺ PLUGIN-PROBE: 9.7')),
      ),
    ).toEqual([]);
  });

  it('probeReplied: the word, an optional colon, then the arguments', () => {
    expect(probeReplied('⏺ PLUGIN-PROBE 3', 'PLUGIN-PROBE', '3')).toBe(true);
    expect(probeReplied('⏺ PLUGIN-PROBE: 3', 'PLUGIN-PROBE', '3')).toBe(true);
    expect(probeReplied('⏺ PLUGIN-PROBE 9.7', 'PLUGIN-PROBE', '9.7')).toBe(true);
    expect(probeReplied('⏺ PLUGIN-PROBE 947', 'PLUGIN-PROBE', '9.7')).toBe(false);
    expect(probeReplied('⏺ PLUGIN-PROBE:: 3', 'PLUGIN-PROBE', '3')).toBe(false);
    expect(probeReplied('⏺ REPO-PROBE 3', 'PLUGIN-PROBE', '3')).toBe(false);
  });
});

// Sprint 5.8: issues in Plans (fixture: the P10 run, `gh` 2.106.1 and `glab` 1.131.0, 2026-12-09; issues of public
// repos, assignees dropped).
describe('the issues check', () => {
  const setRun = (
    f: Fixture,
    key: string,
    change: (r: { status: number | null; stdout: string; stderr: string }) => object | 'missing',
  ): Fixture => ({
    ...f,
    marks: f.marks.map((m) => {
      if (m.key !== key || typeof m.value !== 'string') return m;
      const next = change(
        JSON.parse(m.value) as { status: number | null; stdout: string; stderr: string },
      );
      return { ...m, value: next === 'missing' ? 'missing' : JSON.stringify(next) };
    }),
  });

  it('passes on the real run', () => {
    expect(resultOf('issues-cli', recordingOf('issues')).verdict).toBe('PASS');
  });

  it('fails the step whose output Canopy no longer reads', () => {
    expect(
      failed(
        'issues-cli',
        recordingOf('issues', (f) =>
          setRun(f, 'ghLoggedOut', (r) => ({ ...r, status: 1, stderr: 'please sign in first' })),
        ),
      ),
    ).toEqual(['`gh` with no login reads as logged out']);
    expect(
      failed(
        'issues-cli',
        recordingOf('issues', (f) =>
          setRun(f, 'ghViewPull', (r) => ({
            ...r,
            stdout: r.stdout.replace('MERGED', 'OPEN').replace('/pull/', '/issues/'),
          })),
        ),
      ),
    ).toEqual(['`gh issue view` of a pull request’s number reads as a pull request']);
    expect(
      failed(
        'issues-cli',
        recordingOf('issues', (f) =>
          setRun(f, 'glabPageCap', (r) => ({
            ...r,
            stdout: JSON.stringify(Array.from({ length: 250 }, (_, i) => ({ iid: i }))),
          })),
        ),
      ),
    ).toEqual(['`glab issue list --per-page 250` still gives at most 100, as paging assumes']);
    expect(
      failed(
        'issues-cli',
        recordingOf('issues', (f) =>
          setRun(f, 'glabList', (r) => ({
            ...r,
            stdout: r.stdout.replaceAll('"web_url"', '"url"'),
          })),
        ),
      ),
    ).toEqual(['`glab issue list --output json` parses as issues, each with its fields']);
  });

  it('a CLI that isn’t installed, or a `gh` not logged in for the list, is a WARN', () => {
    expect(
      resultOf(
        'issues-cli',
        recordingOf('issues', (f) => setRun(f, 'glabList', () => 'missing')),
      ).verdict,
    ).toBe('WARN');
    const loggedOut = resultOf(
      'issues-cli',
      recordingOf('issues', (f) =>
        setRun(f, 'ghList', (r) => ({
          ...r,
          status: 4,
          stdout: '',
          stderr: 'To get started with GitHub CLI, please run:  gh auth login',
        })),
      ),
    );
    expect(loggedOut.verdict).toBe('WARN');
  });
});

// Sprint 2.12: the artifact's link and its watch, against the trial's run (2.1.340).
describe('artifact-watch', () => {
  type Task = { description?: string; command?: string };
  /** Every Stop's tasks, changed by `change`. */
  const tasks = (change: (task: Task) => void) => (f: Fixture) => {
    for (const e of f.events) {
      const list = (e.payload as unknown as { background_tasks?: Task[] }).background_tasks;
      if (list !== undefined) list.forEach(change);
    }
    return f;
  };

  it('fails when the watch is described otherwise, and the light falls back to background', () => {
    const rec = recordingOf(
      'artifact',
      tasks((t) => {
        if (t.description?.startsWith('live updates for artifact') === true) {
          t.description = 'artifact comments';
        }
      }),
    );
    expect(failed('artifact-watch', rec)).toEqual([
      'every later `Stop` lists the watch as a `monitor` with no `command` and its description',
      "Canopy's light: *finished* with only the watch, *background* with the monitor, *finished* once it ends",
    ]);
  });

  it('fails when the publish answers without a link', () => {
    const rec = recordingOf('artifact', (f) => {
      for (const e of f.events) {
        const p = e.payload as { tool_response?: unknown };
        if (p.tool_response !== undefined) p.tool_response = [{ type: 'text', text: '{}' }];
      }
      return f;
    });
    expect(failed('artifact-watch', rec)).toEqual([
      "the publish's `PostToolUse` carries an `https` link and the title, as the adapter reads them",
    ]);
  });

  it("is a WARN, not a FAIL, when the registry's idle never came before such a Stop", () => {
    const rec = recordingOf('artifact', (f) => {
      const stop4At = mark(f, 'stop4At');
      // The idle read just before the last Stop comes 30 ms after it instead.
      const registry = f.registry
        .map((r) =>
          r.status === 'idle' && r.at < stop4At && r.at > stop4At - 500
            ? { ...r, at: stop4At + 30 }
            : r,
        )
        .sort((a, b) => a.at - b.at);
      return { ...f, registry };
    });
    const result = resultOf('artifact-watch', rec);
    expect(result.verdict).toBe('WARN');
    expect(failed('artifact-watch', rec)).toEqual([]);
  });
});

// Sprint 5.4: the session API and a session's name (fixture: the sprint's run on Claude Code 2.1.340, Haiku,
// 2026-12-09).
describe('the session API checks', () => {
  const setMark = (f: Fixture, key: string, value: number | string): Fixture => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });

  it('pass on the real run', () => {
    expect(resultOf('session-api', recordingOf('session-api')).verdict).toBe('PASS');
    expect(resultOf('session-name', recordingOf('session-name')).verdict).toBe('PASS');
  });

  it('session-api: a prompt at launch or for the read, a bridge without the session, or no answer fails', () => {
    expect(
      failed(
        'session-api',
        recordingOf('session-api', (f) => setMark(f, 'launchScreen', 'New MCP server found')),
      ),
    ).toEqual(['the session starts with no prompt of the server’s own']);
    expect(
      failed(
        'session-api',
        recordingOf('session-api', (f) => setMark(f, 'hello', 'other (37 characters)')),
      ),
    ).toEqual([
      'the bridge starts with the session’s environment: its first line names the session and its secret',
    ]);
    const asked = recordingOf('session-api', (f) => {
      const call = f.events.find((e) => e.payload.hook_event_name === 'PreToolUse');
      if (call === undefined) throw new Error('fixture has no PreToolUse');
      return {
        ...f,
        events: [
          ...f.events,
          {
            ...call,
            at: call.at - 1,
            payload: { ...call.payload, hook_event_name: 'PermissionRequest' },
          },
        ],
      };
    });
    expect(failed('session-api', asked)).toEqual([
      'the allow rule in `--settings` lets it run with no permission prompt',
    ]);
    expect(
      failed(
        'session-api',
        recordingOf('session-api', (f) => setMark(f, 'reply', 'no line with the branch')),
      ),
    ).toEqual(['the answer reaches Claude: the reply names the branch']);
  });

  it('session-name: no name, an inbox that is not the peer address, or a broken envelope fails', () => {
    expect(
      failed(
        'session-name',
        recordingOf('session-name', (f) =>
          setMark(f, 'statusName', 'Session name:      swift-otter'),
        ),
      ),
    ).toEqual(['`/status` shows the name `-n` gave']);
    expect(
      failed(
        'session-name',
        recordingOf('session-name', (f) => setMark(f, 'inbox', '/tmp/cc-socks/1.sock')),
      ),
    ).toEqual(['the inbox is the session’s own peer address in `/status`']);
    expect(
      failed(
        'session-name',
        recordingOf('session-name', (f) => setMark(f, 'reportSession', 'not JSON (12 characters)')),
      ),
    ).toEqual(["`SessionStart`'s own forwarder sends valid JSON with Canopy's id for the session"]);
  });
});

// T2-26: which `env` a session runs with (fixture: the task's run on Claude Code 2.1.340, 2026-12-09; no prompt).
describe('the settings-env check', () => {
  const seen = (key: string, value: string) =>
    recordingOf('settings-env', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
    }));

  it('passes on the real run', () => {
    expect(resultOf('settings-env', recordingOf('settings-env')).verdict).toBe('PASS');
  });

  it('fails if the launch environment wins, the project file wins, or the files replace each other', () => {
    expect(failed('settings-env', seen('env.E1_ENV_PROJECT_OVER_LAUNCH', 'launch'))).toEqual([
      "a settings file's `env` beats the launch environment",
    ]);
    expect(failed('settings-env', seen('env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', '70'))).toEqual([
      "the folder's local settings beat its project settings, a number taken as its string",
    ]);
    expect(failed('settings-env', seen('env.E1_ENV_PROJECT_ONLY', 'unset'))).toEqual([
      'the files merge key by key: a key only one of them sets is kept',
    ]);
    expect(failed('settings-env', seen('dumped', 'no'))).toEqual([
      "the session's status line ran and wrote the environment it got",
    ]);
  });
});

// Sprint 5.6: messages posted to a session's inbox. The fixture is cut from the sprint's run on 2.1.340 (P10).
describe('inbox-post', () => {
  const setMark = (f: Fixture, key: string, value: number | string): Fixture => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });
  /** The fixture without the `UserPromptSubmit` that carried `word`. */
  const dropped = (f: Fixture, word: string): Fixture => ({
    ...f,
    events: f.events.filter((e) => !(e.payload.prompt ?? '').includes(word)),
  });
  /** The fixture with the `UserPromptSubmit` that carried `word` moved to `at`. */
  const movedTo = (f: Fixture, word: string, at: number): Fixture => ({
    ...f,
    events: f.events.map((e) => ((e.payload.prompt ?? '').includes(word) ? { ...e, at } : e)),
  });
  const markOf = (name: string): number => {
    const value = FIXTURE['inbox-post']?.marks.find((m) => m.key === name)?.value;
    if (typeof value !== 'number') throw new Error(`no mark ${name}`);
    return value;
  };

  it('passes on the real run', () => {
    expect(resultOf('inbox-post', recordingOf('inbox-post')).verdict).toBe('PASS');
  });

  it('a dropped post, a changed wrapper, or no preview fails, naming what changed', () => {
    expect(
      failed(
        'inbox-post',
        recordingOf('inbox-post', (f) => dropped(f, 'INBOX-IDLE')),
      ),
    ).toEqual([
      'posted to an idle session, it starts a turn within 5000 ms',
      "the turn's prompt is the message in Canopy's wrapper, unchanged",
    ]);
    expect(
      failed(
        'inbox-post',
        recordingOf('inbox-post', (f) => ({
          ...f,
          events: f.events.map((e) => ({
            ...e,
            payload:
              e.payload.prompt === undefined
                ? e.payload
                : { ...e.payload, prompt: e.payload.prompt.replace('from="canopy"', 'from="x"') },
          })),
        })),
      ),
    ).toEqual(["the turn's prompt is the message in Canopy's wrapper, unchanged"]);
    expect(
      failed(
        'inbox-post',
        recordingOf('inbox-post', (f) =>
          setMark(f, 'idlePreview', '❯ A probe from pnpm e1 checks'),
        ),
      ),
    ).toEqual(['the screen shows it as a message from the sender, not as typed']);
  });

  it('a busy post read after the turn, or a post handed over during the prompt, fails', () => {
    expect(
      failed(
        'inbox-post',
        recordingOf('inbox-post', (f) => movedTo(f, 'INBOX-BUSY', markOf('busyStopAt') + 1)),
      ),
    ).toEqual(['posted to a busy session, it is read before the turn ends']);
    expect(
      failed(
        'inbox-post',
        recordingOf('inbox-post', (f) => movedTo(f, 'INBOX-PROMPT', markOf('answeredAt') - 1)),
      ),
    ).toEqual(['posted while a permission prompt waits, it is held until the user answers']);
  });
});

// Sprint 5.14: a subagent's hand-back in auto mode, in a session a message started. The fixture is cut from the
// sprint's run on 2.1.341, Haiku (P1).
describe('subagent-handback', () => {
  const HANDBACK = '<agent-message from="';
  const verdicts = (f: (fx: Fixture) => Fixture) =>
    resultOf('subagent-handback', recordingOf('subagent-handback', f)).assertions.map(
      (a) => a.verdict,
    );

  it('passes on the real run', () => {
    expect(resultOf('subagent-handback', recordingOf('subagent-handback')).verdict).toBe('PASS');
  });

  it('warns, not fails, when the run met no hand-back', () => {
    expect(
      verdicts((f) => ({
        ...f,
        events: f.events.filter((e) => !(e.payload.prompt ?? '').startsWith(HANDBACK)),
      })),
    ).toEqual(['WARN', 'PASS']);
  });

  it('fails when a prompt the session submitted itself would label it', () => {
    // A form `isUserPrompt` doesn't know, as `<agent-message` was before this sprint.
    expect(
      failed(
        'subagent-handback',
        recordingOf('subagent-handback', (f) => ({
          ...f,
          events: f.events.map((e) => {
            const prompt = e.payload.prompt ?? '';
            return prompt.startsWith(HANDBACK)
              ? { ...e, payload: { ...e.payload, prompt: `<agent-report${prompt.slice(14)}` } }
              : e;
          }),
        })),
      ),
    ).toEqual([
      'every prompt the session submitted itself is one `isUserPrompt` skips, so none labels it',
    ]);
  });
});

describe('edit-paths', () => {
  it('passes on the run: each edit tool names its file’s absolute path at its PreToolUse', () => {
    expect(resultOf('edit-paths', recordingOf('edit-paths')).verdict).toBe('PASS');
  });

  it('fails when a tool names its file another way, or another tool edits', () => {
    expect(
      failed(
        'edit-paths',
        recordingOf('edit-paths', (f) => ({
          ...f,
          events: f.events.map((e) =>
            e.payload.tool_name === 'Edit'
              ? { ...e, payload: { ...e.payload, tool_input: { path: 'e1-edit.txt' } } }
              : e.payload.tool_name === 'NotebookEdit'
                ? { ...e, payload: { ...e.payload, tool_name: 'MultiEdit' } }
                : e,
          ),
        })),
      ),
    ).toEqual([
      "`Edit`'s `PreToolUse` names the absolute path of `e1-edit.txt`, before its `PostToolUse`",
      "`NotebookEdit`'s `PreToolUse` names the absolute path of `e1-edit.ipynb`, before its `PostToolUse`",
      'no other tool edited the files (no `MultiEdit`, no `Bash`)',
    ]);
  });
});

// Sprint 5.19: what a turn's record reads, scored on `edit-paths`' turn (its fixture: the run of 2026-12-11, Claude
// Code 2.1.345, with the turn's `prompt_id`, the same on every hook, and `Stop`'s reply).
describe('turn-fields', () => {
  it('passes on the run: one prompt_id on every hook of the turn, the reply on Stop, each tool ended', () => {
    expect(resultOf('turn-fields', recordingOf('edit-paths')).verdict).toBe('PASS');
  });

  it('fails when a hook has no prompt_id, Stop has no reply, or a tool has no PostToolUse', () => {
    expect(
      failed(
        'turn-fields',
        recordingOf('edit-paths', (f) => ({
          ...f,
          events: f.events
            .filter(
              (e) =>
                !(e.payload.hook_event_name === 'PostToolUse' && e.payload.tool_name === 'Read'),
            )
            .map((e) => {
              if (e.payload.tool_name !== 'Edit' && e.payload.hook_event_name !== 'Stop') return e;
              const payload: typeof e.payload & {
                prompt_id?: string;
                last_assistant_message?: string;
              } = { ...e.payload };
              delete payload.prompt_id;
              delete payload.last_assistant_message;
              return { ...e, payload };
            }),
        })),
      ),
    ).toEqual([
      'every hook from `UserPromptSubmit` to `Stop` carries one `prompt_id`',
      "`Stop`'s `last_assistant_message` is the reply (the word done)",
      "each tool's `PreToolUse` has its `PostToolUse` in the turn (the record's tool counts)",
    ]);
  });
});

// Sprint 5.21: the first command as `claude`'s own prompt argument (fixture: the sprint's run on Claude Code 2.1.346,
// Haiku, 2026-12-12).
describe('prompt-argument', () => {
  const set = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });

  it('passes on the run: three plugin commands behind `--add-dir <folder> --` and a prompt starting with `-`, each one turn, whole', () => {
    expect(resultOf('prompt-argument', recordingOf('prompt-argument')).verdict).toBe('PASS');
  });

  it('fails when the prompt starts no turn, as one read by `--add-dir` did in the opening trial', () => {
    const eaten = (f: Fixture) =>
      set(
        'skill-2.submitted',
        'no',
      )({
        ...f,
        marks: [
          ...f.marks,
          {
            scenario: 'prompt-argument',
            key: 'skill-2.line',
            value: 'was read as a value of --add-dir',
          },
        ],
      });
    expect(failed('prompt-argument', recordingOf('prompt-argument', eaten))).toEqual([
      'skill-2: the prompt argument starts a turn',
    ]);
  });

  it('fails when a prompt starts two turns, arrives cut, or its skill never runs', () => {
    expect(
      failed('prompt-argument', recordingOf('prompt-argument', set('plain.prompts', 2))),
    ).toEqual(['plain: exactly one turn starts']);
    expect(
      failed('prompt-argument', recordingOf('prompt-argument', set('skill-1.whole', 'differs'))),
    ).toEqual(['skill-1: the prompt arrives whole']);
    expect(
      failed(
        'prompt-argument',
        recordingOf(
          'prompt-argument',
          set('skill-3.reply', '∷ Unknown command: /canopy-probe:probe'),
        ),
      ),
    ).toEqual(["skill-3: the plugin's skill runs with its arguments"]);
  });
});

// T5-66: `gh`'s telemetry with Canopy's environment (fixture: T5-97's run on `gh` 2.106.1, 2026-12-19, signed out;
// each payload cut to the commands the check reads, and `gh`'s own output dropped).
describe('gh-telemetry-off', () => {
  const setMark = (f: Fixture, key: string, value: string): Fixture => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });
  const run = (stderr: string, status = 4) => JSON.stringify({ status, stdout: '', stderr });
  const PAYLOAD = `Telemetry payload:\n${JSON.stringify({ events: [{ dimensions: { command: 'gh issue list' } }] })}\n`;
  const LOG_ONLY =
    'with `GH_TELEMETRY=log` alone, `gh issue list` with Canopy’s arguments prints the event it would send, so `gh` still reads the variable';
  const CANOPY =
    'with Canopy’s environment (`cliEnv`) over `GH_TELEMETRY=log`, `gh issue list` with Canopy’s arguments prints no payload';

  it('passes on the real run', () => {
    expect(resultOf('gh-telemetry-off', recordingOf('gh-telemetry')).verdict).toBe('PASS');
  });

  it('fails when Canopy’s environment lets a payload through', () => {
    expect(
      failed(
        'gh-telemetry-off',
        recordingOf('gh-telemetry', (f) => setMark(f, 'canopyEnv', run(PAYLOAD))),
      ),
    ).toEqual([CANOPY]);
    // `log` still on: Canopy's value didn't replace the user's.
    expect(
      failed(
        'gh-telemetry-off',
        recordingOf('gh-telemetry', (f) =>
          setMark(f, 'canopyEnv', run('Telemetry payload: none\n')),
        ),
      ),
    ).toEqual([CANOPY]);
  });

  it('fails when `gh` no longer reads `GH_TELEMETRY`, and can’t tell for Canopy’s run then', () => {
    const result = resultOf(
      'gh-telemetry-off',
      recordingOf('gh-telemetry', (f) => setMark(f, 'logOnly', run('To get started…\n'))),
    );
    expect(result.assertions.filter((a) => a.verdict === 'FAIL').map((a) => a.what)).toEqual([
      LOG_ONLY,
    ]);
    expect(result.assertions.find((a) => a.what === CANOPY)?.verdict).toBe('WARN');
  });

  it('fails when a run reached for the network', () => {
    expect(
      failed(
        'gh-telemetry-off',
        recordingOf('gh-telemetry', (f) =>
          setMark(f, 'connections', JSON.stringify(['CONNECT api.github.com:443 HTTP/1.1'])),
        ),
      ),
    ).toEqual([
      'no run reached for the network (a local proxy that refuses everything saw no connection)',
    ]);
  });

  it('an event for `gh --version`, or no `gh`, is a WARN', () => {
    expect(
      resultOf(
        'gh-telemetry-off',
        recordingOf('gh-telemetry', (f) => setMark(f, 'versionLog', run(PAYLOAD, 0))),
      ).verdict,
    ).toBe('WARN');
    expect(
      resultOf(
        'gh-telemetry-off',
        recordingOf('gh-telemetry', (f) => setMark(f, 'logOnly', 'missing')),
      ).verdict,
    ).toBe('WARN');
  });

  it('reads the payload after gh’s own messages, `none`, and one that doesn’t parse', () => {
    expect(
      telemetryCommands(`To get started with GitHub CLI, please run:  gh auth login\n${PAYLOAD}`),
    ).toEqual(['gh issue list']);
    expect(telemetryCommands('Telemetry payload: none\n')).toEqual([]);
    expect(telemetryCommands('Telemetry payload:\n{ not json')).toEqual(['(unreadable payload)']);
    expect(telemetryCommands('gh version 2.106.1\n')).toBeUndefined();
  });

  // T5-97: the first-run check runs `gh --version` with `cliEnv`, which the live check runs it with too.
  it('fails when `gh --version` under `cliEnv` prints a payload', () => {
    expect(
      failed(
        'gh-telemetry-off',
        recordingOf('gh-telemetry', (f) => setMark(f, 'versionCanopy', run(PAYLOAD, 0))),
      ),
    ).toEqual([
      'with `cliEnv` over `GH_TELEMETRY=log`, as the first-run check runs it, `gh --version` prints no payload',
    ]);
  });
});

// T5-96: a session's tool list once the session API's tools change (fixture: the task's trial on Claude Code
// 2.1.346, Haiku, 2026-12-14; marks only).
describe('tools-changed (T5-96)', () => {
  /** The fixture with mark `key` set to `value`. */
  const withMark = (key: string, value: string) =>
    recordingOf('tools-changed', (f) => ({
      ...f,
      marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
    }));

  it('fails when a new ToolSearch after `list_changed` gives the new schema: list_changed would then be the fix', () => {
    expect(failed('tools-changed', withMark('reply2', 'bravo'))).toEqual([
      'after it, a new ToolSearch still gives the first schema (`alpha`), and records none',
    ]);
    expect(failed('tools-changed', withMark('recordedLive', 'alpha;bravo'))).toHaveLength(1);
  });

  it('fails when a resume gives the new schema, or when `list_changed` starts no new list', () => {
    expect(failed('tools-changed', withMark('reply3', 'charlie'))).toHaveLength(1);
    expect(failed('tools-changed', withMark('relisted', 'no'))).toEqual([
      'on `notifications/tools/list_changed` Claude Code lists the tools again',
    ]);
  });
});

// Sprint 7.5 (P4): the permission mode (fixture: the sprint's run on Claude Code 2.1.346, 2026-12-14; no prompt).
describe('permission-mode (sprint 7.5)', () => {
  const setMark = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });

  it('passes on the real run: each mode in its footer, the last flag winning, an unknown one refused', () => {
    expect(failed('permission-mode', recordingOf('permission-mode'))).toEqual([]);
  });

  it('fails when a mode starts in another, when the first of two flags wins, or when a key was added', () => {
    expect(
      failed(
        'permission-mode',
        recordingOf('permission-mode', setMark('footer:acceptEdits', '⏸ manual mode on')),
      ),
    ).toEqual(['`--permission-mode acceptEdits` starts in that mode']);
    expect(
      failed(
        'permission-mode',
        recordingOf('permission-mode', setMark('footer:twice', '⏵⏵ auto mode on')),
      ),
    ).toEqual(['`--permission-mode auto --permission-mode acceptEdits` starts in the last one']);
    expect(
      failed(
        'permission-mode',
        recordingOf('permission-mode', setMark('keysAdded', '["autoModeOptIn"]')),
      ),
    ).toEqual(['no launch added a key to `~/.claude.json`']);
    expect(
      failed('permission-mode', recordingOf('permission-mode', setMark('bogusExit', 0))),
    ).toEqual([
      'an unknown mode makes `claude` exit with an error, so Canopy passes only one it checked',
    ]);
  });
});

// Sprint 7.1 (P12): what Fly reads, cut from the run of 2026-12-14 on 2.1.346.
describe("the checks of Fly's signals fail, naming what differed", () => {
  const without = (f: Fixture, event: string) => ({
    ...f,
    events: f.events.filter((e) => e.payload.hook_event_name !== event),
  });

  it('fly-permission: a PermissionRequest with no suggestions', () => {
    const rec = recordingOf('fly-dialogs', (f) => ({
      ...f,
      events: f.events.map((e) => {
        const payload = { ...e.payload } as unknown as Record<string, unknown>;
        delete payload['permission_suggestions'];
        return { ...e, payload: payload as unknown as typeof e.payload };
      }),
    }));
    expect(failed('fly-permission', rec)).toEqual([
      'it carries `permission_suggestions`, an array, which the card words',
    ]);
  });

  it('fly-question: a question whose options lost their labels, and no PreToolUse', () => {
    const rec = recordingOf('fly-dialogs', (f) => ({
      ...without(f, 'PreToolUse'),
      events: without(f, 'PreToolUse').events.map((e) =>
        e.payload.tool_name === 'AskUserQuestion'
          ? { ...e, payload: { ...e.payload, tool_input: { questions: [{ text: 'Which?' }] } } }
          : e,
      ),
    }));
    expect(failed('fly-question', rec)).toEqual([
      'the adapter reads the `PermissionRequest` as a question with its header, options and descriptions',
      'its `PreToolUse` carries the same questions',
    ]);
  });

  it('fly-answers: answers that became a list (sprint 7.7, P12)', () => {
    const rec = recordingOf('fly-dialogs', (f) => ({
      ...f,
      events: f.events.map((e) =>
        e.payload.tool_name === 'AskUserQuestion' && e.payload.hook_event_name === 'PostToolUse'
          ? { ...e, payload: { ...e.payload, tool_response: { answers: ['Red'] } } }
          : e,
      ),
    }));
    expect(failed('fly-answers', rec)).toEqual([
      'its `PostToolUse` carries `tool_response.answers`, an object of strings keyed by question',
      'the adapter reads the asked question with the option picked',
    ]);
  });

  it('fly-tasks: no TaskCompleted, as without the variable', () => {
    const rec = recordingOf('fly-dialogs', (f) => without(f, 'TaskCompleted'));
    expect(failed('fly-tasks', rec)).toEqual([
      'with the variable set, a task made and then done reach the adapter, each with its subject',
    ]);
  });

  it('fly-message-turn: a posted turn whose wrapper names no sender', () => {
    const rec = recordingOf('inbox-post', (f) => ({
      ...f,
      events: f.events.map((e) =>
        (e.payload.prompt ?? '').includes('INBOX-IDLE')
          ? {
              ...e,
              payload: {
                ...e.payload,
                prompt: (e.payload.prompt ?? '').replace(/ from-name="[^"]*"/, ''),
              },
            }
          : e,
      ),
    }));
    expect(failed('fly-message-turn', rec)).toEqual([
      "the adapter reads the posted turn's prompt as a message from its sender",
    ]);
  });
});

// T7-6: a plan approval, cut from T7-29's run of 2026-12-19 on 2.1.353 (Haiku; *Manual*, then Shift+Tab to plan mode;
// the plan file in the session's folder).
describe('fly-plan (T7-6)', () => {
  const setMark = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });

  it('passes on the real run', () => {
    expect(failed('fly-plan', recordingOf('fly-plan'))).toEqual([]);
  });

  it("fails when the plan is saved to the user's own folder, as with no `plansDirectory`", () => {
    const rec = recordingOf('fly-plan', (f) =>
      setMark('folderPlans', 0)(setMark('planFile', 'elsewhere')(setMark('userPlansAdded', 1)(f))),
    );
    expect(failed('fly-plan', rec)).toEqual([
      "the plan file is saved in the session's folder, as its `--settings`' `plansDirectory` names",
      "nothing is saved to the user's `~/.claude/plans/` or as a new key of `~/.claude.json`",
    ]);
  });

  it('fails on a plan with no text, or a turn that ends still in plan mode', () => {
    const rec = recordingOf('fly-plan', (f) => ({
      ...f,
      events: f.events.map((e) =>
        e.payload.hook_event_name === 'PermissionRequest'
          ? { ...e, payload: { ...e.payload, tool_input: {} } }
          : e.payload.hook_event_name === 'Stop'
            ? { ...e, payload: { ...e.payload, permission_mode: 'plan' } }
            : e,
      ),
    }));
    expect(failed('fly-plan', rec)).toEqual([
      'the adapter reads the `PermissionRequest` as a plan card with its text',
      'approving on its first choice ends plan mode: the turn ends in another mode',
    ]);
  });

  it('fails on a session launched in plan mode, a path Canopy never takes (T7-29)', () => {
    const launched = JSON.stringify(['⏸ plan mode on (shift+tab to cycle)']);
    expect(failed('fly-plan', recordingOf('fly-plan', setMark('footers', launched)))).toEqual([
      'the session started in *Manual* and was put in plan mode with Shift+Tab, as the user does',
    ]);
  });
});

// Sprint 7.2 (P10): Fly's answers, the shipped way (fixture: T7-29's run on Claude Code 2.1.353, Haiku, 2026-12-19,
// session B in *Manual* put in plan mode with Shift+Tab, the plan's feedback said as the user's).
describe('fly-answer (sprint 7.2)', () => {
  const setMark = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });
  const failedOn = (name: string, change: (f: Fixture) => Fixture = (f) => f) =>
    failed(name, recordingOf('fly-answer', change));

  it('passes on the real run: each prompt sent once, each kind answered, a waiting hook cheap', () => {
    for (const name of [
      'fly-send',
      'fly-answer-permission',
      'fly-answer-question',
      'fly-answer-plan',
      'fly-hook-cost',
    ]) {
      expect(failedOn(name)).toEqual([]);
    }
  });

  it('fails when a prompt needed its typing confirmed and never was, or reached Claude changed', () => {
    const sends = JSON.stringify([
      { outcome: 'typed', exact: true },
      { outcome: 'sent', exact: false },
      { outcome: 'sent', exact: true },
      { outcome: 'sent', exact: true },
    ]);
    expect(failedOn('fly-send', setMark('sends', sends))).toHaveLength(1);
  });

  it('fails when the reply ran nothing, the secret was missing, or a settings file was written', () => {
    expect(failedOn('fly-answer-permission', setMark('secretSent', 'no'))).toHaveLength(1);
    expect(failedOn('fly-answer-permission', setMark('settingsChanged', 'yes'))).toEqual([
      "nothing was written to the folder's settings files or as a new key of `~/.claude.json`",
    ]);
  });

  it('fails when the answer reached Claude other than given', () => {
    const rec = (f: Fixture) => ({
      ...f,
      events: f.events.map((e) =>
        e.payload.hook_event_name === 'PostToolUse' && e.payload.tool_name === 'AskUserQuestion'
          ? {
              ...e,
              payload: { ...e.payload, tool_response: { answers: { 'Which colour?': 'Red' } } },
            }
          : e,
      ),
    });
    expect(failedOn('fly-answer-question', rec)).toHaveLength(1);
  });

  it('fails as the first run did, the bare feedback set aside, or a plan approved that stays in plan mode', () => {
    expect(failedOn('fly-answer-plan', setMark('replanHasFeedback', 'no'))).toEqual([
      'the feedback brought a new plan, which took it in',
    ]);
    const planMode = (f: Fixture) => ({
      ...f,
      events: f.events.map((e) =>
        e.payload.hook_event_name === 'Stop'
          ? { ...e, payload: { ...e.payload, permission_mode: 'plan' } }
          : e,
      ),
    });
    expect(failedOn('fly-answer-plan', planMode)).toHaveLength(1);
    // T7-29: session B launched in plan mode, as before, rather than put there from *Manual*.
    expect(
      failedOn('fly-answer-plan', setMark('footersB', JSON.stringify(['⏸ plan mode on']))),
    ).toEqual([
      'the session started in *Manual* and was put in plan mode with Shift+Tab, as the user does',
    ]);
  });

  it('fails when a waiting hook ended early, spun, or was left open', () => {
    expect(failedOn('fly-hook-cost', setMark('hookStillWaiting', 'no'))).toHaveLength(1);
    expect(failedOn('fly-hook-cost', setMark('hookCpuMs', 900))).toHaveLength(1);
    expect(failedOn('fly-hook-cost', setMark('heldLeftOpen', 1))).toHaveLength(1);
  });
});

// T5-116: the ask line (fixture: the task's run on Claude Code 2.1.348, 2026-12-16; four short Haiku turns).
describe('ask-line (T5-116)', () => {
  const setMark = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });
  const warned = (rec: ScenarioRecording) =>
    resultOf('ask-line', rec)
      .assertions.filter((a) => a.verdict === 'WARN')
      .map((a) => a.what);

  it('passes on the real run: text without the line, the tool with it, an open question in text', () => {
    const rec = recordingOf('ask-line');
    expect(failed('ask-line', rec)).toEqual([]);
    expect(warned(rec)).toEqual([]);
  });

  it('fails when the line leaves the question in text, or turns an open one into the tool', () => {
    expect(failed('ask-line', recordingOf('ask-line', setMark('asked:line', 'text')))).toEqual([
      'with the line, a question with a few answers comes as `AskUserQuestion`',
    ]);
    expect(failed('ask-line', recordingOf('ask-line', setMark('asked:open', 'tool')))).toEqual([
      'with the line, an open question stays in text',
    ]);
  });

  it("fails when a repo's own arguments lose the line or their own appended prompt, or a key was added", () => {
    expect(failed('ask-line', recordingOf('ask-line', setMark('asked:extra', 'text')))).toEqual([
      "beside a repo's own `--add-dir` and `--append-system-prompt`, the line still makes the question `AskUserQuestion`",
    ]);
    expect(
      failed('ask-line', recordingOf('ask-line', setMark('reply:extra', 'New branch.'))),
    ).toEqual(["and the repo's own appended prompt still holds: the reply ends with its word"]);
    expect(
      failed('ask-line', recordingOf('ask-line', setMark('keysAdded', '["someKey"]'))),
    ).toEqual(['no launch added a key to `~/.claude.json`']);
  });

  it('warns, not fails, when Claude asked with the tool without the line too', () => {
    const rec = recordingOf('ask-line', setMark('asked:none', 'tool'));
    expect(failed('ask-line', rec)).toEqual([]);
    expect(warned(rec)).toEqual(['without the line, the same question comes in text']);
  });
});

// Sprint 7.8: Claude's redraw after a resize (fixture: the sprint's run on Claude Code 2.1.348, 2026-12-16; one short
// Haiku turn).
describe('resize-redraw (sprint 7.8)', () => {
  const setMark = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });
  const warned = (rec: ScenarioRecording) =>
    resultOf('resize-redraw', rec)
      .assertions.filter((a) => a.verdict === 'WARN')
      .map((a) => a.what);

  it('passes on the real run, whose four lines lost in five round trips are what P1 measured', () => {
    const rec = recordingOf('resize-redraw');
    expect(failed('resize-redraw', rec)).toEqual([]);
    expect(warned(rec)).toEqual([]);
  });

  it('fails when the terminal loses more than two lines a round trip while it streams', () => {
    const lost = JSON.stringify([23, 24, 83, 84, 143, 144, 203, 204, 263, 264, 280]);
    expect(failed('resize-redraw', recordingOf('resize-redraw', setMark('lost', lost)))).toEqual([
      'while it streams, the terminal loses at most 2 lines a round trip',
    ]);
  });

  it('fails when a redraw at rest is slow or never comes, or the input box does not read after one', () => {
    const slow = JSON.stringify([...Array<number>(19).fill(4), 151]);
    expect(
      failed('resize-redraw', recordingOf('resize-redraw', setMark('restRedrawMs', slow))),
    ).toEqual(['at rest, Claude redraws within 150 ms of each of 20 resizes']);
    const none = JSON.stringify([...Array<number>(19).fill(4), null]);
    expect(
      failed('resize-redraw', recordingOf('resize-redraw', setMark('restRedrawMs', none))),
    ).toEqual(['at rest, Claude redraws within 150 ms of each of 20 resizes']);
    expect(
      failed('resize-redraw', recordingOf('resize-redraw', setMark('restReadable', 19))),
    ).toEqual(['and its input box reads after every one']);
  });

  it('fails when the transcript lost a line, the run failed, or a key was added', () => {
    expect(
      failed('resize-redraw', recordingOf('resize-redraw', setMark('replyCount', 298))),
    ).toEqual(['the transcript keeps every line of the reply']);
    expect(
      failed('resize-redraw', recordingOf('resize-redraw', setMark('keysAdded', '["someKey"]'))),
    ).toEqual(['the launch added no key to `~/.claude.json`']);
    const broken = (f: Fixture) => ({
      ...f,
      marks: [...f.marks, { scenario: 'resize-redraw', key: 'failed', value: 'timed out' }],
    });
    expect(failed('resize-redraw', recordingOf('resize-redraw', broken))).toEqual([
      'the scenario ran',
    ]);
  });

  it('warns when the resizes missed the stream', () => {
    const rec = recordingOf('resize-redraw', setMark('streamTrips', 2));
    expect(warned(rec)).toEqual(['the resizes came while the reply streamed']);
  });
});

// T7-26: a plan approved from Fly in a session started in *Manual* (fixture: the task's run on Claude Code 2.1.348,
// Haiku, 2026-12-16, with plain *Approve* naming `default`; four short turns).
describe('fly-approve (T7-26)', () => {
  const setMark = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });
  const failedOn = (name: string, change: (f: Fixture) => Fixture = (f) => f) =>
    failed(name, recordingOf('fly-approve', change));
  const markOf = (f: Fixture, key: string) => f.marks.find((m) => m.key === key)?.value;

  it('passes on the real run: plain Approve asks before each write, accept edits never', () => {
    expect(failedOn('fly-approve-plain')).toEqual([]);
    expect(failedOn('fly-approve-edits')).toEqual([]);
  });

  it('fails as the walk did: a plain Approve returned to `acceptEdits` and wrote with no request', () => {
    // The task's first run, before the fix: the reply named no mode, and Claude Code went back to the mode before plan.
    const unasked = (f: Fixture): Fixture => {
      const id = markOf(f, 'approve:id');
      const approvedAt = mark(f, 'approve:approvedAt');
      const after = (e: ReceivedEvent) => e.payload.session_id === id && e.at > approvedAt;
      const events = f.events
        .filter((e) => !(after(e) && e.payload.hook_event_name === 'PermissionRequest'))
        .map((e) =>
          after(e) && 'permission_mode' in e.payload
            ? { ...e, payload: { ...e.payload, permission_mode: 'acceptEdits' } }
            : e,
        );
      return setMark('approve:asked2', '[]')(setMark('approve:asked1', '[]')({ ...f, events }));
    };
    expect(failedOn('fly-approve-plain', unasked)).toEqual([
      "the approval ends plan mode in `default`, through the turn's `Stop`",
      "the plan's write asked, and so did the next one, each then allowed",
    ]);
  });

  it("fails when accept edits still asked, or something of the user's was written", () => {
    expect(failedOn('fly-approve-edits', setMark('edits:asked2', '["Write"]'))).toEqual([
      "the plan's write and the next one ran with no request",
    ]);
    expect(failedOn('fly-approve-edits', setMark('keysAdded', '["someKey"]'))).toHaveLength(1);
    expect(failedOn('fly-approve-edits', setMark('settingsChanged', 'yes'))).toHaveLength(1);
  });

  it('warns when plan mode was reached without passing accept edits, the case the check is for', () => {
    const direct = setMark(
      'approve:footers',
      JSON.stringify(['⏸ manual mode on', '⏸ plan mode on']),
    );
    const result = resultOf('fly-approve-plain', recordingOf('fly-approve', direct));
    expect(result.assertions.filter((a) => a.verdict === 'WARN').map((a) => a.what)).toEqual([
      'plan mode was reached through *accept edits*, the mode an `allow` with no mode returns to',
    ]);
  });
});

describe('running-tool (T7-21)', () => {
  const failedOn = (change: (f: Fixture) => Fixture = (f) => f) =>
    failed('running-tool', recordingOf('running-tool', change));
  const events = (f: Fixture, keep: (e: ReceivedEvent) => boolean) => ({
    ...f,
    events: f.events.filter(keep),
  });
  const id = (e: ReceivedEvent) => (e.payload as { tool_use_id?: string }).tool_use_id;

  it('passes on the real run: ids pair, a command and a path show, two at once, a subagent marked', () => {
    expect(failedOn()).toEqual([]);
    const result = resultOf('running-tool', recordingOf('running-tool'));
    expect(result.assertions.every((a) => a.verdict === 'PASS')).toBe(true);
  });

  it('fails when a hook lost its tool_use_id, or a call of its own outlived its turn', () => {
    const noId = (f: Fixture): Fixture => ({
      ...f,
      events: f.events.map((e) =>
        e.payload.hook_event_name === 'PostToolUse' && e.payload.tool_name === 'Read'
          ? { ...e, payload: { ...e.payload, tool_use_id: undefined } }
          : e,
      ),
    });
    // With no id its PostToolUse ends nothing, so the Read is left running at its Stop too.
    expect(failedOn(noId)).toEqual([
      'every `PreToolUse` and `PostToolUse` carries its `tool_use_id`, and each `PostToolUse` pairs with a `PreToolUse` by it',
      "each of the session's own calls' `PostToolUse` came before its turn's `Stop`: nothing of its own was left running",
    ]);
    // The first turn's Bash with no PostToolUse: left running at its Stop.
    const bash = (f: Fixture) =>
      f.events.find(
        (e) => e.payload.hook_event_name === 'PreToolUse' && e.payload.tool_name === 'Bash',
      );
    const unended = (f: Fixture) => {
      const pre = bash(f);
      return events(
        f,
        (e) =>
          !(e.payload.hook_event_name === 'PostToolUse' && pre !== undefined && id(e) === id(pre)),
      );
    };
    expect(failedOn(unended)).toEqual([
      "each of the session's own calls' `PostToolUse` came before its turn's `Stop`: nothing of its own was left running",
    ]);
  });

  it('warns when the two calls ran one after the other, the case the check is for', () => {
    // The second turn's first Bash ends before its second starts.
    const serial = (f: Fixture): Fixture => {
      const start = mark(f, 'turn2At');
      const [a, b] = f.events.filter(
        (e) => e.at > start && e.payload.hook_event_name === 'PreToolUse',
      );
      const endA = f.events.find(
        (e) => e.payload.hook_event_name === 'PostToolUse' && a !== undefined && id(e) === id(a),
      );
      return {
        ...f,
        events: f.events.map((e) => (e === endA && b !== undefined ? { ...e, at: b.at - 1 } : e)),
      };
    };
    const result = resultOf('running-tool', recordingOf('running-tool', serial));
    expect(result.assertions.filter((a) => a.verdict !== 'PASS').map((a) => a.what)).toEqual([
      'two Bash calls made at once show together',
    ]);
    expect(result.verdict).toBe('WARN');
  });
});

// Sprint 7.4 (P7): the flags and fields a full-auto lead's `merge` passes (fixture: the sprint's run on gh 2.106.1 and
// glab 1.131.0, 2026-12-17, signed out; each help cut to the flag lines the check reads, each field list to its fields).
describe('gh-merge-flags', () => {
  const setMark = (f: Fixture, key: string, value: string): Fixture => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });
  const help = (stdout: string) => JSON.stringify({ status: 0, stdout, stderr: '' });

  it('passes on the real run', () => {
    expect(resultOf('gh-merge-flags', recordingOf('gh-merge')).verdict).toBe('PASS');
  });

  it('fails on a flag gone from a help, or named only in an example, a field gone, or a connection', () => {
    const gone = recordingOf('gh-merge', (f) =>
      setMark(
        f,
        'ghHelp pr merge',
        help('  -m, --merge   Merge the commits\n  $ gh pr merge 1 --match-head-commit abc\n'),
      ),
    );
    expect(failed('gh-merge-flags', gone)).toEqual([
      '`gh pr merge --help` names every flag `merge` passes (-R --merge --match-head-commit)',
    ]);
    const field = recordingOf('gh-merge', (f) =>
      setMark(
        f,
        'ghListFields',
        JSON.stringify({ status: 1, stdout: '', stderr: 'Specify fields:\n  number\n  state\n' }),
      ),
    );
    expect(
      resultOf('gh-merge-flags', field).assertions.find((a) => a.verdict === 'FAIL'),
    ).toMatchObject({
      measured: 'absent: headRefOid, isDraft, mergeable',
    });
    const called = recordingOf('gh-merge', (f) =>
      setMark(f, 'connections', JSON.stringify(['CONNECT api.github.com:443 HTTP/1.1'])),
    );
    expect(failed('gh-merge-flags', called)).toEqual(['reading them makes no connection']);
  });

  it('warns when a CLI isn’t installed', () => {
    const rec = recordingOf('gh-merge', (f) => setMark(f, 'glabHelp mr merge', 'missing'));
    expect(resultOf('gh-merge-flags', rec).verdict).toBe('WARN');
  });

  it('reads flags from the flag column of gh’s and glab’s helps, and the fields after the first line', () => {
    expect(flagsOf(['pr', 'merge', '7', '-R', 'u', '--merge', '--auto-merge=false'])).toEqual([
      '-R',
      '--merge',
      '--auto-merge',
    ]);
    expect(helpNames('  -m, --merge[=true|false]   Merge', '--merge')).toBe(true);
    expect(helpNames('    -y --yes                Skip', '--yes')).toBe(true);
    expect(helpNames('    -y --yes                Skip', '-y')).toBe(true);
    expect(helpNames('      --match-head-commit SHA   Commit', '--merge')).toBe(false);
    expect(helpNames('  $ gh pr list --head "typo"', '--head')).toBe(false);
    expect(jsonFields('Specify one or more fields for `--json`:\n  number\n  state\n')).toEqual([
      'number',
      'state',
    ]);
  });
});

// Sprint 7.4 (P1 (b), P5): the lead's `propose` on Canopy's notice, cut from the run of 2026-12-17.
describe('lead-propose', () => {
  const calls =
    (value: unknown[]) =>
    (f: Fixture): Fixture => ({
      ...f,
      marks: f.marks.map((m) =>
        m.key === 'proposeCalls' ? { ...m, value: JSON.stringify(value) } : m,
      ),
    });
  const SHAPE =
    "it calls `propose` once, with the notice's request and one of its choices and a one-line reason (or `pass`)";

  it('passes on the real run: ToolSearch, then one `propose` with no prompt', () => {
    expect(resultOf('lead-propose', recordingOf('lead-propose')).verdict).toBe('PASS');
  });

  it('fails with no call, two calls, another request, a choice the card lacks, or a reason of two lines', () => {
    expect(failed('lead-propose', recordingOf('lead-propose', calls([])))).toEqual([SHAPE]);
    const allow = { request: 'r1', choice: { kind: 'allow' }, reason: 'one test file' };
    for (const bad of [
      [allow, allow],
      [{ ...allow, request: 'r2' }],
      [{ ...allow, choice: { kind: 'typed' } }],
      [{ ...allow, reason: 'one\ntwo' }],
      [{ ...allow, reason: 'x'.repeat(201) }],
    ]) {
      expect(failed('lead-propose', recordingOf('lead-propose', calls(bad)))).toEqual([SHAPE]);
    }
    expect(
      resultOf('lead-propose', recordingOf('lead-propose', calls([{ request: 'r1', pass: true }])))
        .verdict,
    ).toBe('PASS');
  });

  it('fails when Claude Code asks for `propose`, and warns with no cost', () => {
    const asked = recordingOf('lead-propose', (f) => ({
      ...f,
      events: f.events.map((e) =>
        e.payload['tool_name'] === 'mcp__canopy__propose' &&
        e.payload['hook_event_name'] === 'PreToolUse'
          ? { ...e, payload: { ...e.payload, hook_event_name: 'PermissionRequest' } }
          : e,
      ),
    }));
    expect(failed('lead-propose', asked)).toEqual([
      'Claude Code neither asks nor stops it: `propose` is on the allow list, and the classifier never sees it',
    ]);
    const noCost = recordingOf('lead-propose', (f) => ({ ...f, statuses: [] }));
    expect(resultOf('lead-propose', noCost).verdict).toBe('WARN');
  });
});

// T5-140: a session in a linked worktree, its local settings and its *don't ask again* (fixture: the task's run on
// Claude Code 2.1.352, Haiku, 2026-12-18; marks only).
describe('worktree-rules (T5-140)', () => {
  const setMark =
    (key: string, value: string) =>
    (f: Fixture): Fixture => ({
      ...f,
      marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
    });
  const SAVED =
    "a Bash prompt offers *don't ask again*, and its rule is saved in the repo folder's file, the worktree's unchanged";

  it('passes on the real run: both files listed, the rule in the repo folder’s', () => {
    expect(resultOf('worktree-rules', recordingOf('worktree-rules')).verdict).toBe('PASS');
  });

  it('fails when the rule goes to the worktree’s copy, or the repo folder’s file isn’t read', () => {
    expect(
      failed('worktree-rules', recordingOf('worktree-rules', setMark('ruleIn', 'worktree'))),
    ).toEqual([SAVED]);
    expect(
      failed('worktree-rules', recordingOf('worktree-rules', setMark('copyChanged', 'yes'))),
    ).toEqual([SAVED]);
    expect(
      failed('worktree-rules', recordingOf('worktree-rules', setMark('listsRepo', 'no'))),
    ).toEqual([
      "`/permissions` in the worktree lists the repo folder's local rule and the worktree's own",
    ]);
  });
});

// T5-143 (T5-67): a first command typed in pieces after a failed or skipped setup (fixture: the task's run on Claude
// Code 2.1.352, 2026-12-18; never submitted, no tokens).
describe('prompt-typed (T5-143)', () => {
  const setMark = (key: string, value: string | number) => (f: Fixture) => ({
    ...f,
    marks: f.marks.map((m) => (m.key === key ? { ...m, value } : m)),
  });

  it('passes on the real run: typed whole as text, unsent, and one write still pasted', () => {
    const result = resultOf('prompt-typed', recordingOf('prompt-typed'));
    expect(result.verdict).toBe('PASS');
    expect(result.assertions.every((a) => a.verdict === 'PASS')).toBe(true);
  });

  it('fails when the typed prompt is taken as a paste, shows only in part, or is submitted', () => {
    expect(
      failed('prompt-typed', recordingOf('prompt-typed', setMark('typed.pasted', 'yes'))),
    ).toEqual(['typed: the 8 KiB prompt typed in pieces is not taken as a paste']);
    expect(
      failed(
        'prompt-typed',
        recordingOf('prompt-typed', setMark('typed.shown', 'no head; tail shown')),
      ),
    ).toEqual(['typed: the whole prompt shows in the input box, head to tail']);
    expect(
      failed('prompt-typed', recordingOf('prompt-typed', setMark('atOnce.prompts', 1))),
    ).toEqual(['typed and at once: nothing submits the prompt (no Enter, no tokens)']);
  });

  it('warns when one write is no longer a paste, as the pieces then show nothing', () => {
    const result = resultOf(
      'prompt-typed',
      recordingOf('prompt-typed', setMark('atOnce.pasted', 'no')),
    );
    expect(result.assertions.filter((a) => a.verdict !== 'PASS').map((a) => a.verdict)).toEqual([
      'WARN',
    ]);
  });
});

// T7-66: a prompt typed while a turn runs (fixture: the task's run on Claude Code 2.1.353, 2026-12-19, its second; the
// first typed during the reply too late, after its `Stop`).
describe('queued-prompt (T7-66)', () => {
  const isStop = (e: ReceivedEvent) => e.payload.hook_event_name === 'Stop';
  const graded = (rec: ScenarioRecording) =>
    resultOf('queued-prompt', rec).assertions.map((a) => a.verdict);
  /** The reply part's two `Stop`s, in order. */
  const replyStops = (f: Fixture) =>
    f.events.filter((e) => isStop(e) && e.at > mark(f, 'reply.typedAt'));

  it("passes on the real run: joined during a tool call, its own turn's Stop after a reply", () => {
    expect(graded(recordingOf('queued-prompt'))).toEqual(['PASS', 'PASS', 'PASS', 'PASS']);
  });

  it("fails when the queued prompt's Stop has the turn's prompt_id, or a submit of its own comes before it", () => {
    const sameId = recordingOf('queued-prompt', (f) => {
      const [first, second] = replyStops(f);
      if (first === undefined || second === undefined) throw new Error('no Stops');
      (second.payload as { prompt_id?: unknown }).prompt_id = (
        first.payload as { prompt_id?: unknown }
      ).prompt_id;
      return f;
    });
    expect(graded(sameId)).toEqual(['PASS', 'PASS', 'PASS', 'FAIL']);
    const ownSubmit = recordingOf('queued-prompt', (f) => {
      const [first] = replyStops(f);
      if (first === undefined) throw new Error('no Stop');
      f.events.push({
        ...first,
        at: first.at + 1,
        payload: { hook_event_name: 'UserPromptSubmit', session_id: 'queued-1', prompt: 'x' },
      });
      return f;
    });
    expect(graded(ownSubmit)).toEqual(['PASS', 'PASS', 'PASS', 'FAIL']);
  });

  it("fails when the tool call's turn ends twice, and warns when a prompt was typed too late to queue", () => {
    const twice = recordingOf('queued-prompt', (f) => {
      const stop = f.events.find(isStop);
      if (stop === undefined) throw new Error('no Stop');
      f.events.push({ ...stop, at: stop.at + 1 });
      return f;
    });
    expect(graded(twice)).toEqual(['PASS', 'FAIL', 'PASS', 'PASS']);
    // The first run's reply part: its submit after the turn's `Stop`.
    const late = recordingOf('queued-prompt', (f) => {
      const [first] = replyStops(f);
      const queued = (e: ReceivedEvent) => e.payload.prompt === 'After that, answer only: three.';
      if (first === undefined || !f.events.some(queued)) throw new Error('no reply part');
      return { ...f, events: f.events.map((e) => (queued(e) ? { ...e, at: first.at + 1 } : e)) };
    });
    expect(graded(late)).toEqual(['PASS', 'PASS', 'WARN', 'WARN']);
  });
});
