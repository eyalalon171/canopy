/**
 * Sprint 7.2: a card's answer in *Fly*'s detail pane (ADR 0026). A permission's *Allow*, *Deny* and each session rule
 * Claude offered; a question's options, a typed answer and *Answer*; a plan's *Approve*, *Approve, and accept edits*
 * and *Keep planning* with feedback; and on a turn that ended, a prompt box. Each choice has its key on its button.
 * What the window sends main checks again (P9); a refusal says why, and *Open* stays beside it.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { FlyCard, FlyChoice, FlyDialog, FlyOffer } from '../../shared/fly';
import { choiceAction, type FlyVia } from '../../shared/fly'; // T7-20
import { sameChoice, type FlyLead } from '../../shared/shadow'; // sprint 7.4, P5
import {
  answersChoice,
  EMPTY_DRAFT,
  NUMBER_KEYS,
  optionKeys,
  promptProblem,
  questionsAnswered,
  togglePick,
  unansweredLine,
  type QuestionDraft,
} from './fly-answer';

/**
 * The drafts typed on cards, by card and field, kept across a switch to another card or session and back while the
 * window lives; dropped once sent, and the oldest past 50.
 */
const DRAFTS = new Map<string, unknown>();
const DRAFTS_MAX = 50;

function useDraft<T>(key: string, initial: () => T): [T, (next: T | ((current: T) => T)) => void] {
  const [value, setValue] = useState<T>(() =>
    DRAFTS.has(key) ? (DRAFTS.get(key) as T) : initial(),
  );
  const set = (next: T | ((current: T) => T)) => {
    setValue((current) => {
      const value = typeof next === 'function' ? (next as (current: T) => T)(current) : next;
      DRAFTS.delete(key);
      if (value !== '') DRAFTS.set(key, value);
      for (const old of DRAFTS.keys()) {
        if (DRAFTS.size <= DRAFTS_MAX) break;
        DRAFTS.delete(old);
      }
      return value;
    });
  };
  return [value, set];
}

function dropDrafts(cardId: string): void {
  for (const key of [...DRAFTS.keys()]) if (key.startsWith(`${cardId}\n`)) DRAFTS.delete(key);
}

/** What a key is for, as a keycap before its button's or choice's text (T7-22). */
function Key({ k }: { readonly k: string }) {
  return (
    <kbd className="fly-key" aria-hidden="true">
      {k}
    </kbd>
  );
}

/** Whether a key went to a text field (or a select), where Fly's keys don't apply. */
function inTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** The key presses of the card's answer, while Fly shows and focus isn't in a text field. */
function useAnswerKeys(active: boolean, onKey: (key: string) => boolean): void {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (inTextField(event.target)) return;
    if (onKey(event.key)) event.preventDefault();
  });
  useEffect(() => {
    if (!active) return;
    const listener = (event: KeyboardEvent) => {
      handle(event);
    };
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
    };
  }, [active]);
}

/** A refusal, or *typed, not sent*, under the buttons. */
function Outcome({ text }: { readonly text: string | undefined }) {
  if (text === undefined) return null;
  return (
    <p className="fly-note fly-answer-outcome" role="status">
      {text}
    </p>
  );
}

interface Props {
  readonly card: FlyCard;
  /** Whether Fly shows, so its keys apply. */
  readonly active: boolean;
}

/** The answer a card takes from Fly, or nothing for a kind it doesn't. */
export function FlyAnswer({ card, active }: Props) {
  if (card.kind === 'turn-ended') return <PromptBox card={card} active={active} />;
  if (card.kind !== 'needs-you' || card.dialog === undefined) return null;
  if (card.offer === undefined) {
    return (
      <p className="fly-note fly-answer-none">
        Fly can’t answer this one: answer it in its terminal (Open).
      </p>
    );
  }
  return <DialogAnswer card={card} dialog={card.dialog} offer={card.offer} active={active} />;
}

// Sprint 7.4 (P5, P2's look B): the lead's proposal on a full-auto worker's card. The proposed button gets a gold ring
// and a *lead* badge, and one line under the row says why; the buttons and keys are unchanged, and the user answers.

/** Whether the lead proposed `choice` on this card. */
function proposes(lead: FlyLead | undefined, choice: FlyChoice, dialog: FlyDialog): boolean {
  return lead?.kind === 'proposed' && sameChoice(lead.choice, choice, dialog);
}

/** Whether the lead's proposal picks `label` in question `question`. */
function proposesPick(lead: FlyLead | undefined, question: number, label: string): boolean {
  return (
    lead?.kind === 'proposed' &&
    lead.choice.kind === 'answers' &&
    lead.choice.answers[question]?.picks.includes(label) === true
  );
}

/** The *lead* badge on a proposed button. */
function LeadBadge({ on }: { readonly on: boolean }) {
  // Read as the button's last word: *Allow lead*.
  return on ? (
    <>
      {' '}
      <span className="fly-lead-badge" title="The lead’s proposal">
        lead
      </span>
    </>
  ) : null;
}

/** The line under the row: the lead's reason, a pass, outside the limit, or still with the lead. */
function LeadLine({ lead }: { readonly lead: FlyLead | undefined }) {
  if (lead === undefined) return null;
  switch (lead.kind) {
    case 'proposed':
      return (
        <p className="fly-lead-line proposed" role="note">
          <b>{lead.lead}:</b> {lead.reason}
        </p>
      );
    case 'passed':
      return (
        <p className="fly-lead-line passed" role="note">
          {lead.lead} left this to you.
        </p>
      );
    case 'outside':
      return (
        <p className="fly-lead-line outside" role="note">
          Outside the lead’s limit: {lead.reason}. Not sent to the lead.
        </p>
      );
    case 'waiting':
      return (
        <p className="fly-lead-line waiting" role="note">
          ◌ with {lead.lead}
        </p>
      );
  }
}

/** A button's class with the ring when the lead proposed it. */
function ringed(base: string | undefined, on: boolean): string | undefined {
  if (!on) return base;
  return base === undefined ? 'fly-lead-proposed' : `${base} fly-lead-proposed`;
}

interface DialogProps {
  readonly card: FlyCard;
  readonly dialog: FlyDialog;
  readonly offer: FlyOffer;
  readonly active: boolean;
}

function DialogAnswer({ card, dialog, offer, active }: DialogProps) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | undefined>();
  const [drafts, setDrafts] = useDraft<readonly QuestionDraft[]>(
    `${card.id}\n${offer.request}\nanswers`,
    () => (dialog.kind === 'question' ? dialog.questions.map(() => EMPTY_DRAFT) : []),
  );
  const [feedback, setFeedback] = useDraft(`${card.id}\n${offer.request}\nfeedback`, () => '');
  const feedbackRef = useRef<HTMLTextAreaElement>(null);
  const lead = offer.lead; // 7.4, P5

  const send = (choice: FlyChoice, via: FlyVia) => {
    if (busy) return;
    setBusy(true);
    setOutcome(undefined);
    void window.canopy.flyAnswer(card.id, offer.request, choice).then((result) => {
      void window.canopy.flyLogAction(card.id, choiceAction(choice), via); // T7-20
      // On success the card goes; on a refusal it stays, saying why.
      setBusy(false);
      if (result.ok) dropDrafts(card.id);
      else setOutcome(result.reason);
    });
  };

  const keys = dialog.kind === 'question' ? optionKeys(dialog) : undefined;
  const pick = (question: number, label: string) => {
    if (dialog.kind !== 'question') return;
    const multi = dialog.questions[question]?.multiSelect === true;
    setDrafts((all) => all.map((d, n) => (n === question ? togglePick(d, label, multi) : d)));
  };
  const answered = dialog.kind === 'question' && questionsAnswered(drafts, dialog.questions.length);

  useAnswerKeys(active && !busy, (key) => {
    switch (dialog.kind) {
      case 'permission': {
        if (key === 'a') send({ kind: 'allow' }, 'key');
        else if (key === 'd') send({ kind: 'deny' }, 'key');
        else {
          const index = NUMBER_KEYS.indexOf(key as (typeof NUMBER_KEYS)[number]);
          const rule = offer.rules[index];
          if (index < 0 || rule === undefined) return false;
          send({ kind: 'rule', index: rule.index }, 'key');
        }
        return true;
      }
      case 'question': {
        if (key === 'a') {
          if (answered) send(answersChoice(drafts), 'key');
          return true;
        }
        const option = keys?.get(key);
        if (option === undefined) return false;
        pick(option.question, option.label);
        return true;
      }
      case 'plan':
        if (key === 'a') send({ kind: 'approve' }, 'key');
        else if (key === 'e') send({ kind: 'approve-edits' }, 'key');
        else if (key === 'p') feedbackRef.current?.focus();
        else return false;
        return true;
    }
  });

  switch (dialog.kind) {
    case 'permission':
      return (
        <div className="fly-answer" aria-label="Answer" data-fly-request={offer.request}>
          <div className="fly-answer-row">
            <button
              type="button"
              className={ringed('primary', proposes(lead, { kind: 'allow' }, dialog))}
              disabled={busy}
              onClick={() => {
                send({ kind: 'allow' }, 'click');
              }}
            >
              <Key k="a" /> Allow
              <LeadBadge on={proposes(lead, { kind: 'allow' }, dialog)} />
            </button>
            <button
              type="button"
              className={ringed(undefined, proposes(lead, { kind: 'deny' }, dialog))}
              disabled={busy}
              onClick={() => {
                send({ kind: 'deny' }, 'click');
              }}
            >
              <Key k="d" /> Deny
              <LeadBadge on={proposes(lead, { kind: 'deny' }, dialog)} />
            </button>
          </div>
          <LeadLine lead={lead} />
          {offer.rules.slice(0, NUMBER_KEYS.length).map((rule, n) => {
            const on = proposes(lead, { kind: 'rule', index: rule.index }, dialog);
            return (
              <button
                key={rule.index}
                type="button"
                className={ringed('fly-answer-rule', on)}
                disabled={busy}
                onClick={() => {
                  send({ kind: 'rule', index: rule.index }, 'click');
                }}
              >
                <Key k={NUMBER_KEYS[n] ?? ''} /> {rule.text}
                <LeadBadge on={on} />
              </button>
            );
          })}
          <Outcome text={outcome} />
        </div>
      );
    case 'question': {
      let number = 0;
      const missing = unansweredLine(dialog.questions, drafts); // T7-22
      return (
        <div className="fly-answer" aria-label="Answer" data-fly-request={offer.request}>
          {dialog.questions.map((q, question) => {
            const draft = drafts[question] ?? EMPTY_DRAFT;
            return (
              <fieldset key={question} className="fly-answer-question">
                <legend>
                  {q.header !== undefined && (
                    <span className="fly-question-header">{q.header}</span>
                  )}
                  <span className="fly-card-title">{q.question}</span>
                </legend>
                {q.options.map((o) => {
                  const key = NUMBER_KEYS[number++];
                  const on = draft.picks.includes(o.label);
                  const proposed = proposesPick(lead, question, o.label); // 7.4, P5
                  return (
                    <button
                      key={o.label}
                      type="button"
                      role={q.multiSelect ? 'checkbox' : 'radio'}
                      aria-checked={on}
                      className={ringed(
                        on ? 'fly-answer-option picked' : 'fly-answer-option',
                        proposed,
                      )}
                      disabled={busy}
                      onClick={() => {
                        pick(question, o.label);
                      }}
                    >
                      {key !== undefined && <Key k={key} />}
                      <span aria-hidden="true">
                        {q.multiSelect ? (on ? '☑' : '☐') : on ? '◉' : '○'}
                      </span>{' '}
                      {o.label}
                      {o.description !== undefined && (
                        <small className="fly-option-description"> · {o.description}</small>
                      )}
                      <LeadBadge on={proposed} />
                    </button>
                  );
                })}
                <input
                  type="text"
                  className="fly-answer-typed"
                  aria-label={`Your own answer: ${q.question}`}
                  placeholder="Or type your own answer"
                  maxLength={2000}
                  value={draft.typed}
                  disabled={busy}
                  onChange={(event) => {
                    const typed = event.target.value;
                    setDrafts((all) => all.map((d, n) => (n === question ? { ...d, typed } : d)));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && answered) send(answersChoice(drafts), 'key');
                  }}
                />
              </fieldset>
            );
          })}
          <div className="fly-answer-row">
            <button
              type="button"
              className="primary"
              disabled={busy || !answered}
              title={answered ? undefined : 'Pick or type an answer to every question first'}
              onClick={() => {
                send(answersChoice(drafts), 'click');
              }}
            >
              <Key k="a" /> Answer
            </button>
            {missing !== undefined && (
              <span className="fly-answer-missing" role="status">
                {missing}
              </span>
            )}
          </div>
          <LeadLine lead={lead} />
          <Outcome text={outcome} />
        </div>
      );
    }
    case 'plan':
      return (
        <div className="fly-answer" aria-label="Answer" data-fly-request={offer.request}>
          <div className="fly-answer-row">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => {
                send({ kind: 'approve' }, 'click');
              }}
            >
              <Key k="a" /> Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                send({ kind: 'approve-edits' }, 'click');
              }}
            >
              <Key k="e" /> Approve, and accept edits
            </button>
          </div>
          <LeadLine lead={lead} />
          <textarea
            ref={feedbackRef}
            className="fly-answer-text"
            aria-label="What to change in the plan"
            placeholder="Tell Claude what to change, then Keep planning (p to type here)"
            rows={2}
            value={feedback}
            disabled={busy}
            onChange={(event) => {
              setFeedback(event.target.value);
            }}
          />
          <div className="fly-answer-row">
            <button
              type="button"
              disabled={busy || feedback.trim() === ''}
              onClick={() => {
                send({ kind: 'keep-planning', feedback }, 'click');
              }}
            >
              <Key k="p" /> Keep planning
            </button>
          </div>
          <Outcome text={outcome} />
        </div>
      );
  }
}

/** A turn that ended: a prompt to the session (P7). Enter sends, Shift+Enter adds a line, 8 KiB at most. */
function PromptBox({ card, active }: { readonly card: FlyCard; readonly active: boolean }) {
  const [text, setText] = useDraft(`${card.id}\nprompt`, () => '');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | undefined>();
  const ref = useRef<HTMLTextAreaElement>(null);
  const problem = promptProblem(text);
  const tooBig = problem !== undefined && text.trim() !== '';

  useAnswerKeys(active, (key) => {
    if (key !== 'r') return false;
    ref.current?.focus();
    return true;
  });

  const send = (via: FlyVia) => {
    if (busy || problem !== undefined) return;
    setBusy(true);
    setOutcome(undefined);
    void window.canopy.flySendPrompt(card.id, text).then((result) => {
      void window.canopy.flyLogAction(card.id, 'reply', via); // T7-20
      setBusy(false);
      if (!result.ok) {
        setOutcome(result.reason);
        return;
      }
      // Typed or sent, it is in the session's terminal now: the box empties, so it isn't sent twice.
      setText('');
      if (!result.sent) {
        setOutcome('Typed into its terminal, but not sent: Open it and press Enter there.');
      }
    });
  };

  return (
    <div className="fly-answer" aria-label="Reply">
      <textarea
        ref={ref}
        className="fly-answer-text"
        aria-label="Prompt to send"
        placeholder="Reply to it: Enter sends, Shift+Enter adds a line"
        rows={2}
        value={text}
        disabled={busy}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          send('key');
        }}
      />
      <div className="fly-answer-row">
        <button
          type="button"
          className="primary"
          disabled={busy || problem !== undefined}
          onClick={() => {
            send('click');
          }}
        >
          Send
        </button>
        {/* T7-58: `r`'s keycap stays while the box holds text, where the placeholder named it before. */}
        <span className="fly-note fly-reply-key">
          <Key k="r" /> types here
        </span>
        {tooBig && <span className="fly-note fly-cut">{problem}</span>}
      </div>
      <Outcome text={outcome} />
    </div>
  );
}
