import type { Input } from 'electron';

/**
 * T7-28: whether a key main sees in `before-input-event` leaves *Fly*'s lent terminal: ⌘. (macOS's own cancel), or ⌘Esc
 * where it arrives, each by its key or its physical code, with ⌘ alone held. A real ⌘Esc never reached Canopy on a
 * Mac in T7-28's check, while ⌘. did. Key-ups and repeats are left alone, so one press leaves once.
 */
export function isLeaveKey(
  input: Pick<
    Input,
    'type' | 'key' | 'code' | 'meta' | 'control' | 'alt' | 'shift' | 'isAutoRepeat'
  >,
): boolean {
  return (
    input.type === 'keyDown' &&
    !input.isAutoRepeat &&
    (input.key === '.' ||
      input.code === 'Period' ||
      input.key === 'Escape' ||
      input.code === 'Escape') &&
    input.meta &&
    !input.control &&
    !input.alt &&
    !input.shift
  );
}
