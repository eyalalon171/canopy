/**
 * Test helpers for real git in temporary folders (CLAUDE.md: test against the real tool). Used by tests only. The
 * user's own git config is kept out, so their hooks or default branch can't change a result.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';

/**
 * A test or hook of a file that uses real git gets 30 s, not Vitest's 5 s and 10 s: each runs git dozens of times, and
 * in `pnpm ci:report`'s x64-emulated Linux container, with the whole suite running, one took over 5 s (T5-34's gate,
 * 2026-12-12; sprint 5.7 before it). Set by `useTempRepo` for its whole file (T4-14).
 */
export const GIT_TIMEOUT_MS = 30_000;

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
 *
 * It also sets the file's timeouts to `GIT_TIMEOUT_MS` (T4-14): a test's timeout is fixed when it's declared, so call
 * this before the file's first test, as every file does at its top or its describe's.
 */
export function useTempRepo(): { dir: string; repo: string } {
  // Vitest resets a file's config once its tests are done, so this reaches no other file.
  vi.setConfig({ testTimeout: GIT_TIMEOUT_MS, hookTimeout: GIT_TIMEOUT_MS });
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
