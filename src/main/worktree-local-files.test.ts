// T5-45: a new worktree gets links to the repo folder's local files, and is checked clean and on its branch; with real
// git in temporary repos.
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { commit, sh, useTempRepo } from './test-git';
import { checkoutWorktree, createWorktree } from './worktrees';
import { checkNewWorktree, linkLocalFiles, localFiles } from './worktree-local-files';

// Real git under an emulated container can pass vitest's 5 s default (T4-14).
const GIT = { timeout: 30_000 };

const paths = useTempRepo();

/**
 * The repo ignoring `patterns`, committed, with `files` written in its folder, untracked. Only its own `.gitignore`
 * counts: git otherwise also reads the user's `~/.config/git/ignore`, which often ignores Claude Code's local settings.
 */
function setUp(patterns: string[], files: Record<string, string>): void {
  sh(paths.repo, 'config', 'core.excludesFile', '/dev/null');
  writeFileSync(join(paths.repo, '.gitignore'), patterns.join('\n') + '\n');
  sh(paths.repo, 'add', '.gitignore');
  sh(paths.repo, 'commit', '-q', '-m', 'ignore');
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(paths.repo, file, '..'), { recursive: true });
    writeFileSync(join(paths.repo, file), text);
  }
}

function isLinkTo(path: string, target: string): boolean {
  return lstatSync(path).isSymbolicLink() && readlinkSync(path) === target;
}

describe('a new worktree’s local files (T5-45)', () => {
  it(
    'links the local settings and each .env* the repo ignores, by absolute path',
    GIT,
    async () => {
      setUp(['.claude/settings.local.json', '.env*'], {
        '.claude/settings.local.json': '{"permissions":{}}',
        '.env': 'A=1',
        '.env.local': 'B=2',
      });
      const result = await createWorktree(paths.repo, 'feat', 'HEAD');
      const folder = join(paths.dir, 'app-feat');
      expect(result).toEqual({ kind: 'created', path: folder, branch: 'feat' });
      for (const file of ['.claude/settings.local.json', '.env', '.env.local'])
        expect(isLinkTo(join(folder, file), join(paths.repo, file)), file).toBe(true);
      // One source of truth: the worktree reads the repo folder's file.
      expect(readFileSync(join(folder, '.env'), 'utf8')).toBe('A=1');
      expect(sh(folder, 'status', '--porcelain')).toBe('');
    },
  );

  it('links under an ignored .claude/ folder pattern too', GIT, async () => {
    setUp(['.claude/', '.env'], { '.claude/settings.local.json': '{}' });
    expect(await createWorktree(paths.repo, 'feat', 'HEAD')).toMatchObject({ kind: 'created' });
    const link = join(paths.dir, 'app-feat', '.claude/settings.local.json');
    expect(isLinkTo(link, join(paths.repo, '.claude/settings.local.json'))).toBe(true);
  });

  it('leaves out a file the repo does not ignore, so the tree stays clean', GIT, async () => {
    setUp(['.env'], { '.env': 'A=1', '.env.local': 'B=2', '.claude/settings.local.json': '{}' });
    expect(await createWorktree(paths.repo, 'feat', 'HEAD')).toMatchObject({ kind: 'created' });
    const folder = join(paths.dir, 'app-feat');
    expect(isLinkTo(join(folder, '.env'), join(paths.repo, '.env'))).toBe(true);
    expect(() => lstatSync(join(folder, '.env.local'))).toThrow();
    expect(() => lstatSync(join(folder, '.claude'))).toThrow();
  });

  it(
    'never replaces a tracked file: a committed .env.example stays the branch’s',
    GIT,
    async () => {
      setUp(['.env'], { '.env': 'A=1' });
      commit(paths.repo, '.env.example');
      writeFileSync(join(paths.repo, '.env.example'), 'changed in the repo folder');
      expect(await createWorktree(paths.repo, 'feat', 'HEAD')).toMatchObject({ kind: 'created' });
      const example = join(paths.dir, 'app-feat', '.env.example');
      expect(lstatSync(example).isFile()).toBe(true);
      expect(readFileSync(example, 'utf8')).toBe('.env.example');
    },
  );

  it('links only regular files, never a link or a folder of the repo’s', GIT, async () => {
    setUp(['.env*'], { '.env': 'A=1' });
    mkdirSync(join(paths.repo, '.env.d'));
    symlinkSync('/somewhere/else', join(paths.repo, '.env.elsewhere'));
    expect(await localFiles(paths.repo)).toEqual(['.env']);
  });

  it('leaves a .claude that is not a folder alone', GIT, async () => {
    setUp(['.claude*', '.claude/'], { '.claude/settings.local.json': '{}' });
    sh(paths.repo, 'branch', 'side');
    const folder = join(paths.dir, 'app-side');
    sh(paths.repo, 'worktree', 'add', '-q', folder, 'side');
    writeFileSync(join(folder, '.claude'), 'a file');
    expect(await linkLocalFiles(paths.repo, folder)).toEqual([]);
    expect(readFileSync(join(folder, '.claude'), 'utf8')).toBe('a file');
  });

  it('links into a worktree that checks out an existing branch', GIT, async () => {
    setUp(['.env'], { '.env': 'A=1' });
    sh(paths.repo, 'branch', 'task-t1-2-x');
    const result = await checkoutWorktree(paths.repo, 'task-t1-2-x');
    expect(result).toMatchObject({ kind: 'created', branch: 'task-t1-2-x' });
    const folder = join(paths.dir, 'app-task-t1-2-x');
    expect(isLinkTo(join(folder, '.env'), join(paths.repo, '.env'))).toBe(true);
  });
});

describe('checking a new worktree (T5-45)', () => {
  it(
    'refuses a worktree a post-checkout hook left dirty, naming the folder and what it found',
    GIT,
    async () => {
      const hooks = join(paths.repo, '.git', 'hooks');
      writeFileSync(join(hooks, 'post-checkout'), '#!/bin/sh\necho x > stray.txt\n', {
        mode: 0o755,
      });
      const result = await createWorktree(paths.repo, 'feat', 'HEAD');
      const folder = join(paths.dir, 'app-feat');
      expect(result).toEqual({
        kind: 'refused',
        reason: `The worktree ${folder} was made, but it isn’t clean: stray.txt: nothing was started in it.`,
      });
    },
  );

  it('refuses a worktree on another branch than the one asked for', GIT, async () => {
    sh(paths.repo, 'branch', 'other');
    const folder = join(paths.dir, 'app-other');
    sh(paths.repo, 'worktree', 'add', '-q', folder, 'other');
    expect(await checkNewWorktree(folder, 'other')).toBeUndefined();
    expect(await checkNewWorktree(folder, 'feat')).toBe('it is on other, not feat');
  });
});
