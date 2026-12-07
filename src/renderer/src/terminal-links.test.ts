import { describe, expect, it } from 'vitest';

import {
  dropText,
  escapeShellPath,
  fileUrlPath,
  findLinks,
  type FoundLink,
} from './terminal-links';

/** Each link as the text it covers, then what it names. */
function shown(text: string): string[] {
  return findLinks(text).map((link: FoundLink) => {
    const covered = text.slice(link.start, link.end);
    if (link.kind === 'url') return `${covered} → url ${link.url}`;
    const at =
      link.line === undefined
        ? ''
        : `:${String(link.line)}${link.column === undefined ? '' : `:${String(link.column)}`}`;
    return `${covered} → ${link.path}${at}`;
  });
}

describe('findLinks', () => {
  it('finds the paths Claude printed in the trial (sprint 2.9 Log)', () => {
    expect(
      shown(
        '⏺ src/x.ts:1, ~/.claude/plans/demo.md, /tmp/canopy-e1/links/notes/a file.md, https://example.com/docs?q=1',
      ),
    ).toEqual([
      'src/x.ts:1 → src/x.ts:1',
      '~/.claude/plans/demo.md → ~/.claude/plans/demo.md',
      '/tmp/canopy-e1/links/notes/a → /tmp/canopy-e1/links/notes/a',
      'file.md → file.md',
      'https://example.com/docs?q=1 → url https://example.com/docs?q=1',
    ]);
  });

  it('reads line and column, and drops trailing punctuation', () => {
    expect(shown('error at src/a.ts:12:5.')).toEqual(['src/a.ts:12:5 → src/a.ts:12:5']);
    expect(shown('see README.md.')).toEqual(['README.md → README.md']);
    expect(shown('in src/a.ts: oops')).toEqual(['src/a.ts → src/a.ts']);
    expect(shown('src/a.ts:0')).toEqual(['src/a.ts:0 → src/a.ts']);
  });

  it('takes a path out of brackets, as Claude’s tool lines print them', () => {
    expect(shown('⏺ Update(src/main/index.ts)')).toEqual(['src/main/index.ts → src/main/index.ts']);
    expect(shown('[docs/guide.md]')).toEqual(['docs/guide.md → docs/guide.md']);
  });

  it('keeps a quoted or backslash-escaped path with spaces whole', () => {
    expect(shown('opened "notes/a file.md" for you')).toEqual([
      'notes/a file.md → notes/a file.md',
    ]);
    expect(shown("cat 'my dir/x.txt'")).toEqual(['my dir/x.txt → my dir/x.txt']);
    expect(shown('`src/a.ts`')).toEqual(['src/a.ts → src/a.ts']);
    expect(shown('ls notes/a\\ file.md')).toEqual(['notes/a\\ file.md → notes/a file.md']);
  });

  it('ignores words that aren’t paths', () => {
    expect(shown('Reply with ok, and then stop.')).toEqual([]);
    expect(shown('1 / 2 and // comment')).toEqual([]);
  });

  it('finds URLs, without a sentence’s punctuation or an unbalanced bracket', () => {
    expect(shown('(see https://example.com/a_(b)).')).toEqual([
      'https://example.com/a_(b) → url https://example.com/a_(b)',
    ]);
    expect(shown('go to http://localhost:5173/, then')).toEqual([
      'http://localhost:5173/ → url http://localhost:5173/',
    ]);
    expect(shown('https:// alone')).toEqual([]);
  });

  it('doesn’t take a URL’s own path as a file path', () => {
    expect(shown('https://github.com/org/repo/blob/main/src/a.ts')).toEqual([
      'https://github.com/org/repo/blob/main/src/a.ts → url https://github.com/org/repo/blob/main/src/a.ts',
    ]);
  });

  it('tries at most 30 paths in a line', () => {
    const line = Array.from({ length: 40 }, (_, i) => `d/f${String(i)}.ts`).join(' ');
    expect(findLinks(line)).toHaveLength(30);
  });
});

describe('fileUrlPath', () => {
  it('reads a local file URL, and nothing else', () => {
    expect(fileUrlPath('file:///Users/x/a%20b.md')).toBe('/Users/x/a b.md');
    expect(fileUrlPath('file://localhost/tmp/a')).toBe('/tmp/a');
    expect(fileUrlPath('file://other-host/tmp/a')).toBeUndefined();
    expect(fileUrlPath('https://example.com/a')).toBeUndefined();
    expect(fileUrlPath('not a url')).toBeUndefined();
  });
});

describe('dropped paths', () => {
  it('are escaped as macOS Terminal escapes them', () => {
    expect(escapeShellPath('/Users/x/My File (1).png')).toBe('/Users/x/My\\ File\\ \\(1\\).png');
    expect(escapeShellPath("/tmp/it's & $HOME")).toBe("/tmp/it\\'s\\ \\&\\ \\$HOME");
    expect(escapeShellPath('/tmp/café-ü.md')).toBe('/tmp/café-ü.md');
  });

  it('are typed separated by spaces, with one trailing space', () => {
    expect(dropText(['/a b', '/c'])).toBe('/a\\ b /c ');
    expect(dropText(['', '/c'])).toBe('/c ');
    expect(dropText([])).toBe('');
    expect(dropText([''])).toBe('');
  });
});
