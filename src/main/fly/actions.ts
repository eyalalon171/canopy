/**
 * T7-20: *Fly*'s card actions as *Activity* rows. Each of the window's calls on a card (*Mark seen*, *Not yet*, an
 * answer, a prompt) records here what main did with it; once that call answered, the window names the card, the action
 * and whether a key or a click gave it, and the row is written from main's own record. An *Open* that calls nothing in
 * main (a dialog's card, a failed setup, Canopy's own items) is written as the window showing the session.
 */
import type { FlyCardAction, FlyVia } from '../../shared/fly';

/** What a card is about, read before the call that may drop it. */
export interface FlyAbout {
  readonly sessionId: string;
  /** A card's kind, or a Canopy item's (`ask`, `held`, `queued`). */
  readonly kind: string;
}

export interface FlyActionsDeps {
  /** The card or Canopy item with the id now, or undefined when none waits. */
  readonly about: (cardId: string) => FlyAbout | undefined;
  /** Writes the row. */
  readonly log: (sessionId: string, text: string) => void;
  readonly now?: () => number;
}

interface Did {
  readonly about: FlyAbout;
  /** The actions this call can be: a turn's *Open* and *Mark seen* both call `seen`. */
  readonly actions: readonly FlyCardAction[];
  readonly text: string;
  readonly at: number;
}

/** How long a call's record waits for the window's word on it. */
export const FLY_DID_MS = 60_000;
/** The most records kept at once, the oldest dropped first. */
const DID_MAX = 200;

const ACTION_WORDS: Readonly<Record<FlyCardAction, string>> = {
  open: 'Open',
  seen: 'Mark seen',
  'not-yet': 'Not yet',
  allow: 'Allow',
  deny: 'Deny',
  rule: 'Session rule',
  answer: 'Answer',
  'keep-planning': 'Keep planning',
  approve: 'Approve',
  'approve-edits': 'Approve, and accept edits',
  reply: 'Reply',
};

const KIND_WORDS: Readonly<Record<string, string>> = {
  'needs-you': 'needs you',
  'turn-ended': 'turn ended',
  'setup-failed': 'setup failed',
  ask: 'ask',
  held: 'held message',
  queued: 'queued messages',
};

/** The row's words: the action, how, the card's kind, and what main did. */
export function actionText(action: FlyCardAction, via: FlyVia, kind: string, did: string): string {
  const how = via === 'key' ? 'by key' : 'by click';
  const card = KIND_WORDS[kind] ?? kind;
  return `${ACTION_WORDS[action]} (${how}) on ${/^[aeiou]/.test(card) ? 'an' : 'a'} ${card} card: ${did}`;
}

export class FlyActions {
  readonly #did = new Map<string, Did>();
  readonly #now: () => number;

  constructor(private readonly deps: FlyActionsDeps) {
    this.#now = deps.now ?? Date.now;
  }

  /** What the card is about now; read it before a call that may drop the card. */
  about(cardId: string): FlyAbout | undefined {
    return this.deps.about(cardId);
  }

  /** A call on a card was answered: what main did, for the action(s) it can be. Nothing when the card was unknown. */
  did(
    cardId: string,
    about: FlyAbout | undefined,
    actions: readonly FlyCardAction[],
    text: string,
  ): void {
    if (about === undefined) return;
    this.#did.delete(cardId);
    this.#did.set(cardId, { about, actions, text, at: this.#now() });
    for (const old of this.#did.keys()) {
      if (this.#did.size <= DID_MAX) break;
      this.#did.delete(old);
    }
  }

  /**
   * The window's word on an action (T7-20): its row, written from the record of the call it made, which it takes. False,
   * and no row, when main knows neither the card nor a call on it.
   */
  logged(cardId: string, action: FlyCardAction, via: FlyVia): boolean {
    const now = this.#now();
    const record = this.#did.get(cardId);
    const fresh =
      record !== undefined && now - record.at <= FLY_DID_MS && record.actions.includes(action)
        ? record
        : undefined;
    if (fresh !== undefined) {
      this.#did.delete(cardId);
      this.deps.log(fresh.about.sessionId, actionText(action, via, fresh.about.kind, fresh.text));
      return true;
    }
    const about = this.deps.about(cardId) ?? record?.about;
    if (about === undefined) return false;
    // A turn's *Open* calls `seen` first; any other *Open* is the window's alone.
    const text =
      action !== 'open' || about.kind === 'turn-ended'
        ? 'no call of it reached main'
        : about.kind === 'setup-failed'
          ? 'the window showed its Setup tab'
          : 'the window showed the session';
    this.deps.log(about.sessionId, actionText(action, via, about.kind, text));
    return true;
  }
}
