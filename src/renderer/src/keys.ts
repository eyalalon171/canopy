/** Keys Claude's terminal sends differently from xterm.js's defaults (sprint 2.4, T2-8). */

/**
 * What Shift+Enter sends: `ESC CR`, as Option+Enter does. xterm.js sends a plain `CR` for it, which submits the
 * prompt. Measured on Claude Code 2.1.337 (sprint 2.4 Log): `ESC CR` starts a new line, as `CSI 13;2u` does.
 */
export const SHIFT_ENTER = '\x1b\r';

/** Whether a key event is Shift+Enter alone, with no other modifier. */
export function isShiftEnter(event: {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}): boolean {
  return (
    event.key === 'Enter' && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey
  );
}
