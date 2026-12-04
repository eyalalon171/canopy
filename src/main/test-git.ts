/**
 * Test helpers for real git in temporary folders (CLAUDE.md: test against the real tool). Used by tests only. The
 * user's own git config is kept out, so their hooks or default branch can't change a result.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

/** Runs git in `cwd` and returns its trimmed output; throws when git fails. */
export function sh(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

/** Commits a new file named `file`; returns the commit. */
export function commit(cwd: string, file: string): string {
  writeFileSync(join(cwd, file), file);
  sh(cwd, 'add', file);
  sh(cwd, 'commit', '-q', '-m', file);
  return sh(cwd, 'rev-parse', 'HEAD');
}

/**
 * For each test, a fresh temporary folder `dir` holding a repo `dir/app` on `main` with one commit. Read the folders
 * through the returned object: they change per test.
 */
export function useTempRepo(): { dir: string; repo: string } {
  const paths = { dir: '', repo: '' };
  const saved = { ...process.env };
  let config = '';
  beforeAll(() => {
    config = mkdtempSync(join(tmpdir(), 'canopy-gitconfig-'));
    writeFileSync(join(config, 'config'), '');
    process.env['GIT_CONFIG_GLOBAL'] = join(config, 'config');
    process.env['GIT_CONFIG_NOSYSTEM'] = '1';
    process.env['GIT_AUTHOR_NAME'] = 'Test';
    process.env['GIT_AUTHOR_EMAIL'] = 'test@example.com';
    process.env['GIT_COMMITTER_NAME'] = 'Test';
    process.env['GIT_COMMITTER_EMAIL'] = 'test@example.com';
  });
  afterAll(() => {
    process.env = saved;
    rmSync(config, { recursive: true, force: true });
  });
  beforeEach(() => {
    // The real path: macOS's temporary folder is reached through a link, and git reports real paths.
    paths.dir = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-git-')));
    paths.repo = join(paths.dir, 'app');
    mkdirSync(paths.repo);
    sh(paths.repo, 'init', '-q', '-b', 'main');
    commit(paths.repo, 'one');
  });
  afterEach(() => {
    rmSync(paths.dir, { recursive: true, force: true });
  });
  return paths;
}
