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

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.8 (P10, P8): while Fly shows, the workspace under it keeps its terminals' sizes, so coming back finds each
// session as it was, never redrawn: the sidebar folding to Fly's rail widens the workspace, and a fit there would
// resize every session's screen. And a session's one terminal lent to Fly's HUD and given back, never a second xterm.

/** Every open terminal's fit, and whether fits wait while Fly shows. */
const fits = new Set<FitAddon>();
let holding = false;

/** A session's terminal, as the HUD borrows it. */
interface Lendable {
  readonly term: Terminal;
  readonly fit: FitAddon;
  readonly host: HTMLElement;
  /** Its size as Fly opened, to give it back at. */
  size?: { readonly cols: number; readonly rows: number };
  lent: boolean;
}
const sessions = new Map<string, Lendable>();

/** Fits the terminal to its pane, unless Fly shows: a pane's `ResizeObserver` calls it in place of `fit.fit()`. */
export function refit(fit: FitAddon): void {
  if (!holding) fit.fit();
}

/** Counts a terminal's fit, until the returned function is called as it closes. */
export function trackFit(fit: FitAddon): () => void {
  fits.add(fit);
  return () => {
    fits.delete(fit);
  };
}

/** Lets the HUD borrow a session's terminal, by the window's key for the session, until the returned function. */
export function lendable(
  key: string,
  term: Terminal,
  fit: FitAddon,
  host: HTMLElement,
): () => void {
  const entry: Lendable = { term, fit, host, lent: false };
  sessions.set(key, entry);
  return () => {
    if (sessions.get(key) === entry) sessions.delete(key);
  };
}

/**
 * Holds the terminals' fits while Fly shows (P10), each session's size kept as it was; on release, each fits its pane
 * again, which changes nothing when the window kept its size.
 */
export function holdTerminals(on: boolean): void {
  if (on === holding) return;
  holding = on;
  if (on) {
    for (const entry of sessions.values())
      entry.size = { cols: entry.term.cols, rows: entry.term.rows };
    return;
  }
  const lent = new Set([...sessions.values()].filter((e) => e.lent).map((e) => e.fit));
  for (const fit of fits) if (!lent.has(fit)) fit.fit();
}

/** A terminal the HUD holds: fit it to its new host, and give it back. */
export interface Lent {
  readonly fit: () => void;
  readonly giveBack: () => void;
}

/**
 * Moves a session's terminal into `into`, fitted to it and focused (P8): the same xterm, its scrollback with it. The
 * session's screen resizes, and Claude redraws it. `giveBack` puts it back in its pane at the size it had as Fly
 * opened (or fitted there, outside Fly). Undefined for a session with no terminal, or one already lent.
 */
export function lendTerminal(key: string, into: HTMLElement): Lent | undefined {
  const entry = sessions.get(key);
  const element = entry?.term.element;
  if (entry === undefined || element === undefined || entry.lent) return undefined;
  entry.lent = true;
  into.append(element);
  entry.fit.fit();
  entry.term.focus();
  let given = false;
  return {
    fit: () => {
      if (!given) entry.fit.fit();
    },
    giveBack: () => {
      if (given) return;
      given = true;
      entry.lent = false;
      entry.host.append(element);
      const size = entry.size;
      if (holding && size !== undefined) entry.term.resize(size.cols, size.rows);
      else entry.fit.fit();
    },
  };
}
