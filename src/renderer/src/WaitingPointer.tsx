/**
 * The pointer (sprint 5.25, P8): one line at the sidebar's top while anything waits on a session whose dock isn't in
 * view. *Show* goes to the oldest such item. Until Fly's count replaces it (7.1).
 */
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
