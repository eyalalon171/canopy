/**
 * The sidebar's width (sprint 1.7): dragged by its right border from 150 to 360 px, 240 by default, kept in the
 * window's own storage (ADR 0008, noted 2026-12-13). Below 180 px the cards take the compact look (the spike's F).
 */

import { useState, type KeyboardEvent, type PointerEvent } from 'react';

export const SIDEBAR_MIN = 150;
export const SIDEBAR_MAX = 360;
export const SIDEBAR_DEFAULT = 240;
/** Below this width the cards take the compact look. */
export const COMPACT_BELOW = 180;
/** The key the width is kept under in `localStorage`. */
export const SIDEBAR_WIDTH_KEY = 'canopy.sidebarWidth';

/** A width brought into 150–360, rounded to a whole pixel; anything that isn't a finite number is the default. */
export function clampWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_DEFAULT;
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(width)));
}

/**
 * The width a stored value names: a whole number of pixels in 150–360, written as digits only. Anything else (none,
 * not a number, out of range) is read as the default, never clamped: a value that doesn't check out isn't trusted.
 */
export function readWidth(stored: string | null | undefined): number {
  if (stored === null || stored === undefined || !/^\d{1,4}$/.test(stored)) return SIDEBAR_DEFAULT;
  const width = Number(stored);
  return width >= SIDEBAR_MIN && width <= SIDEBAR_MAX ? width : SIDEBAR_DEFAULT;
}

/** Whether the cards take the compact look at this width. */
export function isCompact(width: number): boolean {
  return width < COMPACT_BELOW;
}

/** The kept width, or the default when storage can't be read (a private window, blocked site data). */
export function loadWidth(storage: Pick<Storage, 'getItem'> | undefined): number {
  try {
    return readWidth(storage?.getItem(SIDEBAR_WIDTH_KEY));
  } catch {
    return SIDEBAR_DEFAULT;
  }
}

/** Keeps the width; a storage that refuses it only loses the width at the next launch. */
export function saveWidth(storage: Pick<Storage, 'setItem'> | undefined, width: number): void {
  try {
    storage?.setItem(SIDEBAR_WIDTH_KEY, String(clampWidth(width)));
  } catch {
    // Nothing to do: the width is the window's own look, and 240 comes back next time.
  }
}

/** The window's own storage, or none where reading it throws. */
function windowStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** The width an arrow key moves the border by. */
const KEY_STEP = 10;

export interface SidebarWidth {
  readonly width: number;
  readonly compact: boolean;
  /** True while the border is dragged. */
  readonly dragging: boolean;
  /**
   * The session pane's width while the border is dragged: it keeps the width it had, so the terminals refit once, when
   * the drag ends, not on every frame (sprint 1.4's Log: a refit per frame flickers).
   */
  readonly paneWidth: number | undefined;
  /** The handlers of the border's own element. */
  readonly border: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
    readonly onDoubleClick: () => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
}

/**
 * The sidebar's width and its border's drag (P1): 150–360 px, kept in `localStorage` when a drag ends, 240 again on a
 * double-click. `pane` finds the session pane's element when a drag starts, to hold its width.
 */
export function useSidebarWidth(pane: () => HTMLElement | null): SidebarWidth {
  const [width, setWidth] = useState(() => loadWidth(windowStorage()));
  const [drag, setDrag] = useState<{ x: number; from: number; pane: number | undefined }>();
  const set = (next: number) => {
    const clamped = clampWidth(next);
    setWidth(clamped);
    return clamped;
  };
  const end = (event: PointerEvent<HTMLElement>) => {
    if (drag === undefined) return;
    saveWidth(windowStorage(), set(drag.from + event.clientX - drag.x));
    setDrag(undefined);
  };
  return {
    width,
    compact: isCompact(width),
    dragging: drag !== undefined,
    paneWidth: drag?.pane,
    border: {
      onPointerDown: (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ x: event.clientX, from: width, pane: pane()?.getBoundingClientRect().width });
      },
      onPointerMove: (event) => {
        if (drag !== undefined) set(drag.from + event.clientX - drag.x);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onDoubleClick: () => {
        saveWidth(windowStorage(), set(SIDEBAR_DEFAULT));
      },
      onKeyDown: (event) => {
        const step =
          event.key === 'ArrowLeft' ? -KEY_STEP : event.key === 'ArrowRight' ? KEY_STEP : 0;
        if (step === 0) return;
        event.preventDefault();
        saveWidth(windowStorage(), set(width + step));
      },
    },
  };
}
