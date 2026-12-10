/**
 * A session's ask (sprint 5.11, P1; plans brief, decision 12): a bar at the top of the sidebar, beside a held message's,
 * with the asking session, exactly what will happen, its choices and *Confirm* or *Decline*. Nothing runs before
 * *Confirm*; main runs it and tells the session. The oldest first; the others wait their turn.
 */
import { useState } from 'react';

import type { Ask } from '../../shared/asks';

interface Props {
  /** Waiting asks, oldest first. */
  readonly asks: readonly Ask[];
  /** *Confirm*, with the ids of the choices left on. */
  readonly onConfirm: (id: string, on: readonly string[]) => void;
  readonly onDecline: (id: string) => void;
}

function repoOf(path: string): string {
  return path.split('/').pop() ?? path;
}

export function AskBar({ asks, onConfirm, onDecline }: Props) {
  const first = asks[0];
  if (first === undefined) return null;
  // Keyed by the ask, so its choices start as the ask sets them.
  return (
    <AskCard
      key={first.id}
      ask={first}
      count={asks.length}
      onConfirm={onConfirm}
      onDecline={onDecline}
    />
  );
}

function AskCard({
  ask,
  count,
  onConfirm,
  onDecline,
}: {
  readonly ask: Ask;
  readonly count: number;
  readonly onConfirm: Props['onConfirm'];
  readonly onDecline: Props['onDecline'];
}) {
  const [on, setOn] = useState<ReadonlySet<string>>(
    () => new Set(ask.choices.filter((c) => c.on).map((c) => c.id)),
  );
  const [answered, setAnswered] = useState(false);
  return (
    <div className="ask-bar" role="region" aria-label="A session asks you">
      <p className="ask-title">
        {ask.caller.name} asks: {ask.title}
        {count > 1 && <span className="ask-more"> (1 of {count})</span>}
      </p>
      <p className="ask-who">in {repoOf(ask.caller.repoPath)}</p>
      {ask.details.map((line, i) => (
        <p key={i} className="ask-detail">
          {line}
        </p>
      ))}
      {ask.choices.map((choice) => (
        <label key={choice.id} className="ask-choice">
          <input
            type="checkbox"
            checked={on.has(choice.id)}
            onChange={(event) => {
              const next = new Set(on);
              if (event.target.checked) next.add(choice.id);
              else next.delete(choice.id);
              setOn(next);
            }}
          />{' '}
          {choice.label}
        </label>
      ))}
      <button
        type="button"
        className="primary"
        disabled={answered}
        onClick={() => {
          setAnswered(true);
          onConfirm(ask.id, [...on]);
        }}
      >
        Confirm
      </button>
      <button
        type="button"
        disabled={answered}
        onClick={() => {
          setAnswered(true);
          onDecline(ask.id);
        }}
      >
        Decline
      </button>
    </div>
  );
}
