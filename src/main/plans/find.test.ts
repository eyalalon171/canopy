import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sh, useTempRepo } from '../test-git';
import { findPlanFiles, markdownPathspec } from './find';

const ROADMAP = '# Plan\n\n## Phase overview\n\n| # |\n\n## Execution queue\n\n| Sprint |\n';

function write(repo: string, path: string, text: string) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
}

function commitAll(repo: string) {
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-q', '-m', 'plans');
}

describe('finding a repo’s roadmaps (sprint 5.13, P2; real git)', () => {
  const temp = useTempRepo();

  it('finds every committed Markdown file with both headings, anywhere in the repo', async () => {
    write(temp.repo, 'docs/roadmap.md', ROADMAP);
    write(
      temp.repo,
      'ops/roadmap.md',
      ROADMAP.replace('## Phase overview', '##  PHASE OVERVIEW ##'),
    );
    write(temp.repo, 'ROADMAP.md', ROADMAP);
    write(temp.repo, 'docs/notes.md', '## Phase overview\n\nonly one of the two\n');
    write(temp.repo, 'docs/roadmap.txt', ROADMAP);
    write(temp.repo, 'docs/quoted.md', 'text ## Phase overview\n## Execution queue\n');
    commitAll(temp.repo);
    expect(await findPlanFiles(temp.repo, undefined)).toEqual([
      'ROADMAP.md',
      'docs/roadmap.md',
      'ops/roadmap.md',
    ]);
  });

  it('looks only under the repo’s folder when it has one, at any depth', async () => {
    write(temp.repo, 'docs/roadmap.md', ROADMAP);
    write(temp.repo, 'docs/ops/roadmap.md', ROADMAP);
    write(temp.repo, 'ops/roadmap.md', ROADMAP);
    commitAll(temp.repo);
    expect(await findPlanFiles(temp.repo, 'docs')).toEqual([
      'docs/ops/roadmap.md',
      'docs/roadmap.md',
    ]);
    expect(await findPlanFiles(temp.repo, 'ops')).toEqual(['ops/roadmap.md']);
    expect(await findPlanFiles(temp.repo, 'nowhere')).toEqual([]);
  });

  it('reads the default branch’s commit: not the working tree, and not another branch', async () => {
    write(temp.repo, 'docs/roadmap.md', ROADMAP);
    commitAll(temp.repo);
    write(temp.repo, 'ops/roadmap.md', ROADMAP); // uncommitted
    sh(temp.repo, 'switch', '-q', '-c', 'side');
    write(temp.repo, 'side/roadmap.md', ROADMAP);
    sh(temp.repo, 'add', 'side/roadmap.md');
    sh(temp.repo, 'commit', '-q', '-m', 'side');
    expect(await findPlanFiles(temp.repo, undefined)).toEqual(['docs/roadmap.md']);
  });

  it('refuses a folder that isn’t a plain one inside the repo, and finds nothing there', async () => {
    write(temp.repo, 'docs/roadmap.md', ROADMAP);
    commitAll(temp.repo);
    for (const folder of ['../app', '/tmp', 'docs/*', 'do[c]s', ':(top)docs', '.git'])
      expect(await findPlanFiles(temp.repo, folder)).toEqual([]);
    expect(markdownPathspec('docs')).toBe(':(glob)docs/**/*.md');
    expect(markdownPathspec(undefined)).toBe(':(glob)**/*.md');
  });

  it('finds nothing in a repo with no commit on a default branch', async () => {
    const empty = join(temp.dir, 'empty');
    mkdirSync(empty);
    sh(empty, 'init', '-q', '-b', 'main');
    expect(await findPlanFiles(empty, undefined)).toEqual([]);
  });
});
