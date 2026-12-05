import { describe, expect, it } from 'vitest';

import type { ChangedFile } from '../../shared/api';
import {
  changeCount,
  diffHeading,
  diffMessage,
  groupsOf,
  listMessage,
  rowText,
} from './changes-view';

const files: ChangedFile[] = [
  { group: 'staged', letter: 'M', path: 'src/a.ts' },
  { group: 'unstaged', letter: 'M', path: 'src/a.ts' },
  { group: 'unstaged', letter: 'U', path: 'notes.md' },
  { group: 'conflicts', letter: '!', path: 'b.ts' },
];

describe('the Changes tab', () => {
  it('groups rows as VS Code does, skipping empty groups', () => {
    expect(groupsOf(files).map((g) => [g.title, g.files.length])).toEqual([
      ['Staged', 1],
      ['Changes', 2],
      ['Conflicts', 1],
    ]);
    expect(groupsOf(files.slice(2, 3)).map((g) => g.title)).toEqual(['Changes']);
  });

  it('counts each changed file once, with those past the cap', () => {
    expect(changeCount({ kind: 'listed', files, more: 0 })).toBe(3);
    expect(changeCount({ kind: 'listed', files, more: 7 })).toBe(10);
    expect(changeCount({ kind: 'none', reason: 'not-git' })).toBeUndefined();
    expect(changeCount(undefined)).toBeUndefined();
  });

  it("writes a row's name, folder and rename", () => {
    expect(rowText({ group: 'unstaged', letter: 'M', path: 'src/ui/App.tsx' })).toEqual({
      name: 'App.tsx',
      folder: 'src/ui',
      title: 'src/ui/App.tsx',
    });
    expect(
      rowText({ group: 'staged', letter: 'R', path: 'src/b.ts', oldPath: 'src/a.ts' }),
    ).toEqual({ name: 'a.ts → b.ts', folder: 'src', title: 'src/a.ts → src/b.ts' });
    expect(
      rowText({ group: 'staged', letter: 'R', path: 'lib/b.ts', oldPath: 'src/a.ts' }).name,
    ).toBe('src/a.ts → b.ts');
    expect(rowText({ group: 'unstaged', letter: 'U', path: 'vendor/', submodule: true }).name).toBe(
      'vendor',
    );
  });

  it('says what a diff compares', () => {
    expect(diffHeading({ group: 'staged', letter: 'M', path: 'a.ts' })).toBe('HEAD ↔ Index');
    expect(diffHeading({ group: 'unstaged', letter: 'M', path: 'a.ts' })).toBe(
      'Index ↔ Working Tree',
    );
    expect(diffHeading({ group: 'unstaged', letter: 'U', path: 'n.ts' })).toBe('Untracked');
    expect(diffHeading({ group: 'staged', letter: 'R', path: 'b.ts', oldPath: 'a.ts' })).toBe(
      'HEAD ↔ Index · renamed from a.ts',
    );
  });

  it('says why there is nothing to show', () => {
    expect(listMessage(undefined)).toBe('Reading changes…');
    expect(listMessage({ kind: 'listed', files: [], more: 0 })).toBe('No changes');
    expect(listMessage({ kind: 'listed', files, more: 0 })).toBeUndefined();
    expect(listMessage({ kind: 'none', reason: 'not-git' })).toBe('Not a git folder');
    expect(listMessage({ kind: 'none', reason: 'gone' })).toBe('Folder gone');
    expect(diffMessage({ kind: 'none', reason: 'binary' })).toBe('Binary file');
    expect(diffMessage({ kind: 'none', reason: 'too-large' })).toBe('Too large to show here');
    expect(diffMessage({ kind: 'none', reason: 'stale' })).toBe('No longer changed');
    expect(diffMessage({ kind: 'text', original: '', modified: '' })).toBeUndefined();
  });
});
