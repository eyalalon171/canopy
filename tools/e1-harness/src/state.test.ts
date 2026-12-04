import { describe, expect, it } from 'vitest';

import { asHookPayload, nextState, type HookPayload, type SignalState } from './state.ts';

const event = (hook_event_name: string, extra: Partial<HookPayload> = {}): HookPayload => ({
  hook_event_name,
  session_id: 's1',
  ...extra,
});

describe('nextState', () => {
  it('follows a plain turn: prompt → working → turn ended', () => {
    let state: SignalState = 'idle';
    state = nextState(state, event('UserPromptSubmit'));
    expect(state).toBe('working');
    state = nextState(state, event('PreToolUse', { tool_name: 'Read' }));
    expect(state).toBe('working');
    state = nextState(state, event('Stop'));
    expect(state).toBe('turn_ended');
  });

  it('needs you on a permission request, working again once the tool ran', () => {
    let state = nextState('working', event('PermissionRequest', { tool_name: 'Bash' }));
    expect(state).toBe('needs_you');
    state = nextState(state, event('PostToolUse', { tool_name: 'Bash' }));
    expect(state).toBe('working');
  });

  it('needs you when Claude asks a question, working again once answered', () => {
    let state = nextState('working', event('PreToolUse', { tool_name: 'AskUserQuestion' }));
    expect(state).toBe('needs_you');
    state = nextState(state, event('PostToolUse', { tool_name: 'AskUserQuestion' }));
    expect(state).toBe('working');
  });

  it('treats the late permission_prompt notification as needs you, other notifications as no change', () => {
    expect(
      nextState('working', event('Notification', { notification_type: 'permission_prompt' })),
    ).toBe('needs_you');
    expect(
      nextState('turn_ended', event('Notification', { notification_type: 'idle_prompt' })),
    ).toBe('turn_ended');
  });

  it('marks API failures as error and session end as exited, which is final', () => {
    expect(nextState('working', event('StopFailure'))).toBe('error');
    const exited = nextState('working', event('SessionEnd', { reason: 'prompt_input_exit' }));
    expect(exited).toBe('exited');
    expect(nextState(exited, event('UserPromptSubmit'))).toBe('exited');
  });

  it('keeps an in-flight state across SessionStart (e.g. a resume) and ignores unknown events', () => {
    expect(nextState('working', event('SessionStart', { source: 'resume' }))).toBe('working');
    expect(nextState('turn_ended', event('SessionStart', { source: 'startup' }))).toBe('idle');
    expect(nextState('working', event('SomeFutureEvent'))).toBe('working');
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
    expect(asHookPayload({ hook_event_name: 'Stop' })).toBeUndefined();
  });
});
