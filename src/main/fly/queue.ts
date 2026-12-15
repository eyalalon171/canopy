/**
 * Fly's queue (sprint 7.1, P4 and P5), kept in main: a card for each of Claude's dialogs that waits on the user, for
 * each turn the user started that ended, and for each session whose setup script failed, with the *Later* fold.
 * Canopy's own items (asks, held and queued messages) are listed by the window from the same list 5.25's dock reads
 * (`waitingItems`), so the two never differ; their *Later* is kept here by key, as every card's is.
 *
 * Each card's leave rule (P4, the sprint's *Decisions at planning*):
 * - *needs you*: when its session's light leaves *needs you*, whoever answered;
 * - *turn ended*: when the window shows the turn looked at (*seen*), on the card's own *Open* or *Mark seen* whatever
 *   the session does now (T7-13), when the user starts a turn, or at the session's end. A turn started by a message, a
 *   task's end or a subagent's report makes none; one that ends while the user's card waits puts its reply and time on
 *   that card (T7-13), as the session's light is that turn's;
 * - *setup failed*: when the user starts a turn, its setup passes, or the session ends.
 * A card in *Later* comes back by itself when its session does anything new (a new question, a turn ends, a message
 * or an ask), or when the user picks it.
 */
import type { TurnRecord } from '../../shared/activity';
import type { RestingLight, SessionState } from '../../shared/api';
import { FLY_DIALOG_MAX, type FlyCard, type FlyDialog } from '../../shared/fly';

/** The endings of a user's turn that leave it waiting for the next prompt. A failed one is a *needs you*. */
const ENDED: ReadonlySet<TurnRecord['ending']> = new Set(['done', 'background', 'stopped']);

/** The longest field of a cut question, so many questions still fit. */
const QUESTION_FIELD_MAX = 2000;

/** A dialog cut to `FLY_DIALOG_MAX` (P4), or undefined when it fits. */
export function cutDialog(dialog: FlyDialog, max = FLY_DIALOG_MAX): FlyDialog | undefined {
  if (JSON.stringify(dialog).length <= max) return undefined;
  switch (dialog.kind) {
    case 'permission':
      return { kind: 'permission', tool: dialog.tool, input: dialog.input.slice(0, max) };
    case 'plan':
      return { kind: 'plan', plan: dialog.plan.slice(0, max) };
    case 'question': {
      const cut = (text: string) => text.slice(0, QUESTION_FIELD_MAX);
      const questions: FlyDialog & { kind: 'question' } = {
        kind: 'question',
        questions: dialog.questions.map((q) => ({
          question: cut(q.question),
          ...(q.header === undefined ? {} : { header: cut(q.header) }),
          options: q.options.slice(0, 20).map((o) => ({
            label: cut(o.label),
            ...(o.description === undefined ? {} : { description: cut(o.description) }),
          })),
          multiSelect: q.multiSelect,
        })),
      };
      // Still too long: the first questions that fit.
      while (questions.questions.length > 1 && JSON.stringify(questions).length > max) {
        (questions.questions as unknown[]).pop();
      }
      return questions;
    }
  }
}

export interface FlyQueueDeps {
  /** Something in the queue changed: the window gets it again. */
  readonly changed: () => void;
  /**
   * The session a Canopy item waits on, by its key (`ask:<id>`, `held:<id>`, `queued:<session>`), or undefined when
   * no such item waits now: *Not yet* on it is refused, and its *Later* entry goes.
   */
  readonly canopyItem: (key: string) => string | undefined;
  readonly now?: () => number;
}

export class FlyQueue {
  readonly #cards = new Map<string, FlyCard>();
  /** A dialog reported just before the *needs you* that shows it (the adapter reports it first), with its request. */
  readonly #pending = new Map<string, { dialog: FlyDialog; request?: string }>();
  /** *Later*: card id → its session. */
  readonly #later = new Map<string, string>();
  /**
   * When the window last showed each session *seen* (main's clock): a turn that ended before it was looked at, so its
   * record, which can come after the report (5.19 sends it again as its cost arrives), makes no card.
   */
  readonly #seenAt = new Map<string, number>();
  #n = 0;
  readonly #now: () => number;

  constructor(private readonly deps: FlyQueueDeps) {
    this.#now = deps.now ?? Date.now;
  }

  #of(sessionId: string, kind: FlyCard['kind']): FlyCard | undefined {
    for (const card of this.#cards.values()) {
      if (card.sessionId === sessionId && card.kind === kind) return card;
    }
    return undefined;
  }

  #drop(card: FlyCard | undefined): boolean {
    if (card === undefined) return false;
    this.#cards.delete(card.id);
    this.#later.delete(card.id);
    return true;
  }

  /** The session did something new: its cards in *Later* come back (P5). True when any did. */
  #back(sessionId: string): boolean {
    let back = false;
    for (const [id, session] of [...this.#later]) {
      if (session === sessionId) {
        this.#later.delete(id);
        back = true;
      }
    }
    return back;
  }

  #withDialog(card: FlyCard, dialog: FlyDialog, request?: string): FlyCard {
    const cut = cutDialog(dialog);
    const rest: FlyCard = {
      id: card.id,
      sessionId: card.sessionId,
      kind: card.kind,
      at: card.at,
      ...(request === undefined ? {} : { request }), // 7.2, P8
    };
    return cut === undefined ? { ...rest, dialog } : { ...rest, dialog: cut, cut: true };
  }

  /** The dialog a session waits on, as its adapter read it (P3), with the exact request it shows (7.2, P8). */
  dialog(sessionId: string, dialog: FlyDialog, request?: string): void {
    const card = this.#of(sessionId, 'needs-you');
    if (card === undefined) {
      this.#pending.set(sessionId, request === undefined ? { dialog } : { dialog, request });
      return;
    }
    // A question's `PermissionRequest` after its `PreToolUse`, or a new prompt while one waits: the latest is shown.
    this.#cards.set(card.id, this.#withDialog(card, dialog, request));
    this.deps.changed();
  }

  /** Sprint 7.2: a card by its id. */
  card(id: string): FlyCard | undefined {
    return this.#cards.get(id);
  }

  /** The session's state changed. */
  state(sessionId: string, state: SessionState): void {
    if (state === 'exited') {
      this.ended(sessionId);
      return;
    }
    let changed = false;
    if (state === 'needs_you') {
      if (this.#of(sessionId, 'needs-you') === undefined) {
        this.#n += 1;
        const base: FlyCard = {
          id: `needs:${sessionId}:${String(this.#n)}`,
          sessionId,
          kind: 'needs-you',
          at: this.#now(),
        };
        const pending = this.#pending.get(sessionId);
        this.#pending.delete(sessionId);
        const card =
          pending === undefined ? base : this.#withDialog(base, pending.dialog, pending.request);
        this.#cards.set(card.id, card);
        this.#back(sessionId);
        changed = true;
      }
    } else {
      this.#pending.delete(sessionId);
      changed = this.#drop(this.#of(sessionId, 'needs-you'));
    }
    if (changed) this.deps.changed();
  }

  /** The user started a turn (a prompt the agent didn't submit itself). */
  prompt(sessionId: string): void {
    const a = this.#drop(this.#of(sessionId, 'turn-ended'));
    const b = this.#drop(this.#of(sessionId, 'setup-failed'));
    if (a || b) this.deps.changed();
  }

  /** A turn's record (5.19), again under its id when it changes. */
  turn(sessionId: string, record: TurnRecord): void {
    const back = this.#back(sessionId);
    const fromUser = record.from === undefined || record.from === 'user';
    const old = this.#of(sessionId, 'turn-ended');
    // A message's, a task's or a subagent's turn makes no card, and puts its reply on the user's card when one waits.
    if (!ENDED.has(record.ending) || (!fromUser && old === undefined)) {
      if (back) this.deps.changed();
      return;
    }
    const id = `ended:${sessionId}:${record.id}`;
    // A record of a turn older than the card's, late or updated (a later cost), leaves the newer reply on it (T7-13).
    if (old !== undefined && old.id !== id && record.endedAt < old.at) {
      if (back) this.deps.changed();
      return;
    }
    if (old !== undefined && old.id !== id) this.#drop(old);
    // A turn already looked at, its record late or updated (a later cost), makes no card.
    if (old === undefined && record.endedAt <= (this.#seenAt.get(sessionId) ?? -Infinity)) {
      if (back) this.deps.changed();
      return;
    }
    this.#cards.set(id, {
      id,
      sessionId,
      kind: 'turn-ended',
      at: old?.id === id ? old.at : record.endedAt,
      ...(record.reply === undefined ? {} : { reply: record.reply }),
    });
    this.deps.changed();
  }

  /** The window's light for a session at rest (T2-30): *seen* means its ended turn was looked at. */
  windowLight(sessionId: string, light: RestingLight): void {
    if (light !== 'seen') return;
    this.#seenAt.set(sessionId, this.#now());
    const card = this.#of(sessionId, 'turn-ended');
    if (card === undefined) return;
    this.#drop(card);
    this.deps.changed();
  }

  /**
   * A *turn ended* card's *Open* or *Mark seen* (T7-13): the card goes, and its turn counts as looked at, whatever the
   * session does now. The window's *seen* comes only at rest, which a session working on a message's turn isn't. False
   * when no *turn ended* card has the id.
   */
  seen(id: string): boolean {
    const card = this.#cards.get(id);
    if (card?.kind !== 'turn-ended') return false;
    this.#seenAt.set(card.sessionId, this.#now());
    this.#drop(card);
    this.deps.changed();
    return true;
  }

  /** The session's setup script failed or couldn't start (5.17): its first command waits, typed and unsent. */
  setupFailed(sessionId: string): void {
    if (this.#of(sessionId, 'setup-failed') !== undefined) return;
    this.#cards.set(`setup:${sessionId}`, {
      id: `setup:${sessionId}`,
      sessionId,
      kind: 'setup-failed',
      at: this.#now(),
    });
    this.deps.changed();
  }

  /** The session's setup script passed, run again from its *Setup* tab. */
  setupPassed(sessionId: string): void {
    if (this.#drop(this.#of(sessionId, 'setup-failed'))) this.deps.changed();
  }

  /** Something new reached the session that isn't a card: a message, an ask (P5). */
  activity(sessionId: string): void {
    if (this.#back(sessionId)) this.deps.changed();
  }

  /** The session ended: its cards and *Later* entries go. */
  ended(sessionId: string): void {
    let changed = this.#back(sessionId);
    for (const card of [...this.#cards.values()]) {
      if (card.sessionId === sessionId) changed = this.#drop(card) || changed;
    }
    this.#pending.delete(sessionId);
    this.#seenAt.delete(sessionId);
    if (changed) this.deps.changed();
  }

  /** *Not yet* (P5): false when no card or Canopy item has the id. */
  notYet(id: string): boolean {
    const card = this.#cards.get(id);
    const sessionId = card?.sessionId ?? this.deps.canopyItem(id);
    if (sessionId === undefined || this.#later.has(id)) return false;
    this.#later.set(id, sessionId);
    this.deps.changed();
    return true;
  }

  /** The user picked a card from *Later* (P5). */
  pick(id: string): boolean {
    if (!this.#later.delete(id)) return false;
    this.deps.changed();
    return true;
  }

  /** The cards, oldest first. */
  cards(): FlyCard[] {
    return [...this.#cards.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  }

  /** What's in *Later*: a Canopy item no longer waiting is dropped as it's read. */
  later(): string[] {
    for (const id of [...this.#later.keys()]) {
      if (!this.#cards.has(id) && this.deps.canopyItem(id) === undefined) this.#later.delete(id);
    }
    return [...this.#later.keys()];
  }
}
