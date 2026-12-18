// T5-45: a new worktree gets the repo folder's local files, and is checked clean and on its branch; with real git in
// temporary repos. Copies since T5-54, compared by bytes; `.env*` only since T5-140. Every file here is the test's own
// fixture.
import {
  appendFileSync,
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { commit, sh, useTempRepo } from './test-git';
import { checkoutWorktree, createWorktree } from './worktrees';
import {
  checkNewWorktree,
  copyLocalFiles,
  grewFrom,
  isLocalFile,
  localFiles,
} from './worktree-local-files';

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

/** Whether `path` is a regular file of its own, not a link, with `original`'s bytes and mode. */
function isCopyOf(path: string, original: string): boolean {
  const [a, b] = [lstatSync(path), lstatSync(original)];
  return (
    a.isFile() &&
    a.ino !== b.ino &&
    (a.mode & 0o777) === (b.mode & 0o777) &&
    readFileSync(path).equals(readFileSync(original))
  );
}

describe('a new worktree’s local files (T5-45; copies since T5-54, `.env*` only since T5-140)', () => {
  it('copies each .env* the repo ignores, keeping each file’s mode, and never the local settings', async () => {
    setUp(['.claude/settings.local.json', '.env*'], {
      '.claude/settings.local.json': '{"permissions":{}}',
      '.env': 'A=1',
      '.env.local': 'B=2',
    });
    chmodSync(join(paths.repo, '.env'), 0o600);
    chmodSync(join(paths.repo, '.env.local'), 0o640);
    const result = await createWorktree(paths.repo, 'feat', 'HEAD');
    const folder = join(paths.dir, 'app-feat');
    expect(result).toEqual({ kind: 'created', path: folder, branch: 'feat' });
    for (const file of ['.env', '.env.local'])
      expect(isCopyOf(join(folder, file), join(paths.repo, file)), file).toBe(true);
    expect(lstatSync(join(folder, '.env')).mode & 0o777).toBe(0o600);
    // Claude Code reads the repo folder's from a worktree, and saves its rules there (T5-140's trial on 2.1.352).
    expect(() => lstatSync(join(folder, '.claude'))).toThrow();
    expect(sh(folder, 'status', '--porcelain')).toBe('');
  });

  it('lets the worktree change its copy without changing the repo folder’s', async () => {
    setUp(['.env'], { '.env': 'A=1' });
    expect(await createWorktree(paths.repo, 'feat', 'HEAD')).toMatchObject({ kind: 'created' });
    appendFileSync(join(paths.dir, 'app-feat', '.env'), 'B=2');
    expect(readFileSync(join(paths.repo, '.env'), 'utf8')).toBe('A=1');
  });

  it('copies no local settings under an ignored .claude/ folder pattern either (T5-140)', async () => {
    setUp(['.claude/', '.env'], { '.claude/settings.local.json': '{}' });
    expect(await localFiles(paths.repo)).toEqual([]);
    expect(await createWorktree(paths.repo, 'feat', 'HEAD')).toMatchObject({ kind: 'created' });
    expect(() => lstatSync(join(paths.dir, 'app-feat', '.claude'))).toThrow();
  });

  it('never replaces a file already at the path', async () => {
    setUp(['.env'], { '.env': 'A=1' });
    sh(paths.repo, 'branch', 'side');
    const folder = join(paths.dir, 'app-side');
    sh(paths.repo, 'worktree', 'add', '-q', folder, 'side');
    writeFileSync(join(folder, '.env'), 'the worktree’s own');
    expect(await copyLocalFiles(paths.repo, folder)).toEqual([]);
    expect(readFileSync(join(folder, '.env'), 'utf8')).toBe('the worktree’s own');
  });

  it('leaves out a file the repo does not ignore, so the tree stays clean', async () => {
    setUp(['.env'], { '.env': 'A=1', '.env.local': 'B=2', '.claude/settings.local.json': '{}' });
    expect(await createWorktree(paths.repo, 'feat', 'HEAD')).toMatchObject({ kind: 'created' });
    const folder = join(paths.dir, 'app-feat');
    expect(isCopyOf(join(folder, '.env'), join(paths.repo, '.env'))).toBe(true);
    expect(() => lstatSync(join(folder, '.env.local'))).toThrow();
    expect(() => lstatSync(join(folder, '.claude'))).toThrow();
  });

  it('never replaces a tracked file: a committed .env.example stays the branch’s', async () => {
    setUp(['.env'], { '.env': 'A=1' });
    commit(paths.repo, '.env.example');
    writeFileSync(join(paths.repo, '.env.example'), 'changed in the repo folder');
    expect(await createWorktree(paths.repo, 'feat', 'HEAD')).toMatchObject({ kind: 'created' });
    const example = join(paths.dir, 'app-feat', '.env.example');
    expect(lstatSync(example).isFile()).toBe(true);
    expect(readFileSync(example, 'utf8')).toBe('.env.example');
  });

  it('copies only regular files, never a link or a folder of the repo’s', async () => {
    setUp(['.env*'], { '.env': 'A=1' });
    mkdirSync(join(paths.repo, '.env.d'));
    symlinkSync('/somewhere/else', join(paths.repo, '.env.elsewhere'));
    expect(await localFiles(paths.repo)).toEqual(['.env']);
  });

  it('copies into a worktree that checks out an existing branch', async () => {
    setUp(['.env'], { '.env': 'A=1' });
    sh(paths.repo, 'branch', 'task-t1-2-x');
    const result = await checkoutWorktree(paths.repo, 'task-t1-2-x');
    expect(result).toMatchObject({ kind: 'created', branch: 'task-t1-2-x' });
    const folder = join(paths.dir, 'app-task-t1-2-x');
    expect(isCopyOf(join(folder, '.env'), join(paths.repo, '.env'))).toBe(true);
  });

  it('names the local files removal compares on their own (T5-54)', () => {
    expect(['.claude/settings.local.json', '.env', '.env.local'].every(isLocalFile)).toBe(true);
    expect(['sub/.env', '.claude/settings.json', 'env', '.claude'].some(isLocalFile)).toBe(false);
  });
});

/** Local settings as Claude Code writes them: two spaces of indent, one entry a line. */
const RULES = (...allow: string[]) =>
  JSON.stringify({ permissions: { allow, deny: [] } }, null, 2) + '\n';

describe('grewFrom: whether the repo folder’s local settings only grew from a worktree’s copy (T5-140)', () => {
  it('takes the same text, and one with rules added anywhere, a comma added to the line before', () => {
    expect(grewFrom(RULES('Bash(ls)'), RULES('Bash(ls)'))).toBe(true);
    expect(grewFrom(RULES('Bash(ls)'), RULES('Bash(ls)', 'Bash(git commit *)'))).toBe(true);
    expect(grewFrom(RULES('Bash(ls)'), RULES('Read(//tmp/**)', 'Bash(ls)'))).toBe(true);
    expect(grewFrom(RULES('Bash(ls)') + '\n\n', RULES('Bash(ls)'))).toBe(true);
  });

  it('refuses a copy with a line the repo folder’s lacks, or one that moved', () => {
    expect(grewFrom(RULES('Bash(ls)', 'Bash(rm *)'), RULES('Bash(ls)'))).toBe(false);
    expect(grewFrom(RULES('Bash(ls)', 'Bash(pwd)'), RULES('Bash(pwd)', 'Bash(ls)'))).toBe(false);
    // A rule moved from allow to deny in the copy: each line is still there, but not in that order.
    const denied = JSON.stringify({ permissions: { allow: [], deny: ['Bash(ls)'] } }, null, 2);
    expect(grewFrom(denied, RULES('Bash(ls)'))).toBe(false);
    // Written on one line, it isn't the repo folder's lines: named, as before.
    expect(grewFrom('{"permissions":{"allow":["Bash(ls)"]}}', RULES('Bash(ls)'))).toBe(false);
  });
});

describe('checking a new worktree (T5-45)', () => {
  it('refuses a worktree a post-checkout hook left dirty, naming the folder and what it found', async () => {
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
  });

  it('refuses a worktree on another branch than the one asked for', async () => {
    sh(paths.repo, 'branch', 'other');
    const folder = join(paths.dir, 'app-other');
    sh(paths.repo, 'worktree', 'add', '-q', folder, 'other');
    expect(await checkNewWorktree(folder, 'other')).toBeUndefined();
    expect(await checkNewWorktree(folder, 'feat')).toBe('it is on other, not feat');
  });
});
