import { describe, expect, it } from 'vitest';

import {
  asHookPayload,
  combinedState,
  hookState,
  isUserPrompt,
  nextState,
  registryState,
  type AgentState,
  type HookPayload,
  type Signal,
} from './state';

const event = (hook_event_name: string, extra: Partial<HookPayload> = {}): HookPayload => ({
  hook_event_name,
  session_id: 's1',
  ...extra,
});

const hook = (name: string, extra: Partial<HookPayload> = {}): Signal => ({
  source: 'hook',
  payload: event(name, extra),
});
const registry = (status: string, previous?: string): Signal =>
  previous === undefined
    ? { source: 'registry', status }
    : { source: 'registry', status, previous };

/** Runs signals from `start` and returns every state along the way. */
function run(start: AgentState, signals: readonly Signal[]): AgentState[] {
  const states: AgentState[] = [];
  let state = start;
  for (const signal of signals) {
    state = nextState(state, signal);
    states.push(state);
  }
  return states;
}

describe('hookState', () => {
  it('follows a plain turn: prompt → working → turn ended', () => {
    let state: AgentState = 'idle';
    state = hookState(state, event('UserPromptSubmit'));
    expect(state).toBe('working');
    state = hookState(state, event('PreToolUse', { tool_name: 'Read' }));
    expect(state).toBe('working');
    state = hookState(state, event('Stop'));
    expect(state).toBe('turn_ended');
  });

  it('needs you on a permission request, working again once the tool ran', () => {
    let state = hookState('working', event('PermissionRequest', { tool_name: 'Bash' }));
    expect(state).toBe('needs_you');
    state = hookState(state, event('PostToolUse', { tool_name: 'Bash' }));
    expect(state).toBe('working');
  });

  it('needs you when Claude asks a question, working again once answered', () => {
    let state = hookState('working', event('PreToolUse', { tool_name: 'AskUserQuestion' }));
    expect(state).toBe('needs_you');
    state = hookState(state, event('PostToolUse', { tool_name: 'AskUserQuestion' }));
    expect(state).toBe('working');
  });

  it('treats the late permission_prompt notification as needs you, other notifications as no change', () => {
    expect(
      hookState('working', event('Notification', { notification_type: 'permission_prompt' })),
    ).toBe('needs_you');
    expect(
      hookState('turn_ended', event('Notification', { notification_type: 'idle_prompt' })),
    ).toBe('turn_ended');
  });

  it('runs in the background when the turn ends with work still in flight', () => {
    const shell = { type: 'shell', status: 'running' };
    expect(hookState('working', event('Stop', { background_tasks: [shell] }))).toBe('background');
    expect(hookState('working', event('Stop', { background_tasks: [] }))).toBe('turn_ended');
    expect(
      hookState(
        'working',
        event('Stop', { background_tasks: [{ type: 'shell', status: 'completed' }] }),
      ),
    ).toBe('turn_ended');
    // A status Claude Code doesn't document yet counts as still running.
    expect(hookState('working', event('Stop', { background_tasks: [{ type: 'monitor' }] }))).toBe(
      'background',
    );
  });

  it('needs you when the turn fails (an API error or a limit)', () => {
    expect(hookState('working', event('StopFailure'))).toBe('needs_you');
  });

  it('marks session end as exited, which is final', () => {
    const exited = hookState('working', event('SessionEnd', { reason: 'prompt_input_exit' }));
    expect(exited).toBe('exited');
    expect(hookState(exited, event('UserPromptSubmit'))).toBe('exited');
  });

  it("doesn't end the session when /resume or /clear switch its conversation (sprint 2.1, P13)", () => {
    expect(hookState('turn_ended', event('SessionEnd', { reason: 'resume' }))).toBe('turn_ended');
    expect(hookState('idle', event('SessionEnd', { reason: 'clear' }))).toBe('idle');
    expect(hookState('idle', event('SessionEnd', { reason: 'other' }))).toBe('exited');
  });

  it('keeps an in-flight state across SessionStart (e.g. a resume) and ignores unknown events', () => {
    expect(hookState('working', event('SessionStart', { source: 'resume' }))).toBe('working');
    expect(hookState('turn_ended', event('SessionStart', { source: 'startup' }))).toBe('idle');
    expect(hookState('working', event('SomeFutureEvent'))).toBe('working');
  });
});

describe('isUserPrompt', () => {
  it("tells the user's prompts from the ones Claude Code submits to wake itself", () => {
    expect(isUserPrompt('fix the bug')).toBe(true);
    expect(
      isUserPrompt('<task-notification>\n<status>completed</status>\n</task-notification>'),
    ).toBe(false);
  });
});

describe('registryState', () => {
  it('maps the statuses E1 saw, and says nothing about unknown ones', () => {
    expect(registryState('busy')).toBe('working');
    expect(registryState('shell')).toBe('background');
    expect(registryState('idle')).toBe('turn_ended');
    expect(registryState('waiting')).toBe('needs_you');
    expect(registryState('missing')).toBe('exited');
    expect(registryState('something-new')).toBeUndefined();
  });
});

describe('combinedState', () => {
  it('lets hooks set the state and the registry only end a working turn', () => {
    expect(combinedState('turn_ended', 'hook', 'working')).toBe('working');
    expect(combinedState('working', 'registry', 'turn_ended')).toBe('turn_ended');
    expect(combinedState('needs_you', 'registry', 'turn_ended')).toBe('turn_ended');
    expect(combinedState('needs_you', 'registry', 'working')).toBe('needs_you');
    expect(combinedState('turn_ended', 'registry', 'working')).toBe('turn_ended');
    expect(combinedState('exited', 'hook', 'working')).toBe('exited');
  });

  it('lets the registry end a wait the user answered, and only from needs you (T1-8)', () => {
    expect(combinedState('needs_you', 'registry', 'working', 'needs_you')).toBe('working');
    expect(combinedState('needs_you', 'registry', 'working', 'turn_ended')).toBe('needs_you');
    expect(combinedState('needs_you', 'registry', 'working', undefined)).toBe('needs_you');
    expect(combinedState('turn_ended', 'registry', 'working', 'needs_you')).toBe('turn_ended');
  });
});

describe('nextState (the ADR 0003 rule)', () => {
  it('turns working when a permission prompt is approved, long before the tool ends (measured, sprint 2.4 Log)', () => {
    // 2.1.337: PermissionRequest; registry waiting; approved; registry busy 0.15 s later; PostToolUse 10 s later.
    expect(
      run('idle', [
        hook('UserPromptSubmit'),
        registry('busy', 'idle'),
        hook('PreToolUse', { tool_name: 'Bash' }),
        hook('PermissionRequest', { tool_name: 'Bash' }),
        registry('waiting', 'busy'),
        registry('busy', 'waiting'),
        hook('PostToolUse', { tool_name: 'Bash' }),
        hook('Stop'),
      ]),
    ).toEqual([
      'working',
      'working',
      'working',
      'needs_you',
      'needs_you',
      'working',
      'working',
      'turn_ended',
    ]);
  });

  it('keeps needs you on a busy read that came from before the prompt', () => {
    expect(
      run('working', [hook('PermissionRequest', { tool_name: 'Bash' }), registry('busy', 'idle')]),
    ).toEqual(['needs_you', 'needs_you']);
  });

  it('ends a turn on an interrupt: no hook, the registry goes busy → idle', () => {
    expect(run('idle', [hook('UserPromptSubmit'), registry('busy'), registry('idle')])).toEqual([
      'working',
      'working',
      'turn_ended',
    ]);
  });

  it('follows background work: Stop with a running shell, the wake-up turn, the final Stop (measured sequence)', () => {
    const shell = { type: 'shell', status: 'running' };
    expect(
      run('idle', [
        hook('UserPromptSubmit', { prompt: 'run it in the background' }),
        registry('busy'),
        hook('PreToolUse', { tool_name: 'Bash' }),
        hook('PostToolUse', { tool_name: 'Bash' }),
        registry('shell'),
        hook('Stop', { background_tasks: [shell] }),
        registry('busy'),
        hook('UserPromptSubmit', { prompt: '<task-notification>…</task-notification>' }),
        registry('idle'),
        hook('Stop', { background_tasks: [] }),
      ]),
    ).toEqual([
      'working',
      'working',
      'working',
      'working',
      'working',
      'background',
      'background',
      'working',
      'turn_ended',
      'turn_ended',
    ]);
  });

  it('ends background work the registry says is over, when no hook comes (e.g. the user stopped it)', () => {
    expect(
      run('working', [
        hook('Stop', { background_tasks: [{ type: 'shell', status: 'running' }] }),
        registry('idle'),
      ]),
    ).toEqual(['background', 'turn_ended']);
  });

  it('ends a question or permission prompt dismissed with Esc: no hook, the registry goes waiting → idle', () => {
    expect(
      run('idle', [
        hook('UserPromptSubmit'),
        registry('busy'),
        hook('PreToolUse', { tool_name: 'AskUserQuestion' }),
        registry('waiting'),
        registry('idle'),
      ]),
    ).toEqual(['working', 'working', 'needs_you', 'needs_you', 'turn_ended']);
    expect(
      run('working', [
        hook('PermissionRequest', { tool_name: 'Bash' }),
        registry('waiting'),
        registry('idle'),
      ]),
    ).toEqual(['needs_you', 'needs_you', 'turn_ended']);
  });

  it('ignores registry changes that would contradict the hooks', () => {
    expect(
      run('idle', [
        hook('UserPromptSubmit'),
        hook('PermissionRequest', { tool_name: 'Bash' }),
        registry('busy'),
        registry('waiting'),
      ]),
    ).toEqual(['working', 'needs_you', 'needs_you', 'needs_you']);
  });

  it('shows a manual /compact as working until the registry goes idle (measured, sprint 2.7 Log)', () => {
    // 2.1.337: registry busy, PreCompact (manual), then 2–6 s later registry idle with SessionStart (compact), same
    // id; no UserPromptSubmit or Stop.
    expect(
      run('turn_ended', [
        registry('busy', 'idle'),
        hook('PreCompact', { trigger: 'manual' }),
        hook('SessionStart', { source: 'compact' }),
        registry('idle', 'busy'),
      ]),
    ).toEqual(['turn_ended', 'working', 'working', 'turn_ended']);
    expect(
      run('idle', [
        hook('PreCompact', { trigger: 'manual' }),
        registry('idle', 'busy'),
        hook('SessionStart', { source: 'compact' }),
      ]),
    ).toEqual(['working', 'turn_ended', 'turn_ended']);
  });

  it('keeps an automatic compaction mid-turn working until the turn ends, in either hook order', () => {
    const auto = hook('PreCompact', { trigger: 'auto' });
    const compacted = hook('SessionStart', { source: 'compact' });
    expect(run('working', [auto, compacted, hook('Stop')])).toEqual([
      'working',
      'working',
      'turn_ended',
    ]);
    expect(run('working', [compacted, auto, hook('Stop')])).toEqual([
      'working',
      'working',
      'turn_ended',
    ]);
  });

  it("doesn't lose background work to a /compact", () => {
    expect(
      run('background', [
        hook('PreCompact', { trigger: 'manual' }),
        hook('SessionStart', { source: 'compact' }),
      ]),
    ).toEqual(['background', 'background']);
  });

  it("doesn't let the registry start a turn or report an exit", () => {
    expect(run('idle', [registry('busy')])).toEqual(['idle']);
    expect(run('working', [registry('missing')])).toEqual(['working']);
    expect(run('working', [registry('something-new')])).toEqual(['working']);
  });

  it('turns exited on the process exit, even without SessionEnd (a killed session)', () => {
    expect(run('working', [{ source: 'exit' }])).toEqual(['exited']);
    expect(run('needs_you', [{ source: 'exit' }])).toEqual(['exited']);
  });

  it('ignores every signal after the exit', () => {
    expect(
      run('working', [{ source: 'exit' }, hook('UserPromptSubmit'), registry('idle')]),
    ).toEqual(['exited', 'exited', 'exited']);
  });
});

describe('asHookPayload', () => {
  it('accepts objects with an event name and a session id', () => {
    expect(asHookPayload({ hook_event_name: 'Stop', session_id: 'x', extra: 1 })).toMatchObject({
      hook_event_name: 'Stop',
    });
  });

  it('rejects anything else', () => {
    expect(asHookPayload(null)).toBeUndefined();
    expect(asHookPayload('Stop')).toBeUndefined();
    expect(asHookPayload([])).toBeUndefined();
    expect(asHookPayload({ hook_event_name: 'Stop' })).toBeUndefined();
  });
});
