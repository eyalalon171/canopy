/**
 * The terminal every pane uses, Claude's and the shells' alike (sprint 2.1, P3: same font and scrollback), with the
 * look Settings give it (sprint 2.4, P6).
 */
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal } from '@xterm/xterm';

import { currentLook, followTerminal } from './appearance';

/** Opens a terminal in `element`, fitted to it. */
export function openTerminal(element: HTMLElement): { term: Terminal; fit: FitAddon } {
  const look = currentLook();
  const term = new Terminal({
    allowProposedApi: true,
    cursorBlink: true,
    fontFamily: look.fontFamily,
    fontSize: look.fontSize,
    macOptionIsMeta: true,
    scrollback: look.scrollback,
    theme: { background: '#1e1e1e' },
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.open(element);
  fit.fit();
  followTerminal(term, fit);
  return { term, fit };
}
