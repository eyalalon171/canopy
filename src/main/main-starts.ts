/**
 * Sessions main starts (sprint 5.11, P2): a confirmed `start_session`, and 5.14's session in each added worktree. Only
 * the window can start a session, since the terminal's size is the window's, so main keeps what it wants started under
 * a ticket and asks the window, which starts it as it starts any other and hands the ticket back. Main then names the
 * session and types its prompt; an ask's prompt is sent too (sprint 5.17, P4). A ticket is taken once; the window
 * never sees the name or prompt.
 */
import { randomUUID } from 'node:crypto';

/** A session main wants started. */
export interface MainStart {
  readonly repoPath: string;
  /** The repo's own folder or one of its worktrees, checked again when the window starts it. */
  readonly folder: string;
  /** Passed with `-n`, kept in `sessions.json`. */
  readonly name?: string;
  /** Typed once the agent is ready for input; sent only with `send`. */
  readonly prompt?: string;
  /**
   * Sent, not only typed, once the agent is ready and the worktree's setup script passed (sprint 5.17, P4): an ask's
   * first command, which the user saw in full when they confirmed it.
   */
  readonly send?: true;
  /** The session whose ask started this one: told when its first command isn't sent (P4a). */
  readonly askedBy?: string;
  /**
   * Sprint 5.18 (P4): the session whose ask started this one for a plan item, in a new worktree: its branch joins that
   * session's batch, whose lead it is or becomes. Set whether or not the ask sent a first command.
   */
  readonly joinsBatchOf?: string;
  /**
   * `false`: its card doesn't take the selection (sprint 5.14's start in an added worktree), so keys the user is typing
   * in another session stay there. Selected by default, as a confirmed ask's session is.
   */
  readonly select?: false;
}

/** How a start main asked for went (sprint 5.17, P3): the session and its name, or why there's none. */
export type MainStartOutcome =
  | {
      readonly kind: 'started';
      readonly sessionId: string;
      readonly name?: string;
      /** T5-59: why a start for a plan item joined no lead's batch, when it was to join one. */
      readonly joinsNoBatch?: string;
    }
  | { readonly kind: 'failed'; readonly reason: string };

/** How long a ticket waits for the window: a start it never made is forgotten. */
export const TICKET_MS = 60_000;

export class MainStarts {
  readonly #tickets = new Map<string, { readonly start: MainStart; readonly at: number }>();
  /** Who waits on each ticket's outcome, until it's settled (sprint 5.17, P3). */
  readonly #waiting = new Map<string, (outcome: MainStartOutcome) => void>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = randomUUID,
  ) {}

  /** Keeps `start` under a new ticket, for the window to hand back. */
  add(start: MainStart): string {
    this.#forgetOld();
    const ticket = this.newId();
    this.#tickets.set(ticket, { start, at: this.now() });
    return ticket;
  }

  /** How the start under `ticket` goes: answered once the window started it, or it failed or was never made. */
  outcome(ticket: string): Promise<MainStartOutcome> {
    if (!this.#tickets.has(ticket))
      return Promise.resolve({ kind: 'failed', reason: 'the start is no longer waiting' });
    return new Promise((resolve) => {
      this.#waiting.set(ticket, resolve);
    });
  }

  /** The window's start under `ticket` ended so: whoever waits on it hears. */
  settle(ticket: string, outcome: MainStartOutcome): void {
    const waiting = this.#waiting.get(ticket);
    this.#waiting.delete(ticket);
    waiting?.(outcome);
  }

  /** The start a ticket names, once: undefined when it's unknown, taken or too old. */
  take(ticket: string): MainStart | undefined {
    this.#forgetOld();
    const kept = this.#tickets.get(ticket);
    this.#tickets.delete(ticket);
    return kept?.start;
  }

  #forgetOld(): void {
    const now = this.now();
    for (const [ticket, kept] of this.#tickets) {
      if (now - kept.at <= TICKET_MS) continue;
      this.#tickets.delete(ticket);
      this.settle(ticket, { kind: 'failed', reason: 'Canopy’s window never started it' });
    }
  }
}
