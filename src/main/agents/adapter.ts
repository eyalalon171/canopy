import type { TurnRecord } from '../../shared/activity';
import type { ConversationStart, PlanLimits, SessionLink, SessionUsage } from '../../shared/api';
import type { FirstRunFix } from '../../shared/first-run';
import type { FlyChoice, FlyDialog, FlyEvent, FlyRule } from '../../shared/fly'; // sprint 7.1; 7.2

/**
 * The boundary between Canopy and a coding agent (ADR 0004). Everything agent-specific — the command, its
 * arguments and environment, injected config, and how its signals become a session's state — sits behind this
 * interface. The rest of Canopy imports `agents/index.ts`, never an adapter's folder (a lint rule enforces it).
 */

/**
 * A session's state, in Canopy's terms. An adapter that can't detect a state must never report it rather than guess
 * (ADR 0004). `background`: the turn ended, but work the agent started (a background shell, a monitor, a background
 * agent) is still running and will wake it. The *finished*, *seen* and *idle* lights come from `turn_ended` and
 * `idle`, split by whether the user has looked at the session and whether its conversation has had a turn (sprint
 * 2.14, T2-29): Canopy's flags, from the states and the conversation's start (`conversationStart`).
 */
export type AgentState = 'idle' | 'working' | 'background' | 'needs_you' | 'turn_ended' | 'exited';

/** What Canopy gives an adapter once, before any session starts. */
export interface AgentContext {
  /** A private folder (mode 0700) for files the adapter writes for its sessions. */
  readonly runDir: string;
  /** The Unix socket that receives hook payloads (ADR 0006). */
  readonly socketPath: string;
  /**
   * Canopy's workflow plugin (sprint 5.3): a folder in Canopy's own files, given to sessions whose launch asks for
   * `workflow`. Undefined when this run has none. An adapter whose agent can't load it ignores it.
   */
  readonly workflowPlugin?: string;
  /**
   * The session API (sprint 5.4): the socket its server answers on, and the names of the tools that run with no prompt
   * (the read tools, `message`, `gate`, `merge_after`; never one confirmed in the window, sprint 5.11). Undefined when this run has none. An adapter whose agent can't take an MCP server ignores it.
   */
  readonly api?: { readonly socketPath: string; readonly tools: readonly string[] };
}

/** How to start one session. The executable is found by `command` on the user's PATH. */
export interface LaunchSpec {
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

/** How a session is launched: a new conversation, or a saved one (sprint 1.5). */
export interface LaunchOptions {
  /**
   * The conversation to reopen. Canopy's id for the session stays the one `launch` gets: the conversation may differ
   * once the session has switched to another (sprint 2.1, P13).
   */
  readonly resume?: string;
  /** The folder it runs in: the adapter may read its settings there (sprint 2.1, ADR 0011). */
  readonly cwd?: string;
  /** The user's extra arguments from Settings (sprint 2.4), already passed by `checkArgs`. Added after Canopy's own. */
  readonly extraArgs?: readonly string[];
  /** The session's repo has *Workflow plugin* on (sprint 5.3): load Canopy's workflow plugin, if there is one. */
  readonly workflow?: boolean;
  /** The session's secret for the session API (sprint 5.4), made for this launch: the API knows its caller by it. */
  readonly apiSecret?: string;
  /** A name for the session (sprint 5.4, P5), when Canopy gives one: `<repo>-<item id>` for a session from the plan. */
  readonly name?: string;
  /**
   * The session's first prompt, which its first turn runs (sprint 5.21, P1): an ask's first command, once `checkPrompt`
   * passed it. Only for a new conversation, never with `resume` (P5).
   */
  readonly prompt?: string;
  /**
   * The permission mode its repo's sessions start in (sprint 7.5, P2), as Settings keep it. The adapter checks it
   * against its agent's own modes and passes only one it knows, after the user's extra arguments so it wins.
   */
  readonly permissionMode?: string;
  /**
   * Turn on the agent's task tools (sprint 7.1, P10), for Fly's feed: never over a value the user's environment set.
   * An adapter whose agent has none ignores it.
   */
  readonly taskTools?: boolean;
  /**
   * The session's repo has *Ask with options* on (T5-116): the adapter tells its agent, in fixed text of its own, to
   * ask a question with a few answers with its question tool, which Fly answers with a key. An adapter whose agent has
   * none ignores it.
   */
  readonly askWithOptions?: boolean;
}

/** What a session's watcher reports. */
export interface SessionEvents {
  /** The state changed. Called only on a change. */
  state(state: AgentState): void;
  /** The user submitted a prompt (not one the agent submitted itself); Canopy labels a session with its first one. */
  prompt(text: string): void;
  /**
   * The session's usage, and the plan's limits when the agent reports them (sprint 2.1, ADR 0011). An adapter that
   * can't tell never calls it. `pullRequestUrl` is the address of `usage.pullRequest` (sprint 2.11, P7): main keeps it
   * and never sends it to the window.
   */
  usage(usage: SessionUsage, limits: PlanLimits | undefined, pullRequestUrl?: string): void;
  /**
   * The session now holds another conversation, which is what reopening it should resume (sprint 2.1, P13): the user
   * switched with a command such as Claude Code's `/resume` or `/clear`. Canopy's id for the session doesn't change.
   */
  conversation(conversationId: string): void;
  /**
   * The session's inbox, where other sessions' messages reach it (sprint 5.4, P6): for Claude Code, its messaging
   * socket. Kept by main in memory for 5.6. An adapter that can't tell never calls it.
   */
  inbox(path: string): void;
  /**
   * The session made a link (sprint 2.12, P2), such as a Claude artifact it published, at `url`: main keeps the
   * address and never sends it to the window. An adapter whose agent makes none never calls it.
   */
  link(link: SessionLink, url: string): void;
  /**
   * The session holds a conversation from its start (T2-29): `new`, with no turn yet, or `resumed`, one with turns.
   * Called at the launch and at each switch, such as Claude Code's `/clear` or `/resume`, even when the conversation's
   * id stays the same; not when it goes on as it was (`/compact`). An adapter that can't tell never calls it.
   */
  conversationStart(start: ConversationStart): void;
  /**
   * The session is about to edit a file (sprint 5.12, P2): its absolute path, as the agent's tool call names it. Main
   * checks it against the other open branches' `touches`; nothing waits on it, so the edit goes ahead. An adapter that
   * can't tell never calls it.
   */
  edit(path: string): void;
  /**
   * A turn ended (sprint 5.19, P2; ADR 0025), for *Activity*: reported again under its id when something about it is
   * learned later, such as its spend. An adapter that can't tell never calls it.
   */
  turn(record: TurnRecord): void;
  /**
   * What Fly shows beyond the state (sprint 7.1, P3): the dialog a *needs you* waits on, reported before the state that
   * shows it, and the agent's tasks as they're made and done. An adapter that can't tell never calls it, and its
   * *needs you* cards are an unknown kind with *Open* only.
   */
  fly(event: FlyEvent): void;
}

/** A message from one session to another (sprint 5.6, ADR 0022), as Canopy hands it to the receiver's adapter. */
export interface AgentMessage {
  /** Canopy's id for the message. */
  readonly id: string;
  /**
   * The sending session: its id, which the receiver answers to (sprint 5.10, P4), its name as Canopy shows it, its
   * repo's name and its branch.
   */
  readonly from: {
    readonly id: string;
    readonly name: string;
    readonly repo: string;
    readonly branch?: string;
  };
  readonly text: string;
  /**
   * Sent by Canopy's own session (sprint 7.3, P6): it belongs to no repo, so the receiver reads it as Canopy's, with
   * its reply address, and no repo.
   */
  readonly fromCanopySession?: boolean;
  /** A notice from Canopy itself (sprint 5.7, P4): `from` names Canopy, and there's no session to answer. */
  readonly canopy?: boolean;
}

/**
 * A dialog a waiting hook holds open for Fly's answer (sprint 7.2, P2; ADR 0026), as the adapter read it. Main names a
 * card and a choice and never builds a reply: `reply` does, for a choice this request offers only.
 */
export interface AgentRequest {
  readonly dialog: FlyDialog;
  /** The exact request (P8): the same key the dialog's `fly` event carried. */
  readonly key: string;
  /** A permission prompt's session rules (P4). */
  readonly rules: readonly FlyRule[];
  /** The hook's output for `choice`, or undefined when the request doesn't offer it. */
  reply(choice: FlyChoice): string | undefined;
  /**
   * Sprint 7.4 (P4; ADR 0027): whether the request is inside the limit a full-auto batch's lead may propose an answer
   * for, from the request alone, for a session whose worktree is `worktree`; outside with a reason. An adapter with
   * none keeps every dialog the user's alone.
   */
  screen?(worktree: string): RequestScreen;
}

/** Sprint 7.4 (P4): a request's screen, inside the limit or outside it with why. */
export type RequestScreen =
  { readonly inside: true } | { readonly inside: false; readonly reason: string };

/** How a prompt sent from Fly went (sprint 7.2, P7): submitted, typed but not submitted, or the session went first. */
export type SendOutcome = 'sent' | 'typed' | 'gone';

/** Follows one running session's signals. */
export interface SessionWatcher {
  /** A payload from the hook socket that `sessionOf` matched to this session. */
  hook(payload: Readonly<Record<string, unknown>>): void;
  /**
   * What the session's process printed, as the terminal gets it (T1-18): for a prompt of the agent's own that nothing
   * else signals, such as Claude Code's folder trust (ADR 0003, amended 2026-12-13). An adapter that reads nothing
   * there leaves it out.
   */
  output?(data: string): void;
  /** The session's process ended. Final: later signals are ignored. */
  exit(): void;
  /** Stops any polling. Called after `exit`, or when Canopy drops the session. */
  dispose(): void;
  /**
   * Calls `onReady` once, when the session first takes typed input (sprint 5.2, P5): what Canopy types for the user
   * waits for it. Not before a prompt that drops typed text (Claude Code's folder trust), and never when the session
   * ends first. An adapter that can't tell calls it at once.
   */
  whenReady(onReady: () => void): void;
}

export interface AgentAdapter {
  /** Stable id, e.g. `claude`. */
  readonly id: string;
  /** Shown to the user, e.g. "Claude Code". */
  readonly name: string;
  /** The executable to look up on the user's PATH, unless Settings name another (sprint 2.4). */
  readonly command: string;
  /**
   * Why the user's extra arguments can't be passed to every session, or undefined when they can (sprint 2.4): flags
   * that break what Canopy relies on, such as its own session id or its hooks.
   */
  checkArgs(args: readonly string[]): string | undefined;
  /**
   * Why `prompt` can't be a session's first prompt at launch, or undefined when it can (sprint 5.21, P6a): one the
   * agent would read as something else, such as one of its own commands.
   */
  checkPrompt(prompt: string): string | undefined;
  /** Writes per-run config (e.g. a hook settings file). Called once at startup. */
  prepare(context: AgentContext): Promise<void>;
  /**
   * The arguments and environment for a session with Canopy's id `sessionId`: a new conversation, or with `resume` a
   * saved one (sprint 1.5, P1). Every report the session sends carries `sessionId` (sprint 2.1, P13).
   */
  launch(
    sessionId: string,
    baseEnv: Readonly<Record<string, string | undefined>>,
    options?: LaunchOptions,
  ): LaunchSpec;
  /**
   * Whether a process outside Canopy is running the conversation `conversationId` now: reopening it then would put
   * two processes on one conversation. Undefined when the adapter can't tell.
   */
  openElsewhere(conversationId: string): Promise<boolean | undefined>;
  /**
   * Delivers `message` to a session's inbox, the path its `inbox` event reported (sprint 5.6, ADR 0022): it reaches
   * the session as another session's message, never as the user's, and wakes it when idle. Rejects when the inbox
   * didn't take it. An adapter whose agent has no inbox leaves it out.
   */
  deliver?(inbox: string, message: AgentMessage): Promise<void>;
  /**
   * Types `text` into a session's input through `write`, unsent (sprint 5.17, P1): in the way the agent takes it as
   * typed, never as a paste. `write` answers false once the session is gone, which stops it; the promise answers
   * whether everything was written. Nothing is submitted for the user (T5-55): an ask's first command is the agent's
   * launch prompt since sprint 5.21.
   */
  typeInput(write: (data: string) => boolean, text: string): Promise<boolean>;
  /** Canopy's id for the session a payload from the socket belongs to, or undefined if it isn't this adapter's. */
  sessionOf(payload: Readonly<Record<string, unknown>>): string | undefined;
  /**
   * Sprint 7.2 (P3): whether a payload is the answering hook's, which waits on its connection for main's reply, and
   * the session's secret it carries (the session API's, ADR 0021). Undefined for every other payload. An adapter
   * whose agent can't be answered by a hook leaves it out.
   */
  answering?(payload: Readonly<Record<string, unknown>>): { readonly secret: string } | undefined;
  /** Sprint 7.2 (P2): the request an answering hook's payload holds, or undefined when Fly can't answer it. */
  answerRequest?(payload: Readonly<Record<string, unknown>>): AgentRequest | undefined;
  /**
   * Sprint 7.2 (P7): types `text` as `typeInput` does, then submits it as the user would, and confirms it by
   * `submitted`, which answers whether the session took a prompt of the user's within `ms` (P1 (a): Enter, then once
   * more after 2 s with none). Only for the user's own prompt from a card, in the window.
   */
  sendInput?(
    write: (data: string) => boolean,
    text: string,
    submitted: (ms: number) => Promise<boolean>,
  ): Promise<SendOutcome>;
  /**
   * Starts following a session whose process is `pid`, holding conversation `conversationId` (by default Canopy's
   * id, as for a new session). The state starts as `idle`.
   */
  watch(
    sessionId: string,
    pid: number,
    events: SessionEvents,
    conversationId?: string,
  ): SessionWatcher;
  /** What the first-run checks need of this agent (sprint 4.3, P3); an adapter without it gets only *installed*. */
  readonly firstRun?: AgentFirstRun;
}

/**
 * How the first-run checks (sprint 4.3, P3) tell whether the agent is installed and signed in, and what the user does
 * when it isn't. Each command is the agent's executable with these fixed arguments, never run through a shell.
 */
export interface AgentFirstRun {
  /** Prints the agent's version, e.g. `--version`. */
  readonly versionArgs: readonly string[];
  /** Says whether the agent is signed in, with no network call of its own (P1). */
  readonly signInArgs: readonly string[];
  /** Read from that command's output and exit code: signed in, signed out, or undefined when it can't tell. */
  signedIn(stdout: string, exitCode: number | null): boolean | undefined;
  /** How to install the agent on `platform`. */
  install(platform: NodeJS.Platform): FirstRunFix;
  /** How to sign in. */
  readonly signIn: FirstRunFix;
}
