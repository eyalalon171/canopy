import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { isGitName, isInGitFolder, namesGit } from './git-folder';
import { sh, useTempRepo } from './test-git';

const temp = useTempRepo();

describe('.git by name (T5-62)', () => {
  it('is .git whatever its case, and only that name', () => {
    for (const name of ['.git', '.GIT', '.Git', '.gIt']) expect(isGitName(name)).toBe(true);
    for (const name of ['git', '.gitignore', '.github', 'x.git', '.git '])
      expect(isGitName(name)).toBe(false);
    for (const path of ['.git', '.GIT/hooks/pre-commit', 'sub/.Git/HEAD', 'a/b/.git'])
      expect(namesGit(path)).toBe(true);
    for (const path of ['src/a.ts', '.gitignore', '.github/workflows/ci.yml', 'my.git/x'])
      expect(namesGit(path)).toBe(false);
  });
});

describe('.git by what a path resolves to (T5-62, real git)', () => {
  it('is <root>/.git and anything under it, never the folder or its other files', async () => {
    const root = realpathSync(temp.repo);
    mkdirSync(join(root, 'src'));
    expect(await isInGitFolder(root, join(root, '.git'))).toBe(true);
    expect(await isInGitFolder(root, join(root, '.git', 'hooks'))).toBe(true);
    expect(await isInGitFolder(root, join(root, '.git', 'config'))).toBe(true);
    expect(await isInGitFolder(root, root)).toBe(false);
    expect(await isInGitFolder(root, join(root, 'src'))).toBe(false);
    expect(await isInGitFolder(root, join(root, 'one'))).toBe(false);
    // A path not made yet is checked by its folder.
    expect(await isInGitFolder(root, join(root, 'src', 'new.ts'))).toBe(false);
  });

  it('matches the folder however the disk lets it be spelled', async () => {
    const root = realpathSync(temp.repo);
    // On a disk that ignores case (macOS's default) `.GIT` is the same folder; on one that doesn't, it isn't there.
    const ignoresCase = existsSync(join(root, '.GIT'));
    expect(await isInGitFolder(root, join(root, '.GIT', 'hooks'))).toBe(ignoresCase);
  });

  it('is false for a folder with no .git, and matches a worktree’s .git file itself', async () => {
    const plain = realpathSync(temp.dir);
    expect(await isInGitFolder(plain, join(plain, 'x'))).toBe(false);
    const worktree = join(temp.dir, 'wt');
    sh(temp.repo, 'worktree', 'add', '-q', worktree);
    const wt = realpathSync(worktree);
    expect(await isInGitFolder(wt, join(wt, '.git'))).toBe(true);
    expect(await isInGitFolder(wt, join(wt, 'one'))).toBe(false);
  });
});
