/**
 * The look Settings control (sprint 2.4, P6): the terminals' font, size and scrollback, and Monaco's font size. Open
 * terminals and editors change at once, with no restart, and keep their scrollback.
 */
import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from '@xterm/xterm';
import { useSyncExternalStore } from 'react';

import type { Settings } from '../../shared/api';

export type Look = Settings['terminal'];

/** Until the settings arrive: what Canopy used before Settings existed (as `DEFAULT_SETTINGS` in main). */
let look: Look = {
  fontFamily: 'Menlo, Monaco, "SF Mono", monospace',
  fontSize: 13,
  scrollback: 10_000,
  editorFontSize: 12,
  editorWrap: false,
};

const terminals = new Set<{ readonly term: Terminal; readonly fit: FitAddon }>();
const listeners = new Set<() => void>();

export function currentLook(): Look {
  return look;
}

/** Follows a terminal so later changes reach it. It's dropped once its element has left the page. */
export function followTerminal(term: Terminal, fit: FitAddon): void {
  terminals.add({ term, fit });
}

export function setLook(next: Look): void {
  if (
    next.fontFamily === look.fontFamily &&
    next.fontSize === look.fontSize &&
    next.scrollback === look.scrollback &&
    next.editorFontSize === look.editorFontSize &&
    next.editorWrap === look.editorWrap
  ) {
    return;
  }
  look = next;
  for (const entry of terminals) {
    if (entry.term.element?.isConnected !== true) {
      terminals.delete(entry);
      continue;
    }
    entry.term.options.fontFamily = next.fontFamily;
    entry.term.options.fontSize = next.fontSize;
    entry.term.options.scrollback = next.scrollback;
    entry.fit.fit();
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Monaco's font size, kept current. */
export function useEditorFontSize(): number {
  return useSyncExternalStore(subscribe, () => look.editorFontSize);
}

/** Whether *Files*' editor wraps long lines (T2-16), kept current. */
export function useEditorWrap(): boolean {
  return useSyncExternalStore(subscribe, () => look.editorWrap);
}
