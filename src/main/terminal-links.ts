/**
 * Links in the terminals (sprint 2.9, ADR 0019): what a ⌘-clicked path or URL in Claude's terminal or a shell may
 * reach on this machine.
 *
 * The window sends the text it found, never a resolved path. Main resolves it: a path inside the session's folder is
 * returned relative to that folder, for *Files* to open through ADR 0014's own calls; any other path must be an
 * existing regular file, which only the editor ever opens (ADR 0015, amended). The window never reads a file outside
 * the folder. A URL reaches the browser only if it is `http` or `https`.
 */
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';

import { isInside, isWorkspacePath } from './files';

/** The longest text main resolves: a path or URL longer than this isn't one a terminal shows. */
export const LINK_TEXT_CAP = 4096;

/** What a path in a terminal names, as main found it. */
export type ResolvedPath =
  /** Inside the session's folder: `path` relative to it (`''` for the folder itself), for *Files*. */
  | { readonly kind: 'inside'; readonly path: string; readonly folder: boolean }
  /** An existing regular file outside the folder, resolved: only the editor opens it. */
  | { readonly kind: 'outside'; readonly file: string }
  | { readonly kind: 'none' };

const NONE: ResolvedPath = { kind: 'none' };

/** Text main will try as a path: short, one line, no control characters. */
function isPathText(text: string): boolean {
  // eslint-disable-next-line no-control-regex
  return text !== '' && text.length <= LINK_TEXT_CAP && !/[\u0000-\u001f\u007f]/.test(text);
}

/**
 * Resolves `text`, a path as a terminal printed it: absolute, `~` or `~/…` (the user's home), or relative to the
 * session's `folder`. Links are followed (`realpath`), so a path that leads out of the folder, through `..` or a link,
 * is outside. Inside, nothing under `.git` is offered, as *Files* never shows it.
 */
export async function resolveTerminalPath(
  folder: string | undefined,
  text: string,
  home: string,
): Promise<ResolvedPath> {
  if (!isPathText(text)) return NONE;
  let full: string;
  if (text === '~') full = home;
  else if (text.startsWith('~/')) full = join(home, text.slice(2));
  else if (isAbsolute(text)) full = text;
  else if (folder === undefined) return NONE;
  else full = join(folder, text);

  let real: string;
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    real = await realpath(full);
    info = await stat(real);
  } catch {
    return NONE;
  }

  const root = folder === undefined ? undefined : await realpath(folder).catch(() => undefined);
  if (root !== undefined && isInside(root, real)) {
    if (!info.isFile() && !info.isDirectory()) return NONE;
    const path = relative(root, real).split(sep).join('/');
    if (path !== '' && !isWorkspacePath(path)) return NONE;
    return { kind: 'inside', path, folder: info.isDirectory() };
  }
  return info.isFile() ? { kind: 'outside', file: real } : NONE;
}

/** The URL to hand to the browser, or undefined: only `http` and `https`, as the URL parser reads them. */
export function browserUrl(text: unknown): string | undefined {
  if (typeof text !== 'string' || text.length > LINK_TEXT_CAP) return undefined;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  if (url.hostname === '') return undefined;
  return url.href;
}
