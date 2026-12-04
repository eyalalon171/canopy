import { describe, expect, it } from 'vitest';

import {
  asHookPayload,
  combinedState,
  hookState,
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
const registry = (status: string): Signal => ({ source: 'registry', status });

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

  it('needs you when the turn fails (an API error or a limit)', () => {
    expect(hookState('working', event('StopFailure'))).toBe('needs_you');
  });

  it('marks session end as exited, which is final', () => {
    const exited = hookState('working', event('SessionEnd', { reason: 'prompt_input_exit' }));
    expect(exited).toBe('exited');
    expect(hookState(exited, event('UserPromptSubmit'))).toBe('exited');
  });

  it('keeps an in-flight state across SessionStart (e.g. a resume) and ignores unknown events', () => {
    expect(hookState('working', event('SessionStart', { source: 'resume' }))).toBe('working');
    expect(hookState('turn_ended', event('SessionStart', { source: 'startup' }))).toBe('idle');
    expect(hookState('working', event('SomeFutureEvent'))).toBe('working');
  });
});

describe('registryState', () => {
  it('maps the statuses E1 saw, and says nothing about unknown ones', () => {
    expect(registryState('busy')).toBe('working');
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
    expect(combinedState('needs_you', 'registry', 'turn_ended')).toBe('needs_you');
    expect(combinedState('turn_ended', 'registry', 'working')).toBe('turn_ended');
    expect(combinedState('exited', 'hook', 'working')).toBe('exited');
  });
});

describe('nextState (the ADR 0003 rule)', () => {
  it('ends a turn on an interrupt: no hook, the registry goes busy → idle', () => {
    expect(run('idle', [hook('UserPromptSubmit'), registry('busy'), registry('idle')])).toEqual([
      'working',
      'working',
      'turn_ended',
    ]);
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
