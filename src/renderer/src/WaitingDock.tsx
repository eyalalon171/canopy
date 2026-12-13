/**
 * The dock (sprint 5.25, P5): the items waiting on the selected session, between its tab strip and its terminal while
 * its Claude tab shows. The oldest shows, with *1 of N* when more wait. It pushes the terminal down, which refits, and
 * is capped at half the pane, with its own scroll (styles.css).
 */
import { WaitingPanel, type WaitingAnswers } from './WaitingPanel';
import { waitingKey, type Waiting } from './waiting';

interface Props {
  /** The session's items, oldest first. */
  readonly items: readonly Waiting[];
  readonly answers: WaitingAnswers;
  /** The session isn't running (P9). */
  readonly closed: boolean;
}

export function WaitingDock({ items, answers, closed }: Props) {
  const first = items[0];
  if (first === undefined) return null;
  return (
    <div className="waiting-dock">
      <WaitingPanel
        key={waitingKey(first)}
        item={first}
        answers={answers}
        position={{ index: 1, count: items.length }}
        closed={closed}
      />
    </div>
  );
}
