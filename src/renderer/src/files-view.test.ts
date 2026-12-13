import { describe, expect, it } from 'vitest';

import type { ChangeList, FolderEntry } from '../../shared/api';
import {
  afterRename,
  afterSavedUntitled,
  afterReread,
  afterTrash,
  anyDirty,
  changeTints,
  childPath,
  isDirty,
  nameProblem,
  nextUntitled,
  openedFile,
  parentOf,
  reloaded,
  renamedPath,
  rowTitle,
  savedAs,
  shownFile,
  tabLabels,
  tabName,
  unfollowed,
  untitledFile,
  untitledKey,
  untitledTexts,
  withMovedTab,
  withNewUntitled,
  withOpened,
  withoutTab,
  withShown,
  withRestoredUntitled,
  withTab,
  type FileTabs,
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

  it('says nothing can go in .git, whatever its case (T5-77)', () => {
    for (const name of ['.git', '.git/hooks/x', '.GIT/x', 'docs/.Git/config', 'a/.gIT']) {
      expect(nameProblem(name)).toBe('Nothing can go in .git.');
    }
    expect(nameProblem('.gitignore')).toBeUndefined();
    expect(nameProblem('docs/.github/x.md')).toBeUndefined();
  });

  it('words a link into .git on its own, and follows neither it nor one outside (T5-77)', () => {
    expect(rowTitle('git', 'g')).toBe('A link into .git: not followed');
    expect(rowTitle('outside', 'o')).toBe('A link to outside the session’s folder: not followed');
    expect(rowTitle('broken', 'b')).toBe('A link to nothing');
    expect(rowTitle('inside', 'docs/i')).toBe('docs/i');
    expect(rowTitle(undefined, 'docs/f.md')).toBe('docs/f.md');
    expect(
      ['git', 'outside', 'broken'].every((link) => unfollowed(link as FolderEntry['link'])),
    ).toBe(true);
    expect(unfollowed('inside')).toBe(false);
    expect(unfollowed(undefined)).toBe(false);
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

describe('the Files tab’s open files (sprint 2.10)', () => {
  const file = (path: string, text = path) => openedFile(path, { kind: 'text', text, hash: text });
  const edited = (path: string) => ({ ...file(path), buffer: 'edited' });
  const paths = (state: FileTabs) => state.tabs.map((tab) => tab.path);
  const three: FileTabs = { tabs: [file('a.ts'), file('b.ts'), file('c.ts')], shown: 'b.ts' };

  it('opens a new file right after the shown tab, and shows it', () => {
    const state = withOpened(three, file('d.ts'));
    expect(paths(state)).toEqual(['a.ts', 'b.ts', 'd.ts', 'c.ts']);
    expect(state.shown).toBe('d.ts');
    expect(shownFile(state)?.path).toBe('d.ts');
    expect(paths(withOpened({ tabs: [] }, file('x')))).toEqual(['x']);
  });

  it('shows an open file’s tab again, read afresh unless it has unsaved edits', () => {
    const again = withOpened(three, file('a.ts', 'new'));
    expect(paths(again)).toEqual(['a.ts', 'b.ts', 'c.ts']);
    expect(again.shown).toBe('a.ts');
    expect(shownFile(again)?.buffer).toBe('new');
    const dirty: FileTabs = { tabs: [edited('a.ts')], shown: 'a.ts' };
    expect(shownFile(withOpened(dirty, file('a.ts', 'new')))?.buffer).toBe('edited');
  });

  it('closes a tab, showing the one to its right, else its left', () => {
    expect(withoutTab(three, 'b.ts').shown).toBe('c.ts');
    expect(withoutTab({ ...three, shown: 'c.ts' }, 'c.ts').shown).toBe('b.ts');
    expect(withoutTab(three, 'a.ts')).toEqual({
      tabs: [three.tabs[1], three.tabs[2]],
      shown: 'b.ts',
    });
    expect(withoutTab({ tabs: [file('a')], shown: 'a' }, 'a')).toEqual({ tabs: [] });
    expect(withoutTab(three, 'nope')).toBe(three);
  });

  it('shows and changes one tab, keeping the others', () => {
    expect(withShown(three, 'c.ts').shown).toBe('c.ts');
    expect(withShown(three, 'nope').shown).toBe('b.ts');
    const changed = withTab(three, 'a.ts', (tab) => ({ ...tab, buffer: 'x' }));
    expect(changed.tabs[0]?.buffer).toBe('x');
    expect(changed.tabs[1]).toBe(three.tabs[1]);
    expect(anyDirty(three)).toBe(false);
    expect(anyDirty(changed)).toBe(true);
    expect(anyDirty(undefined)).toBe(false);
  });

  it('moves a dragged tab beside another, its edits and the shown tab kept (T2-21)', () => {
    const state: FileTabs = { ...three, tabs: [edited('a.ts'), file('b.ts'), file('c.ts')] };
    const moved = withMovedTab(state, 'a.ts', 'c.ts', true);
    expect(paths(moved)).toEqual(['b.ts', 'c.ts', 'a.ts']);
    expect(moved.shown).toBe('b.ts');
    expect(moved.tabs[2]).toBe(state.tabs[0]);
    expect(paths(withMovedTab(state, 'c.ts', 'a.ts', false))).toEqual(['c.ts', 'a.ts', 'b.ts']);
    expect(withMovedTab(state, 'a.ts', 'b.ts', false)).toBe(state);
  });

  it('follows a rename or a move of a file or a folder, and closes what went to the Trash', () => {
    const state: FileTabs = {
      tabs: [file('src/a.ts'), file('src/ui/b.ts'), file('c.ts')],
      shown: 'src/ui/b.ts',
    };
    const moved = afterRename(state, 'src', 'lib');
    expect(paths(moved)).toEqual(['lib/a.ts', 'lib/ui/b.ts', 'c.ts']);
    expect(moved.shown).toBe('lib/ui/b.ts');
    expect(moved.tabs[2]).toBe(state.tabs[2]);
    expect(paths(afterRename(state, 'c.ts', 'd.ts'))).toEqual(['src/a.ts', 'src/ui/b.ts', 'd.ts']);
    const trashed = afterTrash(state, 'src');
    expect(paths(trashed)).toEqual(['c.ts']);
    expect(trashed.shown).toBe('c.ts');
  });

  it('labels a tab with its name, and a folder only when another tab has the same name', () => {
    expect(tabLabels(['src/a.ts', 'b.ts'])).toEqual([{ name: 'a.ts' }, { name: 'b.ts' }]);
    expect(tabLabels(['src/ui/index.ts', 'src/main/index.ts', 'index.ts'])).toEqual([
      { name: 'index.ts', folder: 'ui' },
      { name: 'index.ts', folder: 'main' },
      { name: 'index.ts', folder: '.' },
    ]);
    expect(tabLabels(['a/x/f', 'b/x/f'])).toEqual([
      { name: 'f', folder: 'a/x' },
      { name: 'f', folder: 'b/x' },
    ]);
  });
});

describe('untitled tabs (T2-33)', () => {
  const file = (path: string, text = path) => openedFile(path, { kind: 'text', text, hash: text });
  const paths = (state: FileTabs) => state.tabs.map((tab) => tab.path);

  it('opens Untitled-1 after the shown tab, numbered with the lowest free number', () => {
    const one = withNewUntitled<FileTabs>({ tabs: [file('a.md')], shown: 'a.md' });
    expect(paths(one)).toEqual(['a.md', untitledKey(1)]);
    expect(one.shown).toBe(untitledKey(1));
    expect(tabName(one.tabs[1] ?? file('x'))).toBe('Untitled-1');
    const three = withNewUntitled(withNewUntitled(one));
    expect(nextUntitled(withoutTab(three, untitledKey(2)))).toBe(2);
  });

  it('has unsaved edits once it has text, and is kept only then', () => {
    const blank = untitledFile(1);
    expect(isDirty(blank)).toBe(false);
    const typed = { ...blank, buffer: '# notes' };
    expect(isDirty(typed)).toBe(true);
    const state: FileTabs = { tabs: [blank, file('a.md'), { ...untitledFile(2), buffer: 'b' }] };
    expect(untitledTexts(state)).toEqual([{ number: 2, text: 'b' }]);
    expect(untitledTexts(undefined)).toEqual([]);
  });

  it('comes back after a restart, beside the open tabs, without doubling one already open', () => {
    const state = withRestoredUntitled<FileTabs>({ tabs: [] }, [
      { number: 2, text: 'two' },
      { number: 1, text: 'one' },
    ]);
    expect(paths(state)).toEqual([untitledKey(2), untitledKey(1)]);
    expect(state.shown).toBe(untitledKey(2));
    expect(shownFile(state)?.buffer).toBe('two');
    expect(withRestoredUntitled(state, [{ number: 1, text: 'one' }])).toBe(state);
  });

  it('becomes the saved file’s tab in place, closing another tab on that file', () => {
    const state: FileTabs = {
      tabs: [file('a.md'), { ...untitledFile(1), buffer: 'note' }, file('n.md')],
      shown: untitledKey(1),
    };
    const saved = afterSavedUntitled(state, untitledKey(1), 'n.md', 'note', 'h');
    expect(paths(saved)).toEqual(['a.md', 'n.md']);
    expect(saved.shown).toBe('n.md');
    const tab = shownFile(saved);
    expect(tab?.untitled).toBeUndefined();
    expect(tab?.base).toEqual({ text: 'note', hash: 'h' });
    expect(isDirty(tab)).toBe(false);
  });

  it('is never inside a folder the tree renames or trashes', () => {
    const state: FileTabs = { tabs: [untitledFile(1)], shown: untitledKey(1) };
    expect(paths(afterRename(state, 'untitled-1', 'x'))).toEqual([untitledKey(1)]);
    expect(paths(afterTrash(state, 'untitled-1'))).toEqual([untitledKey(1)]);
  });
});
