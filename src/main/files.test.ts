import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DIFF_SIZE_CAP, FOLDER_LIST_CAP, type FolderListing } from '../shared/api';
import { FileWorkspace, hashOf, isWorkspacePath } from './files';
import { useTempRepo } from './test-git';

const temp = useTempRepo();

/** A workspace on the temporary repo, with the user's answers and the Trash recorded. */
function workspace(answer = true) {
  const asked: string[] = [];
  const trashed: string[] = [];
  const files = new FileWorkspace({
    folderOf: (id) => (id === 's1' ? temp.repo : undefined),
    confirm: (question) => {
      asked.push(question.message);
      return Promise.resolve(answer);
    },
    trash: (full) => {
      trashed.push(full);
      rmSync(full, { recursive: true });
      return Promise.resolve();
    },
  });
  return { files, asked, trashed };
}

function names(listing: FolderListing): string[] {
  if (listing.kind !== 'listed') return [listing.kind];
  return listing.entries.map(
    (e) =>
      `${e.kind === 'folder' ? `${e.name}/` : e.name}${e.link === undefined ? '' : ` → ${e.link}`}${
        e.ignored === true ? ' (ignored)' : ''
      }`,
  );
}

describe('the path rule (ADR 0014)', () => {
  it('is ADR 0013’s, and nothing under .git', () => {
    expect(isWorkspacePath('src/a.ts')).toBe(true);
    for (const bad of [
      '',
      '/etc/hosts',
      '../x',
      'a/../b',
      '.git/config',
      'sub/.git/HEAD',
      '.git',
      '.GIT/hooks/pre-commit',
      'sub/.Git/HEAD',
    ]) {
      expect(isWorkspacePath(bad)).toBe(false);
    }
  });
});

describe('FileWorkspace', () => {
  it('lists a folder: folders first, by name ignoring case, .git hidden, ignored and links marked', async () => {
    const repo = temp.repo;
    writeFileSync(join(repo, '.gitignore'), 'node_modules\n*.log\n');
    mkdirSync(join(repo, 'node_modules', 'pkg'), { recursive: true });
    mkdirSync(join(repo, 'Src'));
    writeFileSync(join(repo, 'b.ts'), '');
    writeFileSync(join(repo, 'A.md'), '');
    writeFileSync(join(repo, 'file10.txt'), '');
    writeFileSync(join(repo, 'file9.txt'), '');
    writeFileSync(join(repo, 'debug.log'), '');
    symlinkSync(join(repo, 'Src'), join(repo, 'to-src'));
    symlinkSync(temp.dir, join(repo, 'to-outside'));
    symlinkSync(join(repo, 'nowhere'), join(repo, 'dangling'));
    const { files } = workspace();

    expect(names(await files.list('s1', ''))).toEqual([
      'node_modules/ (ignored)',
      'Src/',
      'to-outside/ → outside',
      'to-src/ → inside',
      '.gitignore',
      'A.md',
      'b.ts',
      'dangling → broken',
      'debug.log (ignored)',
      'file9.txt',
      'file10.txt',
      'one',
    ]);
    // Inside an ignored folder, everything is ignored, as git sees it.
    expect(names(await files.list('s1', 'node_modules'))).toEqual(['pkg/ (ignored)']);
    // A link into the folder is followed; one out of it isn't.
    expect(names(await files.list('s1', 'to-src'))).toEqual([]);
    expect(await files.list('s1', 'to-outside')).toEqual({ kind: 'none', reason: 'refused' });
    expect(await files.list('s1', '.git')).toEqual({ kind: 'none', reason: 'refused' });
    expect(await files.list('s1', 'nope')).toEqual({ kind: 'none', reason: 'gone' });
    expect(await files.list('s2', '')).toEqual({ kind: 'none', reason: 'unknown' });
  });

  it('caps a folder and counts the rest', async () => {
    mkdirSync(join(temp.repo, 'many'));
    for (let i = 0; i < FOLDER_LIST_CAP + 3; i++)
      writeFileSync(join(temp.repo, 'many', `f${String(i)}`), '');
    const listing = await workspace().files.list('s1', 'many');
    expect(listing.kind === 'listed' && [listing.entries.length, listing.more]).toEqual([
      FOLDER_LIST_CAP,
      3,
    ]);
  });

  it('reads text with its hash, and says why not for anything else', async () => {
    const repo = temp.repo;
    writeFileSync(join(repo, 'bom.txt'), '\uFEFFhello\r\n');
    writeFileSync(join(repo, 'image.bin'), Buffer.from([0x89, 0x00, 0x01]));
    writeFileSync(join(repo, 'latin1.txt'), Buffer.from([0x63, 0x61, 0x66, 0xe9]));
    writeFileSync(join(repo, 'big.txt'), 'x'.repeat(DIFF_SIZE_CAP + 1));
    writeFileSync(join(temp.dir, 'secret'), 'no\n');
    symlinkSync(join(temp.dir, 'secret'), join(repo, 'leak'));
    const { files } = workspace();

    // A byte-order mark and CRLF are kept, so a save writes the same bytes back.
    expect(await files.read('s1', 'bom.txt')).toEqual({
      kind: 'text',
      text: '\uFEFFhello\r\n',
      hash: hashOf(readFileSync(join(repo, 'bom.txt'))),
    });
    const reason = async (path: string) => {
      const read = await files.read('s1', path);
      return read.kind === 'none' ? read.reason : read.kind;
    };
    expect(await reason('image.bin')).toBe('binary');
    expect(await reason('latin1.txt')).toBe('not-utf8');
    expect(await reason('big.txt')).toBe('too-large');
    expect(await reason('leak')).toBe('refused');
    expect(await reason('.git/config')).toBe('refused');
    expect(await reason('../secret')).toBe('refused');
    expect(await reason('missing.txt')).toBe('gone');
    expect(await reason('Src')).toBe('gone');
  });

  it('saves over the file it read, and asks when it changed or went on disk', async () => {
    const file = join(temp.repo, 'one');
    const { files, asked } = workspace(false);
    const read = await files.read('s1', 'one');
    if (read.kind !== 'text') throw new Error('not text');

    const saved = await files.save({
      sessionId: 's1',
      path: 'one',
      text: 'mine\n',
      baseHash: read.hash,
    });
    expect(saved).toEqual({ kind: 'saved', hash: hashOf(Buffer.from('mine\n')) });
    expect(readFileSync(file, 'utf8')).toBe('mine\n');
    expect(asked).toEqual([]);

    // Changed on disk since: asked, and the user said no.
    writeFileSync(file, 'claude\n');
    expect(
      await files.save({ sessionId: 's1', path: 'one', text: 'again\n', baseHash: read.hash }),
    ).toEqual({ kind: 'cancelled' });
    expect(readFileSync(file, 'utf8')).toBe('claude\n');
    expect(asked).toEqual([
      '“one” changed on disk since you opened it. Replace it with your version?',
    ]);

    // Deleted on disk: asked again; yes recreates it.
    rmSync(file);
    const yes = workspace(true);
    expect(
      (await yes.files.save({ sessionId: 's1', path: 'one', text: 'back\n', baseHash: read.hash }))
        .kind,
    ).toBe('saved');
    expect(yes.asked).toEqual(['“one” was deleted on disk. Save it again?']);
    expect(readFileSync(file, 'utf8')).toBe('back\n');
  });

  it('saves an untitled tab under a new name, asking first when the name is taken (T2-33)', async () => {
    const { files, asked } = workspace(false);
    const fresh = { sessionId: 's1', text: 'note\n', baseHash: null, asNew: true } as const;
    expect((await files.save({ ...fresh, path: 'note.md' })).kind).toBe('saved');
    expect(readFileSync(join(temp.repo, 'note.md'), 'utf8')).toBe('note\n');
    expect(asked).toEqual([]);

    writeFileSync(join(temp.repo, 'taken.md'), 'theirs\n');
    expect(await files.save({ ...fresh, path: 'taken.md' })).toEqual({ kind: 'cancelled' });
    expect(asked).toEqual(['“taken.md” already exists. Replace it?']);
    expect(readFileSync(join(temp.repo, 'taken.md'), 'utf8')).toBe('theirs\n');
  });

  it('never saves outside the folder or into .git', async () => {
    writeFileSync(join(temp.dir, 'secret'), 'no\n');
    symlinkSync(join(temp.dir, 'secret'), join(temp.repo, 'leak'));
    const { files } = workspace();
    for (const path of ['leak', '.git/config', '../secret', '/tmp/x']) {
      expect((await files.save({ sessionId: 's1', path, text: 'x', baseHash: null })).kind).toBe(
        'refused',
      );
    }
    expect(readFileSync(join(temp.dir, 'secret'), 'utf8')).toBe('no\n');
  });

  it('never reaches .git through a name in another case or a link (T5-62)', async () => {
    const repo = temp.repo;
    // A link as a repo would commit it: relative, to the folder's own `.git`.
    symlinkSync('.git', join(repo, 'g'));
    mkdirSync(join(repo, 'src'));
    symlinkSync('../.git/config', join(repo, 'src', 'cfg'));
    const { files } = workspace();

    // Listed as a link that isn't followed, and never listed, read or written through.
    expect(names(await files.list('s1', ''))).toContain('g/ → outside');
    expect(names(await files.list('s1', 'src'))).toContain('cfg → outside');
    expect(await files.list('s1', 'g')).toEqual({ kind: 'none', reason: 'refused' });
    expect(await files.list('s1', 'g/hooks')).toEqual({ kind: 'none', reason: 'refused' });
    expect(await files.list('s1', '.GIT')).toEqual({ kind: 'none', reason: 'refused' });
    for (const path of ['g/config', 'src/cfg', '.GIT/config', '.Git/HEAD'])
      expect(await files.read('s1', path)).toEqual({ kind: 'none', reason: 'refused' });

    const config = readFileSync(join(repo, '.git', 'config'), 'utf8');
    for (const path of ['g/hooks/pre-commit', 'src/cfg', '.GIT/hooks/pre-commit']) {
      expect((await files.save({ sessionId: 's1', path, text: 'x', baseHash: null })).kind).toBe(
        'refused',
      );
    }
    for (const change of [
      { sessionId: 's1', kind: 'newFile', path: 'g/hooks/post-checkout' },
      { sessionId: 's1', kind: 'newFolder', path: 'g/new' },
      { sessionId: 's1', kind: 'rename', from: 'one', to: 'g/one' },
      { sessionId: 's1', kind: 'rename', from: 'g/config', to: 'config' },
      { sessionId: 's1', kind: 'trash', path: 'g/config' },
    ] as const) {
      expect((await files.change(change)).kind).toBe('refused');
    }
    expect(readFileSync(join(repo, '.git', 'config'), 'utf8')).toBe(config);
    expect(existsSync(join(repo, '.git', 'hooks', 'pre-commit'))).toBe(false);
    expect(existsSync(join(repo, '.git', 'hooks', 'post-checkout'))).toBe(false);
    expect(existsSync(join(repo, '.git', 'new'))).toBe(false);
    expect(existsSync(join(repo, 'one'))).toBe(true);
  });

  it('creates, renames and moves, never over something that exists', async () => {
    const repo = temp.repo;
    const { files } = workspace();
    const change = (c: Parameters<typeof files.change>[0]) => files.change(c);

    expect(await change({ kind: 'newFolder', sessionId: 's1', path: 'docs' })).toEqual({
      kind: 'done',
    });
    expect(await change({ kind: 'newFile', sessionId: 's1', path: 'docs/a.md' })).toEqual({
      kind: 'done',
    });
    expect(existsSync(join(repo, 'docs', 'a.md'))).toBe(true);
    expect(await change({ kind: 'newFile', sessionId: 's1', path: 'one' })).toEqual({
      kind: 'refused',
      reason: '“one” already exists.',
    });
    expect(await change({ kind: 'newFolder', sessionId: 's1', path: 'docs' })).toEqual({
      kind: 'refused',
      reason: '“docs” already exists.',
    });
    expect((await change({ kind: 'newFile', sessionId: 's1', path: 'nowhere/x.md' })).kind).toBe(
      'refused',
    );

    // Rename, move into a folder, and a rename that only changes case.
    expect(await change({ kind: 'rename', sessionId: 's1', from: 'one', to: 'two' })).toEqual({
      kind: 'done',
    });
    expect(await change({ kind: 'rename', sessionId: 's1', from: 'two', to: 'docs/two' })).toEqual({
      kind: 'done',
    });
    expect(
      await change({ kind: 'rename', sessionId: 's1', from: 'docs/a.md', to: 'docs/A.md' }),
    ).toEqual({ kind: 'done' });
    expect(readFileSync(join(repo, 'docs', 'two'), 'utf8')).toBe('one');

    // Refused: over a file, into itself, out of the folder, into .git.
    writeFileSync(join(repo, 'taken'), 'keep\n');
    expect(
      await change({ kind: 'rename', sessionId: 's1', from: 'docs/two', to: 'taken' }),
    ).toEqual({ kind: 'refused', reason: '“taken” already exists.' });
    expect(readFileSync(join(repo, 'taken'), 'utf8')).toBe('keep\n');
    expect(
      await change({ kind: 'rename', sessionId: 's1', from: 'docs', to: 'docs/inner' }),
    ).toEqual({ kind: 'refused', reason: 'A folder can’t be moved into itself.' });
    for (const to of ['../out', '.git/x']) {
      expect((await change({ kind: 'rename', sessionId: 's1', from: 'taken', to })).kind).toBe(
        'refused',
      );
    }
  });

  it('moves to the Trash only after the user says yes, and a link itself', async () => {
    const repo = temp.repo;
    writeFileSync(join(temp.dir, 'target'), 'kept\n');
    symlinkSync(join(temp.dir, 'target'), join(repo, 'link'));
    const no = workspace(false);
    expect(await no.files.change({ kind: 'trash', sessionId: 's1', path: 'one' })).toEqual({
      kind: 'cancelled',
    });
    expect(no.asked).toEqual(['Move “one” to the Trash?']);
    expect(no.trashed).toEqual([]);

    const yes = workspace(true);
    expect(await yes.files.change({ kind: 'trash', sessionId: 's1', path: 'one' })).toEqual({
      kind: 'done',
    });
    expect(await yes.files.change({ kind: 'trash', sessionId: 's1', path: 'link' })).toEqual({
      kind: 'done',
    });
    expect(yes.trashed).toEqual([join(repo, 'one'), join(repo, 'link')]);
    expect(readFileSync(join(temp.dir, 'target'), 'utf8')).toBe('kept\n');
    expect((await yes.files.change({ kind: 'trash', sessionId: 's1', path: '.git' })).kind).toBe(
      'refused',
    );
  });
});
