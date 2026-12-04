/**
 * Maps Claude Code hook events to the session states E1 measures.
 *
 * E1 measures the signals behind four of Canopy's lights — working, needs you, turn ended, exited — plus errors.
 * "Finished" vs "idle" is Canopy's own "has the user viewed it" flag, so it isn't derived from hooks
 * (sprint 0.2 Log, 2026-12-04).
 */

/** The fields of a hook payload this harness reads. Claude Code sends more; they're ignored. */
export interface HookPayload {
  readonly hook_event_name: string;
  readonly session_id: string;
  readonly tool_name?: string;
  readonly notification_type?: string;
  readonly reason?: string;
  readonly source?: string;
}

export type SignalState = 'idle' | 'working' | 'needs_you' | 'turn_ended' | 'error' | 'exited';

/** Tools that put a question to the user and wait for the answer. */
const QUESTION_TOOLS = new Set(['AskUserQuestion']);

/**
 * The state a session is in after `event`, given the state before it.
 * Events that say nothing about state leave it unchanged.
 */
export function nextState(prev: SignalState, event: HookPayload): SignalState {
  if (prev === 'exited') return 'exited';

  switch (event.hook_event_name) {
    case 'SessionStart':
      return prev === 'working' || prev === 'needs_you' ? prev : 'idle';
    case 'UserPromptSubmit':
      return 'working';
    case 'PreToolUse':
      return event.tool_name !== undefined && QUESTION_TOOLS.has(event.tool_name)
        ? 'needs_you'
        : 'working';
    case 'PermissionRequest':
      return 'needs_you';
    case 'PostToolUse':
    case 'PostToolUseFailure':
      return 'working';
    case 'Notification':
      // permission_prompt arrives ~6 s after PermissionRequest; it only confirms a state we already hold.
      return event.notification_type === 'permission_prompt' ? 'needs_you' : prev;
    case 'Stop':
      return 'turn_ended';
    case 'StopFailure':
      return 'error';
    case 'SessionEnd':
      return 'exited';
    default:
      return prev;
  }
}

/** Narrows an unknown JSON value to a HookPayload, or returns undefined. */
export function asHookPayload(value: unknown): HookPayload | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record['hook_event_name'] !== 'string' || typeof record['session_id'] !== 'string') {
    return undefined;
  }
  return record as unknown as HookPayload;
}
