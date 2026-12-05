import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CHANGE_LIST_CAP, DIFF_SIZE_CAP, type ChangeList } from '../shared/api';
import { ChangeReader, isBinary, isSafeRelativePath, parseStatus } from './changes';
import { commit, sh, useTempRepo } from './test-git';

const temp = useTempRepo();

function reader(folder = temp.repo): ChangeReader {
  return new ChangeReader((id) => (id === 's1' ? folder : undefined));
}

function rows(list: ChangeList): string[] {
  if (list.kind !== 'listed') return [list.kind];
  return list.files.map(
    (f) =>
      `${f.group} ${f.letter} ${f.oldPath === undefined ? '' : `${f.oldPath} → `}${f.path}` +
      (f.submodule === true ? ' (submodule)' : ''),
  );
}

describe('parseStatus', () => {
  it('reads every kind of record, paths with spaces kept whole', () => {
    const out = [
      '1 MM N... 100644 100644 100644 aaa bbb both.txt',
      '1 A. N... 000000 100644 100644 000 ccc new file.txt',
      '1 .D N... 100644 100644 000000 ddd ddd gone.txt',
      '2 R. N... 100644 100644 100644 eee eee R100 after.txt',
      'before.txt',
      'u UU N... 100644 100644 100644 100644 f1 f2 f3 clash.txt',
      '? notes/übersicht.md',
      '',
    ].join('\0');
    expect(parseStatus(out)).toEqual([
      { group: 'staged', letter: 'R', path: 'after.txt', oldPath: 'before.txt' },
      { group: 'staged', letter: 'M', path: 'both.txt' },
      { group: 'staged', letter: 'A', path: 'new file.txt' },
      { group: 'unstaged', letter: 'M', path: 'both.txt' },
      { group: 'unstaged', letter: 'D', path: 'gone.txt' },
      { group: 'unstaged', letter: 'U', path: 'notes/übersicht.md' },
      { group: 'conflicts', letter: '!', path: 'clash.txt' },
    ]);
  });
});

describe('the path rule (ADR 0013)', () => {
  it('takes only plain relative paths', () => {
    expect(isSafeRelativePath('src/a b/ü.ts')).toBe(true);
    for (const bad of ['', '/etc/hosts', '../x', 'a/../../x', 'a/./b', 'a//b', 'a/', 'a\0b']) {
      expect(isSafeRelativePath(bad)).toBe(false);
    }
  });

  it('calls bytes binary as git does: a NUL in the first 8,000', () => {
    expect(isBinary(Buffer.from('plain\ntext'))).toBe(false);
    expect(isBinary(Buffer.from([0x50, 0x00, 0x4e]))).toBe(true);
    expect(isBinary(Buffer.concat([Buffer.alloc(8000, 0x61), Buffer.from([0])]))).toBe(false);
  });
});

describe('ChangeReader', () => {
  it('lists staged, unstaged and untracked files from real git', async () => {
    const repo = temp.repo;
    commit(repo, 'two');
    commit(repo, 'old name');
    writeFileSync(join(repo, 'one'), 'one\nstaged\n');
    sh(repo, 'add', 'one');
    writeFileSync(join(repo, 'one'), 'one\nstaged\nthen more\n');
    rmSync(join(repo, 'two'));
    sh(repo, 'mv', 'old name', 'new name');
    mkdirSync(join(repo, 'dir'));
    writeFileSync(join(repo, 'dir', 'ünïcode.txt'), 'hi\n');

    const changes = reader();
    expect(rows(await changes.list('s1'))).toEqual([
      'staged R old name → new name',
      'staged M one',
      'unstaged U dir/ünïcode.txt',
      'unstaged M one',
      'unstaged D two',
    ]);
    // A rename's old side is the old path at HEAD (test-git's commits hold their own name).
    expect(await changes.diff({ sessionId: 's1', group: 'staged', path: 'new name' })).toEqual({
      kind: 'text',
      original: 'old name',
      modified: 'old name',
    });
  });

  it('lists a merge conflict apart', async () => {
    const repo = temp.repo;
    sh(repo, 'switch', '-q', '-c', 'other');
    writeFileSync(join(repo, 'one'), 'theirs\n');
    sh(repo, 'commit', '-q', '-am', 'theirs');
    sh(repo, 'switch', '-q', 'main');
    writeFileSync(join(repo, 'one'), 'ours\n');
    sh(repo, 'commit', '-q', '-am', 'ours');
    expect(() => sh(repo, 'merge', '-q', 'other')).toThrow();

    const changes = reader();
    expect(rows(await changes.list('s1'))).toEqual(['conflicts ! one']);
    expect(await changes.diff({ sessionId: 's1', group: 'conflicts', path: 'one' })).toEqual({
      kind: 'none',
      reason: 'conflict',
    });
  });

  it('says why there is no list', async () => {
    expect(await reader().list('nobody')).toEqual({ kind: 'none', reason: 'unknown' });
    const plain = mkdtempSync(join(tmpdir(), 'canopy-plain-'));
    try {
      expect(await reader(plain).list('s1')).toEqual({ kind: 'none', reason: 'not-git' });
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
    expect(await reader(join(temp.dir, 'nowhere')).list('s1')).toEqual({
      kind: 'none',
      reason: 'gone',
    });
  });

  it('caps the list and counts the rest', async () => {
    for (let i = 0; i < CHANGE_LIST_CAP + 5; i++)
      writeFileSync(join(temp.repo, `f${String(i)}`), '');
    const list = await reader().list('s1');
    expect(list.kind === 'listed' && [list.files.length, list.more]).toEqual([CHANGE_LIST_CAP, 5]);
  });

  it('gives each side by the row’s group', async () => {
    const repo = temp.repo;
    // `one` holds "one" at HEAD (test-git).
    commit(repo, 'doomed');
    rmSync(join(repo, 'doomed'));
    writeFileSync(join(repo, 'one'), 'index\n');
    sh(repo, 'add', 'one');
    writeFileSync(join(repo, 'one'), 'working\n');
    writeFileSync(join(repo, 'new'), 'fresh\n');
    const changes = reader();
    await changes.list('s1');
    const diff = (group: 'staged' | 'unstaged', path: string) =>
      changes.diff({ sessionId: 's1', group, path });

    expect(await diff('staged', 'one')).toEqual({
      kind: 'text',
      original: 'one',
      modified: 'index\n',
    });
    expect(await diff('unstaged', 'one')).toEqual({
      kind: 'text',
      original: 'index\n',
      modified: 'working\n',
    });
    expect(await diff('unstaged', 'new')).toEqual({
      kind: 'text',
      original: '',
      modified: 'fresh\n',
    });
    expect(await diff('unstaged', 'doomed')).toEqual({
      kind: 'text',
      original: 'doomed',
      modified: '',
    });
  });

  it('shows no text for a binary or too large file', async () => {
    const repo = temp.repo;
    writeFileSync(join(repo, 'image.bin'), Buffer.from([0x89, 0x50, 0x00, 0x0a]));
    writeFileSync(join(repo, 'big.txt'), 'x'.repeat(DIFF_SIZE_CAP + 1));
    const changes = reader();
    await changes.list('s1');
    expect(await changes.diff({ sessionId: 's1', group: 'unstaged', path: 'image.bin' })).toEqual({
      kind: 'none',
      reason: 'binary',
    });
    expect(await changes.diff({ sessionId: 's1', group: 'unstaged', path: 'big.txt' })).toEqual({
      kind: 'none',
      reason: 'too-large',
    });
  });

  it('reads only rows of the last list (ADR 0013)', async () => {
    const repo = temp.repo;
    writeFileSync(join(repo, 'one'), 'changed\n');
    const changes = reader();
    const ask = (path: string) => changes.diff({ sessionId: 's1', group: 'unstaged', path });
    // Nothing listed yet.
    expect(await ask('one')).toEqual({ kind: 'none', reason: 'stale' });
    await changes.list('s1');
    expect((await ask('one')).kind).toBe('text');
    for (const path of ['../app/one', join(repo, 'one'), 'one/..', '.git/config', 'two']) {
      expect(await ask(path)).toEqual({ kind: 'none', reason: 'stale' });
    }
    // Another session's list doesn't count.
    expect(await changes.diff({ sessionId: 's2', group: 'unstaged', path: 'one' })).toEqual({
      kind: 'none',
      reason: 'stale',
    });
  });

  it('never follows a link out of the folder', async () => {
    const repo = temp.repo;
    const outside = join(temp.dir, 'outside');
    mkdirSync(join(outside, 'd'), { recursive: true });
    writeFileSync(join(outside, 'd', 'f'), 'secret\n');
    // A link is diffed as its target's path, as git does, not the file it points to.
    symlinkSync(join(outside, 'd', 'f'), join(repo, 'link'));
    mkdirSync(join(repo, 'd'));
    writeFileSync(join(repo, 'd', 'f'), 'inside\n');
    const changes = reader();
    await changes.list('s1');
    expect(await changes.diff({ sessionId: 's1', group: 'unstaged', path: 'link' })).toEqual({
      kind: 'text',
      original: '',
      modified: join(outside, 'd', 'f'),
    });
    // A folder swapped for a link out after the list was read: refused.
    renameSync(join(repo, 'd'), join(temp.dir, 'moved-away'));
    symlinkSync(join(outside, 'd'), join(repo, 'd'));
    expect(await changes.diff({ sessionId: 's1', group: 'unstaged', path: 'd/f' })).toEqual({
      kind: 'none',
      reason: 'stale',
    });
  });

  it('lists a nested repo as a folder, with no text diff', async () => {
    const nested = join(temp.repo, 'vendor');
    mkdirSync(nested);
    sh(nested, 'init', '-q', '-b', 'main');
    commit(nested, 'inner');
    const changes = reader();
    expect(rows(await changes.list('s1'))).toEqual(['unstaged U vendor/ (submodule)']);
    expect(await changes.diff({ sessionId: 's1', group: 'unstaged', path: 'vendor/' })).toEqual({
      kind: 'none',
      reason: 'submodule',
    });
  });
});
