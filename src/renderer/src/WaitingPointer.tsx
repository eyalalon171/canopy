/**
 * The pointer (sprint 5.25, P8): one line at the sidebar's top while anything waits on a session whose dock isn't in
 * view. *Show* goes to the oldest such item. Until Fly's count replaces it (7.1).
 *
 * `DonePointer` (T7-3): a line of the same look under it while a semi-auto lead's *done* line (sprint 7.6, P4) ran out
 * of view, each for the minute the dock keeps it, unless it was read there. *Show* goes to the newest one's lead.
 */
import { useEffect, useState } from 'react';

import { DONE_KEEP_MS, type DoneAsk } from '../../shared/modes';
import { doneOutOfView, withSeen, type WaitingSession } from './waiting';

interface Props {
  /** Items waiting out of view, every kind. */
  readonly count: number;
  readonly onShow: () => void;
}

export function WaitingPointer({ count, onShow }: Props) {
  if (count === 0) return null;
  return (
    <div className="waiting-pointer" role="status" aria-label="Asks waiting">
      <span className="waiting-pointer-text">
        {count} {count === 1 ? 'ask' : 'asks'} waiting
      </span>
      <span aria-hidden="true"> · </span>
      <button type="button" className="waiting-pointer-show" onClick={onShow}>
        Show
      </button>
    </div>
  );
}

interface DoneProps {
  /** Every *done* line main sends, as `useDoneAsks` follows them. */
  readonly done: readonly DoneAsk[];
  readonly sessions: readonly WaitingSession[];
  /** Whether a session's dock is in view now. */
  readonly inView: (sessionId: string) => boolean;
  /** Opens the session the newest line ran for, on its Claude tab. */
  readonly onShow: (sessionId: string) => void;
}

export function DonePointer({ done, sessions, inView, onShow }: DoneProps) {
  // A line in the dock now is read: it never points again (adjusted in render, as React's docs do for derived state).
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const nextSeen = withSeen(seen, done, inView);
  if (nextSeen !== seen) setSeen(nextSeen);
  // As the dock: the timer moves `now` when the oldest line's minute ends.
  const [now, setNow] = useState(() => Date.now());
  const shown = doneOutOfView(done, sessions, now, inView, nextSeen);
  const next = shown.length === 0 ? undefined : Math.min(...shown.map((d) => d.at)) + DONE_KEEP_MS;
  useEffect(() => {
    if (next === undefined) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(0, next - Date.now()) + 50,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [next, done]);
  const newest = shown[0];
  if (newest === undefined) return null;
  // As the dock's line: the check and the title, which a narrow sidebar ends in an ellipsis; the rest in the tooltip.
  const text = shown.length === 1 ? newest.title : `${String(shown.length)} done in semi-auto`;
  return (
    <div
      className="waiting-pointer done-pointer"
      role="status"
      aria-label="Ran in semi-auto"
      title={`Ran with no Confirm in ${newest.name}’s semi-auto batch: ${newest.outcome}`}
    >
      <span className="done-ok" aria-hidden="true">
        ✓
      </span>
      <span className="waiting-pointer-text">{text}</span>
      <span aria-hidden="true"> · </span>
      <button
        type="button"
        className="waiting-pointer-show"
        onClick={() => {
          onShow(newest.sessionId);
        }}
      >
        Show
      </button>
    </div>
  );
}
