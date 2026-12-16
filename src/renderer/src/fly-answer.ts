/**
 * Sprint 7.2: what *Fly*'s answers need beyond drawing (ADR 0026): the keys of a card's choices, a question's answer
 * as the window sends it, a prompt's size, and the line of hooks waiting (P12). Main checks everything again (P9).
 */
import {
  FLY_SEND_MAX_BYTES,
  FLY_TYPED_MAX,
  utf8Bytes,
  type FlyChoice,
  type FlyDialog,
  type FlyHooksWaiting,
  type FlyQuestion,
  type FlyQuestionAnswer,
} from '../../shared/fly';

/** The digit keys of a card's numbered choices: its rules, or every question's options in turn (P4, P5). */
export const NUMBER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/** One question's picks and typed text, as the card holds them while the user answers. */
export interface QuestionDraft {
  readonly picks: readonly string[];
  readonly typed: string;
}

export const EMPTY_DRAFT: QuestionDraft = { picks: [], typed: '' };

/** The draft after a click on `label`: a single-select question takes it alone, a multi-select toggles it. */
export function togglePick(
  draft: QuestionDraft,
  label: string,
  multiSelect: boolean,
): QuestionDraft {
  if (draft.picks.includes(label))
    return { ...draft, picks: draft.picks.filter((p) => p !== label) };
  return { ...draft, picks: multiSelect ? [...draft.picks, label] : [label] };
}

/** Whether one question has an answer (P5): a pick or typed text, the typed text within its cap. */
function draftAnswered(d: QuestionDraft): boolean {
  return (d.picks.length > 0 || d.typed.trim() !== '') && d.typed.trim().length <= FLY_TYPED_MAX;
}

/** Whether every question has an answer (P5). */
export function questionsAnswered(drafts: readonly QuestionDraft[], count: number): boolean {
  if (drafts.length !== count) return false;
  return drafts.every(draftAnswered);
}

/**
 * T7-22: beside a dimmed *Answer* on a card with several questions, the line naming each question still unanswered,
 * by its header or else its text; undefined on a card of one question or once every one has an answer.
 */
export function unansweredLine(
  questions: readonly FlyQuestion[],
  drafts: readonly QuestionDraft[],
): string | undefined {
  if (questions.length < 2) return undefined;
  const names = questions
    .filter((_, n) => !draftAnswered(drafts[n] ?? EMPTY_DRAFT))
    .map((q) => `“${q.header ?? q.question}”`);
  if (names.length === 0) return undefined;
  const last = names.pop() ?? '';
  return `Still to answer: ${names.length === 0 ? last : `${names.join(', ')} and ${last}`}`;
}

/** The choice a question card sends (P5): every question in one answer. */
export function answersChoice(drafts: readonly QuestionDraft[]): FlyChoice {
  return {
    kind: 'answers',
    answers: drafts.map((d): FlyQuestionAnswer => {
      const typed = d.typed.trim();
      return typed === '' ? { picks: d.picks } : { picks: d.picks, typed };
    }),
  };
}

/**
 * Each digit key's option on a question card (P5): the options of every question in turn, the first nine. `question`
 * and `label` say what the key picks.
 */
export function optionKeys(
  dialog: Extract<FlyDialog, { kind: 'question' }>,
): ReadonlyMap<string, { readonly question: number; readonly label: string }> {
  const keys = new Map<string, { question: number; label: string }>();
  dialog.questions.forEach((q, question) => {
    for (const o of q.options) {
      const key = NUMBER_KEYS[keys.size];
      if (key === undefined) return;
      keys.set(key, { question, label: o.label });
    }
  });
  return keys;
}

/** Why a prompt can't be sent from a card (P9), or undefined when it can: empty, or over 8 KiB. */
export function promptProblem(text: string): string | undefined {
  if (text.trim() === '') return 'Type a prompt first.';
  const bytes = utf8Bytes(text.replace(/\r\n?/g, '\n'));
  return bytes > FLY_SEND_MAX_BYTES
    ? `It is ${(bytes / 1024).toFixed(1)} KiB, over the 8 KiB a card sends.`
    : undefined;
}

/** A wait in words: under a minute, minutes, or hours (P12). */
function waited(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${String(minutes)} min`;
  return `${String(Math.floor(minutes / 60))} h`;
}

/** The header's line of answering hooks waiting (P12), or undefined when none wait. */
export function hooksLine(hooks: FlyHooksWaiting | undefined, now: number): string | undefined {
  if (hooks === undefined || hooks.count === 0) return undefined;
  const what = hooks.count === 1 ? '1 hook waits' : `${String(hooks.count)} hooks wait`;
  return `${what} for an answer · the oldest ${waited(Math.max(0, now - hooks.since))}`;
}
