/**
 * A session's ask (sprint 5.11, P1; plans brief, decision 12; sprint 5.25, P2): who asks, exactly what will happen, its
 * choices and *Confirm* or *Decline*. Nothing runs before *Confirm*; main runs it and tells the session.
 *
 * A batch's ask (sprint 5.17, P3) shows a row per entry, each ticked unless the user unticks it, with its own choices.
 * *Confirm* acts on the ticked rows. Since 5.25 its text is trimmed (P3): one line per title, a row's details and the
 * ask's notes behind a closed *Details*, and each first command whole in a scroll box with its length (P4; T5-64).
 *
 * It takes one ask and its answer calls, and knows nothing about where it's mounted: docked under the asking session's
 * Claude tab now, on Fly's cards later (7.1).
 *
 * Sprint 7.6 (P3; P1's look): a batch's start carries *Semi-auto for this batch* in an amber band above *Confirm*, with
 * what it lets the lead do with no *Confirm* and what it never covers. Sprint 7.4 (P3; P2's look D): a menu of the three
 * modes and a table of what each lets the lead do, the chosen column washed; the band amber in semi-auto, orchid in
 * full-auto.
 */
import { useState } from 'react';

import type { Ask, AskRow } from '../../shared/asks';
import { MODE_LABELS, MODES, type Mode } from '../../shared/modes'; // sprint 7.4

interface Props {
  readonly ask: Ask;
  /** *Confirm*, with the ids of the choices and rows left on. */
  readonly onConfirm: (id: string, on: readonly string[]) => void;
  readonly onDecline: (id: string) => void;
}

/**
 * The ticks of asks not yet answered, by ask id (P5): a switch to another session unmounts the dock, and coming back
 * shows the ticks as the user left them. Dropped on an answer.
 */
const kept = new Map<string, ReadonlySet<string>>();

function startTicks(ask: Ask): ReadonlySet<string> {
  return (
    kept.get(ask.id) ??
    new Set([
      ...ask.choices.filter((c) => c.on).map((c) => c.id),
      // Every row starts ticked (5.17, P3), with its own choices as the ask sets them.
      ...ask.rows.flatMap((r) => [r.id, ...r.choices.filter((c) => c.on).map((c) => c.id)]),
    ])
  );
}

function repoOf(path: string): string {
  return path.split('/').pop() ?? path;
}

export function AskPanel({ ask, onConfirm, onDecline }: Props) {
  const [on, setOn] = useState<ReadonlySet<string>>(() => startTicks(ask));
  const [answered, setAnswered] = useState(false);
  // Sprint 7.4: several at once, as the mode menu sets two choices in one change.
  const setMany = (changes: readonly (readonly [string, boolean])[]) => {
    const next = new Set(on);
    for (const [id, checked] of changes) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    kept.set(ask.id, next);
    setOn(next);
  };
  const toggle = (id: string, checked: boolean) => {
    setMany([[id, checked]]);
  };
  const ticked = ask.rows.filter((r) => on.has(r.id)).length;
  return (
    <div className="ask-panel">
      <p className="ask-title">
        {ask.caller.name} asks: {ask.title}
      </p>
      <p className="ask-who">in {repoOf(ask.caller.repoPath)}</p>
      {ask.details.map((line, i) => (
        <p key={i} className="ask-detail">
          {line}
        </p>
      ))}
      {ask.prompt !== undefined && <FirstCommand text={ask.prompt} />}
      {/* Sprint 5.24, P2: a long text under its label (an adopt's boundary), whole as a first command is. */}
      {ask.text !== undefined && <FirstCommand label={ask.text.label} text={ask.text.body} />}
      {ask.rows.length > 0 && (
        <ol className="ask-rows">
          {ask.rows.map((row) => (
            <RowItem key={row.id} row={row} on={on} onToggle={toggle} />
          ))}
        </ol>
      )}
      {ask.choices
        .filter((choice) => choice.id !== ask.band?.semi && choice.id !== ask.band?.full)
        .map((choice) => (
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
      <Details lines={ask.notes} />
      {/* Sprint 7.6, P3: the batch's mode, in its band. */}
      {ask.band !== undefined && <ModeBand ask={ask} on={on} onSet={setMany} />}
      <div className="ask-buttons">
        <button
          type="button"
          className="primary"
          // A batch with every row unticked has nothing to confirm: *Decline* says so.
          disabled={answered || (ask.rows.length > 0 && ticked === 0)}
          onClick={() => {
            setAnswered(true);
            kept.delete(ask.id);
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
            kept.delete(ask.id);
            onDecline(ask.id);
          }}
        >
          Decline
        </button>
      </div>
    </div>
  );
}

/** One row of a batch: its tick and one-line title, its first command, its choices, and its details folded. */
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
      {row.prompt !== undefined && <FirstCommand text={row.prompt} />}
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
      <Details lines={row.details} />
    </li>
  );
}

/**
 * Sprint 7.6 (P3): the batch's mode, what it lets the asker do with no *Confirm*, and what it never covers. Sprint 7.4
 * (P2's look D): a menu of the three modes, sent as the band's two choices (semi-auto ticks `semi`, full-auto both), and
 * a table of what each mode lets the lead do, the chosen column washed.
 */
function ModeBand({
  ask,
  on,
  onSet,
}: {
  readonly ask: Ask;
  readonly on: ReadonlySet<string>;
  readonly onSet: (changes: readonly (readonly [string, boolean])[]) => void;
}) {
  const band = ask.band;
  if (band === undefined) return null;
  const mode: Mode = on.has(band.full) ? 'full-auto' : on.has(band.semi) ? 'semi-auto' : 'manual';
  const choose = (next: Mode) => {
    onSet([
      [band.semi, next !== 'manual'],
      [band.full, next === 'full-auto'],
    ]);
  };
  return (
    <div className={mode === 'manual' ? 'mode-band' : `mode-band on ${mode}`} data-mode={mode}>
      <label className="mode-band-tick">
        {ask.caller.name}&apos;s batch&apos;s mode{' '}
        <select
          aria-label="This batch's mode"
          value={mode}
          onChange={(event) => {
            choose(event.target.value as Mode);
          }}
        >
          {MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_LABELS[m]}
            </option>
          ))}
        </select>
      </label>
      <table className="mode-table">
        <thead>
          <tr>
            <th>The lead, with no Confirm</th>
            {MODES.map((m) => (
              <th key={m} className={m === mode ? 'chosen' : undefined}>
                {MODE_LABELS[m]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {band.rows.map((row) => (
            <tr key={row.text}>
              <td>{row.text}</td>
              {MODES.map((m) => (
                <td
                  key={m}
                  className={[row.modes.includes(m) ? 'yes' : 'no', m === mode ? 'chosen' : '']
                    .join(' ')
                    .trim()}
                >
                  {row.modes.includes(m) ? '✓' : '–'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mode-band-still">{band.still}</p>
      {/* T5-155: a full-auto merge needs the repo's Issues on; said plainly when it's off. */}
      {mode === 'full-auto' && band.issuesOff !== undefined && (
        <p className="mode-band-issues" role="note">
          {band.issuesOff}
        </p>
      )}
    </div>
  );
}

/** Lines behind a closed *Details* (P3): none, no disclosure. */
function Details({ lines }: { readonly lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <details className="ask-details">
      <summary>Details</summary>
      {lines.map((line, i) => (
        <p key={i} className="ask-detail">
          {line}
        </p>
      ))}
    </details>
  );
}

/**
 * A first command, whole (P4; T5-64): never folded, in a box of fixed height that scrolls, with its length beside it,
 * so *Confirm* can't go with most of it unseen. An ask's long text under another label (5.24's adopt boundary) too.
 */
function FirstCommand({
  text,
  label = 'First command',
}: {
  readonly text: string;
  readonly label?: string;
}) {
  const length = text.length;
  return (
    <div className="first-command">
      <p className="first-command-head">
        {label}{' '}
        <span className="first-command-length">
          {length.toLocaleString('en-US')} character{length === 1 ? '' : 's'}
        </span>
      </p>
      <pre className="first-command-text" tabIndex={0} aria-label={label}>
        {text}
      </pre>
    </div>
  );
}
