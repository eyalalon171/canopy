import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepo } from '../test-git';
import { gitRun } from './remove-worktree';
import { nameProblem, NOTE_MAX, showLink, type ShowWorld } from './show';

const paths = useTempRepo();
const world: ShowWorld = {
  git: gitRun,
  planItems: (repoPath) => Promise.resolve(repoPath === 'no-plan' ? undefined : ['5.11', 'T5-3']),
};
const me = () => ({ folder: paths.repo, repoPath: paths.repo });

describe('show: its link, checked against the caller’s folder and repo', () => {
  it('takes a file inside the folder, at a line', async () => {
    mkdirSync(join(paths.repo, 'src'));
    writeFileSync(join(paths.repo, 'src', 'a.ts'), 'x\n');
    expect(await showLink(world, me(), { note: 'The rule', file: './src/a.ts', line: 3 })).toEqual({
      text: 'The rule',
      target: { kind: 'file', path: 'src/a.ts', line: 3 },
    });
    expect(await showLink(world, me(), { note: 'The rule', file: 'one' })).toEqual({
      text: 'The rule',
      target: { kind: 'file', path: 'one' },
    });
  });

  it('refuses a path outside the folder, under .git, absolute, missing, a folder, or a link out of it', async () => {
    mkdirSync(join(paths.repo, 'src'));
    writeFileSync(join(paths.dir, 'outside.txt'), 'x');
    symlinkSync(join(paths.dir, 'outside.txt'), join(paths.repo, 'out-link'));
    for (const file of [
      '../outside.txt',
      '.git/config',
      '/etc/hosts',
      'nope.ts',
      'src',
      'out-link',
    ])
      expect(await showLink(world, me(), { note: 'x', file })).toMatch(
        /isn't (a path inside|a file in) your folder/,
      );
  });

  it('refuses .git in another case, and a link into it (T5-62)', async () => {
    symlinkSync('.git', join(paths.repo, 'g'));
    symlinkSync('.git/config', join(paths.repo, 'cfg'));
    for (const file of ['.GIT/config', '.Git/HEAD'])
      expect(await showLink(world, me(), { note: 'x', file })).toMatch(
        /isn't a path inside your folder/,
      );
    for (const file of ['g/config', 'cfg'])
      expect(await showLink(world, me(), { note: 'x', file })).toBe(
        `${file} isn't a file in your folder.`,
      );
  });

  it('refuses a line that is not a line number', async () => {
    for (const line of [0, 1.5, '3'])
      expect(await showLink(world, me(), { note: 'x', file: 'one', line })).toBe(
        '`line` is a line number, from 1.',
      );
  });

  it('takes a diff only of a file with uncommitted changes, a new one too', async () => {
    expect(await showLink(world, me(), { note: 'x', diff: 'one' })).toBe(
      'one has no uncommitted changes in your folder.',
    );
    writeFileSync(join(paths.repo, 'one'), 'changed');
    writeFileSync(join(paths.repo, 'new file.md'), 'new');
    expect(await showLink(world, me(), { note: 'x', diff: 'one' })).toMatchObject({
      target: { kind: 'diff', path: 'one' },
    });
    expect(await showLink(world, me(), { note: 'x', diff: 'new file.md' })).toMatchObject({
      target: { kind: 'diff', path: 'new file.md' },
    });
    // A pathspec's magic is read as a name: `*` matches no changed file.
    expect(await showLink(world, me(), { note: 'x', diff: '*' })).toContain(
      'has no uncommitted changes',
    );
  });

  it("takes a sprint or task of the repo's plan, and nothing else", async () => {
    expect(await showLink(world, me(), { note: 'x', plan: 'T5-3' })).toMatchObject({
      target: { kind: 'plan', item: 'T5-3' },
    });
    expect(await showLink(world, me(), { note: 'x', plan: '9.9' })).toContain(
      'has no sprint or task 9.9',
    );
    expect(
      await showLink(
        world,
        { folder: paths.repo, repoPath: 'no-plan' },
        { note: 'x', plan: '5.11' },
      ),
    ).toBe('Your repo has no plan Canopy reads.');
  });

  it('wants one line of note and exactly one target', async () => {
    expect(await showLink(world, me(), { file: 'one' })).toContain('`note`');
    expect(await showLink(world, me(), { note: 'a\nb', file: 'one' })).toBe(
      'The note is one line of plain text.',
    );
    expect(await showLink(world, me(), { note: 'x'.repeat(NOTE_MAX + 1), file: 'one' })).toContain(
      'at most',
    );
    expect(await showLink(world, me(), { note: 'x' })).toBe(
      'Give one of `file`, `diff` and `plan`.',
    );
    expect(await showLink(world, me(), { note: 'x', file: 'one', plan: '5.11' })).toBe(
      'Give one of `file`, `diff` and `plan`.',
    );
  });
});

describe('rename_session: the name', () => {
  it('takes plain names up to 40 characters', () => {
    for (const name of [
      'review',
      'Docs pass (5.11)',
      'fix #12: links',
      'Überprüfung',
      'x'.repeat(40),
    ])
      expect(nameProblem(name, [])).toBeUndefined();
  });

  it('refuses empty, long, control and odd characters, Canopy’s own names, and a running neighbour’s', () => {
    expect(nameProblem('  ', [])).toBe('Give the name: `name`.');
    expect(nameProblem(3, [])).toBe('Give the name: `name`.');
    expect(nameProblem('x'.repeat(41), [])).toContain('at most 40');
    for (const name of ['a\nb', 'a`b', '"quoted"', '-flag', '@peer'])
      expect(nameProblem(name, [])).toContain('letters and digits');
    for (const name of ['Session 3', 'you', 'Canopy'])
      expect(nameProblem(name, [])).toContain('Canopy uses itself');
    expect(nameProblem('review', ['review'])).toBe('Another session in your repo is named review.');
  });
});
