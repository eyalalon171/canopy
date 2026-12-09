/**
 * The messages that waited for a closed session, asked on reopening it (sprint 5.6, P6; sessions brief, decision 11):
 * each with a checkbox, all chosen at first; *Deliver N* posts the chosen ones and declines the rest, *Deliver none*
 * declines them all. Nothing is posted before the answer.
 */
import { useEffect, useRef, useState } from 'react';

import type { MessageEntry } from '../../shared/api';

interface Props {
  readonly sessionName: string;
  /** Oldest first. */
  readonly queued: readonly MessageEntry[];
  readonly onAnswer: (deliver: readonly string[]) => void;
}

export function QueuedMessagesDialog({ sessionName, queued, onAnswer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(queued.map((e) => e.id)));

  useEffect(() => {
    const element = dialog.current;
    if (element !== null && !element.open) element.showModal();
  }, []);

  const count = queued.filter((e) => chosen.has(e.id)).length;
  return (
    <dialog
      ref={dialog}
      className="queued-dialog"
      aria-labelledby="queued-title"
      onCancel={(event) => {
        // Esc isn't an answer: the messages stay queued until the user chooses.
        event.preventDefault();
      }}
    >
      <h2 id="queued-title">
        {queued.length === 1
          ? `A message waits for ${sessionName}`
          : `${String(queued.length)} messages wait for ${sessionName}`}
      </h2>
      <p className="hint">
        Sent while it was closed. Choose which to deliver now; the others are declined.
      </p>
      <ul className="queued-list">
        {queued.map((e) => (
          <li key={e.id}>
            <label>
              <input
                type="checkbox"
                checked={chosen.has(e.id)}
                onChange={(event) => {
                  const next = new Set(chosen);
                  if (event.target.checked) next.add(e.id);
                  else next.delete(e.id);
                  setChosen(next);
                }}
              />
              <span>
                <b>{e.from.name}</b> · {new Date(e.at).toLocaleString()}
                <span className="queued-text">{e.text}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="dialog-buttons">
        <button
          type="button"
          onClick={() => {
            onAnswer([]);
          }}
        >
          Deliver none
        </button>
        <button
          type="button"
          className="primary"
          disabled={count === 0}
          onClick={() => {
            onAnswer(queued.filter((e) => chosen.has(e.id)).map((e) => e.id));
          }}
        >
          Deliver {count}
        </button>
      </div>
    </dialog>
  );
}
