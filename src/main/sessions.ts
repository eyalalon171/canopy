/**
 * The sessions Canopy runs: one PTY and one adapter watcher each. Knows nothing agent-specific — the adapter launches
 * them and turns their signals into states (ADR 0004). A session may be held (sprint 5.21, P2): it exists, with its id,
 * folder and size, but its agent starts only when `launch` is called, so an ask's first command can wait on the
 * worktree's setup script and still reach the agent as its launch's prompt.
 */
import { randomUUID } from 'node:crypto';

import type {
  ConversationStart,
  PlanLimits,
  SessionExit,
  SessionLink,
  SessionState,
  SessionUsage,
} from '../shared/api';
import type { TurnRecord } from '../shared/activity';
import type { FlyEvent } from '../shared/fly'; // sprint 7.1
import type { AgentAdapter, AgentRequest, SendOutcome, SessionWatcher } from './agents';
import type { HookConnection, HookWaiter } from './hook-listener'; // sprint 7.2
import { PtySession } from './pty-session';

/** Where a session's output and changes go: the window, in the app. */
export interface SessionSink {
  data(sessionId: string, data: string): void;
  state(sessionId: string, state: SessionState): void;
  prompt(sessionId: string, text: string): void;
  /** `pullRequestUrl` is kept in main, never sent to the window (sprint 2.11, P7). */
  usage(
    sessionId: string,
    usage: SessionUsage,
    limits: PlanLimits | undefined,
    pullRequestUrl?: string,
  ): void;
  /** The session now holds another conversation: the one to resume (sprint 2.1, P13). */
  conversation(sessionId: string, conversationId: string): void;
  /** The session's inbox, for 5.6's messages (sprint 5.4, P6). */
  inbox(sessionId: string, path: string): void;
  /** A link the session made (sprint 2.12, P2). `url` is kept in main, never sent to the window. */
  link(sessionId: string, link: SessionLink, url: string): void;
  /** The conversation the session holds from its start, new or resumed (T2-29). */
  conversationStart(sessionId: string, start: ConversationStart): void;
  /** The session is about to edit a file, by its absolute path (sprint 5.12, P2). */
  edit(sessionId: string, path: string): void;
  /** A turn's record, for *Activity* (sprint 5.19, P2): again under its id when it changes. */
  turn(sessionId: string, record: TurnRecord): void;
  /** What Fly shows beyond the state (sprint 7.1, P3): a dialog that waits, a task made or done. */
  fly(sessionId: string, event: FlyEvent): void;
  /**
   * Sprint 7.2 (P3): an answering hook of a running session waits for Fly's answer to `request`. The sink replies on
   * `waiter`, or closes it with no decision.
   */
  waiting?(sessionId: string, request: AgentRequest, waiter: HookWaiter): void;
  exit(exit: SessionExit): void;
}

/** Who may call the session API (sprint 5.4, P2): a secret per launch, forgotten when the session ends. */
export interface SessionSecrets {
  issue(sessionId: string): string;
  forget(sessionId: string): void;
  /** Whether `secret` is the session's current one (sprint 7.2: the answering hook carries it too). */
  verify(sessionId: string, secret: string): boolean;
}

interface Running {
  readonly cwd: string;
  /** Called once when the session ends: what waits for it to be ready gives up (sprint 5.17, P4). */
  readonly ended: (() => void)[];
  readonly pty: PtySession;
  readonly watcher: SessionWatcher;
  state: SessionState;
}

export type StartResult =
  | { readonly kind: 'started'; readonly sessionId: string }
  | { readonly kind: 'failed'; readonly reason: string };

export interface StartOptions {
  readonly cwd: string;
  readonly cols: number;
  readonly rows: number;
  /** Reopen this saved session, keeping Canopy's id for it, instead of starting a new one (sprint 1.5). */
  readonly resumeId?: string;
  /** The conversation it resumes, when it isn't `resumeId`: the session switched to another (sprint 2.1, P13). */
  readonly conversationId?: string;
  /** The session's repo has *Workflow plugin* on (sprint 5.3). */
  readonly workflow?: boolean;
  /** The name Canopy gives the session (sprint 5.4, P5): a session from the plan's, kept when it reopens. */
  readonly name?: string;
  /**
   * Its first prompt, passed to the agent at launch (sprint 5.21, P1); never with `resumeId` (P5). A held session takes
   * the one `launch` gives instead.
   */
  readonly prompt?: string;
  /** Hold it: the agent starts only at `launch` (sprint 5.21, P2), with the prompt `launch` gives, if any. */
  readonly hold?: true;
  /** The permission mode its repo's sessions start in (sprint 7.5, P2); none passes the user's own default. */
  readonly permissionMode?: string;
  /** Its repo has *Ask with options* on (T5-116): the adapter adds its ask line. */
  readonly askWithOptions?: true;
}

/** A held session (sprint 5.21, P2): what its launch needs, and who waits for it to launch or end. */
interface Held {
  readonly options: StartOptions;
  readonly executable: string;
  readonly extraArgs: readonly string[] | undefined;
  cols: number;
  rows: number;
  /** Called once when it launches (true) or ends first (false). */
  readonly waiting: ((launched: boolean) => void)[];
}

/** What Settings say about launching the agent (sprint 2.4, P7), read at each start. */
export interface AgentLaunchSettings {
  /** An executable to run instead of the agent's command on the PATH. */
  readonly executable?: string;
  /** Extra arguments, already split and checked by the adapter. */
  readonly extraArgs?: readonly string[];
  /** Sprint 7.1 (P10): turn on the agent's task tools, unless the user's environment already sets them. */
  readonly taskTools?: boolean;
}

export class Sessions {
  readonly #running = new Map<string, Running>();
  readonly #held = new Map<string, Held>();

  constructor(
    private readonly adapter: AgentAdapter,
    private readonly sink: SessionSink,
    private readonly findExecutable: (command: string) => Promise<string | undefined>,
    private readonly baseEnv: Readonly<Record<string, string | undefined>> = process.env,
    private readonly launchSettings: () => AgentLaunchSettings = () => ({}),
    /** The session API's callers (sprint 5.4): none when this run has no API. */
    private readonly secrets?: SessionSecrets,
  ) {}

  async start(options: StartOptions): Promise<StartResult> {
    const { executable: chosen, extraArgs } = this.launchSettings();
    const executable = chosen ?? (await this.findExecutable(this.adapter.command));
    if (executable === undefined) {
      return {
        kind: 'failed',
        reason: `Couldn't find ${this.adapter.command} on your PATH. Is ${this.adapter.name} installed?`,
      };
    }
    const sessionId = options.resumeId ?? randomUUID();
    if (this.has(sessionId)) {
      return { kind: 'failed', reason: 'That session is already running.' };
    }
    if (options.hold === true) {
      this.#held.set(sessionId, {
        options,
        executable,
        extraArgs,
        cols: options.cols,
        rows: options.rows,
        waiting: [],
      });
      return { kind: 'started', sessionId };
    }
    const size = { cols: options.cols, rows: options.rows };
    return this.#spawn(sessionId, options, executable, extraArgs, size, options.prompt);
  }

  /**
   * Starts a held session's agent (sprint 5.21, P2), with `prompt` as its first prompt when given. False when it isn't
   * held (it ended, or launched already) or its agent couldn't start, which ends it.
   */
  launch(sessionId: string, prompt?: string): boolean {
    const held = this.#held.get(sessionId);
    if (held === undefined) return false;
    this.#held.delete(sessionId);
    const size = { cols: held.cols, rows: held.rows };
    const result = this.#spawn(
      sessionId,
      held.options,
      held.executable,
      held.extraArgs,
      size,
      prompt,
    );
    const launched = result.kind === 'started';
    for (const waiting of held.waiting.splice(0)) waiting(launched);
    if (!launched) this.sink.exit({ sessionId, exitCode: 1, signal: undefined });
    return launched;
  }

  /** Whether the session is held, its agent not started yet (sprint 5.21, P2). */
  isHeld(sessionId: string): boolean {
    return this.#held.has(sessionId);
  }

  #spawn(
    sessionId: string,
    options: StartOptions,
    executable: string,
    extraArgs: readonly string[] | undefined,
    { cols, rows }: { readonly cols: number; readonly rows: number },
    prompt: string | undefined,
  ): StartResult {
    const apiSecret = this.secrets?.issue(sessionId);
    const launch = this.adapter.launch(sessionId, this.baseEnv, {
      ...(options.resumeId === undefined
        ? {}
        : { resume: options.conversationId ?? options.resumeId }),
      cwd: options.cwd,
      ...(extraArgs === undefined ? {} : { extraArgs }),
      ...(options.workflow === true ? { workflow: true } : {}),
      ...(apiSecret === undefined ? {} : { apiSecret }),
      ...(options.name === undefined ? {} : { name: options.name }),
      // 5.21 (P1, P5): the first prompt belongs to a new conversation's launch only.
      ...(prompt === undefined || options.resumeId !== undefined ? {} : { prompt }),
      ...(options.permissionMode === undefined ? {} : { permissionMode: options.permissionMode }), // 7.5
      ...(options.askWithOptions === true ? { askWithOptions: true } : {}), // T5-116
      // 7.1 (P10): read at the launch itself, a held session's included.
      ...(this.launchSettings().taskTools === true ? { taskTools: true } : {}),
    });
    let pty: PtySession;
    try {
      pty = new PtySession(
        {
          file: executable,
          args: launch.args,
          cwd: options.cwd,
          env: { ...launch.env },
          cols,
          rows,
        },
        (data) => {
          this.sink.data(sessionId, data);
          // T1-18: the adapter reads it for a prompt nothing else signals (Claude Code's folder trust).
          this.#running.get(sessionId)?.watcher.output?.(data);
        },
      );
    } catch (error) {
      this.secrets?.forget(sessionId);
      return {
        kind: 'failed',
        reason: `Couldn't start ${this.adapter.name}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    const session: Running = {
      cwd: options.cwd,
      ended: [],
      pty,
      state: 'idle',
      watcher: this.adapter.watch(
        sessionId,
        pty.pid,
        {
          state: (state) => {
            session.state = state;
            this.sink.state(sessionId, state);
          },
          prompt: (text) => {
            this.sink.prompt(sessionId, text);
          },
          usage: (usage, limits, pullRequestUrl) => {
            this.sink.usage(sessionId, usage, limits, pullRequestUrl);
          },
          conversation: (conversationId) => {
            this.sink.conversation(sessionId, conversationId);
          },
          inbox: (path) => {
            this.sink.inbox(sessionId, path);
          },
          link: (link, url) => {
            this.sink.link(sessionId, link, url);
          },
          conversationStart: (start) => {
            this.sink.conversationStart(sessionId, start);
          },
          edit: (path) => {
            this.sink.edit(sessionId, path);
          },
          turn: (record) => {
            this.sink.turn(sessionId, record); // 5.19
          },
          fly: (event) => {
            this.sink.fly(sessionId, event); // 7.1
          },
        },
        options.resumeId === undefined ? undefined : (options.conversationId ?? options.resumeId),
      ),
    };
    this.#running.set(sessionId, session);
    void pty.exited.then(({ exitCode, signal }) => {
      // The exit is final whatever the hooks last said: a killed session never stays "working".
      session.watcher.exit();
      session.watcher.dispose();
      this.#running.delete(sessionId);
      for (const ended of session.ended.splice(0)) ended();
      this.secrets?.forget(sessionId);
      this.sink.exit({ sessionId, exitCode, signal });
    });
    return { kind: 'started', sessionId };
  }

  /** A hook payload from the socket; dropped unless it belongs to a running session. */
  hook(payload: Readonly<Record<string, unknown>>): void {
    const sessionId = this.adapter.sessionOf(payload);
    if (sessionId !== undefined) this.#running.get(sessionId)?.watcher.hook(payload);
  }

  /**
   * Sprint 7.2 (P3): an answering hook's payload. Held for Fly's answer when it is a running session's, carries that
   * session's secret and asks what Fly can answer; any other is answered at once with no decision, which leaves the
   * dialog to the terminal. Never passed to the watcher: the forwarder beside it reports the same request. False when
   * the payload isn't an answering hook's.
   */
  answering(payload: Readonly<Record<string, unknown>>, connection: HookConnection): boolean {
    const answering = this.adapter.answering?.(payload);
    if (answering === undefined) return false;
    const waiter = connection.hold();
    const sessionId = this.adapter.sessionOf(payload);
    const request = this.adapter.answerRequest?.(payload);
    if (
      sessionId === undefined ||
      !this.#running.has(sessionId) ||
      this.secrets?.verify(sessionId, answering.secret) !== true ||
      request === undefined ||
      this.sink.waiting === undefined
    ) {
      waiter.reply();
      return true;
    }
    this.sink.waiting(sessionId, request, waiter);
    return true;
  }

  /**
   * Sprint 7.2 (P7): the user's prompt from a Fly card, typed, submitted and confirmed by `submitted`, as its adapter
   * sends one. `gone` when the session isn't running or ended first, or its adapter can't send.
   */
  sendInput(
    sessionId: string,
    text: string,
    submitted: (ms: number) => Promise<boolean>,
  ): Promise<SendOutcome> {
    const session = this.#running.get(sessionId);
    if (session === undefined || this.adapter.sendInput === undefined) {
      return Promise.resolve('gone');
    }
    const write = (data: string): boolean => {
      if (this.#running.get(sessionId) !== session) return false;
      session.pty.write(data);
      return true;
    };
    return this.adapter.sendInput(write, text, submitted);
  }

  /** Sprint 7.2 (P8): a running session's state now, or undefined when it isn't running. */
  stateOf(sessionId: string): SessionState | undefined {
    return this.#running.get(sessionId)?.state;
  }

  /** Keys for a session's agent; dropped while it is held (sprint 5.21), since nothing reads them yet. */
  write(sessionId: string, data: string): void {
    this.#running.get(sessionId)?.pty.write(data);
  }

  /**
   * Types `text` into a session once its agent says it takes input (sprint 5.2, P4), and never sends it: nothing runs
   * until the user presses Enter. Dropped when the session ends first. False when it isn't running.
   */
  typeWhenReady(sessionId: string, text: string): boolean {
    if (!this.has(sessionId)) return false;
    void this.whenReady(sessionId).then((ready) => ready && this.typeInto(sessionId, text));
    return true;
  }

  /**
   * True once the session's agent says it takes input (sprint 5.2, P5), or false when it ends first or isn't running
   * (sprint 5.17, P4).
   */
  whenReady(sessionId: string): Promise<boolean> {
    // 5.21: a held session is ready once it launched and its agent takes input.
    const held = this.#held.get(sessionId);
    if (held !== undefined) {
      return new Promise((resolve) => {
        held.waiting.push((launched) => {
          resolve(launched ? this.whenReady(sessionId) : false);
        });
      });
    }
    const session = this.#running.get(sessionId);
    if (session === undefined) return Promise.resolve(false);
    return new Promise((resolve) => {
      session.ended.push(() => {
        resolve(false);
      });
      session.watcher.whenReady(() => {
        resolve(this.#running.get(sessionId) === session);
      });
    });
  }

  /**
   * Types `text` into a running session now, as its agent takes typed input, and never sends it (sprint 5.17, P1;
   * T5-55): nothing runs until the user presses Enter. False when the session isn't running, or ended before it was
   * all written.
   */
  typeInto(sessionId: string, text: string): Promise<boolean> {
    const session = this.#running.get(sessionId);
    if (session === undefined) return Promise.resolve(false);
    const write = (data: string): boolean => {
      if (this.#running.get(sessionId) !== session) return false;
      session.pty.write(data);
      return true;
    };
    return this.adapter.typeInput(write, text);
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const held = this.#held.get(sessionId);
    if (held !== undefined) {
      held.cols = cols;
      held.rows = rows;
      return;
    }
    this.#running.get(sessionId)?.pty.resize(cols, rows);
  }

  /** Whether any session runs in folder `cwd`, a held one included (sprint 5.21). */
  runningIn(cwd: string): boolean {
    for (const session of this.#running.values()) if (session.cwd === cwd) return true;
    for (const held of this.#held.values()) if (held.options.cwd === cwd) return true;
    return false;
  }

  /** Whether the session runs, or is held (sprint 5.21). */
  has(sessionId: string): boolean {
    return this.#running.has(sessionId) || this.#held.has(sessionId);
  }

  /** How many sessions are mid-turn, have background work, or wait on the user: what quitting would interrupt. */
  busyCount(): number {
    let count = 0;
    for (const session of this.#running.values()) {
      if (
        session.state === 'working' ||
        session.state === 'background' ||
        session.state === 'needs_you'
      ) {
        count += 1;
      }
    }
    return count;
  }

  /** Ends one session's process, as closing its terminal would; a held one ends with none started (sprint 5.21, P4). */
  async stop(sessionId: string): Promise<void> {
    if (this.#endHeld(sessionId)) return;
    await this.#running.get(sessionId)?.pty.kill();
  }

  async stopAll(): Promise<void> {
    for (const sessionId of [...this.#held.keys()]) this.#endHeld(sessionId);
    await Promise.all([...this.#running.values()].map((s) => s.pty.kill()));
  }

  /** Ends a held session (sprint 5.21, P4): what waits on it gives up, and it exits as a closed terminal's does. */
  #endHeld(sessionId: string): boolean {
    const held = this.#held.get(sessionId);
    if (held === undefined) return false;
    this.#held.delete(sessionId);
    for (const waiting of held.waiting.splice(0)) waiting(false);
    this.sink.exit({ sessionId, exitCode: 0, signal: undefined });
    return true;
  }
}
