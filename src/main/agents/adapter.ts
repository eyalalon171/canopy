import type { PlanLimits, SessionUsage } from '../../shared/api';

/**
 * The boundary between Canopy and a coding agent (ADR 0004). Everything agent-specific — the command, its
 * arguments and environment, injected config, and how its signals become a session's state — sits behind this
 * interface. The rest of Canopy imports `agents/index.ts`, never an adapter's folder (a lint rule enforces it).
 */

/**
 * A session's state, in Canopy's terms. An adapter that can't detect a state must never report it rather than guess
 * (ADR 0004). `background`: the turn ended, but work the agent started (a background shell, a monitor, a background
 * agent) is still running and will wake it. The *finished* and *idle* lights both come from `turn_ended` and `idle`, split by whether the user has
 * looked at the session — Canopy's flag, not the agent's.
 */
export type AgentState = 'idle' | 'working' | 'background' | 'needs_you' | 'turn_ended' | 'exited';

/** What Canopy gives an adapter once, before any session starts. */
export interface AgentContext {
  /** A private folder (mode 0700) for files the adapter writes for its sessions. */
  readonly runDir: string;
  /** The Unix socket that receives hook payloads (ADR 0006). */
  readonly socketPath: string;
}

/** How to start one session. The executable is found by `command` on the user's PATH. */
export interface LaunchSpec {
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

/** How a session is launched: a new conversation, or the saved one with this id (sprint 1.5). */
export interface LaunchOptions {
  readonly resume?: boolean;
  /** The folder it runs in: the adapter may read its settings there (sprint 2.1, ADR 0011). */
  readonly cwd?: string;
}

/** What a session's watcher reports. */
export interface SessionEvents {
  /** The state changed. Called only on a change. */
  state(state: AgentState): void;
  /** The user submitted a prompt (not one the agent submitted itself); Canopy labels a session with its first one. */
  prompt(text: string): void;
  /**
   * The session's usage, and the plan's limits when the agent reports them (sprint 2.1, ADR 0011). An adapter that
   * can't tell never calls it.
   */
  usage(usage: SessionUsage, limits: PlanLimits | undefined): void;
}

/** Follows one running session's signals. */
export interface SessionWatcher {
  /** A payload from the hook socket that `sessionOf` matched to this session. */
  hook(payload: Readonly<Record<string, unknown>>): void;
  /** The session's process ended. Final: later signals are ignored. */
  exit(): void;
  /** Stops any polling. Called after `exit`, or when Canopy drops the session. */
  dispose(): void;
}

export interface AgentAdapter {
  /** Stable id, e.g. `claude`. */
  readonly id: string;
  /** Shown to the user, e.g. "Claude Code". */
  readonly name: string;
  /** The executable to look up on the user's PATH. */
  readonly command: string;
  /** Writes per-run config (e.g. a hook settings file). Called once at startup. */
  prepare(context: AgentContext): Promise<void>;
  /**
   * The arguments and environment for a session with Canopy's id `sessionId`: a new one, or with `resume` the
   * conversation that id already has, which keeps the id (sprint 1.5, P1).
   */
  launch(
    sessionId: string,
    baseEnv: Readonly<Record<string, string | undefined>>,
    options?: LaunchOptions,
  ): LaunchSpec;
  /**
   * Whether a process outside Canopy is running the conversation `sessionId` now: reopening it then would put two
   * processes on one conversation. Undefined when the adapter can't tell.
   */
  openElsewhere(sessionId: string): Promise<boolean | undefined>;
  /** The session a hook payload belongs to, or undefined if it isn't this adapter's. */
  sessionOf(payload: Readonly<Record<string, unknown>>): string | undefined;
  /** Starts following a session whose process is `pid`. The state starts as `idle`. */
  watch(sessionId: string, pid: number, events: SessionEvents): SessionWatcher;
}
