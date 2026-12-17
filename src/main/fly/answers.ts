/**
 * Answering from Fly (sprint 7.2; ADR 0026), kept in main: the answering hooks that wait for the user's answer, the
 * race rule that checks each answer against the request it was given for, and the prompt a *turn ended* card sends.
 * The window names a card, the request it showed and a choice; the adapter's request builds the hook's reply (ADR
 * 0004), never this file.
 *
 * The race rule (P8; the Fly brief's accepted defaults): an answer is refused, and nothing sent, when its card is gone,
 * the session's light left *needs you*, a different request waits now, or no hook waits for it any more (it timed out,
 * or the terminal answered first). Each answer and each refusal is a feed line.
 *
 * Waiting hooks are tracked (P12, maintainer 2026-12-15): each is closed with no decision as soon as its dialog is gone
 * (the light leaves *needs you*, the session ends), and Fly shows how many wait and since when.
 */
import type { SessionState } from '../../shared/api';
import {
  FLY_SEND_MAX_BYTES,
  isPlainText,
  type FlyAnswerResult,
  type FlyCard,
  type FlyChoice,
  type FlyHooksWaiting,
  type FlyOffer,
  type FlySendResult,
} from '../../shared/fly';
import type { AgentRequest, SendOutcome } from '../agents';
import type { HookWaiter } from '../hook-listener';
import type { FlyShadow } from './shadow'; // sprint 7.4

/** The states in which a session waits for the user's next prompt (P7). */
const TAKES_PROMPT: ReadonlySet<SessionState> = new Set(['turn_ended', 'idle']);

/** How much of a prompt or a typed answer a feed line quotes. */
const QUOTE_MAX = 120;

export interface FlyAnswersDeps {
  /** Something Fly shows changed: a hook began or stopped waiting. */
  readonly changed: () => void;
  /** The session's state now, or undefined when it doesn't run. */
  readonly state: (sessionId: string) => SessionState | undefined;
  /** A card of Fly's queue by its id. */
  readonly card: (id: string) => FlyCard | undefined;
  /** Types, submits and confirms the user's prompt (`Sessions.sendInput`). */
  readonly sendInput: (
    sessionId: string,
    text: string,
    submitted: (ms: number) => Promise<boolean>,
  ) => Promise<SendOutcome>;
  /** A feed line of the user's own answer or its refusal. */
  readonly line: (sessionId: string, text: string) => void;
  /** Sprint 7.4 (P5, P6): a full-auto worker's dialogs, sent to its lead and counted. */
  readonly shadow?: FlyShadow;
  readonly now?: () => number;
}

interface Waiting {
  readonly request: AgentRequest;
  readonly waiter: HookWaiter;
  readonly at: number;
}

/** The first line of `text`, clipped, for a feed line. */
export function quote(text: string): string {
  const line = text.trim().split('\n')[0] ?? '';
  return line.length > QUOTE_MAX ? `${line.slice(0, QUOTE_MAX)}…` : line;
}

/** What a choice did, in a feed line's words (P8). */
export function choiceText(choice: FlyChoice, request: AgentRequest): string {
  switch (choice.kind) {
    case 'allow':
      return 'Allow';
    case 'deny':
      return 'Deny';
    case 'rule':
      return request.rules.find((r) => r.index === choice.index)?.text ?? 'Allow, with a rule';
    case 'approve':
      return 'Approve the plan';
    case 'approve-edits':
      return 'Approve the plan, and accept edits this session';
    case 'keep-planning':
      return `Keep planning: ${quote(choice.feedback)}`;
    case 'answers': {
      const dialog = request.dialog;
      const questions = dialog.kind === 'question' ? dialog.questions : [];
      return choice.answers
        .map((a, i) => {
          const parts = [...a.picks, ...(a.typed?.trim() ? [a.typed.trim()] : [])].join(', ');
          return `${questions[i]?.header ?? questions[i]?.question ?? 'Answer'}: ${quote(parts)}`;
        })
        .join('; ');
    }
  }
}

export class FlyAnswers {
  readonly #waiting = new Map<string, Waiting[]>();
  /** Prompts of the user's each session took, counted, and who waits for the next (P7's confirmation). */
  readonly #prompts = new Map<string, number>();
  readonly #promptWaiters = new Map<string, (() => void)[]>();
  /** Sessions a card's prompt is being sent to now: one at a time. */
  readonly #sending = new Set<string>();
  readonly #now: () => number;

  constructor(private readonly deps: FlyAnswersDeps) {
    this.#now = deps.now ?? Date.now;
  }

  #remove(sessionId: string, waiting: Waiting): boolean {
    const list = this.#waiting.get(sessionId);
    if (list === undefined || !list.includes(waiting)) return false;
    const rest = list.filter((w) => w !== waiting);
    if (rest.length === 0) this.#waiting.delete(sessionId);
    else this.#waiting.set(sessionId, rest);
    return true;
  }

  /** An answering hook of `sessionId` waits for the answer to `request` (P3). */
  waiting(sessionId: string, request: AgentRequest, waiter: HookWaiter): void {
    const waiting: Waiting = { request, waiter, at: this.#now() };
    this.#waiting.set(sessionId, [...(this.#waiting.get(sessionId) ?? []), waiting]);
    // The hook ended first (its timeout, or the dialog answered in the terminal), or main replied.
    waiter.onClose(() => {
      if (this.#remove(sessionId, waiting)) {
        this.deps.shadow?.closed(sessionId, request.key); // 7.4, P6: answered in the terminal, or gone
        this.deps.changed();
      }
    });
    if (!waiter.closed) {
      this.deps.shadow?.waiting(sessionId, request); // 7.4, P5: to a full-auto worker's lead
      this.deps.changed();
    }
  }

  /** Closes the session's waiting hooks with no decision (P12): their dialog is gone. */
  #closeAll(sessionId: string): void {
    for (const waiting of this.#waiting.get(sessionId) ?? []) waiting.waiter.reply();
  }

  /** The session's state changed: once its light leaves *needs you*, no dialog of it waits (P12). */
  state(sessionId: string, state: SessionState): void {
    if (state !== 'needs_you') this.#closeAll(sessionId);
  }

  /** The session ended. */
  ended(sessionId: string): void {
    this.#closeAll(sessionId);
    this.#waiting.delete(sessionId);
    this.#prompts.delete(sessionId);
    for (const resolve of this.#promptWaiters.get(sessionId) ?? []) resolve();
    this.#promptWaiters.delete(sessionId);
  }

  /** What a card of `sessionId` showing `request` can be answered with now, while a hook waits for it (P2). */
  offer(sessionId: string, request: string | undefined): FlyOffer | undefined {
    if (request === undefined) return undefined;
    const waiting = this.#waiting.get(sessionId)?.find((w) => w.request.key === request);
    if (waiting === undefined) return undefined;
    const lead = this.deps.shadow?.lead(sessionId, request); // 7.4, P5
    return { request, rules: waiting.request.rules, ...(lead === undefined ? {} : { lead }) };
  }

  /** The hooks waiting now, and the oldest's start (P12); undefined when none wait. */
  hooks(): FlyHooksWaiting | undefined {
    const all = [...this.#waiting.values()].flat();
    if (all.length === 0) return undefined;
    return { count: all.length, since: Math.min(...all.map((w) => w.at)) };
  }

  /** The user's answer to a card (P8, P9): sent as a hook's reply, or refused with why. */
  answer(cardId: string, request: string, choice: FlyChoice): FlyAnswerResult {
    const card = this.deps.card(cardId);
    const refuse = (reason: string): FlyAnswerResult => {
      if (card !== undefined) this.deps.line(card.sessionId, `Answer from Fly refused: ${reason}`);
      return { ok: false, reason };
    };
    if (card === undefined)
      return { ok: false, reason: 'This card is gone: it was answered or its session moved on.' };
    if (card.kind !== 'needs-you') return refuse('Only a dialog’s card takes an answer.');
    if (this.deps.state(card.sessionId) !== 'needs_you') {
      return refuse('The session isn’t waiting on this any more.');
    }
    if (card.request !== request) return refuse('A different request waits now.');
    const waiting = this.#waiting.get(card.sessionId)?.find((w) => w.request.key === request);
    if (waiting === undefined || waiting.waiter.closed) {
      return refuse('Fly can’t answer this one any more: answer it in the terminal (Open).');
    }
    const reply = waiting.request.reply(choice);
    if (reply === undefined) return refuse('That isn’t a choice this card offers.');
    this.deps.shadow?.answered(card.sessionId, request, choice); // 7.4, P6: counted before the hook closes
    waiting.waiter.reply(reply);
    this.#remove(card.sessionId, waiting);
    this.deps.line(card.sessionId, `Answered from Fly: ${choiceText(choice, waiting.request)}`);
    this.deps.changed();
    return { ok: true };
  }

  /** The session took a prompt of the user's (P7's confirmation). */
  prompted(sessionId: string): void {
    this.#prompts.set(sessionId, (this.#prompts.get(sessionId) ?? 0) + 1);
    for (const resolve of this.#promptWaiters.get(sessionId) ?? []) resolve();
    this.#promptWaiters.delete(sessionId);
  }

  /** Whether the session took a prompt since `count` within `ms`. */
  #submittedSince(sessionId: string, count: number, ms: number): Promise<boolean> {
    const took = () => (this.#prompts.get(sessionId) ?? 0) > count;
    if (took()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve(took());
      };
      const timer = setTimeout(() => {
        const list = this.#promptWaiters.get(sessionId) ?? [];
        this.#promptWaiters.set(
          sessionId,
          list.filter((r) => r !== done),
        );
        resolve(took());
      }, ms);
      this.#promptWaiters.set(sessionId, [...(this.#promptWaiters.get(sessionId) ?? []), done]);
    });
  }

  /** The user's next prompt from a *turn ended* card (P7, P9): sent, typed and not sent, or refused with why. */
  async send(cardId: string, text: string): Promise<FlySendResult> {
    const card = this.deps.card(cardId);
    if (card === undefined) return { ok: false, reason: 'This card is gone.' };
    const refuse = (reason: string): FlySendResult => {
      this.deps.line(card.sessionId, `Prompt from Fly refused: ${reason}`);
      return { ok: false, reason };
    };
    if (card.kind !== 'turn-ended') return refuse('Only a turn that ended takes a prompt.');
    const prompt = text.replace(/\r\n?/g, '\n');
    if (prompt.trim() === '') return { ok: false, reason: 'The prompt is empty.' };
    if (!isPlainText(prompt, FLY_SEND_MAX_BYTES)) {
      return refuse('The prompt is over 8 KiB, or holds a control character.');
    }
    const state = this.deps.state(card.sessionId);
    if (state === undefined || !TAKES_PROMPT.has(state)) {
      return refuse('The session isn’t waiting for a prompt any more.');
    }
    if (this.#sending.has(card.sessionId)) return refuse('A prompt is being sent to it already.');
    this.#sending.add(card.sessionId);
    try {
      const count = this.#prompts.get(card.sessionId) ?? 0;
      const outcome = await this.deps.sendInput(card.sessionId, prompt, (ms) =>
        this.#submittedSince(card.sessionId, count, ms),
      );
      if (outcome === 'gone') return refuse('The session ended.');
      this.deps.line(
        card.sessionId,
        outcome === 'sent'
          ? `Sent from Fly: ${quote(prompt)}`
          : `Typed from Fly, not sent: ${quote(prompt)}`,
      );
      return { ok: true, sent: outcome === 'sent' };
    } finally {
      this.#sending.delete(card.sessionId);
    }
  }
}
