import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { gitExit } from '../git';
import { sh, useTempRepo } from '../test-git';
import { buildTrain, dropTrainRef, trainRef, treeCheck, type TrainCar } from './train';

const paths = useTempRepo();

/** A file of ten numbered lines, with some lines replaced. */
function lines(changes: Readonly<Record<number, string>> = {}): string {
  return (
    Array.from({ length: 10 }, (_, i) => changes[i + 1] ?? `line ${String(i + 1)}`).join('\n') +
    '\n'
  );
}

/** Writes files on a new branch cut from `main`, commits them, and goes back to `main`; answers the head. */
function branch(name: string, files: Readonly<Record<string, string>>): string {
  const { repo } = paths;
  sh(repo, 'switch', '-q', '-c', name, 'main');
  for (const [file, text] of Object.entries(files)) writeFileSync(join(repo, file), text);
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-q', '-m', name);
  const head = sh(repo, 'rev-parse', 'HEAD');
  sh(repo, 'switch', '-q', 'main');
  return head;
}

/** `main` with `f.txt` of ten lines; answers its commit. */
function base(): { name: string; sha: string } {
  const { repo } = paths;
  writeFileSync(join(repo, 'f.txt'), lines());
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-q', '-m', 'f');
  return { name: 'main', sha: sh(repo, 'rev-parse', 'HEAD') };
}

describe('buildTrain (sprint 5.18, P2)', { timeout: 30_000 }, () => {
  it('builds one commit with each branch merged in, in order, keeping only a ref', async () => {
    const { repo } = paths;
    const at = base();
    const cars: TrainCar[] = [
      { branch: 'task-t1-1-a', head: branch('task-t1-1-a', { 'f.txt': lines({ 2: 'a' }) }) },
      { branch: 'task-t1-2-b', head: branch('task-t1-2-b', { 'f.txt': lines({ 8: 'b' }) }) },
      { branch: 'task-t1-3-c', head: branch('task-t1-3-c', { 'g.txt': 'c\n', 'h.md': '# c\n' }) },
    ];
    const worktrees = sh(repo, 'worktree', 'list', '--porcelain');
    const status = sh(repo, 'status', '--porcelain');

    const built = await buildTrain(gitExit, repo, at, cars);

    expect(built.kind).toBe('built');
    if (built.kind !== 'built') return;
    expect(sh(repo, 'rev-parse', trainRef('main'))).toBe(built.commit);
    // Each merge's second parent is a car's head, in order, on top of the default branch.
    const firstParents = sh(repo, 'rev-list', '--first-parent', `${at.sha}..${built.commit}`)
      .split('\n')
      .reverse();
    expect(firstParents.map((c) => sh(repo, 'rev-parse', `${c}^2`))).toEqual(
      cars.map((c) => c.head),
    );
    expect(sh(repo, 'rev-parse', `${built.commit}~3`)).toBe(at.sha);
    expect(sh(repo, 'show', `${built.commit}:f.txt`)).toBe(lines({ 2: 'a', 8: 'b' }).trimEnd());
    expect(sh(repo, 'show', `${built.commit}:g.txt`)).toBe('c');
    // Nothing else moved: no worktree, no change in the checkout, still on main, no branch made.
    expect(sh(repo, 'worktree', 'list', '--porcelain')).toBe(worktrees);
    expect(sh(repo, 'status', '--porcelain')).toBe(status);
    expect(sh(repo, 'rev-parse', 'HEAD')).toBe(at.sha);
    expect(sh(repo, 'branch', '--list', '-a')).not.toContain('canopy');
  });

  it('stops on two branches changing neighbouring lines, naming both and the file', async () => {
    const { repo } = paths;
    const at = base();
    const cars: TrainCar[] = [
      { branch: 'task-t1-1-a', head: branch('task-t1-1-a', { 'f.txt': lines({ 4: 'a' }) }) },
      { branch: 'task-t1-3-c', head: branch('task-t1-3-c', { 'g.txt': 'c\n' }) },
      { branch: 'task-t1-2-b', head: branch('task-t1-2-b', { 'f.txt': lines({ 5: 'b' }) }) },
    ];

    const built = await buildTrain(gitExit, repo, at, cars);

    // The pair is t1-2 and t1-1, the earlier branch that brought the conflict in, not t1-3 just before it.
    expect(built).toEqual({
      kind: 'conflict',
      branch: 'task-t1-2-b',
      with: 'task-t1-1-a',
      files: ['f.txt'],
    });
    expect(await gitExit(repo, ['rev-parse', '--verify', '--quiet', trainRef('main')])).toEqual({
      code: 1,
      stdout: '',
    });
  });

  it('names the default branch when the first branch conflicts with it', async () => {
    const { repo } = paths;
    const at = base();
    const head = branch('task-t1-1-a', { 'f.txt': lines({ 4: 'a' }) });
    writeFileSync(join(repo, 'f.txt'), lines({ 4: 'main' }));
    sh(repo, 'commit', '-q', '-am', 'main moved');
    const moved = { name: 'main', sha: sh(repo, 'rev-parse', 'HEAD') };

    expect(await buildTrain(gitExit, repo, moved, [{ branch: 'task-t1-1-a', head }])).toEqual({
      kind: 'conflict',
      branch: 'task-t1-1-a',
      files: ['f.txt'],
    });
    expect(at.sha).not.toBe(moved.sha);
  });

  it('builds a subset holding only the branches named', async () => {
    const { repo } = paths;
    const at = base();
    const a = branch('task-t1-1-a', { 'a.txt': 'a\n' });
    branch('task-t1-2-b', { 'b.txt': 'b\n' });
    const c = branch('task-t1-3-c', { 'c.txt': 'c\n' });

    const built = await buildTrain(gitExit, repo, at, [
      { branch: 'task-t1-1-a', head: a },
      { branch: 'task-t1-3-c', head: c },
    ]);

    expect(built.kind).toBe('built');
    if (built.kind !== 'built') return;
    const files = sh(repo, 'ls-tree', '--name-only', built.commit).split('\n');
    expect(files).toEqual(['a.txt', 'c.txt', 'f.txt', 'one']);
    expect(await dropTrainRef(gitExit, repo, 'main')).toBe(true);
    expect((await gitExit(repo, ['rev-parse', '--verify', '--quiet', trainRef('main')])).code).toBe(
      1,
    );
  });
});

describe('treeCheck (sprint 5.18, P5)', { timeout: 30_000 }, () => {
  /** A bare `origin` with `main`, the three branches pushed, and a second clone standing for the forge's side. */
  function withOrigin(): { origin: string; forge: string } {
    const { dir, repo } = paths;
    const origin = join(dir, 'origin.git');
    sh(dir, 'init', '-q', '--bare', '-b', 'main', origin);
    sh(repo, 'remote', 'add', 'origin', origin);
    sh(repo, 'push', '-q', '--all', 'origin');
    const forge = join(dir, 'forge');
    sh(dir, 'clone', '-q', origin, forge);
    return { origin, forge };
  }

  /** Merges each branch in order with a merge commit, as `gh pr merge --merge` does, pushing and fetching after each. */
  function mergeInOrder(forge: string, branches: readonly string[]): void {
    for (const b of branches) {
      sh(forge, 'fetch', '-q', 'origin');
      sh(forge, 'merge', '-q', '--no-ff', '--no-edit', `origin/${b}`);
      sh(forge, 'push', '-q', 'origin', 'main');
      sh(paths.repo, 'fetch', '-q', 'origin');
    }
  }

  it("is equal after a built train's branches merge in order into origin", async () => {
    const { repo } = paths;
    base();
    const names = ['task-t1-1-a', 'task-t1-2-b', 'task-t1-3-c'];
    branch('task-t1-1-a', { 'f.txt': lines({ 2: 'a' }) });
    branch('task-t1-2-b', { 'f.txt': lines({ 8: 'b' }) });
    branch('task-t1-3-c', { 'g.txt': 'c\n' });
    const { forge } = withOrigin();
    const at = { name: 'main', sha: sh(repo, 'rev-parse', 'origin/main') };
    const cars = names.map((b) => ({ branch: b, head: sh(repo, 'rev-parse', `origin/${b}`) }));
    const built = await buildTrain(gitExit, repo, at, cars);
    if (built.kind !== 'built') throw new Error(built.kind);

    mergeInOrder(forge, names);

    expect(
      await treeCheck(gitExit, repo, built.commit, sh(repo, 'rev-parse', 'origin/main')),
    ).toEqual({ kind: 'equal' });
  });

  it('names the paths when a branch was pushed again after the build', async () => {
    const { repo } = paths;
    base();
    const names = ['task-t1-1-a', 'task-t1-2-b'];
    branch('task-t1-1-a', { 'a.txt': 'a\n' });
    branch('task-t1-2-b', { 'b.txt': 'b\n' });
    const { forge } = withOrigin();
    const at = { name: 'main', sha: sh(repo, 'rev-parse', 'origin/main') };
    const cars = names.map((b) => ({ branch: b, head: sh(repo, 'rev-parse', `origin/${b}`) }));
    const built = await buildTrain(gitExit, repo, at, cars);
    if (built.kind !== 'built') throw new Error(built.kind);
    sh(repo, 'switch', '-q', 'task-t1-2-b');
    writeFileSync(join(repo, 'late.txt'), 'late\n');
    sh(repo, 'add', 'late.txt');
    sh(repo, 'commit', '-q', '-m', 'late');
    sh(repo, 'push', '-q', 'origin', 'task-t1-2-b');
    sh(repo, 'switch', '-q', 'main');

    mergeInOrder(forge, names);

    expect(
      await treeCheck(gitExit, repo, built.commit, sh(repo, 'rev-parse', 'origin/main')),
    ).toEqual({ kind: 'differs', paths: ['late.txt'] });
  });
});
