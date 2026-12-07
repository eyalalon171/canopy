/**
 * The terminal every pane uses, Claude's and the shells' alike (sprint 2.1, P3: same font and scrollback), with the
 * look Settings give it (sprint 2.4, P6), and its links and drops (sprint 2.9).
 */
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal, type IDisposable } from '@xterm/xterm';

import { currentLook, followTerminal } from './appearance';
import { attachLinks, type LinkHost } from './terminal-linker';

/** Opens a terminal in `element`, fitted to it, with links and drops for `host`'s session. Dispose `links` first. */
export function openTerminal(
  element: HTMLElement,
  host: LinkHost,
): { term: Terminal; fit: FitAddon; links: IDisposable } {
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
  const links = attachLinks(term, element, host);
  return { term, fit, links };
}
