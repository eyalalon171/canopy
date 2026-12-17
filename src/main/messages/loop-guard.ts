/**
 * The loop guard (sprint 7.3, P5; ADR 0022, amended): two sessions that keep waking each other with messages, with no
 * turn from the user in either, get their next message held for the user's *Deliver*.
 *
 * - **A wake** is a message from one session delivered to the other. A message's turn is one Claude Code submits
 *   itself, in its `<cross-session-message>` wrapper (the saved `inbox-post` runs; sprint 7.3's P1), so it's counted
 *   at its delivery. One posted while the receiver is mid-turn joins that turn rather than starting one, and counts
 *   all the same: the guard holds no later than it should.
 * - **Every pair counts on its own**, both directions together, leads and Canopy's own session included.
 * - **A lead and a worker of its own batch** are held only after `BATCH_LOOP_LIMIT` wakes (T5-131, maintainer,
 *   2026-12-17): trading a conflict's fix, they wake each other more than 3 times as the batch's work, not a loop. Every
 *   other pair, two workers of one batch included, keeps `LOOP_LIMIT`.
 * - **A turn from the user** in either session starts the pair's count again: a prompt the adapter reports as the
 *   user's, never a message, a subagent's hand-back or a background task's end (`isUserPrompt`). So does the user's
 *   *Deliver* of a message between them.
 * - **Canopy's own notices** (the app's, `CANOPY_SENDER`) are no session's, and count for no pair.
 *
 * In memory only: a restart starts every count again.
 */

/** How many wakes between two sessions, with no turn from the user in either, before their next message is held. */
export const LOOP_LIMIT = 3;

/**
 * T5-131: how many for a repo's lead and a worker of its own batch, either way. In the second batch of 2026-12-16 a lead
 * and a worker trading a conflict's fix woke each other 3 times, and 3 of the lead's 10 messages waited for *Deliver*.
 */
export const BATCH_LOOP_LIMIT = 10;

/** A pair's key: the two ids in order, so A→B and B→A count together. */
function pairOf(a: string, b: string): string {
  return a < b ? `${a}\n${b}` : `${b}\n${a}`;
}

export class LoopGuard {
  readonly #wakes = new Map<string, number>();

  /** A message from `from` was delivered to `to`. */
  delivered(from: string, to: string): void {
    const pair = pairOf(from, to);
    this.#wakes.set(pair, (this.#wakes.get(pair) ?? 0) + 1);
  }

  /** How many times `a` and `b` woke each other since the user's last turn in either. */
  wakes(a: string, b: string): number {
    return this.#wakes.get(pairOf(a, b)) ?? 0;
  }

  /** Whether the next message between `a` and `b` is held: `limit` is `BATCH_LOOP_LIMIT` for a lead and its worker. */
  holds(a: string, b: string, limit: number = LOOP_LIMIT): boolean {
    return this.wakes(a, b) >= limit;
  }

  /** A turn from the user in `sessionId`: every pair with it starts again. */
  userTurn(sessionId: string): void {
    for (const pair of [...this.#wakes.keys()])
      if (pair.split('\n').includes(sessionId)) this.#wakes.delete(pair);
  }

  /** The user delivered a held message between `a` and `b`: their count starts again. */
  released(a: string, b: string): void {
    this.#wakes.delete(pairOf(a, b));
  }
}

/** Why a message is held by the guard, for the log and the sender: "held by the loop guard: A and B woke…". */
export function loopNote(a: string, b: string, wakes: number): string {
  return `held by the loop guard: ${a} and ${b} woke each other ${String(wakes)} times without you`;
}
