import { describe, expect, it } from 'vitest';

import type { ChangeList } from '../../shared/api';
import {
  afterReread,
  changeTints,
  childPath,
  isDirty,
  nameProblem,
  openedFile,
  parentOf,
  reloaded,
  renamedPath,
  savedAs,
} from './files-view';

describe('the Files tab', () => {
  it('works with paths relative to the session’s folder', () => {
    expect(childPath('', 'a')).toBe('a');
    expect(childPath('src/ui', 'App.tsx')).toBe('src/ui/App.tsx');
    expect(parentOf('src/ui/App.tsx')).toBe('src/ui');
    expect(parentOf('a')).toBe('');
    expect(renamedPath('src/ui/App.tsx', 'src', 'lib')).toBe('lib/ui/App.tsx');
    expect(renamedPath('src2/a', 'src', 'lib')).toBe('src2/a');
    expect(renamedPath('a.ts', 'a.ts', 'b.ts')).toBe('b.ts');
  });

  it('checks a typed name before main checks it again', () => {
    expect(nameProblem('notes.md')).toBeUndefined();
    expect(nameProblem('docs/notes.md')).toBeUndefined();
    expect(nameProblem(' ')).toBe('Type a name.');
    expect(nameProblem('/abs')).toBeDefined();
    expect(nameProblem('../up')).toBeDefined();
    expect(nameProblem('a//b')).toBeDefined();
    expect(nameProblem('.git/hooks/x')).toBeDefined();
  });

  it('tints changed files and the folders holding them', () => {
    const list: ChangeList = {
      kind: 'listed',
      files: [
        { group: 'staged', letter: 'A', path: 'src/ui/App.tsx' },
        { group: 'unstaged', letter: 'M', path: 'src/ui/App.tsx' },
        { group: 'unstaged', letter: 'U', path: 'notes.md' },
      ],
      more: 0,
    };
    const tints = changeTints(list);
    expect([...tints.files]).toEqual([
      ['src/ui/App.tsx', 'M'],
      ['notes.md', 'U'],
    ]);
    expect([...tints.folders]).toEqual(['src/ui', 'src']);
    expect(changeTints(undefined).files.size).toBe(0);
  });

  it('reloads an unedited file in place, and keeps edits when the disk changes under them', () => {
    const opened = openedFile('a.ts', { kind: 'text', text: 'one\n', hash: 'h1' });
    expect(isDirty(opened)).toBe(false);
    const fromDisk = { kind: 'text', text: 'claude\n', hash: 'h2' } as const;

    const reloadedInPlace = afterReread(opened, fromDisk);
    expect(reloadedInPlace).toMatchObject({
      path: 'a.ts',
      base: { text: 'claude\n', hash: 'h2' },
      buffer: 'claude\n',
    });
    // From disk, so the editor takes it.
    expect(reloadedInPlace.load).toBeGreaterThan(opened.load);

    const edited = { ...opened, buffer: 'mine\n' };
    expect(isDirty(edited)).toBe(true);
    const kept = afterReread(edited, fromDisk);
    expect(kept.buffer).toBe('mine\n');
    expect(kept.disk).toEqual({ kind: 'changed', text: 'claude\n', hash: 'h2' });
    // Back as it was: the bar goes.
    expect(afterReread(kept, { kind: 'text', text: 'one\n', hash: 'h1' }).disk).toBeUndefined();
    // Reload takes the disk's version; the editor's own edits never bump `load`.
    expect(reloaded(kept)).toMatchObject({ buffer: 'claude\n', base: { hash: 'h2' } });
    expect(reloaded(kept).load).toBeGreaterThan(kept.load);
    expect(savedAs(edited, 'mine\n', 'h9')).toEqual({
      ...edited,
      base: { text: 'mine\n', hash: 'h9' },
    });
    expect(afterReread(opened, { kind: 'none', reason: 'gone' }).disk).toEqual({ kind: 'deleted' });
  });

  it('opens a file with no text as a message', () => {
    const binary = openedFile('logo.png', { kind: 'none', reason: 'binary' });
    expect(binary.message).toBe('Binary file: open it in VS Code or another app');
    expect(isDirty(binary)).toBe(false);
  });
});

describe('Keep mine', () => {
  it('stays dismissed until the disk changes again', () => {
    const edited = {
      ...openedFile('a.ts', { kind: 'text', text: 'one\n', hash: 'h1' }),
      buffer: 'mine\n',
    };
    const changed = afterReread(edited, { kind: 'text', text: 'claude\n', hash: 'h2' });
    const kept = {
      ...changed,
      disk: { kind: 'changed', text: 'claude\n', hash: 'h2', kept: true },
    } as const;
    expect(afterReread(kept, { kind: 'text', text: 'claude\n', hash: 'h2' })).toBe(kept);
    expect(afterReread(kept, { kind: 'text', text: 'again\n', hash: 'h3' }).disk).toEqual({
      kind: 'changed',
      text: 'again\n',
      hash: 'h3',
    });
  });
});
