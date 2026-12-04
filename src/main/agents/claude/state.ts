/**
 * The ADR 0003 rule: how Claude Code's signals become a session's state.
 *
 * Three signals: hooks drive the state; the session registry (`~/.claude/sessions/<pid>.json`, field `status`) only
 * ends a turn the hooks still show as working, which is what an interrupt (Esc) looks like since it fires no hook;
 * the PTY's exit is final. Measured in experiment E1 (sprint 0.2); the E1 harness (`tools/e1-harness/`) imports this
 * file, so `pnpm e1 merge` re-scores the rule Canopy runs.
 *
 * This file has no imports: the harness runs it directly with Node's type stripping.
 */

/** Canopy's session states (`AgentState` in `../adapter.ts`, repeated here because this file has no imports). */
export type AgentState = 'idle' | 'working' | 'needs_you' | 'turn_ended' | 'exited';

/** The fields of a hook payload the rule reads. Claude Code sends more; they're ignored. */
export interface HookPayload {
  readonly hook_event_name: string;
  readonly session_id: string;
  readonly tool_name?: string;
  readonly notification_type?: string;
  readonly prompt?: string;
  readonly reason?: string;
  readonly source?: string;
}

/** A signal about one session. A registry signal is a *change* of `status`, never a re-read of the same value. */
export type Signal =
  | { readonly source: 'hook'; readonly payload: HookPayload }
  | { readonly source: 'registry'; readonly status: string }
  | { readonly source: 'exit' };

/** Tools that put a question to the user and wait for the answer. */
const QUESTION_TOOLS = new Set(['AskUserQuestion']);

/** The state after hook `event`, given the state before it. Events that say nothing about state leave it unchanged. */
export function hookState(prev: AgentState, event: HookPayload): AgentState {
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
      // An API error or a limit ended the turn: the user has to act (brief decision 3).
      return 'needs_you';
    case 'SessionEnd':
      return 'exited';
    default:
      return prev;
  }
}

/** What a registry `status` says on its own, where it says anything. Unknown values say nothing. */
export function registryState(status: string): AgentState | undefined {
  switch (status) {
    case 'busy':
      return 'working';
    case 'idle':
      return 'turn_ended';
    case 'waiting':
    case 'needs_input':
    case 'blocked':
      return 'needs_you';
    case 'missing':
      return 'exited';
    default:
      return undefined;
  }
}

/**
 * Combines one source's view with the current state: hooks set it; the registry only ends a turn the hooks still
 * show as working. `exited` is final.
 */
export function combinedState(
  current: AgentState,
  source: 'hook' | 'registry',
  proposed: AgentState,
): AgentState {
  if (current === 'exited') return 'exited';
  if (source === 'hook') return proposed;
  return proposed === 'turn_ended' && current === 'working' ? 'turn_ended' : current;
}

/** The state after `signal`, given the state before it. */
export function nextState(current: AgentState, signal: Signal): AgentState {
  switch (signal.source) {
    case 'hook':
      return combinedState(current, 'hook', hookState(current, signal.payload));
    case 'registry': {
      const proposed = registryState(signal.status);
      return proposed === undefined ? current : combinedState(current, 'registry', proposed);
    }
    case 'exit':
      return 'exited';
  }
}

/** Narrows an unknown JSON value to a hook payload, or returns undefined. */
export function asHookPayload(value: unknown): HookPayload | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record['hook_event_name'] !== 'string' || typeof record['session_id'] !== 'string') {
    return undefined;
  }
  return record as unknown as HookPayload;
}
