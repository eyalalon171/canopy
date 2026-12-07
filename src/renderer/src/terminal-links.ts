/**
 * Links and drops in the terminals (sprint 2.9, ADR 0019), the parts that need no terminal: finding paths and URLs
 * in a line of text, and typing dropped paths as macOS Terminal does.
 *
 * Claude Code prints URLs as OSC 8 links, which xterm.js finds itself, and paths as plain text (sprint 2.9 Log, P1);
 * shells print both as plain text. What's found here is only a candidate: main decides what a path names.
 */

/** A path or URL found in a line, by its place in the line's text: `start` inclusive, `end` exclusive. */
export type FoundLink =
  | { readonly kind: 'url'; readonly start: number; readonly end: number; readonly url: string }
  | {
      readonly kind: 'path';
      readonly start: number;
      readonly end: number;
      readonly path: string;
      readonly line?: number;
      readonly column?: number;
    };

/** At most this many paths are tried per line, so a line of noise doesn't send main a flood. */
const PATHS_PER_LINE = 30;

/** A URL runs to the next space, quote or angle bracket. */
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"'`]+/g;

/**
 * A path-like token: quoted (spaces allowed inside), or a run of characters a path is made of, with backslash-escaped
 * spaces as a shell prints them. Brackets, commas and semicolons end a run, so `Update(src/a.ts)` gives `src/a.ts`.
 */
const TOKEN_PATTERN = /"([^"\n]+)"|'([^'\n]+)'|`([^`\n]+)`|((?:\\ |[^\s"'`<>()[\]{},;|])+)/g;

/** A token is tried as a path when it has a `/`, or looks like a file name with an extension (`README.md`). */
const FILE_NAME = /^[\w.-]*[\w-]\.[A-Za-z0-9]{1,12}$/;

/** Trailing punctuation that ends a sentence rather than a path. */
const TRAILING = /[.,;:!?]+$/;

/** Unbalanced closing brackets at the end, as in `(see https://example.com/a)`. */
function trimUnbalanced(text: string): string {
  let out = text;
  for (const [open, close] of [
    ['(', ')'],
    ['[', ']'],
    ['{', '}'],
  ] as const) {
    while (out.endsWith(close) && count(out, open) < count(out, close)) out = out.slice(0, -1);
  }
  return out;
}

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

function trimUrl(url: string): string {
  let out = url;
  for (;;) {
    const next = trimUnbalanced(out.replace(TRAILING, ''));
    if (next === out) return out;
    out = next;
  }
}

/** Splits `path:line` or `path:line:column`, as compilers and Claude print them. */
function splitLine(text: string): { path: string; line?: number; column?: number } {
  const match = /^(.*?):(\d+)(?::(\d+))?$/.exec(text);
  if (match === null || match[1] === undefined || match[1] === '') return { path: text };
  const line = Number(match[2]);
  const column = match[3] === undefined ? undefined : Number(match[3]);
  return {
    path: match[1],
    ...(line > 0 ? { line } : {}),
    ...(column !== undefined && column > 0 ? { column } : {}),
  };
}

function isPathLike(path: string): boolean {
  if (path === '' || path.includes('://')) return false;
  if (path === '~' || path.startsWith('~/')) return true;
  return path.includes('/') ? /[\w~]/.test(path) : FILE_NAME.test(path);
}

/** URLs and path candidates in `text`, one terminal line, in order. */
export function findLinks(text: string): FoundLink[] {
  const found: FoundLink[] = [];
  const taken: [number, number][] = [];

  for (const match of text.matchAll(URL_PATTERN)) {
    const url = trimUrl(match[0]);
    const start = match.index;
    if (url.length <= 'https://'.length) continue;
    found.push({ kind: 'url', start, end: start + url.length, url });
    taken.push([start, start + match[0].length]);
  }

  let paths = 0;
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    if (paths >= PATHS_PER_LINE) break;
    const start = match.index;
    if (taken.some(([from, to]) => start < to && start + match[0].length > from)) continue;
    const quoted = match[1] ?? match[2] ?? match[3];
    // A quoted path keeps its quotes out of the link; a bare one loses trailing punctuation.
    const inner = quoted ?? trimUnbalanced(match[4] ?? '').replace(/[.,;!?]+$/, '');
    const innerStart = quoted === undefined ? start : start + 1;
    const { path: spelled, line, column } = splitLine(inner.replace(/:+$/, ''));
    const path = spelled.replace(/\\(.)/g, '$1');
    if (!isPathLike(path)) continue;
    const length = inner.replace(/:+$/, '').length;
    found.push({
      kind: 'path',
      start: innerStart,
      end: innerStart + length,
      path,
      ...(line === undefined ? {} : { line }),
      ...(column === undefined ? {} : { column }),
    });
    paths += 1;
  }

  return found.sort((a, b) => a.start - b.start);
}

/** The local path of a `file://` URL (an OSC 8 link from `ls --hyperlink` and the like), or undefined. */
export function fileUrlPath(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'file:') return undefined;
    if (parsed.hostname !== '' && parsed.hostname !== 'localhost') return undefined;
    return decodeURIComponent(parsed.pathname);
  } catch {
    return undefined;
  }
}

/** Characters a shell reads specially, escaped with a backslash as macOS Terminal escapes a dropped path. */
const SHELL_SPECIAL = /[\s!"#$&'()*;<>?[\\\]`{|}~^]/g;

export function escapeShellPath(path: string): string {
  return path.replace(SHELL_SPECIAL, (char) => `\\${char}`);
}

/** What a drop of `paths` types: each escaped, separated by spaces, with a trailing space; '' for none. */
export function dropText(paths: readonly string[]): string {
  const usable = paths.filter((p) => p !== '');
  return usable.length === 0 ? '' : `${usable.map(escapeShellPath).join(' ')} `;
}
