/**
 * A session's ask (sprint 5.11, P1; plans brief, decision 12): a bar at the top of the sidebar, beside a held message's,
 * with the asking session, exactly what will happen, its choices and *Confirm* or *Decline*. Nothing runs before
 * *Confirm*; main runs it and tells the session. The oldest first; the others wait their turn.
 *
 * A batch's ask (sprint 5.17, P3) shows a row per entry, each ticked unless the user unticks it, with its first command
 * in full (folded when long) and its own choices. *Confirm* acts on the ticked rows.
 */
import { useState } from 'react';

import type { Ask, AskRow } from '../../shared/asks';

/** A first command longer than this shows its start, and unfolds to the rest. */
const FOLD_CHARS = 160;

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
    () =>
      new Set([
        ...ask.choices.filter((c) => c.on).map((c) => c.id),
        // Every row starts ticked (P3), with its own choices as the ask sets them.
        ...ask.rows.flatMap((r) => [r.id, ...r.choices.filter((c) => c.on).map((c) => c.id)]),
      ]),
  );
  const [answered, setAnswered] = useState(false);
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(on);
    if (checked) next.add(id);
    else next.delete(id);
    setOn(next);
  };
  const ticked = ask.rows.filter((r) => on.has(r.id)).length;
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
      {ask.text !== undefined && <Folded label={ask.text.label} text={ask.text.body} />}
      {ask.rows.length > 0 && (
        <ol className="ask-rows">
          {ask.rows.map((row) => (
            <RowItem key={row.id} row={row} on={on} onToggle={toggle} />
          ))}
        </ol>
      )}
      {ask.choices.map((choice) => (
        <label key={choice.id} className="ask-choice">
          <input
            type="checkbox"
            checked={on.has(choice.id)}
            onChange={(event) => {
              toggle(choice.id, event.target.checked);
            }}
          />{' '}
          {choice.label}
        </label>
      ))}
      <button
        type="button"
        className="primary"
        // A batch with every row unticked has nothing to confirm: *Decline* says so.
        disabled={answered || (ask.rows.length > 0 && ticked === 0)}
        onClick={() => {
          setAnswered(true);
          onConfirm(ask.id, [...on]);
        }}
      >
        {ask.rows.length > 0 && ticked < ask.rows.length
          ? `Confirm ${String(ticked)} of ${String(ask.rows.length)}`
          : 'Confirm'}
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

/** One row of a batch: its tick, what it does, its first command, and its own choices while it's ticked. */
function RowItem({
  row,
  on,
  onToggle,
}: {
  readonly row: AskRow;
  readonly on: ReadonlySet<string>;
  readonly onToggle: (id: string, checked: boolean) => void;
}) {
  const ticked = on.has(row.id);
  return (
    <li className={ticked ? 'ask-row' : 'ask-row unticked'}>
      <label className="ask-row-title">
        <input
          type="checkbox"
          checked={ticked}
          onChange={(event) => {
            onToggle(row.id, event.target.checked);
          }}
        />{' '}
        {row.title}
      </label>
      {row.details.map((line, i) => (
        <p key={i} className="ask-detail">
          {line}
        </p>
      ))}
      {row.prompt !== undefined && <Folded label="First command" text={row.prompt} />}
      {row.choices.map((choice) => (
        <label key={choice.id} className="ask-choice">
          <input
            type="checkbox"
            disabled={!ticked}
            checked={ticked && on.has(choice.id)}
            onChange={(event) => {
              onToggle(choice.id, event.target.checked);
            }}
          />{' '}
          {choice.label}
        </label>
      ))}
    </li>
  );
}

/**
 * A row's first command, or since sprint 5.24 (P2) an adopt's boundary, in full under its label: a long one shows its
 * start and unfolds to the rest.
 */
function Folded({ label, text }: { readonly label: string; readonly text: string }) {
  if (text.length <= FOLD_CHARS)
    return (
      <p className="ask-detail ask-prompt">
        {label}: {text}
      </p>
    );
  return (
    // Folded, the summary shows its start; unfolded, the whole text replaces it rather than repeating it.
    <details className="ask-detail ask-prompt">
      <summary>
        {label}: <span className="ask-prompt-start">{text.slice(0, FOLD_CHARS)}…</span>
      </summary>
      {text}
    </details>
  );
}
