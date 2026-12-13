/**
 * How an ask names a folder (sprint 5.25, P3): by its own name, and where it sits from the home folder (`~/…`), never
 * as an absolute path. An ask is read in the window beside the session that asked, and its text says what will happen
 * without the user's machine in it; the outcome a session is told still names the full path, which it works with.
 */
import { homedir } from 'node:os';
import { basename, dirname, relative, sep } from 'node:path';

/** Where `folder` sits: its parent from the home folder (`~/workspace`), or the parent's own name outside it. */
export function shownParent(folder: string, home: string = homedir()): string {
  const parent = dirname(folder);
  if (parent === home) return '~';
  const rel = relative(home, parent);
  if (rel !== '' && !rel.startsWith('..') && !rel.startsWith(sep)) return `~/${rel}`;
  const name = basename(parent);
  return name === '' ? 'the top folder' : `…/${name}`;
}

/** A folder as an ask names it: `canopy-t2-3, in ~/workspace`. */
export function shownFolder(folder: string, home: string = homedir()): string {
  return `${basename(folder)}, in ${shownParent(folder, home)}`;
}
