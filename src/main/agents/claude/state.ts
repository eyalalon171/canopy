/**
 * The ADR 0003 rule: how Claude Code's signals become a session's state.
 *
 * Three signals: hooks drive the state; the session registry (`~/.claude/sessions/<pid>.json`, field `status`) only
 * ends what no hook ends — a turn interrupted with Esc, which fires no hook, and a wait the user answered, which fires
 * none until the approved tool finishes; the PTY's exit is final. Measured in experiment E1 (sprint 0.2); the E1 harness (`tools/e1-harness/`) imports this
 * file, so `pnpm e1 merge` re-scores the rule Canopy runs.
 *
 * `nextState` maps one signal to the next light. `advance` adds the one thing the light alone can't hold (sprint 1.6):
 * whether a *needs you* came from a background agent after the turn ended, so answering it returns to *background*;
 * and (T1-18) whether it is the folder-trust prompt's, which the session's start ends.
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
  /** On `PreToolUse` and `PermissionRequest`: the tool call's arguments, as Claude sent them (T1-10). */
  readonly tool_input?: unknown;
  readonly notification_type?: string;
  readonly prompt?: string;
  readonly reason?: string;
  readonly source?: string;
  /** On `PreCompact`: `manual` (`/compact`) or `auto`. */
  readonly trigger?: string;
  /** On `Stop`: shells, monitors, background agents and the like still in flight when the turn ended. */
  readonly background_tasks?: readonly {
    readonly type?: string;
    readonly status?: string;
    /** A monitor's command (sprint 2.12 trial); an artifact's watch has none. */
    readonly command?: string;
    readonly description?: string;
  }[];
  /** On hooks fired inside a subagent (its tool calls, its permission prompts): the agent's id (sprint 1.6 trial). */
  readonly agent_id?: string;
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
  /**
   * The folder-trust prompt shows (T1-18): the adapter saw its words in the session's output (`trust.ts`) before any
   * hook, with no registry entry yet.
   */
  | { readonly source: 'trust' }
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
 * is woken by a `UserPromptSubmit` carrying a `<task-notification>`, and the next `Stop` lists nothing. An artifact's
 * watch doesn't count (sprint 2.12, `isArtifactWatch`).
 */
export function hasBackgroundWork(event: HookPayload): boolean {
  // The payload is untrusted JSON: check each entry's shape.
  const tasks: unknown = event.background_tasks;
  if (!Array.isArray(tasks)) return false;
  return (tasks as unknown[]).some((task) => {
    if (typeof task !== 'object' || task === null) return false;
    if (isArtifactWatch(task)) return false;
    const status = (task as { status?: unknown }).status;
    return typeof status !== 'string' || !FINISHED_TASK.has(status);
  });
}

/** How an artifact's watch describes itself (sprint 2.12 trial, 2.1.340). */
const ARTIFACT_WATCH = 'live updates for artifact ';

/**
 * Whether a background task is the watch a published Claude artifact arms (sprint 2.12, P4; ADR 0003, amended).
 * Measured on 2.1.340 (sprint 2.12 Log): every `Stop` after a publish lists it as `{type: "monitor", status:
 * "running", description: "live updates for artifact <url> (auto-armed on publish)"}` until the session ends, with no
 * `command`; a real `Monitor` has the same `type` but carries its `command`. The watch isn't work Claude will be woken
 * by, so it isn't *background* (maintainer, 2026-12-09). Should Claude Code change the text, the watch counts as work
 * again: the light falls back to *background*, never hides a running shell.
 */
export function isArtifactWatch(task: object): boolean {
  const { type, command, description } = task as {
    type?: unknown;
    command?: unknown;
    description?: unknown;
  };
  return (
    type === 'monitor' &&
    command === undefined &&
    typeof description === 'string' &&
    description.startsWith(ARTIFACT_WATCH)
  );
}

/**
 * The starts of the prompts Claude Code submits itself: a background task's end wakes the session; another
 * session's message starts or joins a turn in its `<cross-session-message>` wrapper (sprint 5.6, P1); and a
 * subagent's report comes back as `<agent-message from="<agent id>">` (sprint 5.14, P1: in auto mode, where a
 * subagent ends with its `SubagentHandback` call; seen from 2.1.337, measured on 2.1.341).
 */
const MACHINE_PROMPTS = [
  '<task-notification>',
  '<cross-session-message',
  '<agent-message',
] as const;

/** Whether a submitted prompt was typed by the user, not one of `MACHINE_PROMPTS`. */
export function isUserPrompt(prompt: string): boolean {
  const start = prompt.trimStart();
  return !MACHINE_PROMPTS.some((machine) => start.startsWith(machine));
}

/** Tools that put a question to the user and wait for the answer. */
const QUESTION_TOOLS = new Set(['AskUserQuestion']);

/**
 * Whether a hook was fired inside a subagent rather than by the session's own turn. Measured on 2.1.337 (sprint 1.6
 * Log): a subagent's `PreToolUse`, `PostToolUse` and `PermissionRequest` carry its `agent_id` (and `agent_type`); the
 * session's own hooks, the `Agent` tool call that started it included, carry none.
 */
export function fromSubagent(event: HookPayload): boolean {
  const id: unknown = event.agent_id;
  return typeof id === 'string' && id !== '';
}

/**
 * A subagent's tool call says the subagent is working, never that the session's turn is. Inside a running turn the
 * light is *working* anyway. After the turn ended with a background agent running (*background*), the agent's tool
 * calls went on turning the light *working* (T1-9, sprint 1.6 Log); now they leave it as it is.
 */
function subagentWork(prev: AgentState): AgentState {
  return prev === 'working' || prev === 'needs_you' ? 'working' : prev;
}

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
      if (event.tool_name !== undefined && QUESTION_TOOLS.has(event.tool_name)) return 'needs_you';
      return fromSubagent(event) ? subagentWork(prev) : 'working';
    case 'PermissionRequest':
      // A background agent's prompt too (sprint 1.6 trial): it waits for the user like any other.
      return 'needs_you';
    case 'PostToolUse':
    case 'PostToolUseFailure':
      return fromSubagent(event) ? subagentWork(prev) : 'working';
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
    case 'trust':
      // Only a session that hasn't started: once it holds any other light, the prompt was answered long ago.
      return current === 'idle' ? 'needs_you' : current;
    case 'exit':
      return 'exited';
  }
}

/**
 * A tool call's name and arguments as one string, or undefined for a hook that names no tool. Measured (T1-10, every
 * saved E1 run to 2026-12-08, 79 permission prompts on 2.1.337 and 2.1.339): `PermissionRequest` carries no
 * `tool_use_id`, but its `tool_name` and `tool_input` equal its `PreToolUse`'s, key order included, in all 79.
 */
export function toolCall(event: HookPayload): string | undefined {
  if (typeof event.tool_name !== 'string') return undefined;
  return event.tool_input === undefined
    ? event.tool_name
    : `${event.tool_name} ${JSON.stringify(event.tool_input)}`;
}

/** What the rule keeps about a session between signals. */
export interface RuleState {
  readonly light: AgentState;
  /**
   * The turn ended with work still running (a background agent, a shell): true while the light is *background*, and
   * kept through a *needs you* that came after it, so answering returns to *background* rather than *working*.
   */
  readonly afterTurn: boolean;
  /** While a permission prompt waits: the tool call it asked about (`toolCall`), so its late `PreToolUse` is known. */
  readonly asked?: string;
  /** The *needs you* is the folder-trust prompt's (T1-18): the session hasn't started, and its start ends the wait. */
  readonly trust?: true;
}

export const INITIAL_RULE_STATE: RuleState = { light: 'idle', afterTurn: false };

/**
 * The rule's state after `signal` (sprint 1.6, maintainer: the rule remembers that the turn ended). Measured on
 * 2.1.337 (sprint 1.6 Log): after the turn's `Stop` listed a running background agent, the agent asked for a
 * permission (`PermissionRequest` with its `agent_id`, registry `waiting`); the approval sent registry `busy` 0.06 s
 * later and the agent's `PostToolUse` 0.2 s later. Either ends the wait, as in a turn, but the turn is over: the light
 * goes back to *background* until the agent ends and wakes the session with a `<task-notification>`.
 */
export function advance(current: RuleState, signal: Signal): RuleState {
  if (current.trust === true) return afterTrust(current, signal);
  if (signal.source === 'trust') {
    return current.light === 'idle'
      ? { light: 'needs_you', afterTurn: false, trust: true }
      : current;
  }
  if (lateAskedPreToolUse(current, signal))
    return { light: current.light, afterTurn: current.afterTurn };
  let light = nextState(current.light, signal);
  const answered =
    current.afterTurn &&
    current.light === 'needs_you' &&
    light === 'working' &&
    (signal.source === 'registry' || (signal.source === 'hook' && fromSubagent(signal.payload)));
  if (answered) light = 'background';
  const next: RuleState = {
    light,
    afterTurn: light === 'background' || (light === 'needs_you' && current.afterTurn),
  };
  if (light !== 'needs_you') return next;
  const asked =
    signal.source === 'hook' && signal.payload.hook_event_name === 'PermissionRequest'
      ? toolCall(signal.payload)
      : current.asked;
  return asked === undefined ? next : { ...next, asked };
}

/**
 * The rule's state after `signal` while the folder-trust prompt waits (T1-18). Measured on 2.1.346 (T1-18's trial):
 * once *Yes, I trust this folder* is chosen, the input box is drawn 67 ms later, the registry entry appears at 112 ms
 * (`idle` at 131 ms) and `SessionStart` arrives with it. Either is the session's start, and the light goes on from
 * *idle*, as for a session that never showed the prompt: the registry's entry is that light, and a hook is read as
 * if the session had been *idle*, so `SessionStart` leaves it there. *No, exit* and Esc end the process, with no hook.
 */
function afterTrust(current: RuleState, signal: Signal): RuleState {
  switch (signal.source) {
    case 'trust':
      return current;
    case 'registry':
      return signal.status === 'missing' ? current : INITIAL_RULE_STATE;
    case 'hook':
      return advance(INITIAL_RULE_STATE, signal);
    case 'exit':
      return { light: 'exited', afterTurn: false };
  }
}

/**
 * Whether `signal` is the `PreToolUse` of the tool call a waiting permission prompt asked about, arriving after the
 * prompt (T1-10). Hooks are async: in the saved E1 runs to 2026-12-08, 2 of 79 permission prompts' `PreToolUse`
 * arrived 58 and 72 ms after their `PermissionRequest`, and turned *needs you* to *working* with the dialog on
 * screen. That `PreToolUse` says nothing new, so it leaves the light as it is, once; the registry still ends the
 * wait (Esc, an approval), as do the tool's own hooks.
 */
function lateAskedPreToolUse(current: RuleState, signal: Signal): boolean {
  return (
    current.light === 'needs_you' &&
    current.asked !== undefined &&
    signal.source === 'hook' &&
    signal.payload.hook_event_name === 'PreToolUse' &&
    toolCall(signal.payload) === current.asked
  );
}

/**
 * How long a registry `idle` must hold after the session's last hook to end a turn that it never saw start (T1-6).
 * Measured (sprint 1.6 Log): Esc 50 ms after Enter makes the registry go `busy` → `idle` before the prompt's
 * `UserPromptSubmit` arrives, so the first read after it, the baseline, is already `idle` and no change ever comes.
 * In a normal turn the registry is `busy` at most 0.11 s after the prompt's hook (54 prompts in the saved runs).
 */
export const HELD_IDLE_MS = 1000;

/**
 * Whether a registry `status` read again unchanged ends the turn: the light is *working*, the registry has said
 * `idle` since polling started, and no hook has come for `HELD_IDLE_MS`. The caller then applies
 * `{ source: 'registry', status }`. Used by the adapter's watcher and the harness's replay, so both poll alike.
 */
export function heldIdleEndsTurn(
  light: AgentState,
  status: string,
  msSinceHook: number,
  heldMs = HELD_IDLE_MS,
): boolean {
  return light === 'working' && status === 'idle' && msSinceHook >= heldMs;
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
