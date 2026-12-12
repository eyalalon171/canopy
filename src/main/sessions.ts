/**
 * The sessions Canopy runs: one PTY and one adapter watcher each. Knows nothing agent-specific — the adapter launches
 * them and turns their signals into states (ADR 0004).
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
import type { AgentAdapter, SendCheck, SessionWatcher } from './agents';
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
  exit(exit: SessionExit): void;
}

/** Who may call the session API (sprint 5.4, P2): a secret per launch, forgotten when the session ends. */
export interface SessionSecrets {
  issue(sessionId: string): string;
  forget(sessionId: string): void;
}

interface Running {
  readonly cwd: string;
  /** Called once when the session ends: what waits for it to be ready gives up (sprint 5.17, P4). */
  readonly ended: (() => void)[];
  /** Called once at the session's next submitted prompt: a sent prompt waits for it (T5-41). */
  readonly prompted: (() => void)[];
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
}

/** What Settings say about launching the agent (sprint 2.4, P7), read at each start. */
export interface AgentLaunchSettings {
  /** An executable to run instead of the agent's command on the PATH. */
  readonly executable?: string;
  /** Extra arguments, already split and checked by the adapter. */
  readonly extraArgs?: readonly string[];
}

export class Sessions {
  readonly #running = new Map<string, Running>();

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
        reason: `Couldn't find \`${this.adapter.command}\` on your PATH. Is ${this.adapter.name} installed?`,
      };
    }
    const sessionId = options.resumeId ?? randomUUID();
    if (this.#running.has(sessionId)) {
      return { kind: 'failed', reason: 'That session is already running.' };
    }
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
    });
    let pty: PtySession;
    try {
      pty = new PtySession(
        {
          file: executable,
          args: launch.args,
          cwd: options.cwd,
          env: { ...launch.env },
          cols: options.cols,
          rows: options.rows,
        },
        (data) => {
          this.sink.data(sessionId, data);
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
      prompted: [],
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
            for (const prompted of session.prompted.splice(0)) prompted();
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

  write(sessionId: string, data: string): void {
    this.#running.get(sessionId)?.pty.write(data);
  }

  /**
   * Types `text` into a session once its agent says it takes input (sprint 5.2, P4), and never sends it: nothing runs
   * until the user presses Enter. Dropped when the session ends first. False when it isn't running.
   */
  typeWhenReady(sessionId: string, text: string): boolean {
    if (!this.#running.has(sessionId)) return false;
    void this.whenReady(sessionId).then((ready) => ready && this.typeInto(sessionId, text, false));
    return true;
  }

  /**
   * True once the session's agent says it takes input (sprint 5.2, P5), or false when it ends first or isn't running
   * (sprint 5.17, P4).
   */
  whenReady(sessionId: string): Promise<boolean> {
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
   * Types `text` into a running session now, as its agent takes typed input, and with `send` submits it (sprint 5.17,
   * P1, P4). False when the session isn't running, or ended before it was all written.
   */
  typeInto(sessionId: string, text: string, send: boolean): Promise<boolean> {
    const session = this.#running.get(sessionId);
    if (session === undefined) return Promise.resolve(false);
    const write = (data: string): boolean => {
      if (this.#running.get(sessionId) !== session) return false;
      session.pty.write(data);
      return true;
    };
    return this.adapter.typeInput(write, text, send, send ? sendCheck(session) : undefined);
  }

  resize(sessionId: string, cols: number, rows: number): void {
    this.#running.get(sessionId)?.pty.resize(cols, rows);
  }

  /** Whether any session runs in folder `cwd`. */
  runningIn(cwd: string): boolean {
    for (const session of this.#running.values()) if (session.cwd === cwd) return true;
    return false;
  }

  has(sessionId: string): boolean {
    return this.#running.has(sessionId);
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

  /** Ends one session's process, as closing its terminal would. */
  async stop(sessionId: string): Promise<void> {
    await this.#running.get(sessionId)?.pty.kill();
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.#running.values()].map((s) => s.pty.kill()));
  }
}

/**
 * A sent prompt's check (T5-41): the session's next submitted prompt, as its watcher reports it, and whether it still
 * waits at its input. A session that ends meanwhile answers false to both.
 */
function sendCheck(session: Running): SendCheck {
  return {
    listen() {
      let done: ((submitted: boolean) => void) | undefined;
      const submitted = new Promise<boolean>((resolve) => {
        done = resolve;
      });
      const settle = (value: boolean) => () => {
        done?.(value);
      };
      session.prompted.push(settle(true));
      session.ended.push(settle(false));
      return (ms) => {
        const timer = setTimeout(settle(false), ms);
        return submitted.finally(() => {
          clearTimeout(timer);
        });
      };
    },
    waitsForInput: () => session.watcher.waitsForInput?.() ?? Promise.resolve(undefined),
  };
}
