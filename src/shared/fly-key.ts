/**
 * T7-59: the key that opens *Fly* and, pressed again, goes back to the session: ⌘⇧F on macOS, Ctrl+Shift+F elsewhere,
 * as the menu shows it (`menu.ts`) and Fly's key strips name it. Main catches it in `before-input-event`, before the
 * page, xterm or the menu sees it (`index.ts`, as T7-28's ⌘.), so a terminal with the focus never takes it.
 *
 * Free on both: neither macOS nor Electron's standard menus use ⌘⇧F, and on Linux the shell's keys are Ctrl+letter
 * (`menu.ts`'s note), which Ctrl+Shift+F leaves alone.
 */

/** The menu item's accelerator. */
export function flyAccelerator(mac: boolean): string {
  return mac ? 'Cmd+Shift+F' : 'Ctrl+Shift+F';
}

/** The key as Fly's strips show it. */
export function flyKeyLabel(mac: boolean): string {
  return mac ? '⌘⇧F' : 'Ctrl+Shift+F';
}

/** The fields of Electron's `Input` the check reads. */
export interface FlyKeyInput {
  readonly type: string;
  readonly key: string;
  readonly code: string;
  readonly meta: boolean;
  readonly control: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly isAutoRepeat: boolean;
}

/**
 * Whether a key main sees is Fly's: F by its key or its physical code, with ⌘ and Shift alone held on macOS, Ctrl and
 * Shift elsewhere. Key-ups and repeats are left alone, so one press toggles once.
 */
export function isFlyKey(input: FlyKeyInput, mac: boolean): boolean {
  return (
    input.type === 'keyDown' &&
    !input.isAutoRepeat &&
    (input.key.toLowerCase() === 'f' || input.code === 'KeyF') &&
    input.shift &&
    !input.alt &&
    (mac ? input.meta && !input.control : input.control && !input.meta)
  );
}
