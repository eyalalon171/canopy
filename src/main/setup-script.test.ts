import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setupFile, setupPathProblem } from './setup-script';

describe('setupPathProblem', () => {
  it('takes a relative path inside the repo', () => {
    expect(setupPathProblem('.canopy/setup.sh')).toBeUndefined();
    expect(setupPathProblem('scripts/setup worktree')).toBeUndefined();
  });

  it('refuses empty, absolute, .., .git, backslashes and control characters', () => {
    expect(setupPathProblem(' ')).toMatch(/Enter/);
    expect(setupPathProblem('/bin/sh')).toMatch(/inside the repo/);
    expect(setupPathProblem('../other/setup.sh')).toMatch(/inside the repo/);
    expect(setupPathProblem('a/./b')).toMatch(/inside the repo/);
    expect(setupPathProblem('.git/hooks/post-checkout')).toMatch(/\.git/);
    // Whatever its case (T5-62).
    expect(setupPathProblem('.GIT/hooks/post-checkout')).toMatch(/\.git/);
    expect(setupPathProblem('sub/.Git/hooks/x')).toMatch(/\.git/);
    expect(setupPathProblem('a\\b')).toMatch(/Use \//);
    expect(setupPathProblem('a\nb')).toMatch(/control/);
    expect(setupPathProblem('x'.repeat(401))).toMatch(/too long/);
  });
});

describe('setupFile', () => {
  let dir = '';
  let repo = '';
  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-setup-')));
    repo = join(dir, 'app');
    mkdirSync(join(repo, '.canopy'), { recursive: true });
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('gives an executable regular file inside the repo', async () => {
    writeFileSync(join(repo, '.canopy/setup.sh'), '#!/bin/sh\n', { mode: 0o755 });
    expect(await setupFile(repo, '.canopy/setup.sh')).toEqual({
      kind: 'ok',
      file: join(repo, '.canopy/setup.sh'),
    });
  });

  it('refuses a missing file, a folder and a file that is not executable', async () => {
    expect(await setupFile(repo, '.canopy/none.sh')).toEqual({
      kind: 'refused',
      reason: '.canopy/none.sh isn’t there.',
    });
    expect(await setupFile(repo, '.canopy')).toMatchObject({ reason: '.canopy isn’t a file.' });
    writeFileSync(join(repo, 'setup.sh'), '#!/bin/sh\n');
    chmodSync(join(repo, 'setup.sh'), 0o644);
    expect(await setupFile(repo, 'setup.sh')).toMatchObject({
      reason: expect.stringMatching(/isn’t executable: make it so with chmod \+x/) as unknown,
    });
  });

  it('refuses a link that leads out of the repo, and a path it would never save', async () => {
    writeFileSync(join(dir, 'outside.sh'), '#!/bin/sh\n', { mode: 0o755 });
    symlinkSync(join(dir, 'outside.sh'), join(repo, 'setup.sh'));
    expect(await setupFile(repo, 'setup.sh')).toEqual({
      kind: 'refused',
      reason: 'setup.sh leads out of the repo.',
    });
    expect(await setupFile(repo, '../outside.sh')).toMatchObject({ kind: 'refused' });
  });
});
