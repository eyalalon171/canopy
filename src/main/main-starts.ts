/**
 * Sessions main starts (sprint 5.11, P2): a confirmed `start_session`, and 5.14's session in each added worktree. Only
 * the window can start a session, since the terminal's size is the window's, so main keeps what it wants started under
 * a ticket and asks the window, which starts it as it starts any other and hands the ticket back. Main then names the
 * session and types its prompt, never sending it. A ticket is taken once; the window never sees the name or prompt.
 */
import { randomUUID } from 'node:crypto';

/** A session main wants started. */
export interface MainStart {
  readonly repoPath: string;
  /** The repo's own folder or one of its worktrees, checked again when the window starts it. */
  readonly folder: string;
  /** Passed with `-n`, kept in `sessions.json`. */
  readonly name?: string;
  /** Typed once the agent is ready for input, never sent. */
  readonly prompt?: string;
  /**
   * `false`: its card doesn't take the selection (sprint 5.14's start in an added worktree), so keys the user is typing
   * in another session stay there. Selected by default, as a confirmed ask's session is.
   */
  readonly select?: false;
}

/** How long a ticket waits for the window: a start it never made is forgotten. */
export const TICKET_MS = 60_000;

export class MainStarts {
  readonly #tickets = new Map<string, { readonly start: MainStart; readonly at: number }>();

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
      if (now - kept.at > TICKET_MS) this.#tickets.delete(ticket);
    }
  }
}
