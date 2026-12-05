/** The terminal every pane uses, Claude's and the shells' alike (sprint 2.1, P3: same font and scrollback). */
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal } from '@xterm/xterm';

/** Opens a terminal in `element`, fitted to it. */
export function openTerminal(element: HTMLElement): { term: Terminal; fit: FitAddon } {
  const term = new Terminal({
    allowProposedApi: true,
    cursorBlink: true,
    fontFamily: 'Menlo, Monaco, "SF Mono", monospace',
    fontSize: 13,
    macOptionIsMeta: true,
    scrollback: 10_000,
    theme: { background: '#1e1e1e' },
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.open(element);
  fit.fit();
  return { term, fit };
}
