import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { RepoBatch } from '../../shared/batch';
import type { RepoPlan } from '../../shared/plan';
import { gitMaybe } from '../git';
import { commit, sh, useTempRepo } from '../test-git';
import { BatchService, type BatchMember } from './service';
import type { KeptBranch } from './store';

const paths = useTempRepo();

interface Fixture {
  readonly service: BatchService;
  readonly members: BatchMember[];
  readonly sent: RepoBatch[];
  readonly saved: (readonly KeptBranch[])[];
  plan: RepoPlan | undefined;
  now: number;
}

/** The repo with a bare `origin` holding `main`, and worktrees on two task branches cut from it. */
function setUp(kept: readonly KeptBranch[] = []): Fixture {
  const { dir, repo } = paths;
  sh(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  sh(repo, 'remote', 'add', 'origin', join(dir, 'origin.git'));
  sh(repo, 'push', '-q', '-u', 'origin', 'main');
  sh(repo, 'worktree', 'add', '-q', '-b', 'task-t1-1-a', join(dir, 'wt-a'), 'main');
  sh(repo, 'worktree', 'add', '-q', '-b', 'task-t1-2-b', join(dir, 'wt-b'), 'main');
  const fixture: Fixture = {
    members: [
      { sessionId: 's-a', repoPath: repo, branch: 'task-t1-1-a' },
      { sessionId: 's-b', repoPath: repo, branch: 'task-t1-2-b' },
      { sessionId: 's-main', repoPath: repo, branch: 'main' },
    ],
    sent: [],
    saved: [],
    plan: undefined,
    now: 1000,
    service: undefined as unknown as BatchService,
  };
  (fixture as { service: BatchService }).service = new BatchService(
    {
      members: () => fixture.members,
      plan: () => fixture.plan,
      git: gitMaybe,
      now: () => fixture.now,
      save: (k) => {
        fixture.saved.push(k);
        return Promise.resolve();
      },
      changed: (batch) => fixture.sent.push(batch),
    },
    kept,
  );
  return fixture;
}

function branch(f: Fixture, name: string) {
  const found = f.service.batchOf(paths.repo)?.branches.find((b) => b.branch === name);
  if (found === undefined) throw new Error(`${name} isn't in the batch`);
  return found;
}

/** Merges `name` into `origin`'s main with a merge commit, from another clone, as GitHub's button does; then fetches. */
function mergeOnOrigin(name: string): void {
  const { dir, repo } = paths;
  sh(dir, 'clone', '-q', join(dir, 'origin.git'), 'gh');
  const gh = join(dir, 'gh');
  sh(gh, 'merge', '-q', '--no-ff', `origin/${name}`, '-m', `Merge ${name}`);
  sh(gh, 'push', '-q', 'origin', 'main');
  sh(repo, 'fetch', '-q', 'origin');
}

describe('BatchService', () => {
  it("takes the repo's sprint and task branches, not main, and keeps a fresh branch working, not merged", async () => {
    const f = setUp();
    await f.service.check();
    const batch = f.service.batchOf(paths.repo);
    expect(batch?.base).toBe('main');
    expect(batch?.branches.map((b) => b.branch)).toEqual(['task-t1-1-a', 'task-t1-2-b']);
    // No commits of its own: in origin/main already, but never seen ahead, so not merged.
    expect(branch(f, 'task-t1-1-a')).toMatchObject({
      state: 'working',
      item: 'T1-1',
      sessionIds: ['s-a'],
    });
    expect(f.sent).toHaveLength(1);
  });

  it('keeps a gate only on the head, clears it, and sees its merge after the fetch', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const old = commit(wtA, 'a1');
    const head = commit(wtA, 'a2');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    await f.service.check();
    expect(await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', old)).toMatchObject({
      kind: 'error',
    });
    expect(
      await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', head.slice(0, 7)),
    ).toEqual({ kind: 'ok', sha: head });
    expect(branch(f, 'task-t1-1-a')).toMatchObject({ state: 'clear', place: 1 });

    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(branch(f, 'task-t1-1-a').state).toBe('merged');
  });

  it('needs main once main moved under a gated branch, and waits on one it merges after', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    commit(wtA, 'a1');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    const b = commit(wtB, 'b1');
    await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'T1-1', 'both edit one file');
    await f.service.report(paths.repo, 'task-t1-2-b', 'gate', 'passed', b);
    expect(branch(f, 'task-t1-2-b')).toMatchObject({
      state: 'waiting',
      waitsOn: [{ on: 'T1-1', why: 'both edit one file' }],
    });

    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(branch(f, 'task-t1-1-a').state).toBe('merged');
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'needs-main', place: 1 });

    // Bringing main in moves the head: the old gate no longer counts until it gates again.
    sh(wtB, 'merge', '-q', '--no-edit', 'origin/main');
    await f.service.check();
    expect(branch(f, 'task-t1-2-b').state).toBe('working');
    await f.service.report(
      paths.repo,
      'task-t1-2-b',
      'gate',
      'passed',
      sh(wtB, 'rev-parse', 'HEAD'),
    );
    expect(branch(f, 'task-t1-2-b').state).toBe('clear');
  });

  it('keeps a gate when only Markdown came after it and a check passed on the head', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const gated = commit(wtA, 'code.ts');
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', gated);
    const notes = commit(wtA, 'notes.md');
    await f.service.check();
    expect(branch(f, 'task-t1-1-a').state).toBe('working');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', notes);
    expect(branch(f, 'task-t1-1-a').state).toBe('clear');
    // Code after the check: back to working.
    const code = commit(wtA, 'more.ts');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', code);
    expect(branch(f, 'task-t1-1-a').state).toBe('working');
  });

  it("waits on a sprint its file's depends_on names until it merges", async () => {
    const f = setUp();
    sh(
      paths.repo,
      'worktree',
      'add',
      '-q',
      '-b',
      'sprint-2.1-tabs',
      join(paths.dir, 'wt-s'),
      'main',
    );
    f.members.push({ sessionId: 's-s', repoPath: paths.repo, branch: 'sprint-2.1-tabs' });
    const sprint = (id: string, slug: string, dependsOn?: string[]) => ({
      row: {
        id,
        slug,
        phase: id.split('.')[0] ?? '',
        status: { mark: 'in-progress' as const, raw: '🟡' },
        notes: '',
        branch: `sprint-${id}-${slug}`,
        line: 1,
        ...(dependsOn === undefined ? {} : { dependsOn }),
      },
      branches: [],
    });
    f.plan = {
      kind: 'plan',
      repo: 'app',
      base: 'main',
      branches: [],
      phases: [],
      sprints: [sprint('2.1', 'tabs', ['1.9']), sprint('1.9', 'other')],
      tasks: [],
      deferred: [],
      changelog: [],
      problems: [],
    } as unknown as RepoPlan;
    const head = commit(join(paths.dir, 'wt-s'), 's1');
    await f.service.report(paths.repo, 'sprint-2.1-tabs', 'gate', 'passed', head);
    expect(branch(f, 'sprint-2.1-tabs')).toMatchObject({
      state: 'waiting',
      waitsOn: [{ on: '1.9', why: 'depends_on' }],
    });
  });

  it('keeps holds and gates across a restart, and drops a branch no session is on', async () => {
    const f = setUp();
    const head = commit(join(paths.dir, 'wt-a'), 'a1');
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', head);
    await f.service.mark(paths.repo, 'task-t1-1-a', 'hold', true);
    expect(branch(f, 'task-t1-1-a')).toMatchObject({ state: 'held', held: true });
    const kept = f.saved.at(-1) ?? [];

    const again = new BatchService(
      {
        members: () => f.members,
        plan: () => undefined,
        git: gitMaybe,
        now: () => 2000,
        save: () => Promise.resolve(),
        changed: () => undefined,
      },
      kept,
    );
    await again.check();
    expect(
      again.batchOf(paths.repo)?.branches.find((b) => b.branch === 'task-t1-1-a'),
    ).toMatchObject({
      state: 'held',
    });
    await again.mark(paths.repo, 'task-t1-1-a', 'hold', false);
    expect(again.batchOf(paths.repo)?.branches.find((b) => b.branch === 'task-t1-1-a')?.state).toBe(
      'clear',
    );

    f.members.splice(0, 1);
    await f.service.check();
    expect(f.service.batchOf(paths.repo)?.branches.map((b) => b.branch)).toEqual(['task-t1-2-b']);
    expect(f.saved.at(-1)?.some((k) => k.branch === 'task-t1-1-a')).toBe(false);
  });

  it('has no batch for a repo without origin', async () => {
    const f = setUp();
    sh(paths.repo, 'remote', 'remove', 'origin');
    await f.service.check();
    expect(f.service.batchOf(paths.repo)).toBeUndefined();
  });
});
