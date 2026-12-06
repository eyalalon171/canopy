/**
 * The ADR 0003 rule: how Claude Code's signals become a session's state.
 *
 * Three signals: hooks drive the state; the session registry (`~/.claude/sessions/<pid>.json`, field `status`) only
 * ends what no hook ends — a turn interrupted with Esc, which fires no hook, and a wait the user answered, which fires
 * none until the approved tool finishes; the PTY's exit is final. Measured in experiment E1 (sprint 0.2); the E1 harness (`tools/e1-harness/`) imports this
 * file, so `pnpm e1 merge` re-scores the rule Canopy runs.
 *
 * This file has no imports: the harness runs it directly with Node's type stripping.
 */

/** Canopy's session states (`AgentState` in `../adapter.ts`, repeated here because this file has no imports). */
export type AgentState = 'idle' | 'working' | 'background' | 'needs_you' | 'turn_ended' | 'exited';

/** The fields of a hook payload the rule reads. Claude Code sends more; they're ignored. */
export interface HookPayload {
  readonly hook_event_name: string;
  readonly session_id: string;
  readonly tool_name?: string;
  readonly notification_type?: string;
  readonly prompt?: string;
  readonly reason?: string;
  readonly source?: string;
  /** On `PreCompact`: `manual` (`/compact`) or `auto`. */
  readonly trigger?: string;
  /** On `Stop`: shells, monitors, background agents and the like still in flight when the turn ended. */
  readonly background_tasks?: readonly { readonly type?: string; readonly status?: string }[];
}

/** A signal about one session. A registry signal is a *change* of `status`, never a re-read of the same value. */
export type Signal =
  | { readonly source: 'hook'; readonly payload: HookPayload }
  | {
      readonly source: 'registry';
      readonly status: string;
      /** The status it changed from, when known. */
      readonly previous?: string;
    }
  | { readonly source: 'exit' };

/** Background task statuses that mean it's over. Claude Code doesn't list them; anything else counts as running. */
const FINISHED_TASK = new Set([
  'completed',
  'failed',
  'killed',
  'stopped',
  'cancelled',
  'canceled',
]);

/**
 * Whether a `Stop` leaves work running that will wake Claude again (a background shell, a monitor, a background
 * agent). Measured 2026-12-04 (sprint 1.2): `Stop` lists a running shell in `background_tasks`; when it ends, Claude
 * is woken by a `UserPromptSubmit` carrying a `<task-notification>`, and the next `Stop` lists nothing.
 */
export function hasBackgroundWork(event: HookPayload): boolean {
  // The payload is untrusted JSON: check each entry's shape.
  const tasks: unknown = event.background_tasks;
  if (!Array.isArray(tasks)) return false;
  return (tasks as unknown[]).some((task) => {
    if (typeof task !== 'object' || task === null) return false;
    const status = (task as { status?: unknown }).status;
    return typeof status !== 'string' || !FINISHED_TASK.has(status);
  });
}

/**
 * Whether a submitted prompt was typed by the user. Claude Code also submits prompts itself, e.g. to wake the
 * session when a background task ends.
 */
export function isUserPrompt(prompt: string): boolean {
  return !prompt.trimStart().startsWith('<task-notification>');
}

/** Tools that put a question to the user and wait for the answer. */
const QUESTION_TOOLS = new Set(['AskUserQuestion']);

/** The state after hook `event`, given the state before it. Events that say nothing about state leave it unchanged. */
export function hookState(prev: AgentState, event: HookPayload): AgentState {
  if (prev === 'exited') return 'exited';

  switch (event.hook_event_name) {
    case 'SessionStart':
      // `/compact` ends with a `SessionStart` (`source: compact`) under the same id (sprint 2.7 trial). It says
      // nothing about the state: an automatic compaction mid-turn goes on working until the turn's own `Stop`, and a
      // manual one is ended by the registry (`ENDED_BY_REGISTRY`).
      if (event.source === 'compact') return prev;
      return prev === 'working' || prev === 'needs_you' ? prev : 'idle';
    case 'PreCompact':
      // Compacting is Claude working (maintainer, sprint 2.7). Measured on 2.1.337: `/compact` sends `PreCompact`
      // (`trigger: manual`), the registry goes `busy`, and 2–6 s later `idle` with the `SessionStart` above; no
      // `UserPromptSubmit` or `Stop`. Background work still running stays *background*, so it isn't lost.
      return prev === 'background' || prev === 'needs_you' ? prev : 'working';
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
      return hasBackgroundWork(event) ? 'background' : 'turn_ended';
    case 'StopFailure':
      // An API error or a limit ended the turn: the user has to act (brief decision 3).
      return 'needs_you';
    case 'SessionEnd':
      // `/resume` and `/clear` end one conversation and start another in the same process (trial on 2.1.337,
      // sprint 2.1 Log): the session goes on.
      return event.reason === 'resume' || event.reason === 'clear' ? prev : 'exited';
    default:
      return prev;
  }
}

/** What a registry `status` says on its own, where it says anything. Unknown values say nothing. */
export function registryState(status: string): AgentState | undefined {
  switch (status) {
    case 'busy':
      return 'working';
    case 'shell':
      // Seen while a background shell runs after the turn ended (sprint 1.2).
      return 'background';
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

/** States the registry may end. Measured: Esc fires no hook — mid-turn (E1), or on a question or a permission prompt
 * (sprint 1.2) — while the registry goes to `idle` within 0.2 s. Answering a prompt makes it `busy`, never `idle`.
 * A manual `/compact` ends the same way: `idle` with its `SessionStart`, and no `Stop` (sprint 2.7). */
const ENDED_BY_REGISTRY = new Set<AgentState>(['working', 'background', 'needs_you']);

/**
 * Combines one source's view with the current state: hooks set it; the registry only ends what no hook ends:
 * - a turn interrupted with Esc (while working, or at a question or permission prompt), or background work that
 *   finished without waking Claude (e.g. the user stopped it);
 * - a wait the user answered: the registry going from *needs you* to *working*. Measured on 2.1.337 (sprint 2.4 Log,
 *   T1-8): after a permission prompt is approved the registry goes `waiting` → `busy` within 0.2 s, while no hook
 *   arrives until the approved tool finishes — 10 s later for a 10 s command. Only that transition counts (`from`,
 *   the registry's previous view), so a `busy` read from before the prompt can't clear it.
 *
 * `exited` is final.
 */
export function combinedState(
  current: AgentState,
  source: 'hook' | 'registry',
  proposed: AgentState,
  from?: AgentState,
): AgentState {
  if (current === 'exited') return 'exited';
  if (source === 'hook') return proposed;
  if (proposed === 'turn_ended' && ENDED_BY_REGISTRY.has(current)) return 'turn_ended';
  if (current === 'needs_you' && proposed === 'working' && from === 'needs_you') return 'working';
  return current;
}

/** The state after `signal`, given the state before it. */
export function nextState(current: AgentState, signal: Signal): AgentState {
  switch (signal.source) {
    case 'hook':
      return combinedState(current, 'hook', hookState(current, signal.payload));
    case 'registry': {
      const proposed = registryState(signal.status);
      const from = signal.previous === undefined ? undefined : registryState(signal.previous);
      return proposed === undefined ? current : combinedState(current, 'registry', proposed, from);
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
