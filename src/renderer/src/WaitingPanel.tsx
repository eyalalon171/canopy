/**
 * Anything that waits on the user's answer, in the *CANOPY* frame (sprint 5.25, P2): a session's ask, a message held
 * from another repo (ADR 0022; P9), or the messages queued for a reopened session (P10). It takes one item and the
 * answer calls, the same as `window.canopy`'s, so it mounts anywhere: docked under a session's Claude tab now, on
 * Fly's cards later (7.1). It imports nothing about the window's tabs, sidebar or model (its test checks).
 */
import { useState } from 'react';

import type { MessageEntry } from '../../shared/api';
import { AskPanel } from './AskPanel';
import { CanopyFrame } from './CanopyFrame';
import { waitingKey, type Waiting } from './waiting';

/** The answers an item takes, as `window.canopy` has them. */
export interface WaitingAnswers {
  /** An ask's *Confirm*, with the ids of the choices and rows left on. */
  readonly confirmAsk: (id: string, on: readonly string[]) => void;
  readonly declineAsk: (id: string) => void;
  /** A held message's *Deliver*: posted now, or queued for a reopen when its receiver is closed. */
  readonly deliver: (id: string) => void;
  readonly declineMessage: (id: string) => void;
  /** The queued messages to deliver; the rest are declined. */
  readonly answerQueued: (sessionId: string, deliver: readonly string[]) => void;
}

interface Props {
  readonly item: Waiting;
  readonly answers: WaitingAnswers;
  /** Its place among the items waiting on the same session, when more than it wait: "1 of 3". */
  readonly position?: { readonly index: number; readonly count: number };
  /** The session it waits on isn't running: a held message's *Deliver* queues it (P9). */
  readonly closed?: boolean;
}

/** The region each kind is found by, as the bars and dialog it replaces were. */
const REGION: Record<Waiting['kind'], string> = {
  ask: 'A session asks you',
  held: 'A message waits for you',
  queued: 'Messages wait for you',
};

function repoOf(path: string): string {
  return path.split('/').pop() ?? path;
}

export function WaitingPanel({ item, answers, position, closed = false }: Props) {
  const more =
    position !== undefined && position.count > 1
      ? `${String(position.index)} of ${String(position.count)}`
      : undefined;
  return (
    <CanopyFrame region={REGION[item.kind]} {...(more === undefined ? {} : { more })}>
      {item.kind === 'ask' ? (
        <AskPanel
          key={waitingKey(item)}
          ask={item.ask}
          onConfirm={answers.confirmAsk}
          onDecline={answers.declineAsk}
        />
      ) : item.kind === 'held' ? (
        <HeldPanel
          key={waitingKey(item)}
          message={item.message}
          closed={closed}
          answers={answers}
        />
      ) : (
        <QueuedPanel
          key={waitingKey(item)}
          sessionId={item.sessionId}
          messages={item.messages}
          answers={answers}
        />
      )}
    </CanopyFrame>
  );
}

/**
 * A message held from another repo (sprint 5.6, P5), or by the loop guard between two sessions that kept waking each
 * other (sprint 7.3, P5): nothing is posted before *Deliver*.
 */
function HeldPanel({
  message,
  closed,
  answers,
}: {
  readonly message: MessageEntry;
  readonly closed: boolean;
  readonly answers: WaitingAnswers;
}) {
  const [answered, setAnswered] = useState(false);
  const loop = message.note?.startsWith('held by the loop guard') === true; // sprint 7.3
  return (
    <div className="held-panel">
      <p className="ask-title">
        {loop ? 'Two sessions keep waking each other' : 'A message from another repo waits for you'}
      </p>
      <p className="ask-who">
        {message.from.name} ({repoOf(message.from.repoPath)}) → {message.to.name} (
        {repoOf(message.to.repoPath)})
      </p>
      <p className="held-text">{message.text}</p>
      {loop && (
        <p className="ask-detail">
          It is {message.note}: <i>Deliver</i> sends it, and a turn of yours in either starts the
          count again.
        </p>
      )}
      {closed && (
        <p className="ask-detail">
          {message.to.name} isn’t running: <i>Deliver</i> keeps it for when you reopen it.
        </p>
      )}
      <div className="ask-buttons">
        <button
          type="button"
          className="primary"
          disabled={answered}
          onClick={() => {
            setAnswered(true);
            answers.deliver(message.id);
          }}
        >
          Deliver
        </button>
        <button
          type="button"
          disabled={answered}
          onClick={() => {
            setAnswered(true);
            answers.declineMessage(message.id);
          }}
        >
          Decline
        </button>
      </div>
    </div>
  );
}

/** The ticks of queued lists not yet answered, by session (P5: a switch away and back keeps them). */
const keptQueued = new Map<string, ReadonlySet<string>>();

/**
 * The messages that waited for a closed session, asked on reopening it (sprint 5.6, P6; sessions brief, decision 11):
 * each ticked at first; *Deliver N* posts the ticked ones and declines the rest, *Deliver none* declines them all.
 * Nothing reaches Claude before the answer.
 */
function QueuedPanel({
  sessionId,
  messages,
  answers,
}: {
  readonly sessionId: string;
  readonly messages: readonly MessageEntry[];
  readonly answers: WaitingAnswers;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => keptQueued.get(sessionId) ?? new Set(messages.map((m) => m.id)),
  );
  const [answered, setAnswered] = useState(false);
  const count = messages.filter((m) => chosen.has(m.id)).length;
  const name = messages[0]?.to.name ?? 'this session';
  const answer = (deliver: readonly string[]) => {
    setAnswered(true);
    keptQueued.delete(sessionId);
    answers.answerQueued(sessionId, deliver);
  };
  return (
    <div className="queued-panel">
      <p className="ask-title">
        {messages.length === 1
          ? `A message waits for ${name}`
          : `${String(messages.length)} messages wait for ${name}`}
      </p>
      <p className="ask-who">
        Sent while it was closed. Choose which to deliver now; the others are declined.
      </p>
      <ul className="queued-list">
        {messages.map((m) => (
          <li key={m.id}>
            <label>
              <input
                type="checkbox"
                checked={chosen.has(m.id)}
                onChange={(event) => {
                  const next = new Set(chosen);
                  if (event.target.checked) next.add(m.id);
                  else next.delete(m.id);
                  keptQueued.set(sessionId, next);
                  setChosen(next);
                }}
              />
              <span>
                <b>{m.from.name}</b> · {new Date(m.at).toLocaleString()}
                <span className="queued-text">{m.text}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="ask-buttons">
        <button
          type="button"
          className="primary"
          disabled={answered || count === 0}
          onClick={() => {
            answer(messages.filter((m) => chosen.has(m.id)).map((m) => m.id));
          }}
        >
          Deliver {count}
        </button>
        <button
          type="button"
          disabled={answered}
          onClick={() => {
            answer([]);
          }}
        >
          Deliver none
        </button>
      </div>
    </div>
  );
}
