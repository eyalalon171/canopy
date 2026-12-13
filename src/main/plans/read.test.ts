import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { RepoPlan } from '../../shared/plan';
import { sh, useTempRepo } from '../test-git';
import { commitReader, folderReader, openBranches, PlanReader } from './read';
import { CanopyFormatSource } from './source';

const roadmap = (tasks: string) =>
  [
    '# Roadmap',
    '## Phase overview',
    '| # | Phase | Status |',
    '|---|---|---|',
    '| 1 | One | 🟡 |',
    '## Execution queue',
    '| Sprint | Status |',
    '|---|---|',
    '| [1.1 first](sprints/sprint-1.1-first.md) | 🟡 |',
    '## Phases',
    '### 1 — One',
    '| Id | Task | Status | Next step |',
    '|---|---|---|---|',
    tasks,
    '',
  ].join('\n');

const sprintFile = (boxes: string) =>
  `---\nsprint: "1.1"\n---\n## Plan\n${boxes}\n## Log\n- 2026-12-07 — opened\n`;

function writePlan(folder: string, tasks: string, boxes = '- [ ] one') {
  mkdirSync(join(folder, 'docs/sprints'), { recursive: true });
  writeFileSync(join(folder, 'docs/roadmap.md'), roadmap(tasks));
  writeFileSync(join(folder, 'docs/sprints/sprint-1.1-first.md'), sprintFile(boxes));
}

function commitAll(folder: string, message: string) {
  sh(folder, 'add', '-A');
  sh(folder, 'commit', '-q', '-m', message);
}

const T1 = '| T1-1 | First task | ⚪ | Start |';
const T2 = '| T1-2 | Second task | ⚪ | Later |';

const source = new CanopyFormatSource('docs/roadmap.md');

function tasks(plan: RepoPlan) {
  if (plan.kind !== 'plan') throw new Error(plan.reason);
  return plan.tasks.map(
    (t) =>
      `${t.row.id} ${t.row.status.mark}${t.change ? ` ${t.change} ${t.branches.join('+')}` : ''}`,
  );
}

describe('reading plans on every open branch (real git)', () => {
  const temp = useTempRepo();

  it('reads unmerged branches with git, skips merged ones, and fetches nothing', async () => {
    const { repo } = temp;
    writePlan(repo, `${T1}\n${T2}`);
    commitAll(repo, 'plan');
    // A remote that can't be reached: a fetch would fail or leave FETCH_HEAD behind.
    sh(repo, 'remote', 'add', 'origin', 'https://invalid.invalid/none.git');

    sh(repo, 'switch', '-q', '-c', 'feat');
    writePlan(repo, `${T1.replace('⚪', '🟡')}\n${T2}`);
    commitAll(repo, 'feat: T1-1 started');
    sh(repo, 'switch', '-q', '-c', 'done-already', 'main');
    writePlan(repo, `${T1}\n${T2.replace('⚪', '🟢')}`);
    commitAll(repo, 'T1-2 done');
    sh(repo, 'switch', '-q', 'main');
    sh(repo, 'merge', '-q', '--no-ff', '-m', 'merge', 'done-already');

    expect((await openBranches(repo, 'refs/heads/main')).map((b) => b.name)).toEqual(['feat']);
    const { plan } = await new PlanReader().read({
      repo,
      source,
      path: 'docs/roadmap.md',
      folders: [repo],
    });
    expect(tasks(plan)).toEqual(['T1-1 in-progress changed feat', 'T1-2 done']);
    expect(plan.kind === 'plan' && plan.branches).toEqual([{ name: 'feat' }]);
    expect(existsSync(join(repo, '.git/FETCH_HEAD'))).toBe(false);
  });

  it('reads two plans with the same ids apart, each with the branches tied to it (sprint 5.13)', async () => {
    const { repo, dir } = temp;
    /** The ops plan: the same shape, in its own folder, with its own sprint file. */
    const writeOps = (folder: string, tasks: string, boxes = '- [ ] one') => {
      mkdirSync(join(folder, 'ops/sprints'), { recursive: true });
      writeFileSync(join(folder, 'ops/roadmap.md'), roadmap(tasks));
      writeFileSync(join(folder, 'ops/sprints/sprint-1.1-first.md'), sprintFile(boxes));
    };
    writePlan(repo, `${T1}\n${T2}`);
    writeOps(repo, `${T1}\n${T2}`);
    commitAll(repo, 'plans');
    // The ops plan's T1-1, on its keyed branch.
    sh(repo, 'switch', '-q', '-c', 'task-ops-t1-1-x');
    writeOps(repo, `${T1.replace('⚪', '🟡')}\n${T2}`);
    commitAll(repo, 'ops T1-1 started');
    // The first plan's T1-2, on its bare branch.
    sh(repo, 'switch', '-q', '-c', 'task-t1-2-y', 'main');
    writePlan(repo, `${T1}\n${T2.replace('⚪', '🟡')}`);
    commitAll(repo, 'T1-2 started');
    // A branch named for no item edits both, and a keyed one in a worktree ticks the ops sprint's box.
    sh(repo, 'switch', '-q', '-c', 'notes', 'main');
    writePlan(repo, `${T1.replace('Start', 'Begin')}\n${T2}`);
    writeOps(repo, `${T1.replace('Start', 'Begin')}\n${T2}`);
    commitAll(repo, 'notes');
    sh(repo, 'switch', '-q', 'main');
    const tree = join(dir, 'app-ops');
    sh(repo, 'worktree', 'add', '-q', '-b', 'sprint-ops-1.1-first', tree);
    writeOps(tree, `${T1}\n${T2}`, '- [x] one');

    const reader = new PlanReader();
    const read = (path: string, key?: string) =>
      reader.read({
        repo,
        source: new CanopyFormatSource(path, key),
        path,
        ...(key === undefined ? {} : { key }),
        keys: ['ops'],
        folders: [repo, tree],
      });
    const first = (await read('docs/roadmap.md')).plan;
    const ops = (await read('ops/roadmap.md', 'ops')).plan;
    expect(first).toMatchObject({ path: 'docs/roadmap.md' });
    expect(first).not.toHaveProperty('key');
    expect(ops).toMatchObject({ path: 'ops/roadmap.md', key: 'ops' });
    expect(tasks(first)).toEqual([
      'T1-1 planned changed notes',
      'T1-2 in-progress changed task-t1-2-y',
    ]);
    expect(tasks(ops)).toEqual([
      'T1-1 planned changed notes',
      'T1-1 in-progress changed task-ops-t1-1-x',
      'T1-2 planned',
    ]);
    if (first.kind !== 'plan' || ops.kind !== 'plan') return;
    expect(first.branches.map((b) => b.name).sort()).toEqual(['notes', 'task-t1-2-y']);
    expect(ops.branches.map((b) => b.name).sort()).toEqual([
      'notes',
      'sprint-ops-1.1-first',
      'task-ops-t1-1-x',
    ]);
    expect(ops.sprints.find((r) => r.change === 'changed')?.row.progress?.done).toBe(1);
    expect(ops.sprints.map((r) => r.row.branch)).toContain('sprint-ops-1.1-first');
    expect(first.sprints.map((r) => r.row.branch)).toEqual(['sprint-1.1-first']);
    expect(first.sprints.every((r) => r.change === undefined)).toBe(true);
  });

  it('names a keyed plan’s own file in a row it can’t read (sprint 5.13)', async () => {
    const { repo } = temp;
    writePlan(repo, T1);
    mkdirSync(join(repo, 'ops'), { recursive: true });
    writeFileSync(
      join(repo, 'ops/roadmap.md'),
      roadmap(`${T1}\n| T1-2 | No mark | soon | Later |`),
    );
    commitAll(repo, 'plans');
    const { plan } = await new PlanReader().read({
      repo,
      source: new CanopyFormatSource('ops/roadmap.md', 'ops'),
      path: 'ops/roadmap.md',
      key: 'ops',
      keys: ['ops'],
      folders: [repo],
    });
    if (plan.kind !== 'plan') throw new Error(plan.reason);
    // The bad row, and the sprint link whose file this test doesn't write: both in the ops plan's own file.
    expect(new Set(plan.problems.map((p) => p.file))).toEqual(new Set(['ops/roadmap.md']));
    expect(plan.problems.map((p) => p.message)).toEqual(
      expect.arrayContaining([expect.stringMatching(/status/i), expect.stringMatching(/1\.1/)]),
    );
  });

  it('reads a worktree’s uncommitted edit live, and a sprint file’s ticked boxes', async () => {
    const { repo, dir } = temp;
    writePlan(repo, T1);
    commitAll(repo, 'plan');
    const tree = join(dir, 'app-wt');
    sh(repo, 'worktree', 'add', '-q', '-b', 'sprint-1.1-first', tree);
    writePlan(tree, T1.replace('⚪', '🟡'), '- [x] one');

    const reader = new PlanReader();
    const { plan, live } = await reader.read({
      repo,
      source,
      path: 'docs/roadmap.md',
      folders: [repo, tree],
    });
    expect(tasks(plan)).toEqual(['T1-1 in-progress changed sprint-1.1-first']);
    if (plan.kind !== 'plan') return;
    expect(plan.sprints.map((s) => [s.row.progress?.done, s.change, s.branches])).toEqual([
      [1, 'changed', ['sprint-1.1-first']],
    ]);
    expect(plan.branches).toEqual([{ name: 'sprint-1.1-first', folder: tree }]);
    expect(live.map((l) => l.folder)).toEqual([repo, tree]);
    expect(live[1]?.files).toEqual(['docs/roadmap.md', 'docs/sprints/sprint-1.1-first.md']);
  });

  it('says the plan is missing when the default branch has none', async () => {
    const { repo } = temp;
    const { plan } = await new PlanReader().read({
      repo,
      source,
      path: 'docs/roadmap.md',
      folders: [repo],
    });
    expect(plan).toMatchObject({ kind: 'missing', reason: 'docs/roadmap.md isn’t there on main.' });
  });

  it('refuses a path with .. and a link, in a folder and at a commit', async () => {
    const { repo, dir } = temp;
    writeFileSync(join(dir, 'outside.md'), roadmap(T1));
    mkdirSync(join(repo, 'docs'));
    symlinkSync(join(dir, 'outside.md'), join(repo, 'docs/roadmap.md'));
    commitAll(repo, 'a link');
    const head = sh(repo, 'rev-parse', 'HEAD');

    const live = folderReader(repo);
    expect(await live('docs/roadmap.md')).toEqual({ kind: 'refused', reason: 'it’s a link' });
    expect(await live('../outside.md')).toMatchObject({ kind: 'refused' });
    expect(await live('.git/config')).toMatchObject({ kind: 'refused' });
    const committed = commitReader(repo, head);
    expect(await committed('docs/roadmap.md')).toEqual({ kind: 'refused', reason: 'it’s a link' });
    expect(await committed('../outside.md')).toMatchObject({ kind: 'refused' });
    expect(await committed('docs/none.md')).toEqual({ kind: 'missing' });
    expect(await commitReader(repo, '--output=x')('one')).toMatchObject({ kind: 'refused' });
  });

  it('refuses .git in another case, and a folder linked into it (T5-62)', async () => {
    const { repo } = temp;
    writeFileSync(join(repo, '.git', 'roadmap.md'), roadmap(T1));
    symlinkSync('.git', join(repo, 'plans'));
    const live = folderReader(repo);
    expect(await live('plans/roadmap.md')).toEqual({ kind: 'refused', reason: 'it’s in .git' });
    expect(await live('.GIT/roadmap.md')).toEqual({
      kind: 'refused',
      reason: 'that path isn’t allowed',
    });
    const head = sh(repo, 'rev-parse', 'HEAD');
    expect(await commitReader(repo, head)('.GIT/roadmap.md')).toMatchObject({ kind: 'refused' });
  });

  it('reads a file at a commit, and a folder through a linked parent only when it stays inside', async () => {
    const { repo, dir } = temp;
    writePlan(repo, T1);
    commitAll(repo, 'plan');
    const head = sh(repo, 'rev-parse', 'HEAD');
    expect(await commitReader(repo, head)('docs/roadmap.md')).toMatchObject({ kind: 'text' });
    expect(await commitReader(repo, head)('one')).toEqual({ kind: 'text', text: 'one' });
    mkdirSync(join(dir, 'elsewhere'));
    writeFileSync(join(dir, 'elsewhere/roadmap.md'), 'x');
    symlinkSync(join(dir, 'elsewhere'), join(repo, 'out'));
    expect(await folderReader(repo)('out/roadmap.md')).toMatchObject({ kind: 'refused' });
  });
});
