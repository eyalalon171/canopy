/**
 * Fly (sprint 7.1; the Fly brief): one page that shows everything waiting on the user, across every repo, beside each
 * session's last reply, one feed of what happened and each session's plan progress. Main keeps the queue of Claude's
 * cards, the *Later* fold and the feed (`src/main/fly/`); the window shows them, and lists Canopy's own items (asks,
 * held and queued messages) from the same list 5.25's dock reads. Every text here is the agent's or main's own words,
 * shown as text, never as HTML (ADR 0007).
 */

import type { TurnFrom, WindowAction } from './activity';
import type { FlyLead, ShadowView } from './shadow'; // sprint 7.4: the lead's word on a card, the count

/** The longest text of a Claude dialog's card, in characters, before it is cut and offers *Open* (P4). */
export const FLY_DIALOG_MAX = 64 * 1024;

/** How many feed lines main keeps in memory (P6; the sprint's open question: revisit if a line is missed). */
export const FLY_FEED_MAX = 1000;

/** One question of an `AskUserQuestion`-style dialog, as the agent asked it. */
export interface FlyQuestion {
  readonly question: string;
  readonly header?: string;
  readonly options: readonly { readonly label: string; readonly description?: string }[];
  readonly multiSelect: boolean;
}

/**
 * A dialog of the agent's own that waits on the user (P3), as its adapter read it from the agent's hooks. Canopy only
 * shows it in 7.1; 7.2 answers it.
 */
export type FlyDialog =
  | {
      readonly kind: 'permission';
      /** The tool and its whole input, as the agent sent them (`input` is JSON text). */
      readonly tool: string;
      readonly input: string;
      /** The agent's own "don't ask again" suggestions, as JSON text, when it gave any. */
      readonly suggestions?: string;
    }
  | { readonly kind: 'question'; readonly questions: readonly FlyQuestion[] }
  | {
      readonly kind: 'plan';
      /** The plan's text (Markdown), from the hook's payload: never a file the agent wrote. */
      readonly plan: string;
    };

/**
 * An event an adapter reports for Fly (`SessionEvents.fly`), beside the state it already reports. Nothing outside the
 * adapter reads a hook's field (ADR 0004).
 */
export type FlyEvent =
  // Sprint 7.2 (P8): with the exact request it shows, as the adapter keys it.
  | { readonly type: 'dialog'; readonly dialog: FlyDialog; readonly request?: string }
  | { readonly type: 'task'; readonly done: boolean; readonly subject: string }
  // Sprint 7.7 (P12): a turn opened, and the questions the user answered in it.
  | ({ readonly type: 'turn-start' } & FlyTurnOpened)
  | { readonly type: 'answers'; readonly answers: readonly FlyAnswer[] }
  // T7-21: the tools the session runs now, all of them each time; none once the turn ends.
  | { readonly type: 'running'; readonly calls: readonly FlyRunningCall[] };

/** The longest prompt Fly keeps for *You asked* (P12), as long as a dialog's text. */
export const FLY_PROMPT_MAX = FLY_DIALOG_MAX;

/** How many answers Fly keeps for one turn (P12), the latest. */
export const FLY_ANSWERS_MAX = 20;

/** A question the user answered in a turn (P12), as the agent's tool reported it. */
export interface FlyAnswer {
  readonly question: string;
  readonly answer: string;
}

/** A turn as it opened (sprint 7.7, P12): the turn's id, who started it, and the user's whole prompt. */
export interface FlyTurnOpened {
  /** The id its record carries (`TurnRecord.id`): a *turn ended* card's id ends with it. */
  readonly turnId: string;
  readonly from: TurnFrom;
  /** For a message: its sender as the receiver shows it. */
  readonly sender?: string;
  /** The user's prompt, whole up to `FLY_PROMPT_MAX`; only when `from` is `user`. */
  readonly prompt?: string;
  readonly cut?: true;
}

/** What started a turn and what the user answered in it (P12), kept in main's memory only. */
export interface FlyTurnStart extends FlyTurnOpened {
  /** Oldest first, at most `FLY_ANSWERS_MAX`. */
  readonly answers: readonly FlyAnswer[];
}

/** What a Claude card is about (P4); Canopy's own items are drawn by 5.25's `WaitingPanel` and aren't among them. */
export type FlyCardKind = 'needs-you' | 'turn-ended' | 'setup-failed';

/** A card of main's queue. */
export interface FlyCard {
  /** Main's id for it: `needs:<session>:<n>`, `ended:<session>:<turn>`, `setup:<session>`. */
  readonly id: string;
  readonly sessionId: string;
  readonly kind: FlyCardKind;
  /** When it began to wait, in ms since the epoch. */
  readonly at: number;
  /** A *needs you*'s dialog, when the adapter knew it; absent for an unknown kind, which has *Open* only. */
  readonly dialog?: FlyDialog;
  /** A *turn ended*'s whole last reply, when the agent gave one. */
  readonly reply?: string;
  /** The dialog's text was over `FLY_DIALOG_MAX` and was cut: the card says so and offers *Open*. */
  readonly cut?: true;
  /**
   * Sprint 7.2 (P8): the exact request a *needs you* card shows, as its adapter keys it (the tool and its whole
   * input), so an answer names what it was given for.
   */
  readonly request?: string;
  /** Sprint 7.2 (P2): what the card can be answered with now; absent when no hook waits for it, which has *Open* only. */
  readonly offer?: FlyOffer;
}

/** Who gave an answer a feed line records (P6): the user's *Confirm* or *Decline*, or a semi-auto lead's run. */
export type FlyBy = 'you' | 'lead';

/** One line of the feed (P6). */
export interface FlyLine {
  readonly id: string;
  readonly at: number;
  readonly kind: 'turn' | 'task' | 'message' | 'window';
  readonly sessionId?: string;
  /** The session's name as the sidebar showed it then. */
  readonly sessionName?: string;
  /** Its repo's folder; none for Canopy's own session. */
  readonly repoPath?: string;
  /**
   * Where in its repo it ran then, as the sidebar titles its worktree (T7-7): its branch, else its folder's name. Two
   * repos' sessions can share a name, and one repo's in two worktrees too.
   */
  readonly where?: string;
  /** What happened, in one line, as main wrote it. */
  readonly text: string;
  /** For an answer: who gave it. */
  readonly by?: FlyBy;
  /** For a turn started by a message: its sender, as Canopy names it (*the Canopy app* for a notice, T7-8). */
  readonly sender?: string;
  /**
   * Sprint 7.7 (P6): a message's sender and receiver by kind, for *Fly*'s ticker, which reads them, never the text:
   * from the Canopy app or a session, to the user or a session.
   */
  readonly from?: 'app' | 'session';
  readonly to?: 'user' | 'session';
  /** Sprint 7.7 (P6): which of the window's own actions a `window` line records, as *Activity* keeps it. */
  readonly action?: WindowAction;
}

/** Fly as main sends it: its cards oldest first, what's in *Later* by card id, the feed newest first, last replies. */
export interface FlySnapshot {
  readonly cards: readonly FlyCard[];
  /** Card ids in *Later*, Canopy's own items' keys (`ask:<id>`, `held:<id>`, `queued:<session>`) among them. */
  readonly later: readonly string[];
  readonly feed: readonly FlyLine[];
  /** Each running session's last reply, whole, by session id. */
  readonly replies: Readonly<Record<string, string>>;
  /**
   * Sprint 7.7 (P12): each running session's latest turns as they opened, oldest first, at most `FLY_STARTS_MAX`, by
   * session id; a session whose turn Canopy didn't see open has none.
   */
  readonly starts: Readonly<Record<string, readonly FlyTurnStart[]>>;
  /** Sprint 7.2 (P12): the answering hooks waiting now, and when the oldest began; none when nothing waits. */
  readonly hooks?: FlyHooksWaiting;
  /** Sprint 7.4 (P6): each repo's shadow count, by its folder; none before a lead proposed in it. */
  readonly shadow?: Readonly<Record<string, ShadowView>>;
}

/** How many of a session's turns Fly keeps what started (P12): the open one and the ones a card may still show. */
export const FLY_STARTS_MAX = 3;

/** The ids the window may send for *Not yet* and *pick*: a card's, or a Canopy item's key. Checked again in main. */
export function isFlyCardId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 300 &&
    /^(needs|ended|setup|ask|held|queued):[A-Za-z0-9:_-]+$/.test(value)
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.2: answering from Fly. A card's dialog is answered by a hook's reply (the Fly brief, rule (b)), and a *turn
// ended* card takes the next prompt. The window names a card, the request it showed and a choice; main checks each, and
// the adapter builds the reply (ADR 0004, ADR 0007).

/** A session rule a permission card offers (P4): the suggestion's index in the request, and its words. */
export interface FlyRule {
  readonly index: number;
  readonly text: string;
}

/** What a card can be answered with (P2), while its hook waits. */
export interface FlyOffer {
  /** The exact request it is offered for (P8): the window sends it back with its answer. */
  readonly request: string;
  /** A permission prompt's suggestions, each a choice of its own, applied in the session's scope only (P4). */
  readonly rules: readonly FlyRule[];
  /** Sprint 7.4 (P5): a full-auto worker's dialog and its lead: sent, proposed, passed, or outside the limit. */
  readonly lead?: FlyLead;
}

/** One question's answer (P5): the options picked, by label, and any typed text. */
export interface FlyQuestionAnswer {
  readonly picks: readonly string[];
  readonly typed?: string;
}

/** A choice the window sends (P9); main checks it against what the card offered. */
export type FlyChoice =
  | { readonly kind: 'allow' }
  | { readonly kind: 'deny' }
  | { readonly kind: 'rule'; readonly index: number }
  | { readonly kind: 'answers'; readonly answers: readonly FlyQuestionAnswer[] }
  | { readonly kind: 'approve' }
  | { readonly kind: 'approve-edits' }
  | { readonly kind: 'keep-planning'; readonly feedback: string };

/** An answer's or a prompt's outcome (P8): refused with why, or sent. A prompt may be typed and not sent (P1 (a)). */
export type FlyAnswerResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };
export type FlySendResult =
  { readonly ok: true; readonly sent: boolean } | { readonly ok: false; readonly reason: string };

/** The answering hooks waiting (P12). */
export interface FlyHooksWaiting {
  readonly count: number;
  /** When the oldest began to wait, in ms since the epoch. */
  readonly since: number;
}

/** The longest prompt a card sends (P9), in UTF-8 bytes: the cap of 5.11's `start_session`. */
export const FLY_SEND_MAX_BYTES = 8 * 1024;

/** The longest typed answer to one question (P5), in characters. */
export const FLY_TYPED_MAX = 2000;

/** The longest feedback on a plan (P6), in UTF-8 bytes. */
export const FLY_FEEDBACK_MAX_BYTES = 8 * 1024;

/** How many options a question may have picked, and questions a card may answer: more than any dialog shows. */
const FLY_PICKS_MAX = 50;

/** A text's length in UTF-8 bytes, in main and the window alike. */
export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Plain text (P9): a string with no control characters but a new line or a tab. */
export function isPlainText(value: unknown, maxBytes: number): value is string {
  return (
    typeof value === 'string' &&
    utf8Bytes(value) <= maxBytes &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)
  );
}

/** A request key as an adapter makes them (P8): short and of plain characters. */
export function isFlyRequest(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

/** The shape of a choice the window sent (P9); whether the card offered it is main's check. */
export function isFlyChoice(value: unknown): value is FlyChoice {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  switch (v['kind']) {
    case 'allow':
    case 'deny':
    case 'approve':
    case 'approve-edits':
      return Object.keys(v).length === 1;
    case 'rule':
      return (
        Number.isInteger(v['index']) && (v['index'] as number) >= 0 && (v['index'] as number) < 100
      );
    case 'keep-planning':
      return isPlainText(v['feedback'], FLY_FEEDBACK_MAX_BYTES) && v['feedback'].trim() !== '';
    case 'answers': {
      const answers = v['answers'];
      if (!Array.isArray(answers) || answers.length === 0 || answers.length > FLY_PICKS_MAX)
        return false;
      return answers.every((a: unknown) => {
        if (typeof a !== 'object' || a === null) return false;
        const { picks, typed } = a as Record<string, unknown>;
        return (
          Array.isArray(picks) &&
          picks.length <= FLY_PICKS_MAX &&
          picks.every((p) => isPlainText(p, 4 * FLY_TYPED_MAX)) &&
          (typed === undefined || isPlainText(typed, 4 * FLY_TYPED_MAX))
        );
      });
    }
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-20: each card action a row in *Activity*. The window names the card, the action and how it was given, once the
// action's own call answered; main words what it did from its own record of that call, never from the window.

/** A card's action as the window gave it. */
export type FlyCardAction =
  | 'open'
  | 'seen'
  | 'not-yet'
  | 'allow'
  | 'deny'
  | 'rule'
  | 'answer'
  | 'keep-planning'
  | 'approve'
  | 'approve-edits'
  | 'reply';

/** How the user gave it: a key of Fly's, or a click. */
export type FlyVia = 'key' | 'click';

const FLY_CARD_ACTIONS: ReadonlySet<string> = new Set<FlyCardAction>([
  'open',
  'seen',
  'not-yet',
  'allow',
  'deny',
  'rule',
  'answer',
  'keep-planning',
  'approve',
  'approve-edits',
  'reply',
]);

export function isFlyCardAction(value: unknown): value is FlyCardAction {
  return typeof value === 'string' && FLY_CARD_ACTIONS.has(value);
}

export function isFlyVia(value: unknown): value is FlyVia {
  return value === 'key' || value === 'click';
}

/** The action a choice is, as a row names it. */
export function choiceAction(choice: FlyChoice): FlyCardAction {
  return choice.kind === 'answers' ? 'answer' : choice.kind;
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-21 (#226): the tool a session runs now, for the pop-out's band and the HUD's head while its turn is open. The
// adapter reads it from the turn's `PreToolUse` and `PostToolUse` (ADR 0004); main keeps it in memory for the open turn
// only, and makes a path relative to the session's folder or leaves it out.

/** The longest text a running tool shows, in characters, before its `…`. */
export const FLY_RUNNING_TEXT_MAX = 120;

/** How many of a session's running tools main keeps: more than a turn runs at once. */
export const FLY_RUNNING_MAX = 16;

/** A tool call as the adapter reports it: a command's first line, cut, or the absolute path it names. */
export interface FlyRunningCall {
  readonly tool: string;
  readonly command?: string;
  readonly path?: string;
  /** Made inside one of the turn's subagents. */
  readonly agent?: true;
}

/** A running tool as the window shows it: its name, and a command or a path inside the session's folder. */
export interface FlyRunningTool {
  readonly tool: string;
  readonly text?: string;
  readonly agent?: true;
}

/** A session's running tools, oldest first, as main sends them each time they change; none when its turn ended. */
export interface FlyRunning {
  readonly sessionId: string;
  readonly tools: readonly FlyRunningTool[];
}

/** A text cut to one line of at most `max` characters, with `…` where anything was left out. */
export function oneLine(text: string, max = FLY_RUNNING_TEXT_MAX): string {
  const trimmed = text.trim();
  const first = trimmed.split('\n', 1)[0]?.trimEnd() ?? '';
  const shown = first.length < trimmed.length ? `${first} …` : first;
  return shown.length > max ? `${shown.slice(0, max - 1)}…` : shown;
}
