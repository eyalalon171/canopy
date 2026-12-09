/**
 * A message held from another repo (sprint 5.6, P5; spike H1): a bar at the top of the sidebar, as the *Reopen all*
 * bar, with its sender, receiver and full text, and *Deliver* or *Decline*. Nothing is posted before *Deliver*. The
 * oldest first; the others wait their turn, and show in their repos' logs too.
 */
import type { MessageEntry } from '../../shared/api';

interface Props {
  /** Held messages, oldest first. */
  readonly held: readonly MessageEntry[];
  readonly onDeliver: (id: string) => void;
  readonly onDecline: (id: string) => void;
}

function repoOf(path: string): string {
  return path.split('/').pop() ?? path;
}

export function HeldMessageBar({ held, onDeliver, onDecline }: Props) {
  const first = held[0];
  if (first === undefined) return null;
  return (
    <div className="held-bar" role="region" aria-label="A message waits for you">
      <p className="held-title">
        A message from another repo waits for you
        {held.length > 1 && <span className="held-more"> (1 of {held.length})</span>}
      </p>
      <p className="held-who">
        {first.from.name} ({repoOf(first.from.repoPath)}) → {first.to.name} (
        {repoOf(first.to.repoPath)})
      </p>
      <p className="held-text">{first.text}</p>
      <button
        type="button"
        className="primary"
        onClick={() => {
          onDeliver(first.id);
        }}
      >
        Deliver
      </button>
      <button
        type="button"
        onClick={() => {
          onDecline(first.id);
        }}
      >
        Decline
      </button>
    </div>
  );
}
