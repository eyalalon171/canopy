import { mkdirSync, writeFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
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
  /** Canopy's notices, as sent (P4). */
  readonly notices: { to: string; text: string }[];
  /** Lines to the user on the repo's log (sprint 5.12, P3). */
  readonly notes: string[];
  plan: RepoPlan | undefined;
  /** The repo's keyed plans, by key (sprint 5.13). */
  keyed: Record<string, RepoPlan>;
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
    notices: [],
    notes: [],
    plan: undefined,
    keyed: {},
    now: 1000,
    service: undefined as unknown as BatchService,
  };
  (fixture as { service: BatchService }).service = new BatchService(
    {
      members: () => fixture.members,
      plan: (_repo, key) => (key === undefined ? fixture.plan : fixture.keyed[key]),
      git: gitMaybe,
      now: () => fixture.now,
      save: (k) => {
        fixture.saved.push(k);
        return Promise.resolve();
      },
      changed: (batch) => fixture.sent.push(batch),
      notify: (to, text) => {
        fixture.notices.push({ to, text });
        return Promise.resolve();
      },
      realpath: (path) => realpath(path).catch(() => undefined),
      note: (_repo, text) => fixture.notes.push(text),
    },
    kept,
  );
  return fixture;
}

/** The notices sent to one session. */
function told(f: Fixture, to: string): string[] {
  return f.notices.filter((n) => n.to === to).map((n) => n.text);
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

/**
 * Each test runs real git dozens of times; in `pnpm ci:report`'s x64-emulated Linux container one took over Vitest's
 * default 5 s (sprint 5.7 close).
 */
const GIT_TESTS = { timeout: 30_000 };

describe('BatchService', GIT_TESTS, () => {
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

  it("clears a merges after on a task's id once its branch left the batch and merged (T5-20)", async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    commit(wtA, 'a1');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    const b = commit(wtB, 'b1');
    await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'T1-1', 'both edit one file');
    await f.service.report(paths.repo, 'task-t1-2-b', 'gate', 'passed', b);

    // T1-1's session ends before its merge: no branch in the batch names it, and it still waits.
    f.members.splice(0, 1);
    sh(paths.repo, 'worktree', 'remove', wtA);
    await f.service.check();
    expect(branch(f, 'task-t1-2-b')).toMatchObject({
      state: 'waiting',
      waitsOn: [{ on: 'T1-1', why: 'both edit one file' }],
    });

    // Merged, and its local branch deleted: `origin`'s ref still says it.
    mergeOnOrigin('task-t1-1-a');
    sh(paths.repo, 'branch', '-q', '-D', 'task-t1-1-a');
    await f.service.check();
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'needs-main', waitsOn: [] });
  });

  it("clears a merges after on a sprint's id once its branch merged and was deleted, though the main folder's plan lags (T5-20)", async () => {
    const f = setUp();
    const wtS = join(paths.dir, 'wt-s');
    const wtM = join(paths.dir, 'wt-m');
    sh(paths.repo, 'worktree', 'add', '-q', '-b', 'sprint-2.1-tabs', wtS, 'main');
    sh(paths.repo, 'worktree', 'add', '-q', '-b', 'sprint-2.2-menus', wtM, 'main');
    f.members.push({ sessionId: 's-s', repoPath: paths.repo, branch: 'sprint-2.1-tabs' });
    const roadmap = (menus: string) =>
      [
        '## Execution queue',
        '| # | Sprint | Status | Notes |',
        '|---|---|---|---|',
        '| 1 | 2.1 tabs | 🟡 | |',
        `| 2 | 2.2 menus | ${menus} | |`,
        '',
      ].join('\n');
    const sprint = (id: string, slug: string) => ({
      row: {
        id,
        slug,
        phase: '2',
        status: { mark: 'in-progress' as const, raw: '🟡' },
        notes: '',
        branch: `sprint-${id}-${slug}`,
        line: 1,
      },
      branches: [],
    });
    // The main folder's plan, as a main checkout that lags `origin` keeps it: 2.2 still open.
    f.plan = {
      kind: 'plan',
      repo: 'app',
      path: 'docs/roadmap.md',
      base: 'main',
      branches: [],
      phases: [],
      sprints: [sprint('2.1', 'tabs'), sprint('2.2', 'menus')],
      tasks: [],
      deferred: [],
      changelog: [],
      problems: [],
    } as unknown as RepoPlan;

    mkdirSync(join(wtM, 'docs'));
    writeFileSync(join(wtM, 'docs/roadmap.md'), roadmap('🟡'));
    sh(wtM, 'add', 'docs/roadmap.md');
    sh(wtM, 'commit', '-q', '-m', 'menus');
    sh(wtM, 'push', '-q', '-u', 'origin', 'sprint-2.2-menus');
    const s = commit(wtS, 's1');
    await f.service.mergeAfter(paths.repo, 'sprint-2.1-tabs', '2.2', 'both edit the menu');
    await f.service.report(paths.repo, 'sprint-2.1-tabs', 'gate', 'passed', s);
    expect(branch(f, 'sprint-2.1-tabs')).toMatchObject({
      state: 'waiting',
      waitsOn: [{ on: '2.2', why: 'both edit the menu' }],
    });

    // 2.2 closes (its row 🟢), merges, and its branch goes, here and on `origin`.
    writeFileSync(join(wtM, 'docs/roadmap.md'), roadmap('🟢'));
    sh(wtM, 'commit', '-q', '-am', 'menus close');
    sh(wtM, 'push', '-q', 'origin', 'sprint-2.2-menus');
    mergeOnOrigin('sprint-2.2-menus');
    sh(paths.repo, 'worktree', 'remove', wtM);
    sh(paths.repo, 'branch', '-q', '-D', 'sprint-2.2-menus');
    sh(paths.repo, 'push', '-q', 'origin', '--delete', 'sprint-2.2-menus');
    sh(paths.repo, 'fetch', '-q', '--prune', 'origin');
    await f.service.check();
    expect(branch(f, 'sprint-2.1-tabs')).toMatchObject({ state: 'needs-main', waitsOn: [] });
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

  it("reads a deeper sprint's depends_on from its branch, and waits on a deeper id (sprint 5.15)", async () => {
    const f = setUp();
    sh(
      paths.repo,
      'worktree',
      'add',
      '-q',
      '-b',
      'sprint-2.4.1-follow-up',
      join(paths.dir, 'wt-d'),
      'main',
    );
    f.members.push({ sessionId: 's-d', repoPath: paths.repo, branch: 'sprint-2.4.1-follow-up' });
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
      sprints: [
        sprint('2.4', 'settings'),
        sprint('2.4.1', 'follow-up', ['1.9.2']),
        sprint('1.9.2', 'other'),
      ],
      tasks: [],
      deferred: [],
      changelog: [],
      problems: [],
    } as unknown as RepoPlan;
    const head = commit(join(paths.dir, 'wt-d'), 'd1');
    await f.service.report(paths.repo, 'sprint-2.4.1-follow-up', 'gate', 'passed', head);
    expect(branch(f, 'sprint-2.4.1-follow-up')).toMatchObject({
      state: 'waiting',
      waitsOn: [{ on: '1.9.2', why: 'depends_on' }],
    });
  });

  it("reads a keyed sprint's depends_on in its own plan, and names what it waits on by keyed id (sprint 5.13)", async () => {
    const f = setUp();
    const at = join(paths.dir, 'wt-ops');
    sh(paths.repo, 'worktree', 'add', '-q', '-b', 'sprint-ops-1.2-drill', at, 'main');
    f.members.push({ sessionId: 's-ops', repoPath: paths.repo, branch: 'sprint-ops-1.2-drill' });
    const sprint = (id: string, branchName: string, mark: string, dependsOn?: string[]) => ({
      row: {
        id,
        slug: 'x',
        phase: '1',
        status: { mark, note: '' },
        notes: '',
        branch: branchName,
        line: 1,
        ...(dependsOn === undefined ? {} : { dependsOn }),
      },
      branches: [],
    });
    const plan = (key: string | undefined, sprints: unknown[]) =>
      ({
        kind: 'plan',
        repo: 'app',
        path: key === undefined ? 'docs/roadmap.md' : 'ops/roadmap.md',
        ...(key === undefined ? {} : { key }),
        base: 'main',
        branches: [],
        phases: [],
        sprints,
        tasks: [],
        deferred: [],
        changelog: [],
        problems: [],
      }) as unknown as RepoPlan;
    // The first plan has its own 1.1, done, and a 1.2 that depends on nothing.
    f.plan = plan(undefined, [
      sprint('1.1', 'sprint-1.1-x', 'done'),
      sprint('1.2', 'sprint-1.2-x', 'planned'),
    ]);
    f.keyed['ops'] = plan('ops', [
      sprint('1.1', 'sprint-ops-1.1-nightly', 'in-progress'),
      sprint('1.2', 'sprint-ops-1.2-drill', 'in-progress', ['1.1']),
    ]);
    const head = commit(at, 'o1');
    await f.service.report(paths.repo, 'sprint-ops-1.2-drill', 'gate', 'passed', head);
    expect(branch(f, 'sprint-ops-1.2-drill')).toMatchObject({
      item: 'ops-1.2',
      state: 'waiting',
      waitsOn: [{ on: 'ops-1.1', why: 'depends_on' }],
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
        notify: () => Promise.resolve(),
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

describe('BatchService notices (P4)', GIT_TESTS, () => {
  it('tells a branch it is clear once per head, not again after a hold and its release, nor after a restart', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const head = commit(wtA, 'a1');
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', head);
    await f.service.check();
    expect(told(f, 's-a')).toHaveLength(1);
    expect(told(f, 's-a')[0]).toContain(
      `Clear to merge: your gate passed on \`${head.slice(0, 7)}\``,
    );
    expect(told(f, 's-b')).toEqual([]);

    // A hold takes clear away and its release gives it back, with nothing new about the branch (T5-18).
    await f.service.mark(paths.repo, 'task-t1-1-a', 'hold', true);
    expect(branch(f, 'task-t1-1-a').state).toBe('held');
    await f.service.mark(paths.repo, 'task-t1-1-a', 'hold', false);
    expect(branch(f, 'task-t1-1-a').state).toBe('clear');
    expect(told(f, 's-a')).toHaveLength(1);

    // A new head, gated, is a new event.
    const next = commit(wtA, 'a2');
    await f.service.check();
    expect(branch(f, 'task-t1-1-a').state).toBe('working');
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', next);
    expect(told(f, 's-a')).toHaveLength(2);
    expect(told(f, 's-a')[1]).toContain(`your gate passed on \`${next.slice(0, 7)}\``);

    // A restart with what was kept sends nothing again.
    const notices: string[] = [];
    const again = new BatchService(
      {
        members: () => f.members,
        plan: () => undefined,
        git: gitMaybe,
        now: () => 2000,
        save: () => Promise.resolve(),
        changed: () => undefined,
        notify: (_to, text) => {
          notices.push(text);
          return Promise.resolve();
        },
      },
      f.saved.at(-1) ?? [],
    );
    await again.check();
    expect(again.batchOf(paths.repo)?.branches[0]?.state).toBe('clear');
    expect(notices).toEqual([]);
  });

  it("sends a branch's clear once when another branch is put ahead of it and back (T5-18)", async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    const a = commit(wtA, 'a.ts');
    const b = commit(wtB, 'b.ts');
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', a);
    f.now = 2000;
    await f.service.report(paths.repo, 'task-t1-2-b', 'gate', 'passed', b);
    expect(branch(f, 'task-t1-1-a')).toMatchObject({ state: 'clear', place: 1 });
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'waiting', place: 2 });
    expect(told(f, 's-a')).toHaveLength(1);

    // B put ahead takes A's turn; taken back, A has it again on the same head: nothing new to tell A.
    f.now = 3000;
    await f.service.mark(paths.repo, 'task-t1-2-b', 'ahead', true);
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'clear', place: 1 });
    expect(branch(f, 'task-t1-1-a')).toMatchObject({ state: 'waiting', place: 2 });
    expect(told(f, 's-b')).toHaveLength(1);
    await f.service.mark(paths.repo, 'task-t1-2-b', 'ahead', false);
    expect(branch(f, 'task-t1-1-a')).toMatchObject({ state: 'clear', place: 1 });
    expect(told(f, 's-a')).toHaveLength(1);
    // B was told once too, and its put-ahead again sends it nothing more.
    await f.service.mark(paths.repo, 'task-t1-2-b', 'ahead', true);
    expect(branch(f, 'task-t1-2-b').state).toBe('clear');
    expect(told(f, 's-b')).toHaveLength(1);
  });

  it('tells the other branches once when one merges, and whether their gate still counts', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    commit(wtA, 'a.ts');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    const b = commit(wtB, 'b.ts');
    await f.service.report(paths.repo, 'task-t1-2-b', 'gate', 'passed', b);
    await f.service.check();
    f.notices.length = 0;

    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    await f.service.check();
    expect(told(f, 's-a')).toEqual([]);
    expect(told(f, 's-b')).toEqual([
      `T1-1 (\`task-t1-1-a\`) merged into \`main\`: bring \`main\` in; your gate on \`${b.slice(0, 7)}\` no longer counts.`,
    ]);
  });

  it('says a gate still counts after a check when only Markdown merged', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    commit(wtA, 'notes.md');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    const b = commit(wtB, 'b.ts');
    await f.service.report(paths.repo, 'task-t1-2-b', 'gate', 'passed', b);
    await f.service.check();
    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(told(f, 's-b').at(-1)).toContain('Only Markdown came in');
  });

  it('tells the sessions waiting on a branch when its session ends unmerged, and no one once it merged', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    commit(wtA, 'a.ts');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    commit(wtB, 'b.ts');
    await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'T1-1', 'both edit one file');
    f.notices.length = 0;

    await f.service.ended('s-a');
    expect(told(f, 's-b')).toEqual([
      'The session on T1-1 (`task-t1-1-a`) ended with its branch unmerged, and your branch waits on it ' +
        '(both edit one file). Canopy keeps its place while its session is saved: tell the maintainer, who may ' +
        'reopen it or change the order.',
    ]);
    // Another running session on the branch: nothing to tell.
    f.notices.length = 0;
    f.members.push({
      sessionId: 's-a2',
      repoPath: paths.repo,
      branch: 'task-t1-1-a',
      running: true,
    });
    await f.service.ended('s-a');
    expect(f.notices).toEqual([]);
    f.members.pop();

    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    f.notices.length = 0;
    await f.service.ended('s-a');
    expect(f.notices).toEqual([]);
  });
});

/** Two sprint worktrees whose files list `touches` (sprint 5.12), with running sessions named as Canopy shows them. */
function setUpSprints(): Fixture {
  const f = setUp();
  const { dir, repo } = paths;
  sh(repo, 'worktree', 'add', '-q', '-b', 'sprint-1.1-a', join(dir, 'wt-1'), 'main');
  sh(repo, 'worktree', 'add', '-q', '-b', 'sprint-1.2-b', join(dir, 'wt-2'), 'main');
  f.members.length = 0;
  f.members.push(
    {
      sessionId: 's-1',
      repoPath: repo,
      branch: 'sprint-1.1-a',
      folder: join(dir, 'wt-1'),
      name: 'app-1.1',
      running: true,
    },
    {
      sessionId: 's-2',
      repoPath: repo,
      branch: 'sprint-1.2-b',
      folder: join(dir, 'wt-2'),
      name: 'app-1.2',
      running: true,
    },
    {
      sessionId: 's-main',
      repoPath: repo,
      branch: 'main',
      folder: repo,
      name: 'app',
      running: true,
    },
  );
  const sprint = (id: string, slug: string, touches: string[]) => ({
    row: {
      id,
      slug,
      phase: id.split('.')[0] ?? '',
      status: { mark: 'in-progress' as const, note: '' },
      notes: '',
      branch: `sprint-${id}-${slug}`,
      line: 1,
      touches,
    },
    branches: [],
  });
  f.plan = {
    kind: 'plan',
    repo: 'app',
    base: 'main',
    branches: [],
    phases: [],
    sprints: [
      sprint('1.1', 'a', ['src/a.ts', 'src/shared/x.ts']),
      sprint('1.2', 'b', ['src/b.ts', 'src/shared/']),
    ],
    tasks: [],
    deferred: [],
    changelog: [],
    problems: [],
  } as unknown as RepoPlan;
  return f;
}

/** Commits a file straight to `origin`'s main from another clone, as a roadmap edit on `main` is; then fetches. */
function commitOnOrigin(file: string): string {
  const { dir, repo } = paths;
  const gh = join(dir, 'direct');
  sh(dir, 'clone', '-q', join(dir, 'origin.git'), 'direct');
  const sha = commit(gh, file);
  sh(gh, 'push', '-q', 'origin', 'main');
  sh(repo, 'fetch', '-q', 'origin');
  return sha;
}

describe('BatchService ownership warnings (sprint 5.12, P2)', GIT_TESTS, () => {
  it('tells a session once that a file it edits is in another branch’s touches, and not when its own lists it', async () => {
    const f = setUpSprints();
    await f.service.check();
    const wt1 = join(paths.dir, 'wt-1');
    await f.service.edited('s-1', join(wt1, 'src/b.ts'));
    expect(told(f, 's-1')).toEqual([
      "`src/b.ts` is in 1.2's `touches` (branch `sprint-1.2-b`, session `app-1.2`): message it if your change " +
        "affects its work. Your own sprint's `touches` doesn't list it, so no one planned this overlap.",
    ]);
    expect(told(f, 's-2')).toEqual([]);
    // Once per session, file and branch.
    await f.service.edited('s-1', join(wt1, 'src/b.ts'));
    expect(told(f, 's-1')).toHaveLength(1);
    // A planned overlap: 1.1 lists src/shared/x.ts, inside 1.2's src/shared/. Its own file, and one nobody lists.
    await f.service.edited('s-1', join(wt1, 'src/shared/x.ts'));
    await f.service.edited('s-1', join(wt1, 'src/a.ts'));
    await f.service.edited('s-1', join(wt1, 'src/c.ts'));
    // Outside its folder: another worktree's copy of the file.
    await f.service.edited('s-1', join(paths.dir, 'wt-2', 'src/b.ts'));
    expect(told(f, 's-1')).toHaveLength(1);
    // The other way round, through the folder as the disk resolves it; and a session on main.
    await f.service.edited('s-2', join(await realpath(join(paths.dir, 'wt-2')), 'src/shared/y.ts'));
    expect(told(f, 's-2')).toEqual([]);
    await f.service.edited('s-2', join(paths.dir, 'wt-2', 'src/a.ts'));
    expect(told(f, 's-2')).toEqual([expect.stringContaining("`src/a.ts` is in 1.1's `touches`")]);
    await f.service.edited('s-main', join(paths.repo, 'src/shared/z.ts'));
    expect(told(f, 's-main')).toEqual([expect.stringContaining("`src/shared/z.ts` is in 1.2's")]);
  });

  it('finds the owner of a sprint with a deeper id (5.15): `sprint-1.2.1-c` is 1.2.1, not 1.2', async () => {
    const f = setUpSprints();
    sh(
      paths.repo,
      'worktree',
      'add',
      '-q',
      '-b',
      'sprint-1.2.1-c',
      join(paths.dir, 'wt-3'),
      'main',
    );
    f.members.push({
      sessionId: 's-3',
      repoPath: paths.repo,
      branch: 'sprint-1.2.1-c',
      folder: join(paths.dir, 'wt-3'),
      name: 'app-1.2.1',
      running: true,
    });
    const plan = f.plan as unknown as {
      sprints: { row: Record<string, unknown>; branches: string[] }[];
    };
    plan.sprints.push({
      row: {
        id: '1.2.1',
        slug: 'c',
        phase: '1',
        status: { mark: 'in-progress', note: '' },
        notes: '',
        branch: 'sprint-1.2.1-c',
        line: 1,
        touches: ['src/deep.ts'],
      },
      branches: [],
    });
    await f.service.check();
    await f.service.edited('s-1', join(paths.dir, 'wt-1', 'src/deep.ts'));
    expect(told(f, 's-1')).toEqual([
      expect.stringContaining(
        "`src/deep.ts` is in 1.2.1's `touches` (branch `sprint-1.2.1-c`, session `app-1.2.1`)",
      ),
    ]);
    // The deeper sprint's own touches are its own, not 1.2's: 1.2's file warns it, its own doesn't.
    await f.service.edited('s-3', join(paths.dir, 'wt-3', 'src/deep.ts'));
    expect(told(f, 's-3')).toEqual([]);
    await f.service.edited('s-3', join(paths.dir, 'wt-3', 'src/b.ts'));
    expect(told(f, 's-3')).toEqual([expect.stringContaining("`src/b.ts` is in 1.2's `touches`")]);
  });

  it('copies a warning to the coordinator, and warns nothing in a repo whose plan isn’t read', async () => {
    const f = setUpSprints();
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    await f.service.edited('s-1', join(paths.dir, 'wt-1', 'src/b.ts'));
    expect(told(f, 's-1')).toHaveLength(1);
    expect(told(f, 's-main')).toEqual([
      expect.stringMatching(
        /^A copy of what `app-1.1`, id `s-1` on `sprint-1.1-a` was told: `src\/b.ts` is in 1.2/,
      ),
    ]);
    f.plan = undefined;
    await f.service.edited('s-2', join(paths.dir, 'wt-2', 'src/a.ts'));
    expect(told(f, 's-2')).toEqual([]);
  });
});

describe('BatchService coordinator (sprint 5.12, P3)', GIT_TESTS, () => {
  it('sends the notices to the coordinator alone, naming whom they concern, and to each session again after it ends', async () => {
    const f = setUp();
    f.members.splice(
      0,
      f.members.length,
      {
        sessionId: 's-a',
        repoPath: paths.repo,
        branch: 'task-t1-1-a',
        name: 'app-T1-1',
        running: true,
      },
      {
        sessionId: 's-b',
        repoPath: paths.repo,
        branch: 'task-t1-2-b',
        name: 'app-T1-2',
        running: true,
      },
      { sessionId: 's-main', repoPath: paths.repo, branch: 'main', name: 'app', running: true },
    );
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    commit(wtA, 'a.ts');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    commit(wtB, 'b.ts');
    await f.service.check();
    // Only a running session of the repo, and only in a repo with a batch.
    expect(await f.service.setCoordinator(paths.repo, 's-gone')).toBe(false);
    expect(await f.service.setCoordinator('/elsewhere', 's-main')).toBe(false);
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    expect(f.service.batchOf(paths.repo)?.coordinator).toBe('s-main');
    expect(f.notes).toEqual(["Canopy's notices for this repo now go to app alone."]);
    f.notices.length = 0;

    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(told(f, 's-b')).toEqual([]);
    expect(told(f, 's-main')).toEqual([
      'For T1-2 (`task-t1-2-b`) (session `app-T1-2`, id `s-b`): T1-1 (`task-t1-1-a`) merged into `main`: bring `main` in before your gate.',
    ]);

    // The coordinator ends: the log says so, and the next notice goes to the session concerned.
    f.members.splice(2, 1, {
      sessionId: 's-main',
      repoPath: paths.repo,
      branch: 'main',
      name: 'app',
    });
    await f.service.ended('s-main');
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(f.service.batchOf(paths.repo)?.coordinator).toBeUndefined();
    expect(f.notes.at(-1)).toBe(
      "app ended: Canopy's notices for this repo go to each session concerned again.",
    );
    f.notices.length = 0;
    commitOnOrigin('direct.md');
    await f.service.check();
    expect(told(f, 's-main')).toEqual([]);
    expect(told(f, 's-b')).toEqual([expect.stringContaining('`main` moved to')]);
  });

  it('moves the mark to another session, and a cleared one sends to each session again', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-a')).toBe(true);
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(f.notes.at(-1)).toBe(
      "s-main is no longer the lead: Canopy's notices for this repo go to each session concerned again.",
    );
  });
});

describe('BatchService main moved (sprint 5.12, P3a)', GIT_TESTS, () => {
  it('tells each branch once when main moves with no branch merged, and only merged when one did', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    commit(wtA, 'a.ts');
    sh(wtA, 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    const b = commit(wtB, 'b.ts');
    await f.service.report(paths.repo, 'task-t1-2-b', 'gate', 'passed', b);
    await f.service.check();
    f.notices.length = 0;

    const moved = commitOnOrigin('roadmap.md');
    await f.service.check();
    await f.service.check();
    expect(told(f, 's-a')).toEqual([
      `\`main\` moved to \`${moved.slice(0, 7)}\` with no branch of the batch merged: bring \`main\` in before your gate.`,
    ]);
    expect(told(f, 's-b')).toEqual([
      `\`main\` moved to \`${moved.slice(0, 7)}\` with no branch of the batch merged: bring \`main\` in. Only Markdown came in, so your gate on \`${b.slice(0, 7)}\` still counts once a check passes on your new head (the \`gate\` tool, kind \`check\`).`,
    ]);
    expect(told(f, 's-main')).toEqual([]);

    f.notices.length = 0;
    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(told(f, 's-b')).toEqual([
      expect.stringMatching(/^T1-1 \(`task-t1-1-a`\) merged into `main`/),
    ]);
  });
});
