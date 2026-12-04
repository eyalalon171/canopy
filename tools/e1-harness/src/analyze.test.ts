import { describe, expect, it } from 'vitest';

import {
  combinedTimeline,
  evaluate,
  exitHookCoverage,
  score,
  stateTimeline,
  summarize,
  type Truth,
} from './analyze.ts';
import type { ReceivedEvent } from './listener.ts';

const ev = (
  at: number,
  hook_event_name: string,
  extra: Record<string, string> = {},
  transport: ReceivedEvent['transport'] = 'command',
): ReceivedEvent => ({ at, transport, payload: { hook_event_name, session_id: 's', ...extra } });

const truth = (over: Partial<Truth>): Truth => ({
  label: 's1',
  sessionId: 's',
  round: 1,
  kind: 'working',
  expect: 'working',
  actionAt: 0,
  truthAt: 0,
  windowEnd: 10_000,
  ...over,
});

describe('stateTimeline', () => {
  it('keeps only state changes, for one session and transport', () => {
    const events = [
      ev(10, 'UserPromptSubmit'),
      ev(20, 'PreToolUse', { tool_name: 'Read' }),
      ev(30, 'PermissionRequest', { tool_name: 'Bash' }),
      ev(40, 'Stop'),
      ev(15, 'UserPromptSubmit', {}, 'http'),
    ];
    expect(stateTimeline(events, 's', 'command')).toEqual([
      { at: 10, state: 'working' },
      { at: 30, state: 'needs_you' },
      { at: 40, state: 'turn_ended' },
    ]);
  });
});

describe('score', () => {
  const timeline = [
    { at: 100, state: 'working' as const },
    { at: 900, state: 'needs_you' as const },
    { at: 3000, state: 'working' as const },
  ];

  it('measures from the screen, and allows a hook that beats it', () => {
    const s = score(
      truth({ kind: 'needs_you_permission', expect: 'needs_you', actionAt: 50, truthAt: 1000 }),
      timeline,
      'command',
    );
    expect(s.latencyMs).toBe(-100);
    expect(s.via).toBe('hook');
  });

  it('handles "leave a state" expectations', () => {
    const s = score(
      truth({ kind: 'clear_permission', expect: '!needs_you', actionAt: 2000, truthAt: 2500 }),
      timeline,
      'command',
    );
    expect(s.signalAt).toBe(3000);
  });

  it('misses a signal outside the window', () => {
    const s = score(
      truth({ expect: 'turn_ended', actionAt: 0, truthAt: 0, windowEnd: 5000 }),
      timeline,
      'command',
    );
    expect(s.signalAt).toBeUndefined();
  });

  it('counts the PTY exit for exits when no hook came', () => {
    const s = score(
      truth({ kind: 'exit', expect: 'exited', actionAt: 4000, truthAt: 4200, ptyExitAt: 4200 }),
      timeline,
      'command',
    );
    expect(s.via).toBe('pty');
    expect(s.latencyMs).toBe(0);
  });
});

describe('summarize', () => {
  it('reports the share within the limit, misses, median and worst', () => {
    const base = score(truth({}), [], 'command');
    const withLatency = (latencyMs: number | undefined) => ({ ...base, latencyMs });
    const summary = summarize(
      [withLatency(100), withLatency(3000), withLatency(500), withLatency(undefined)],
      2000,
    );
    expect(summary).toEqual({
      n: 4,
      within: 2,
      missed: 1,
      rate: 0.5,
      medianMs: 500,
      worstMs: 3000,
    });
  });
});

describe('evaluate', () => {
  it('passes C1 when every permission prompt is signalled within 2 s, per transport', () => {
    const events = [
      ev(10, 'UserPromptSubmit'),
      ev(1200, 'PermissionRequest', { tool_name: 'Bash' }),
    ];
    const truths = [
      truth({ kind: 'needs_you_permission', expect: 'needs_you', actionAt: 0, truthAt: 1000 }),
    ];
    const results = evaluate(events, truths, ['command', 'http']);
    const c1 = (t: string) =>
      results.find((r) => r.criterion.id === 'C1' && r.transport === t)?.pass;
    expect(c1('command')).toBe(true);
    expect(c1('http')).toBe(false);
  });
});

describe('exitHookCoverage', () => {
  it('counts exits that a SessionEnd hook signalled, by method', () => {
    const events = [ev(500, 'SessionEnd', { reason: 'prompt_input_exit' })];
    const truths = [
      truth({ kind: 'exit', expect: 'exited', actionAt: 400, truthAt: 600, detail: 'slash-exit' }),
      truth({
        sessionId: 'other',
        kind: 'exit',
        expect: 'exited',
        actionAt: 400,
        truthAt: 600,
        detail: 'kill',
      }),
    ];
    expect(exitHookCoverage(events, truths, 'command')).toEqual({
      'slash-exit': { n: 1, hooked: 1 },
      kill: { n: 1, hooked: 0 },
    });
  });
});

describe('combinedTimeline', () => {
  it('lets the registry end a turn the hooks still show as working (an interrupt)', () => {
    const hooks = [{ at: 10, state: 'working' as const }];
    const registry = [
      { at: 20, state: 'working' as const },
      { at: 900, state: 'turn_ended' as const },
    ];
    expect(combinedTimeline(hooks, registry)).toEqual([
      { at: 10, state: 'working' },
      { at: 900, state: 'turn_ended' },
    ]);
  });

  it('ignores the registry otherwise: hooks stay in charge', () => {
    const hooks = [
      { at: 10, state: 'working' as const },
      { at: 50, state: 'needs_you' as const },
    ];
    const registry = [
      { at: 60, state: 'working' as const },
      { at: 70, state: 'needs_you' as const },
    ];
    expect(combinedTimeline(hooks, registry)).toEqual(hooks);
  });

  it('lets the registry end a prompt dismissed with Esc (sprint 1.2)', () => {
    const hooks = [
      { at: 10, state: 'working' as const },
      { at: 50, state: 'needs_you' as const },
    ];
    expect(combinedTimeline(hooks, [{ at: 60, state: 'turn_ended' as const }])).toEqual([
      ...hooks,
      { at: 60, state: 'turn_ended' },
    ]);
  });
});
