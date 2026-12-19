import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import type { RepoBatch } from '../../shared/batch';
import type { RepoPlan } from '../../shared/plan';
import { gitExit, gitMaybe } from '../git';
import { commit, sh, useTempRepo } from '../test-git';
import {
  BatchService,
  doneLine,
  doneNotice,
  leadLine,
  leadMovedNotice,
  leadNotice,
  NOTICE_MAX,
  type BatchMember,
} from './service';
import type { KeptBranch } from './store';
import type { TrainCar } from './train';
import { ISSUES_OFF_NOTICE, MERGE_ISSUES_OFF } from '../issues/setting'; // T5-163, T5-165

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
  /** Sprint 5.19 (P4): each lead's change, for *Activity*: its repo, session and line (T5-103, T5-105). */
  readonly leads: [string, string, string][];
  plan: RepoPlan | undefined;
  /** The repo's keyed plans, by key (sprint 5.13). */
  keyed: Record<string, RepoPlan>;
  now: number;
  /** T5-108: every notice is refused, as by a message log that fails. */
  failNotices?: boolean;
  /** Sprint 7.4 (P7): merges one car for the lead's `merge`, as the user's CLI would. */
  mergeCar?: (car: TrainCar) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /** T5-163: the repo's *Issues*, as main reads it: on unless false. */
  issuesOn?: boolean;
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
    leads: [],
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
        if (fixture.failNotices === true) return Promise.reject(new Error('no such session'));
        fixture.notices.push({ to, text });
        return Promise.resolve();
      },
      note: (_repo, text) => fixture.notes.push(text),
      leadChanged: (repo, sessionId, text) => fixture.leads.push([repo, sessionId, text]), // 5.19
      run: gitExit, // sprint 5.18
      mergeCar: (_repo, car) =>
        fixture.mergeCar?.(car) ?? Promise.resolve({ ok: false, reason: 'no CLI' }), // 7.4, P7
      issuesOn: () => Promise.resolve(fixture.issuesOn !== false), // T5-163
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

describe('BatchService notices (P4)', () => {
  it('tells a branch it is clear once per head, not again after a hold and its release, nor after a restart', async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const head = commit(wtA, 'a1');
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'passed', head);
    await f.service.check();
    expect(told(f, 's-a')).toHaveLength(1);
    expect(told(f, 's-a')[0]).toContain(`Clear to merge: gate passed on \`${head.slice(0, 7)}\``);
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
    expect(told(f, 's-a')[1]).toContain(`gate passed on \`${next.slice(0, 7)}\``);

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
      `T1-1 merged into \`main\`: bring \`main\` in; your gate on \`${b.slice(0, 7)}\` no longer counts.`,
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
      "T1-1's session ended with its branch unmerged; yours waits on it (both edit one file). Tell the " +
        'maintainer, who may reopen it or change the order.',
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

describe('BatchService ownership warnings (sprint 5.12, P2)', () => {
  it('tells a session once that a file it edits is in another branch’s touches, and not when its own lists it', async () => {
    const f = setUpSprints();
    await f.service.check();
    const wt1 = join(paths.dir, 'wt-1');
    await f.service.edited('s-1', join(wt1, 'src/b.ts'));
    expect(told(f, 's-1')).toEqual([
      "`src/b.ts` is in 1.2's `touches` (branch `sprint-1.2-b`, session `app-1.2`), not yours: message it if " +
        'your change affects its work.',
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

  it('reads an edit through a linked folder, whichever side goes through the link (T7-52)', async () => {
    const f = setUpSprints();
    await f.service.check();
    // `linked` is a link to the folder the worktrees are in, as macOS's `/var` is to `/private/var`.
    const linked = join(paths.dir, 'linked');
    symlinkSync(paths.dir, linked);
    // The session's folder through the link, the edit by its real path: still its own file, and 1.2's.
    const s1 = f.members.find((m) => m.sessionId === 's-1');
    Object.assign(s1 ?? {}, { folder: join(linked, 'wt-1') });
    await f.service.edited('s-1', join(paths.dir, 'wt-1', 'src/b.ts'));
    expect(told(f, 's-1')).toEqual([expect.stringContaining("`src/b.ts` is in 1.2's `touches`")]);
    // A file not on disk yet, in a folder that isn't either.
    await f.service.edited('s-1', join(paths.dir, 'wt-1', 'src/shared/new/y.ts'));
    expect(told(f, 's-1')).toEqual([
      expect.stringContaining("`src/b.ts` is in 1.2's `touches`"),
      expect.stringContaining("`src/shared/new/y.ts` is in 1.2's `touches`"),
    ]);
    // The folder by its real path, the edit through the link; and another worktree's file, outside the folder.
    await f.service.edited('s-2', join(linked, 'wt-2', 'src/a.ts'));
    expect(told(f, 's-2')).toEqual([expect.stringContaining("`src/a.ts` is in 1.1's `touches`")]);
    await f.service.edited('s-2', join(linked, 'wt-1', 'src/a.ts'));
    expect(told(f, 's-2')).toHaveLength(1);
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

  it('sends the lead no copy (5.18, P7), and warns nothing in a repo whose plan isn’t read', async () => {
    const f = setUpSprints();
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    await f.service.edited('s-1', join(paths.dir, 'wt-1', 'src/b.ts'));
    expect(told(f, 's-1')).toHaveLength(1);
    expect(told(f, 's-main')).toEqual([MARKED_LEAD]); // sprint 5.24, P6: no copy of the warning
    f.plan = undefined;
    await f.service.edited('s-2', join(paths.dir, 'wt-2', 'src/a.ts'));
    expect(told(f, 's-2')).toEqual([]);
  });
});

describe('BatchService lead (sprint 5.18; 5.12 coordinator)', () => {
  it('takes a lead before any batch in a repo with an origin, and none without one (T5-28)', async () => {
    const f = setUp();
    f.members.splice(0, f.members.length, {
      sessionId: 's-main',
      repoPath: paths.repo,
      branch: 'main',
      name: 'app',
      running: true,
    });
    await f.service.check();
    expect(f.service.batchOf(paths.repo)).toBeUndefined();
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(f.notes).toEqual(["app is now this repo's lead: its batch's events go to it."]);
    expect(told(f, 's-main')).toEqual([MARKED_LEAD]); // T5-108: the user made it the lead
    // Sprint 5.19, P4: one *Activity* line for the mark; marking it again changes nothing and logs nothing.
    expect(f.leads).toEqual([[paths.repo, 's-main', "app marked this repo's lead"]]);
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    expect(f.leads).toHaveLength(1);
    // T5-103: *No lead* is a line too, naming the button; with no lead left, a second logs nothing.
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(f.leads.slice(1)).toEqual([
      [paths.repo, 's-main', "No lead: app is no longer this repo's lead"],
    ]);
    expect(told(f, 's-main')).toEqual([MARKED_LEAD, CLEARED_LEAD]); // T5-108: and the old lead hears it
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(f.leads).toHaveLength(2);
    expect(told(f, 's-main')).toHaveLength(2);

    // No `origin` to merge into: no lead, as no batch.
    sh(paths.repo, 'remote', 'remove', 'origin');
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(false);
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
  });

  it('sends a branch outside its batch its own notices, and keeps the lead after its session ends', async () => {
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
    expect(f.notes).toEqual(["app is now this repo's lead: its batch's events go to it."]);
    f.notices.length = 0;

    // Neither branch joined its batch: each is a train of one, told itself (P7), and the lead hears nothing.
    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(told(f, 's-main')).toEqual([]);
    expect(told(f, 's-b')).toEqual(['T1-1 merged into `main`: bring `main` in before your gate.']);

    // The lead's session ends but is saved: it stays the lead. Gone altogether, the repo has none.
    f.members.splice(2, 1, {
      sessionId: 's-main',
      repoPath: paths.repo,
      branch: 'main',
      name: 'app',
    });
    await f.service.ended('s-main');
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    f.members.splice(2, 1);
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(f.service.batchOf(paths.repo)?.coordinator).toBeUndefined();
    expect(f.notes.at(-1)).toBe(
      "The lead is gone: this repo's branches merge one at a time again.",
    );
  });

  it('moves the lead to another session, and a cleared one leaves the repo with none', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-a')).toBe(true);
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(f.notes.at(-1)).toBe(
      "The repo's lead was cleared: this repo's branches merge one at a time again.",
    );
  });
});

describe('BatchService main moved (sprint 5.12, P3a)', () => {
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
      `\`main\` moved to \`${moved.slice(0, 7)}\` with no branch merged: bring \`main\` in before your gate.`,
    ]);
    expect(told(f, 's-b')).toEqual([
      `\`main\` moved to \`${moved.slice(0, 7)}\` with no branch merged: bring \`main\` in. Only Markdown came in: your gate on \`${b.slice(0, 7)}\` counts once a check passes on the new head.`,
    ]);
    expect(told(f, 's-main')).toEqual([]);

    f.notices.length = 0;
    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(told(f, 's-b')).toEqual([expect.stringMatching(/^T1-1 merged into `main`/)]);
  });
});

/** Merges branches into `origin`'s main in order, each with a merge commit, from one clone, fetching after each. */
function mergeInOrder(names: readonly string[]): void {
  const { dir, repo } = paths;
  const forge = join(dir, 'forge');
  try {
    sh(forge, 'status');
  } catch {
    sh(dir, 'clone', '-q', join(dir, 'origin.git'), 'forge');
  }
  for (const name of names) {
    sh(forge, 'fetch', '-q', 'origin');
    sh(forge, 'merge', '-q', '--no-ff', `origin/${name}`, '-m', `Merge ${name}`);
    sh(forge, 'push', '-q', 'origin', 'main');
    sh(repo, 'fetch', '-q', 'origin');
  }
}

/** Writes a file on a worktree's branch, commits and pushes it; answers the new head. */
function pushFile(wt: string, branchName: string, file: string, text: string): string {
  writeFileSync(join(wt, file), text);
  sh(wt, 'add', file);
  sh(wt, 'commit', '-q', '-m', file);
  sh(wt, 'push', '-q', '-u', 'origin', branchName);
  return sh(wt, 'rev-parse', 'HEAD');
}

/** Ten numbered lines, some replaced. */
function tenLines(changes: Readonly<Record<number, string>> = {}): string {
  return (
    Array.from({ length: 10 }, (_, i) => changes[i + 1] ?? `line ${String(i + 1)}`).join('\n') +
    '\n'
  );
}

/** The fixture with `s-main` as lead and both task branches in its batch, running. */
async function setUpTrain(): Promise<Fixture> {
  const f = setUp();
  f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
  await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
  await f.service.join(paths.repo, 'task-t1-2-b', 's-main');
  f.notices.length = 0; // sprint 5.24, P6: the lead's *You are now this repo's lead*
  return f;
}

/** Every notice is one line of at most 200 characters, and names no session's id (P7). */
function expectShortNotices(f: Fixture): void {
  for (const n of f.notices) {
    expect(n.text.length).toBeLessThanOrEqual(200);
    expect(n.text).not.toMatch(/\n|\bs-(a|b|main)\b/);
  }
}

// T5-59: a lead closed with nothing left to merge gives way; a start that joins nothing says why; `train` `adopt`.
describe('BatchService stale lead (T5-59)', () => {
  /** The fixture, every session running, with a second session on main, `s-new`, to ask next. */
  function setUpLeads(): Fixture {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.members[2] = { ...f.members[2], name: 'Session 4' } as BatchMember;
    f.members.push({
      sessionId: 's-new',
      repoPath: paths.repo,
      branch: 'main',
      running: true,
      name: 'Session 5',
    });
    return f;
  }

  const close = (f: Fixture, id: string) => {
    f.members.forEach((m, i) => (f.members[i] = m.sessionId === id ? { ...m, running: false } : m));
  };

  it('gives the lead to the next asker once the closed lead has nothing left to merge', async () => {
    const f = setUpLeads();
    expect(await f.service.join(paths.repo, 'task-t1-1-a', 's-main')).toBeUndefined();
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check(paths.repo);
    mergeOnOrigin('task-t1-1-a');
    await f.service.check(paths.repo);
    expect(branch(f, 'task-t1-1-a').state).toBe('merged');
    close(f, 's-main');

    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBeUndefined();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');
    expect(branch(f, 'task-t1-2-b').batched).toBe(true);
    expect(f.notes).toContain(
      'Session 4 is closed with nothing of its batch left to merge: it is no longer the lead.',
    );
    expect(f.notes.at(-1)).toBe("Session 5 is now this repo's lead: its batch's events go to it.");
  });

  it('tells the closed lead it gave way to the next asker, queued for it (T5-114)', async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check(paths.repo);
    mergeOnOrigin('task-t1-1-a');
    await f.service.check(paths.repo);
    close(f, 's-main');
    f.notices.length = 0;

    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBeUndefined();
    expect(told(f, 's-main')).toEqual([
      "Session 5 became this repo's lead by its own start ask, as you were closed with nothing left to merge: you lead nothing now.",
    ]);
    expect(told(f, 's-new')).toEqual([NEW_LEAD]);
    // A start that joins the running lead's batch tells no one it lost the lead.
    expect(await f.service.join(paths.repo, 'task-t1-1-a', 's-new')).toBeUndefined();
    expect(told(f, 's-main')).toHaveLength(1);
    expectShortNotices(f);
  });

  it('keeps a closed lead with a branch still to merge, and a running one, and says why a start joins neither', async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBe(
      "Session 4 leads this repo's batch, and only its asks join it",
    );
    close(f, 's-main');
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBe(
      "Session 4, this repo's lead, is closed with 1 branch of its batch to merge, and only its asks join it",
    );
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(branch(f, 'task-t1-2-b').batched).toBeUndefined();
  });

  it('checks an adopt at the call, then adopts on confirm, placed after the branch it names (sprint 5.24, P1, P3)', async () => {
    const f = setUpLeads();
    addThird(f);
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.join(paths.repo, 'task-t1-3-c', 's-main');
    f.notices.length = 0;
    // Each refusal comes at the call.
    expect(await f.service.adoptCheck(paths.repo, 's-a', 'T1-2', undefined)).toMatchObject({
      kind: 'error',
      message: "Only this repo's lead adopts a branch into its batch.",
    });
    expect(await f.service.adoptCheck(paths.repo, 's-main', 'main', undefined)).toMatchObject({
      kind: 'error',
    });
    expect(await f.service.adoptCheck(paths.repo, 's-main', 'T1-2', 'T9-9')).toMatchObject({
      kind: 'error',
      message: expect.stringContaining("isn't a branch of the batch still to merge") as unknown,
    });
    expect(await f.service.adoptCheck(paths.repo, 's-main', 'T1-1', undefined)).toEqual({
      kind: 'already',
      branch: 'task-t1-1-a',
    });
    expect(await f.service.adoptCheck(paths.repo, 's-main', 'T1-2', 'T1-1')).toEqual({
      kind: 'ok',
      branch: 'task-t1-2-b',
      sessions: [{ id: 's-b' }],
      after: 'task-t1-1-a',
      place: 'after T1-1',
    });
    // The check changes nothing, and tells no one.
    expect(branch(f, 'task-t1-2-b').batched).toBeUndefined();
    expect(f.notices).toEqual([]);

    expect(
      await f.service.adopt(paths.repo, 's-main', 'T1-2', 'T1-1', 'Boundary.\nRules.'),
    ).toEqual({
      kind: 'ok',
      branch: 'task-t1-2-b',
      place: 'after T1-1: 2 of 3 in the train',
    });
    expect(branch(f, 'task-t1-2-b')).toMatchObject({
      batched: true,
      after: [{ on: 'T1-1', why: "the lead's adopt" }],
    });
    expect(f.service.trainOf(paths.repo)?.cars).toEqual([
      'task-t1-1-a',
      'task-t1-2-b',
      'task-t1-3-c',
    ]);
    // Its session gets the handover in full, newlines and all: the one notice over one line.
    expect(told(f, 's-b')).toEqual(['Boundary.\nRules.']);
    expect(await f.service.adopt(paths.repo, 's-main', 'T1-2', undefined, 'x')).toMatchObject({
      kind: 'error',
    });
  });
});

describe('BatchService train (sprint 5.18)', () => {
  it('builds the train once every branch is ready, gates it once, and sees it merged as tested', async () => {
    const f = await setUpTrain();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    expect(branch(f, 'task-t1-1-a')).toMatchObject({ state: 'ready', batched: true, place: 1 });
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'building',
      reason: '1 of 2 ready',
    });
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);

    const built = f.service.trainOf(paths.repo);
    expect(built).toMatchObject({ state: 'built', cars: ['task-t1-1-a', 'task-t1-2-b'] });
    const commit = built?.commit ?? '';
    expect(sh(paths.repo, 'rev-parse', 'refs/canopy/train/main')).toBe(commit);
    expect(told(f, 's-main')).toEqual([
      `All 2 ready; train built: \`${commit.slice(0, 7)}\` = \`main\` + T1-1, T1-2. Gate it, and report with \`gate\` on that commit.`,
    ]);

    // Only the lead reports the train's gate, on its commit.
    expect(await f.service.trainReport(paths.repo, 's-a', 'gate', 'passed', commit)).toMatchObject({
      kind: 'error',
    });
    expect(await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', a)).toMatchObject({
      kind: 'error',
    });
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'running', commit);
    expect(f.service.trainOf(paths.repo)?.state).toBe('gating');
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit.slice(0, 7));
    expect(f.service.trainOf(paths.repo)?.state).toBe('passed');
    expect(branch(f, 'task-t1-1-a')).toMatchObject({ state: 'clear', place: 1 });
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'clear', place: 2 });
    expect(told(f, 's-main').at(-1)).toBe(
      `Train passed on \`${commit.slice(0, 7)}\`: ask the user once to merge T1-1, T1-2 in that order, with \`git fetch origin\` after each.`,
    );

    mergeInOrder(['task-t1-1-a']);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'merging',
      reason: '1 of 2 merged',
    });
    // T5-57: no notice per merge; the lead hears the train once, after the last.
    const before = told(f, 's-main').length;
    expect(told(f, 's-main').at(-1)).toMatch(/^Train passed on /);
    mergeInOrder(['task-t1-2-b']);
    await f.service.check();
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.state).toBe('merged');
    expect(told(f, 's-main').slice(before)).toEqual([
      `Train merged as tested: \`origin/main\`'s tree is the train's (\`${commit.slice(0, 7)}\`).`,
    ]);
    expect(
      (await gitExit(paths.repo, ['rev-parse', '--verify', '--quiet', 'refs/canopy/train/main']))
        .code,
    ).toBe(1);
    // The workers were told nothing: no clear, no merged, no main moved (P7).
    expect(told(f, 's-a')).toEqual([]);
    expect(told(f, 's-b')).toEqual([]);
    expectShortNotices(f);
  });

  it('stops on a conflict, tells the later branch to merge the earlier in and the lead which pair, then rebuilds', async () => {
    const f = await setUpTrain();
    const wtA = join(paths.dir, 'wt-a');
    const wtB = join(paths.dir, 'wt-b');
    // f.txt on main first, so both branches change neighbouring lines of it.
    writeFileSync(join(paths.repo, 'f.txt'), tenLines());
    sh(paths.repo, 'add', 'f.txt');
    sh(paths.repo, 'commit', '-q', '-m', 'f');
    sh(paths.repo, 'push', '-q', 'origin', 'main');
    sh(wtA, 'merge', '-q', '--ff-only', 'origin/main');
    sh(wtB, 'merge', '-q', '--ff-only', 'origin/main');
    const a = pushFile(wtA, 'task-t1-1-a', 'f.txt', tenLines({ 4: 'a' }));
    const b = pushFile(wtB, 'task-t1-2-b', 'f.txt', tenLines({ 5: 'b' }));
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);

    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'conflict',
      conflict: { branch: 'task-t1-2-b', with: 'task-t1-1-a', files: ['f.txt'] },
    });
    expect(told(f, 's-b')).toEqual([
      'Train: you conflict with T1-1 in `f.txt`. Merge `origin/task-t1-1-a` in, keep both sides, push, then report ready (`gate`, kind `check`).',
    ]);
    expect(told(f, 's-main')).toEqual([
      'Train stopped: T1-2 conflicts with T1-1 in `f.txt`; its session is told to merge it in.',
    ]);
    expect(told(f, 's-a')).toEqual([]);
    await f.service.check();
    expect(f.notices).toHaveLength(2); // told once

    // T1-2 merges T1-1's branch in, keeping both, pushes, and reports ready: the train builds.
    sh(wtB, 'fetch', '-q', 'origin');
    expect(() => sh(wtB, 'merge', '-q', '--no-ff', 'origin/task-t1-1-a')).toThrow();
    writeFileSync(join(wtB, 'f.txt'), tenLines({ 4: 'a', 5: 'b' }));
    sh(wtB, 'add', 'f.txt');
    sh(wtB, 'commit', '-q', '-m', 'merge T1-1, keep both');
    sh(wtB, 'push', '-q', 'origin', 'task-t1-2-b');
    expect(f.service.trainOf(paths.repo)?.state).toBe('conflict');
    await f.service.report(
      paths.repo,
      'task-t1-2-b',
      'check',
      'passed',
      sh(wtB, 'rev-parse', 'HEAD'),
    );
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b'],
    });
    expectShortNotices(f);
  });

  it('voids a train when code lands on main, and keeps its gate through a Markdown move once a check passes', async () => {
    const f = await setUpTrain();
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    const first = f.service.trainOf(paths.repo)?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', first);
    f.notices.length = 0;

    const md = commitOnOrigin('roadmap.md');
    await f.service.check();
    const second = f.service.trainOf(paths.repo);
    expect(second?.commit).not.toBe(first);
    expect(second?.state).toBe('built');
    expect(told(f, 's-main')[0]).toBe(
      `\`main\` moved to \`${md.slice(0, 7)}\`, Markdown only: the train is rebuilt, and its gate counts once a check passes on the new commit.`,
    );
    await f.service.trainReport(paths.repo, 's-main', 'check', 'passed', second?.commit ?? '');
    expect(f.service.trainOf(paths.repo)?.state).toBe('passed');

    f.notices.length = 0;
    const code = commit(join(paths.dir, 'direct'), 'code.ts');
    sh(join(paths.dir, 'direct'), 'push', '-q', 'origin', 'main');
    sh(paths.repo, 'fetch', '-q', 'origin');
    await f.service.check();
    expect(told(f, 's-main')[0]).toBe(
      `\`main\` moved to \`${code.slice(0, 7)}\` with code: the train is void; it's rebuilt and gated again.`,
    );
    expect(f.service.trainOf(paths.repo)?.state).toBe('built');
    expect(told(f, 's-a')).toEqual([]);
    expectShortNotices(f);
  });

  it('builds a subset for a bisect, and drops a branch with the ones waiting on it, telling each', async () => {
    const f = await setUpTrain();
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'T1-1', 'uses its code');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    expect(await f.service.trainBuild(paths.repo, 's-a', ['T1-1'])).toMatchObject({
      kind: 'error',
    });

    const half = await f.service.trainBuild(paths.repo, 's-main', ['T1-1']);
    expect(half).toMatchObject({
      kind: 'ok',
      train: { state: 'built', cars: ['task-t1-1-a'], subset: true },
    });

    expect(await f.service.trainDrop(paths.repo, 's-main', 'T1-1', 'its e2e test failed')).toEqual({
      kind: 'ok',
      dropped: ['task-t1-1-a', 'task-t1-2-b'],
    });
    expect(told(f, 's-a')).toEqual([
      'Dropped from the train: its e2e test failed. Fix it on your branch, push, then report ready (`gate`, kind `check`).',
    ]);
    expect(told(f, 's-b')).toEqual([
      'Dropped from the train: you wait on T1-1, which was dropped. You rejoin when it does.',
    ]);
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'working' });

    // A new head on T1-1 brings it back, and T1-2 with it.
    const a2 = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a2.ts', 'fixed\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a2);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b'],
    });
    expectShortNotices(f);
  });

  // T5-118: in the batch of 2026-12-15, a commit of the dropped 7.2's, with no report, brought it back a minute after
  // the next train's gate passed, and voided that train.
  it('keeps a dropped branch out through a commit of its own, until it reports ready on a new head (T5-118)', async () => {
    const f = await setUpTrain();
    const wtB = join(paths.dir, 'wt-b');
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(wtB, 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.trainDrop(paths.repo, 's-main', 'T1-2', 'its Linux tests failed');
    const train = f.service.trainOf(paths.repo);
    expect(train).toMatchObject({ state: 'built', cars: ['task-t1-1-a'] });
    const commit = train?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit);
    expect(f.service.trainOf(paths.repo)?.state).toBe('passed');
    f.notices.length = 0;

    // Ready again on the head it was dropped on: still out.
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    // Its session commits a fix and pushes it, with no report: still out, and the passed train stands.
    pushFile(wtB, 'task-t1-2-b', 'fix.ts', 'fix\n');
    await f.service.check();
    await f.service.check();
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'passed',
      commit,
      cars: ['task-t1-1-a'],
    });
    expect(branch(f, 'task-t1-2-b')).toMatchObject({
      state: 'working',
      reason: 'dropped from the train: its Linux tests failed',
    });
    expect(told(f, 's-main')).toEqual([]);

    // Ready on the new head: it rejoins, and the train is rebuilt with it.
    const fixed = sh(wtB, 'rev-parse', 'HEAD');
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', fixed);
    expect(told(f, 's-main')[0]).toBe(
      `Train \`${commit.slice(0, 7)}\` is void: T1-2 joined the batch. It's rebuilt once every branch is ready.`,
    );
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b'],
    });
    expectShortNotices(f);
  });

  it('builds a dropped branch in when the lead names it, with the ones that waited on it (T5-118)', async () => {
    const f = await setUpTrain();
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'T1-1', 'uses its code');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.trainDrop(paths.repo, 's-main', 'T1-1', 'a flake, as it turned out');
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'working' });

    // Named alone, it's a subset: T1-2, back with it, is left out.
    expect(await f.service.trainBuild(paths.repo, 's-main', ['T1-1'])).toMatchObject({
      kind: 'ok',
      train: { state: 'built', cars: ['task-t1-1-a'], subset: true },
    });
    const both = await f.service.trainBuild(paths.repo, 's-main', ['T1-1', 'T1-2']);
    expect(both).toMatchObject({
      kind: 'ok',
      train: { state: 'built', cars: ['task-t1-1-a', 'task-t1-2-b'] },
    });
    expect(both.kind === 'ok' ? both.train?.subset : undefined).toBeUndefined();
    await f.service.check();
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b'],
    });
  });

  it('T5-33: a branch cut from an unpushed main, with no commit of its own, is never merged and sends no merged', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    // A commit on the local main that origin hasn't got, and a branch cut from it.
    commit(paths.repo, 'plan.md');
    sh(paths.repo, 'worktree', 'add', '-q', '-b', 'task-t1-3-c', join(paths.dir, 'wt-c'), 'main');
    f.members.push({
      sessionId: 's-c',
      repoPath: paths.repo,
      branch: 'task-t1-3-c',
      running: true,
    });
    await f.service.check();
    expect(branch(f, 'task-t1-3-c').state).toBe('working');
    // A PR carries the local main's commit into origin.
    sh(paths.repo, 'push', '-q', 'origin', 'main');
    sh(paths.repo, 'fetch', '-q', 'origin');
    await f.service.check();
    expect(branch(f, 'task-t1-3-c').state).not.toBe('merged');
    expect(f.notices.filter((n) => n.text.includes('merged into'))).toEqual([]);
  });
});

describe("BatchService lead's plan branch (sprint 5.22)", () => {
  /** The train fixture, with the lead on `main` and a `plan-*` branch cut in a worktree of its own: no session on it. */
  async function setUpPlan(name = 'plan-2026-12-13'): Promise<Fixture> {
    const f = await setUpTrain();
    sh(paths.repo, 'worktree', 'add', '-q', '-b', name, join(paths.dir, `wt-${name}`), 'main');
    return f;
  }

  it('takes a named plan branch from the lead alone, in last place, and merges it as tested (P1-P3)', async () => {
    const f = await setUpPlan();
    const wtPlan = join(paths.dir, 'wt-plan-2026-12-13');
    expect(await f.service.trainOwn(paths.repo, 's-a', 'plan-2026-12-13')).toMatchObject({
      kind: 'error',
      message: "Only this repo's lead names its plan branch.",
    });
    expect(await f.service.trainOwn(paths.repo, 's-main', 'task-t1-1-a')).toMatchObject({
      kind: 'error',
    });
    sh(paths.repo, 'branch', 'plan-2026-12-01', 'main'); // a branch no worktree has
    expect(await f.service.trainOwn(paths.repo, 's-main', 'plan-2026-12-01')).toMatchObject({
      kind: 'error',
      message: expect.stringContaining("isn't checked out") as unknown,
    });
    await f.service.check();
    expect(f.service.batchOf(paths.repo)?.branches.map((b) => b.branch)).toEqual([
      'task-t1-1-a',
      'task-t1-2-b',
    ]);

    expect(await f.service.trainOwn(paths.repo, 's-main', 'plan-2026-12-13')).toEqual({
      kind: 'ok',
      branch: 'plan-2026-12-13',
    });
    expect(f.notes.at(-1)).toBe(
      "`plan-2026-12-13` is the lead's plan branch: it rides last in the train.",
    );
    expect(branch(f, 'plan-2026-12-13')).toMatchObject({ batched: true, sessionIds: [] });
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'building',
      plan: 'plan-2026-12-13',
      cars: ['task-t1-1-a', 'task-t1-2-b', 'plan-2026-12-13'],
    });

    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    const p = pushFile(wtPlan, 'plan-2026-12-13', 'roadmap.md', 'rows\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'building',
      reason: '2 of 3 ready',
    });
    await f.service.report(paths.repo, 'plan-2026-12-13', 'check', 'passed', p);
    const built = f.service.trainOf(paths.repo);
    expect(built).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b', 'plan-2026-12-13'],
    });
    const commit = built?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit);
    mergeInOrder(['task-t1-1-a', 'task-t1-2-b', 'plan-2026-12-13']);
    await f.service.check();
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.state).toBe('merged');
    expect(told(f, 's-main').slice(-2)).toEqual([
      `Train passed on \`${commit.slice(0, 7)}\`: ask the user once to merge T1-1, T1-2, \`plan-2026-12-13\` in that order, with \`git fetch origin\` after each.`,
      `Train merged as tested: \`origin/main\`'s tree is the train's (\`${commit.slice(0, 7)}\`).`,
    ]);
    expectShortNotices(f);
  });

  it('replaces a named plan branch with a second, and forgets one that was deleted (P1)', async () => {
    const f = await setUpPlan();
    sh(
      paths.repo,
      'worktree',
      'add',
      '-q',
      '-b',
      'plan-2026-12-14',
      join(paths.dir, 'wt-14'),
      'main',
    );
    await f.service.trainOwn(paths.repo, 's-main', 'plan-2026-12-13');
    expect(await f.service.trainOwn(paths.repo, 's-main', 'plan-2026-12-14')).toEqual({
      kind: 'ok',
      branch: 'plan-2026-12-14',
      replaced: 'plan-2026-12-13',
    });
    expect(f.notes.at(-1)).toBe(
      "`plan-2026-12-14` is the lead's plan branch now, in place of `plan-2026-12-13`.",
    );
    await f.service.check();
    const names = f.service.batchOf(paths.repo)?.branches.map((b) => b.branch);
    expect(names).toContain('plan-2026-12-14');
    expect(names).not.toContain('plan-2026-12-13');

    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-14'));
    sh(paths.repo, 'branch', '-D', 'plan-2026-12-14');
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.plan).toBeUndefined();
    expect(f.service.batchOf(paths.repo)?.branches.map((b) => b.branch)).toEqual([
      'task-t1-1-a',
      'task-t1-2-b',
    ]);
  });

  it("still takes the lead's own plan branch when its session is on it, unnamed (P4, 5.18's case)", async () => {
    const f = await setUpPlan();
    const lead = f.members.findIndex((m) => m.sessionId === 's-main');
    f.members[lead] = { ...f.members[lead], branch: 'plan-2026-12-13' } as (typeof f.members)[0];
    await f.service.check();
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      cars: ['task-t1-1-a', 'task-t1-2-b', 'plan-2026-12-13'],
    });
    expect(f.service.trainOf(paths.repo)?.plan).toBeUndefined();
    expect(branch(f, 'plan-2026-12-13')).toMatchObject({ batched: true, sessionIds: ['s-main'] });
  });
});

describe('BatchService withdrawn gates (sprint 5.22, P7)', () => {
  it("withdraws a branch's running gate on its commit, and drops one its head moved past", async () => {
    const f = setUp();
    const wtA = join(paths.dir, 'wt-a');
    const a = commit(wtA, 'a.ts');
    expect(await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'withdrawn', a)).toMatchObject(
      {
        kind: 'error',
      },
    );
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'running', a);
    expect(branch(f, 'task-t1-1-a').state).toBe('gating');
    expect(
      await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'withdrawn', a),
    ).toMatchObject({
      kind: 'error',
    });
    expect(await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'withdrawn', a)).toEqual({
      kind: 'ok',
      sha: a,
    });
    expect(branch(f, 'task-t1-1-a').state).toBe('working');
    expect(branch(f, 'task-t1-1-a').gate).toBeUndefined();

    // A running report its head moved past is dropped by itself, and can be withdrawn no more.
    await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'running', a);
    commit(wtA, 'a2.ts');
    await f.service.check();
    expect(branch(f, 'task-t1-1-a').state).toBe('working');
    expect(branch(f, 'task-t1-1-a').gate).toBeUndefined();
    expect(await f.service.report(paths.repo, 'task-t1-1-a', 'gate', 'withdrawn', a)).toMatchObject(
      {
        kind: 'error',
      },
    );
  });

  it("withdraws the lead's running gate on the train's commit", async () => {
    const f = await setUpTrain();
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    const commitSha = f.service.trainOf(paths.repo)?.commit ?? '';
    expect(
      await f.service.trainReport(paths.repo, 's-main', 'gate', 'withdrawn', commitSha),
    ).toMatchObject({ kind: 'error' });
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'running', commitSha);
    expect(f.service.trainOf(paths.repo)?.state).toBe('gating');
    expect(
      await f.service.trainReport(paths.repo, 's-main', 'gate', 'withdrawn', commitSha),
    ).toEqual({ kind: 'ok', sha: commitSha });
    expect(f.service.trainOf(paths.repo)).toMatchObject({ state: 'built' });
    expect(f.service.trainOf(paths.repo)?.gate).toBeUndefined();
  });
});

// T5-80 (sprint 5.24, P13): a car that merged `origin/<default>` in after the gate, so GitHub would merge it.
/** A third task branch, T1-3, in its own worktree with a running session `s-c`. */
function addThird(f: Fixture): void {
  sh(paths.repo, 'worktree', 'add', '-q', '-b', 'task-t1-3-c', join(paths.dir, 'wt-c'), 'main');
  f.members.push({ sessionId: 's-c', repoPath: paths.repo, branch: 'task-t1-3-c', running: true });
}

/** The train fixture with a third task branch, T1-3, in the lead's batch. */
async function setUpThree(): Promise<Fixture> {
  const f = await setUpTrain();
  addThird(f);
  await f.service.join(paths.repo, 'task-t1-3-c', 's-main');
  return f;
}

describe('BatchService train, a car that merged main in (sprint 5.24, P13)', () => {
  /** Gates a three-car train and merges its first car; answers the train's commit. */
  async function gatedAndFirstMerged(f: Fixture): Promise<string> {
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    const c = pushFile(join(paths.dir, 'wt-c'), 'task-t1-3-c', 'c.ts', 'c\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.report(paths.repo, 'task-t1-3-c', 'check', 'passed', c);
    const train = f.service.trainOf(paths.repo);
    expect(train).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b', 'task-t1-3-c'],
    });
    const commit = train?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit);
    f.notices.length = 0;
    mergeInOrder(['task-t1-1-a']);
    await f.service.check();
    return commit;
  }

  /** T1-2's worker merges `origin/main` in and pushes, as the hardening batch's T5-63 did. */
  function mergeMainIntoB(): void {
    const wtB = join(paths.dir, 'wt-b');
    sh(wtB, 'fetch', '-q', 'origin');
    sh(wtB, 'merge', '-q', '--no-ff', 'origin/main', '-m', 'Merge origin/main');
    sh(wtB, 'push', '-q', 'origin', 'task-t1-2-b');
    sh(paths.repo, 'fetch', '-q', 'origin');
  }

  it("merges with no *main moved* notice when the car's new head has the train's tree for it", async () => {
    const f = await setUpThree();
    const commit = await gatedAndFirstMerged(f);
    mergeMainIntoB();
    await f.service.check();
    mergeInOrder(['task-t1-2-b']);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'merging',
      reason: '2 of 3 merged',
    });
    mergeInOrder(['task-t1-3-c']);
    await f.service.check();
    await f.service.check();
    expect(told(f, 's-main')).toEqual([
      `Train merged as tested: \`origin/main\`'s tree is the train's (\`${commit.slice(0, 7)}\`).`,
    ]);
    expectShortNotices(f);
  });

  it("still names a car's merge as foreign when its new head brought something the train hadn't", async () => {
    const f = await setUpThree();
    await gatedAndFirstMerged(f);
    pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'late.ts', 'late\n');
    mergeMainIntoB();
    await f.service.check();
    mergeInOrder(['task-t1-2-b']);
    await f.service.check();
    const base = sh(paths.repo, 'rev-parse', 'origin/main');
    expect(told(f, 's-main')).toEqual([
      `\`main\` moved to \`${base.slice(0, 7)}\` mid-merge, not by the train: the tree check will name what it brought.`,
    ]);
  });
});

const NEW_LEAD =
  "You are now this repo's lead: its batch's events come to you, and `train` reads its train.";
/** T5-108: the card's menu says the user made the session the lead; *No lead* tells the old lead. */
const MARKED_LEAD =
  "You are now this repo's lead, as the user picked in Canopy's window: its batch's events come to you, and `train` reads its train.";
const CLEARED_LEAD =
  "The user picked No lead in Canopy's window: you are no longer this repo's lead, and lead nothing now.";

describe("a lead's notices name the user (T5-108)", () => {
  it('words each change: the menu names the user, a start ask keeps its line, *No lead* says it leads nothing', () => {
    expect(leadNotice('marked')).toBe(MARKED_LEAD);
    expect(leadNotice('start')).toBe(NEW_LEAD);
    expect(leadNotice('cleared')).toBe(CLEARED_LEAD);
    for (const how of ['marked', 'start', 'cleared'] as const)
      expect(leadNotice(how).length).toBeLessThanOrEqual(200);
  });

  it('tells a closed lead of *No lead*, queued for it', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    f.members.forEach(
      (m, i) => (f.members[i] = m.sessionId === 's-main' ? { ...m, running: false } : m),
    );
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(told(f, 's-main')).toEqual([MARKED_LEAD, CLEARED_LEAD]);
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
  });

  it('tells the old lead when the menu moves the mark to another session, queued when it is closed (T5-109)', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.members.push({
      sessionId: 's-new',
      repoPath: paths.repo,
      branch: 'main',
      running: true,
      name: 'Session 5',
    });
    await f.service.check();
    expect(leadMovedNotice('Session 5')).toBe(
      "The user made Session 5 this repo's lead: you lead nothing now.",
    );
    expect(leadMovedNotice(undefined)).toBe(
      "The user made another session this repo's lead: you lead nothing now.",
    );
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    f.members.forEach(
      (m, i) => (f.members[i] = m.sessionId === 's-main' ? { ...m, running: false } : m),
    );
    expect(await f.service.setCoordinator(paths.repo, 's-new')).toBe(true);
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');
    expect(told(f, 's-main')).toEqual([
      MARKED_LEAD,
      "The user made Session 5 this repo's lead: you lead nothing now.",
    ]);
    expect(told(f, 's-new')).toEqual([MARKED_LEAD]);
    // Marked again on the same session: no one is told anything more.
    expect(await f.service.setCoordinator(paths.repo, 's-new')).toBe(true);
    expect(told(f, 's-main')).toHaveLength(2);
    expectShortNotices(f);
  });

  it('marks and clears the lead when its notices fail, and throws nothing', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    await f.service.check();
    f.failNotices = true;
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
      expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
      expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
      expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
      expect(logged).toHaveBeenCalledTimes(2);
    } finally {
      logged.mockRestore();
    }
  });
});

describe('BatchService who leads (sprint 5.24, P5, P6)', () => {
  /** Every session running, `s-main` named Session 4, and `s-new` on main, Session 5. */
  function setUpNamed(): Fixture {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.members[2] = { ...f.members[2], name: 'Session 4' } as BatchMember;
    f.members.push({
      sessionId: 's-new',
      repoPath: paths.repo,
      branch: 'main',
      running: true,
      name: 'Session 5',
    });
    return f;
  }

  it('names the lead, and tells a session once that it leads, by a join and by the window', async () => {
    const f = setUpNamed();
    expect(f.service.leadOf(paths.repo)).toBeUndefined();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.join(paths.repo, 'task-t1-2-b', 's-main');
    expect(f.service.leadOf(paths.repo)).toEqual({ id: 's-main', name: 'Session 4' });
    expect(told(f, 's-main')).toEqual([NEW_LEAD]);

    // *Make this the repo's lead*, twice: told once.
    expect(await f.service.setCoordinator(paths.repo, 's-new')).toBe(true);
    expect(await f.service.setCoordinator(paths.repo, 's-new')).toBe(true);
    expect(told(f, 's-new')).toEqual([MARKED_LEAD]);
    expect(f.service.leadOf(paths.repo)).toEqual({ id: 's-new', name: 'Session 5' });
    // T5-105: *Activity* says "marked" only for the card's menu; the join's lead came by its own start ask.
    expect(f.leads).toEqual([
      [paths.repo, 's-main', "Session 4 became this repo's lead by its own start ask"],
      [paths.repo, 's-new', "Session 5 marked this repo's lead"],
    ]);
    expectShortNotices(f);
  });

  it("tells the session that takes over from a closed lead with nothing left to merge (T5-59's way in)", async () => {
    const f = setUpNamed();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check(paths.repo);
    mergeOnOrigin('task-t1-1-a');
    await f.service.check(paths.repo);
    f.members.forEach(
      (m, i) => (f.members[i] = m.sessionId === 's-main' ? { ...m, running: false } : m),
    );
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBeUndefined();
    expect(told(f, 's-new')).toEqual([NEW_LEAD]);
  });
});

describe("a lead's change in *Activity* (T5-103, T5-105)", () => {
  it('says marked for the menu, the start ask for a join, and names *No lead*', () => {
    expect(leadLine('marked', 'Session 1')).toBe("Session 1 marked this repo's lead");
    expect(leadLine('start', 'Session 1')).toBe(
      "Session 1 became this repo's lead by its own start ask",
    );
    expect(leadLine('cleared', 'Session 1')).toBe(
      "No lead: Session 1 is no longer this repo's lead",
    );
    expect(leadLine('marked', undefined)).toBe("A session marked this repo's lead");
  });
});

describe("BatchService the lead's own end ask (sprint 5.24, P7)", () => {
  it('sends the waiters no *ended* notice and answers them to the lead, while a stop still tells them', async () => {
    const f = await setUpTrain();
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    commit(join(paths.dir, 'wt-b'), 'b.ts');
    await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'T1-1', 'uses its code');
    f.notices.length = 0;

    expect(f.service.leadEnds('s-b', 's-a')).toBeUndefined(); // not the lead
    expect(f.service.leadEnds('s-main', 's-a')).toEqual(['T1-2']);
    const stop = (running: boolean) => {
      f.members.forEach((m, i) => (f.members[i] = m.sessionId === 's-a' ? { ...m, running } : m));
    };
    stop(false);
    await f.service.ended('s-a');
    expect(f.notices).toEqual([]);

    // Reopened, then stopped by the user: the notice goes as before.
    stop(true);
    stop(false);
    await f.service.ended('s-a');
    expect(told(f, 's-b')).toEqual([
      "T1-1's session ended with its branch unmerged; yours waits on it (uses its code). Tell the maintainer, who " +
        'may reopen it or change the order.',
    ]);
  });
});

describe('BatchService bring main in (sprint 5.24, P8)', () => {
  it('tells only a branch with commits of its own when main moves or a branch merges', async () => {
    const f = setUp();
    addThird(f);
    commit(join(paths.dir, 'wt-a'), 'a.ts');
    sh(join(paths.dir, 'wt-a'), 'push', '-q', '-u', 'origin', 'task-t1-1-a');
    commit(join(paths.dir, 'wt-c'), 'c.ts');
    // T1-2 has no commit of its own, as T4-19's branch had none.
    await f.service.check();
    f.notices.length = 0;

    const moved = commitOnOrigin('roadmap.md');
    await f.service.check();
    expect(told(f, 's-c')).toEqual([
      `\`main\` moved to \`${moved.slice(0, 7)}\` with no branch merged: bring \`main\` in before your gate.`,
    ]);
    mergeInOrder(['task-t1-1-a']);
    await f.service.check();
    expect(told(f, 's-c')).toHaveLength(2);
    expect(told(f, 's-b')).toEqual([]);
  });

  it('sends a branch outside the train nothing per merge, and one notice once the train of three merged', async () => {
    const f = await setUpThree();
    sh(paths.repo, 'worktree', 'add', '-q', '-b', 'task-t1-4-d', join(paths.dir, 'wt-d'), 'main');
    f.members.push({
      sessionId: 's-d',
      repoPath: paths.repo,
      branch: 'task-t1-4-d',
      running: true,
    });
    commit(join(paths.dir, 'wt-d'), 'd.ts');
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    const c = pushFile(join(paths.dir, 'wt-c'), 'task-t1-3-c', 'c.ts', 'c\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.report(paths.repo, 'task-t1-3-c', 'check', 'passed', c);
    const commitSha = f.service.trainOf(paths.repo)?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commitSha);
    f.notices.length = 0;

    for (const name of ['task-t1-1-a', 'task-t1-2-b']) {
      mergeInOrder([name]);
      await f.service.check();
    }
    expect(told(f, 's-d')).toEqual([]);
    mergeInOrder(['task-t1-3-c']);
    await f.service.check();
    await f.service.check();
    expect(told(f, 's-d')).toEqual([
      'The train of 3 merged into `main`: bring `main` in before your gate.',
    ]);
    expectShortNotices(f);
  });
});

describe('BatchService a deleted branch leaves the batch (sprint 5.24, P9)', () => {
  it('drops a gone branch with only a saved session, tells the lead once, and lets a closed lead give way', async () => {
    const f = await setUpTrain();
    f.members.push({
      sessionId: 's-new',
      repoPath: paths.repo,
      branch: 'main',
      running: true,
      name: 'Session 5',
    });
    addThird(f); // T1-3: outside the batch, waiting on T1-2
    await f.service.mergeAfter(paths.repo, 'task-t1-3-c', 'T1-2', 'shares a file');
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check();
    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    f.notices.length = 0;

    // T1-2's worktree and branch are removed at a cleanup; its session is saved, not running.
    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-b'));
    sh(paths.repo, 'branch', '-D', 'task-t1-2-b');
    f.members.forEach(
      (m, i) => (f.members[i] = m.sessionId === 's-b' ? { ...m, running: false } : m),
    );
    await f.service.check();
    await f.service.check();
    expect(f.service.batchOf(paths.repo)?.branches.map((b) => b.branch)).toEqual([
      'task-t1-1-a',
      'task-t1-3-c',
    ]);
    expect(f.service.trainOf(paths.repo)?.cars).toEqual([]);
    expect(told(f, 's-main')).toEqual([
      "T1-2's branch is gone with no session: it left the batch.",
    ]);
    expect(branch(f, 'task-t1-3-c').after).toEqual([]);

    // Nothing of the batch is left to merge: the closed lead gives way to the next asker.
    f.members.forEach(
      (m, i) => (f.members[i] = m.sessionId === 's-main' ? { ...m, running: false } : m),
    );
    expect(await f.service.join(paths.repo, 'task-t1-3-c', 's-new')).toBeUndefined();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');

    // A branch whose ref is gone while its session runs stays, as today.
    sh(paths.repo, 'update-ref', '-d', 'refs/heads/task-t1-3-c');
    await f.service.check();
    expect(branch(f, 'task-t1-3-c')).toMatchObject({
      state: 'working',
      reason: 'its branch is gone',
    });
    expectShortNotices(f);
  });
});

describe('BatchService join only for the repo’s own sessions (sprint 7.3, P4)', () => {
  function setUpOthers(): Fixture {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.members.push(
      {
        sessionId: 's-canopy',
        repoPath: '/data/canopy-session',
        running: true,
        name: 'Canopy',
        canopy: true,
      },
      { sessionId: 's-other', repoPath: '/w/other', branch: 'main', running: true, name: 'o-1' },
    );
    return f;
  }

  it("makes no lead and batches nothing for Canopy's own session, saying why", async () => {
    const f = setUpOthers();
    expect(await f.service.join(paths.repo, 'task-t1-1-a', 's-canopy')).toBe(
      "Canopy's own session asked for it, and it starts a repo's lead but never is one",
    );
    expect(f.service.leadOf(paths.repo)).toBeUndefined();
    expect(told(f, 's-canopy')).toEqual([]);
    await f.service.check(paths.repo);
    expect(branch(f, 'task-t1-1-a').batched).toBeUndefined();
  });

  it("makes no lead of another repo's session, and leaves the repo's own lead in place", async () => {
    const f = setUpOthers();
    expect(await f.service.join(paths.repo, 'task-t1-1-a', 's-other')).toBe(
      'a session of another repo asked for it, and only a session of this repo leads its batch',
    );
    expect(f.service.leadOf(paths.repo)).toBeUndefined();
    expect(await f.service.join(paths.repo, 'task-t1-1-a', 's-main')).toBeUndefined();
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-other')).toBe(
      'a session of another repo asked for it, and only a session of this repo leads its batch',
    );
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(branch(f, 'task-t1-2-b').batched).toBeUndefined();
  });
});

describe('BatchService modes (sprint 7.6)', () => {
  /** Every session running, `s-main` named Session 4, and `s-new` on main, Session 5. */
  function setUpModes(): Fixture {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.members[2] = { ...f.members[2], name: 'Session 4' } as BatchMember;
    f.members.push({
      sessionId: 's-new',
      repoPath: paths.repo,
      branch: 'main',
      running: true,
      name: 'Session 5',
    });
    return f;
  }
  const remove = { kind: 'remove', branches: ['task-t1-1-a', 'task-t1-2-b'] } as const;

  it('offers the tick to a start that makes a batch, not to one that widens a running batch (P3)', async () => {
    const f = setUpModes();
    expect(f.service.startsBatch(paths.repo, 's-main')).toBe(true);
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(f.service.startsBatch(paths.repo, 's-main')).toBe(false); // the lead, widening it
    expect(f.service.startsBatch(paths.repo, 's-new')).toBe(false); // another session, joining nothing
  });

  it('is semi-auto only from the lead with a batch, kept in batch.json, and read by the window (P3, P6)', async () => {
    const f = setUpModes();
    expect(await f.service.setMode(paths.repo, 's-main', 'semi-auto')).toBe(false); // no batch yet
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(await f.service.setMode(paths.repo, 's-new', 'semi-auto')).toBe(false); // not the lead
    expect(f.service.modeOf(paths.repo)).toBe('manual');
    expect(await f.service.setMode(paths.repo, 's-main', 'semi-auto')).toBe(true);
    expect(f.service.modeOf(paths.repo)).toBe('semi-auto');
    expect(f.service.trainOf(paths.repo)?.mode).toBe('semi-auto');
    expect(f.service.batchOf(paths.repo)?.train?.mode).toBe('semi-auto');

    // A restart reads it back from what was saved.
    const saved = new BatchService(
      {
        members: () => f.members,
        plan: () => undefined,
        git: gitMaybe,
        now: () => f.now,
        save: () => Promise.resolve(),
        changed: () => undefined,
        notify: () => Promise.resolve(),
      },
      [],
      [{ repoPath: paths.repo, lead: 's-main', mode: 'semi-auto', told: [] }],
    );
    expect(saved.modeOf(paths.repo)).toBe('semi-auto');
  });

  it('keeps full-auto as semi-auto is, and covers the same asks (7.4, P3)', async () => {
    const f = setUpModes();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(await f.service.setMode(paths.repo, 's-main', 'full-auto')).toBe(true);
    expect(f.service.modeOf(paths.repo)).toBe('full-auto');
    expect(f.service.batchOf(paths.repo)?.train?.mode).toBe('full-auto');
    expect(f.service.semiAutoCovers('s-main', paths.repo, { kind: 'adopt' })).toBe('full-auto');
    expect(
      f.service.semiAutoCovers('s-main', paths.repo, { kind: 'remove', branches: ['task-t1-1-a'] }),
    ).toBe('full-auto');
    expect(f.service.semiAutoCovers('s-new', paths.repo, { kind: 'adopt' })).toBeUndefined(); // not the lead
    expect(await f.service.setManual(paths.repo)).toBe(true);
    expect(f.service.modeOf(paths.repo)).toBe('manual');
    expect(f.service.semiAutoCovers('s-main', paths.repo, { kind: 'adopt' })).toBeUndefined();
  });

  it('covers the lead’s asks about its own batch only (P4)', async () => {
    const f = setUpModes();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(f.service.semiAutoCovers('s-main', paths.repo, { kind: 'adopt' })).toBeUndefined(); // manual
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    const covers = (caller: string, scope: Parameters<BatchService['semiAutoCovers']>[2]) =>
      f.service.semiAutoCovers(caller, paths.repo, scope);

    expect(covers('s-main', { kind: 'remove', branches: ['task-t1-1-a'] })).toBe('semi-auto');
    expect(covers('s-main', remove)).toBeUndefined(); // T1-2 isn't in the batch
    expect(covers('s-main', { kind: 'restart', branches: ['task-t1-1-a'] })).toBe('semi-auto');
    expect(covers('s-main', { kind: 'restart', branches: ['task-t1-2-b'] })).toBeUndefined();
    expect(covers('s-main', { kind: 'end', sessionIds: ['s-a'] })).toBe('semi-auto');
    expect(covers('s-main', { kind: 'end', sessionIds: ['s-a', 's-b'] })).toBeUndefined();
    expect(covers('s-main', { kind: 'end', sessionIds: ['s-main'] })).toBeUndefined(); // never the lead itself
    expect(covers('s-main', { kind: 'adopt' })).toBe('semi-auto');
    // Another session, Canopy's own included, waits whatever it asks.
    expect(covers('s-new', { kind: 'remove', branches: ['task-t1-1-a'] })).toBeUndefined();
    expect(covers('s-new', { kind: 'adopt' })).toBeUndefined();
    // Another repo's batch is not this one.
    expect(f.service.semiAutoCovers('s-main', '/elsewhere', { kind: 'adopt' })).toBeUndefined();
    // A closed lead asks nothing.
    f.members.forEach(
      (m, i) => (f.members[i] = m.sessionId === 's-main' ? { ...m, running: false } : m),
    );
    expect(covers('s-main', { kind: 'adopt' })).toBeUndefined();
  });

  it('keeps an ended worker’s branch in the batch while its worktree is there: its removal needs no Confirm (T5-95)', async () => {
    const f = setUpModes();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    const covers = () =>
      f.service.semiAutoCovers('s-main', paths.repo, {
        kind: 'remove',
        branches: ['task-t1-1-a'],
      });
    // The lead ends its worker: the session is gone, its worktree still there, and a check runs before the removal.
    f.members.splice(
      f.members.findIndex((m) => m.sessionId === 's-a'),
      1,
    );
    await f.service.check();
    expect(covers()).toBe('semi-auto');
    expect(branch(f, 'task-t1-1-a').batched).toBe(true);
    expect(f.service.modeOf(paths.repo)).toBe('semi-auto');
    expect(f.saved.at(-1)?.some((k) => k.branch === 'task-t1-1-a')).toBe(true);

    // Once its worktree is removed, it leaves the batch, and the batch is done.
    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-a'));
    await f.service.check();
    expect(covers()).toBeUndefined();
    expect(f.service.modeOf(paths.repo)).toBe('manual');
    expect(f.saved.at(-1)?.some((k) => k.branch === 'task-t1-1-a')).toBe(false);
  });

  it('keeps a merged worker’s branch in the batch once its session ended, while its worktree is there (T5-99)', async () => {
    const f = setUpModes();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check();
    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    expect(branch(f, 'task-t1-1-a').state).toBe('merged');
    const covers = () =>
      f.service.semiAutoCovers('s-main', paths.repo, {
        kind: 'remove',
        branches: ['task-t1-1-a'],
      });
    // The lead ends its merged worker, and a check runs before it removes the worktree: no Confirm.
    f.members.splice(
      f.members.findIndex((m) => m.sessionId === 's-a'),
      1,
    );
    await f.service.check();
    expect(covers()).toBe('semi-auto');
    expect(branch(f, 'task-t1-1-a').state).toBe('merged');
    expect(f.service.modeOf(paths.repo)).toBe('semi-auto');
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');

    // Once its worktree is removed, it leaves the batch, and the batch is done.
    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-a'));
    await f.service.check();
    expect(covers()).toBeUndefined();
    expect(f.service.modeOf(paths.repo)).toBe('manual');
    expect(f.saved.at(-1)?.some((k) => k.branch === 'task-t1-1-a')).toBe(false);
  });

  it('drops to manual on the user’s switch, at once, and tells the lead once (P5, P6)', async () => {
    const f = setUpModes();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    f.notices.length = 0;
    const manual = f.service.setManual(paths.repo);
    // At once: before the check that follows it finishes.
    expect(f.service.semiAutoCovers('s-main', paths.repo, { kind: 'adopt' })).toBeUndefined();
    expect(await manual).toBe(true);
    expect(await f.service.setManual(paths.repo)).toBe(false);
    expect(told(f, 's-main')).toEqual([
      'The user set your batch to manual: your asks wait for their Confirm again.',
    ]);
    expect(f.service.trainOf(paths.repo)?.mode).toBeUndefined();
  });

  it('sets every batch to manual with All to manual (P5)', async () => {
    const f = setUpModes();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    await f.service.allToManual();
    expect(f.service.modeOf(paths.repo)).toBe('manual');
  });

  it('ends with the batch: its last branch gone, or its lead gone (P3)', async () => {
    const f = setUpModes();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    f.notices.length = 0;
    // The worker's session is removed with its worktree: its branch leaves the batch, and so does the mode, with the
    // lead (T5-93).
    f.members.splice(
      f.members.findIndex((m) => m.sessionId === 's-a'),
      1,
    );
    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-a'));
    await f.service.check();
    expect(f.service.modeOf(paths.repo)).toBe('manual');
    expect(told(f, 's-main')).toEqual([
      "Your batch is done, and its semi-auto with it: you are no longer this repo's lead. The next session to start plan items leads the next batch.",
    ]);
    expect(f.notes.at(-1)).toBe(
      "This batch is done: Session 4 is no longer this repo's lead, and its semi-auto ended with it.",
    );
    expect(f.service.startsBatch(paths.repo, 's-main')).toBe(true); // the next start asks again

    // A lead that goes takes its batch's mode with it.
    await f.service.join(paths.repo, 'task-t1-2-b', 's-main');
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(f.service.modeOf(paths.repo)).toBe('manual');
  });
});

// T5-93: the lead ends with its batch (maintainer, 2026-12-13); T5-91: a new lead's takeover logs no stale *lead is gone*.
describe('BatchService the lead ends with its batch (T5-93, T5-91)', () => {
  /** Every session running, `s-main` named Session 4, and `s-new` on main, Session 5. */
  function setUpEnds(): Fixture {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.members[2] = { ...f.members[2], name: 'Session 4' } as BatchMember;
    f.members.push({
      sessionId: 's-new',
      repoPath: paths.repo,
      branch: 'main',
      running: true,
      name: 'Session 5',
    });
    return f;
  }

  const removeSession = (f: Fixture, id: string) => {
    f.members.splice(
      f.members.findIndex((m) => m.sessionId === id),
      1,
    );
  };
  /** A worker's session removed with its worktree, as a removal does (T5-95: a worktree left keeps it batched). */
  const removeWorker = (f: Fixture, id: 's-a' | 's-b') => {
    removeSession(f, id);
    sh(paths.repo, 'worktree', 'remove', join(paths.dir, id === 's-a' ? 'wt-a' : 'wt-b'));
  };

  const DONE =
    "Your batch is done: you are no longer this repo's lead. The next session to start plan items leads the next batch.";

  it('stops being the lead once its batch is merged and its branches gone, and the next asker leads', async () => {
    const f = setUpEnds();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.join(paths.repo, 'task-t1-2-b', 's-main');
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check();
    mergeOnOrigin('task-t1-1-a');
    await f.service.check();
    f.notices.length = 0;

    // Merged, with its worktree and session still there: still the batch, and still its lead.
    expect(branch(f, 'task-t1-1-a').state).toBe('merged');
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    // One branch gone with its session: the other is left.
    removeWorker(f, 's-b');
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(told(f, 's-main')).toEqual([]);

    // The last one's session gone, its worktree still there: merged, it stays in the batch until the worktree's removal
    // (T5-99), and then the batch is done, and so is its lead, though its session still runs.
    removeSession(f, 's-a');
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(told(f, 's-main')).toEqual([]);
    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-a'));
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(f.service.leadOf(paths.repo)).toBeUndefined();
    expect(told(f, 's-main')).toEqual([DONE]);
    expect(f.notes.at(-1)).toBe("This batch is done: Session 4 is no longer this repo's lead.");
    await f.service.check();
    expect(told(f, 's-main')).toEqual([DONE]); // once

    // Another session's start starts the next batch, with its mode's tick, and it leads it.
    expect(f.service.startsBatch(paths.repo, 's-new')).toBe(true);
    addThird(f);
    expect(await f.service.join(paths.repo, 'task-t1-3-c', 's-new')).toBeUndefined();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');
    expect(branch(f, 'task-t1-3-c').batched).toBe(true);
    expectShortNotices(f);
  });

  it('drops a branch whose last worktree went at a check of its repo alone, not the next check of all (T5-106)', async () => {
    const f = setUpEnds();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    removeWorker(f, 's-b');
    // The lead ended its worker: its worktree is still there, so it stays in the batch (T5-95).
    removeSession(f, 's-a');
    await f.service.check();
    expect(branch(f, 'task-t1-1-a').batched).toBe(true);
    f.notices.length = 0;

    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-a'));
    // A check of another repo leaves this one's for its own.
    await f.service.check('/elsewhere');
    expect(f.service.batchOf(paths.repo)?.branches.map((b) => b.branch)).toEqual(['task-t1-1-a']);
    // The removal's end, or the lead's `batch` read, checks this repo alone: the branch goes with the batch and its lead.
    await f.service.check(paths.repo);
    expect(f.service.batchOf(paths.repo)).toBeUndefined();
    expect(f.service.all().filter((b) => b.repoPath === paths.repo)).toEqual([]);
    expect(f.sent.at(-1)).toEqual({ repoPath: paths.repo, base: '', baseSha: '', branches: [] });
    expect(f.saved.at(-1)?.some((k) => k.branch === 'task-t1-1-a')).toBe(false);
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(told(f, 's-main')).toEqual([DONE]);
  });

  it('ends a lead whose batch is done at the next start, beside a branch outside it', async () => {
    const f = setUpEnds();
    addThird(f); // T1-3: started by hand, outside the batch
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    removeWorker(f, 's-a');
    // No check ran since: the start's own finds the batch done, rather than turning the asker away.
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBeUndefined();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');
    expect(f.notes.slice(-2)).toEqual([
      "This batch is done: Session 4 is no longer this repo's lead.",
      "Session 5 is now this repo's lead: its batch's events go to it.",
    ]);
    expect(branch(f, 'task-t1-3-c').batched).toBeUndefined();
  });

  it('keeps the lead while its own plan branch is open, and a lead no branch ever joined', async () => {
    const f = setUpEnds();
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main'); // picked in the window, nothing joined

    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    const plan = 'plan-2026-12-13';
    const wtPlan = join(paths.dir, `wt-${plan}`);
    sh(paths.repo, 'worktree', 'add', '-q', '-b', plan, wtPlan, 'main');
    await f.service.trainOwn(paths.repo, 's-main', plan);
    pushFile(wtPlan, plan, 'roadmap.md', 'rows\n');
    removeWorker(f, 's-a');
    removeWorker(f, 's-b');
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main'); // its plan branch is still to merge

    mergeOnOrigin(plan);
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
  });

  it('reads a batch.json from before T5-93: a train that merged is a batch that was there', async () => {
    const f = setUpEnds();
    removeSession(f, 's-a');
    removeSession(f, 's-b');
    const make = (merged: boolean) =>
      new BatchService(
        {
          members: () => f.members,
          plan: () => undefined,
          git: gitMaybe,
          now: () => f.now,
          save: () => Promise.resolve(),
          changed: () => undefined,
          notify: () => Promise.resolve(),
        },
        [],
        [{ repoPath: paths.repo, lead: 's-main', ...(merged ? { merged: true } : {}), told: [] }],
      );
    const old = make(true);
    await old.check();
    expect(old.coordinatorOf(paths.repo)).toBeUndefined();
    const picked = make(false);
    await picked.check();
    expect(picked.coordinatorOf(paths.repo)).toBe('s-main');
  });

  it('logs no *lead is gone* when a new lead takes over from one that left (T5-91)', async () => {
    const f = setUpEnds();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    removeSession(f, 's-main'); // closed, then removed: neither running nor saved
    f.notes.length = 0;
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBeUndefined();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');
    expect(f.notes).toEqual(["Session 5 is now this repo's lead: its batch's events go to it."]);
  });
});

// T5-93, widened (maintainer, 2026-12-13): a repo's lead reaches the window when the repo has no batch.
describe('BatchService a lead with no batch, sent to the window (T5-93)', () => {
  it('sends a lead whose batch has no branch left as a batch with no branches, and its clearing too', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    await f.service.check();
    // Picked in the window during a batch it never joined: it stays when the batch's branches go (T5-93).
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    f.members.splice(0, 2); // the two task sessions removed with their worktrees
    await f.service.check();
    const leadOnly = {
      repoPath: paths.repo,
      base: '',
      baseSha: '',
      branches: [],
      coordinator: 's-main',
    };
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(f.sent.at(-1)).toEqual(leadOnly);
    expect(f.service.all()).toEqual([leadOnly]); // what a window that opens now loads

    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(f.sent.at(-1)).toEqual({ repoPath: paths.repo, base: '', baseSha: '', branches: [] });
    expect(f.service.all()).toEqual([]);
  });
});

// T5-117: a *merges after* spelled otherwise than its branch's item left its branch never ready, and the build's
// refusal blamed its check.
describe('BatchService merge_after resolved as declared (T5-117)', () => {
  /** What a branch's *merges after* name, as last saved. */
  const afterOf = (f: Fixture, name: string) =>
    (f.saved.at(-1)?.find((k) => k.branch === name)?.after ?? []).map((a) => a.on);
  /** A plan whose only rows are these tasks, for an id with no branch. */
  const tasksPlan = (ids: readonly string[]) =>
    ({
      kind: 'plan',
      repo: 'app',
      path: 'docs/roadmap.md',
      base: 'main',
      branches: [],
      phases: [],
      sprints: [],
      tasks: ids.map((id) => ({ row: { id }, branches: [] })),
      deferred: [],
      changelog: [],
      problems: [],
    }) as unknown as RepoPlan;

  it('keeps a lower-case item as its branch names it, and the train builds in its order', async () => {
    const f = await setUpTrain();
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 't1-1', 'uses its code')).toEqual({
      kind: 'ok',
      on: 'T1-1',
    });
    // A branch name in another case is kept as its item too.
    expect(
      await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'TASK-T1-1-A', 'uses its code'),
    ).toEqual({ kind: 'ok', on: 'T1-1' });
    expect(afterOf(f, 'task-t1-2-b')).toEqual(['T1-1']);
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b'],
    });
    // Dropped in any case it was declared in.
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 't1-1', undefined)).toEqual({
      kind: 'ok',
      on: 'T1-1',
    });
    expect(afterOf(f, 'task-t1-2-b')).toEqual([]);
  });

  it("keeps a keyed plan's id named without its key, as the batch's branch's item", async () => {
    const f = await setUpTrain();
    sh(
      paths.repo,
      'worktree',
      'add',
      '-q',
      '-b',
      'task-ops-t1-3-c',
      join(paths.dir, 'wt-c'),
      'main',
    );
    f.members.push({
      sessionId: 's-c',
      repoPath: paths.repo,
      branch: 'task-ops-t1-3-c',
      running: true,
    });
    await f.service.join(paths.repo, 'task-ops-t1-3-c', 's-main');
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-1-a', 'T1-3', 'its schema')).toEqual({
      kind: 'ok',
      on: 'ops-T1-3',
    });
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-1-a', 'OPS-t1-3', 'its schema')).toEqual(
      { kind: 'ok', on: 'ops-T1-3' },
    );
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    const c = pushFile(join(paths.dir, 'wt-c'), 'task-ops-t1-3-c', 'c.ts', 'c\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.report(paths.repo, 'task-ops-t1-3-c', 'check', 'passed', c);
    const cars = f.service.trainOf(paths.repo)?.cars ?? [];
    expect(cars).toHaveLength(3);
    expect(cars.indexOf('task-ops-t1-3-c')).toBeLessThan(cars.indexOf('task-t1-1-a'));
  });

  it('refuses a name that matches none, and the build names a wait outside the batch', async () => {
    const f = await setUpTrain();
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'the API', 'x')).toEqual({
      kind: 'error',
      message:
        'the API names no plan item or sprint or task branch of this repo: name it by its plan item (`T5-5`, `ops-T1-3`) or its branch.',
    });
    // With the plan read, an id needs its row; without it, a well-formed id is taken as written.
    f.plan = tasksPlan(['T1-1', 'T1-2', 'T7-7']);
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 'T9-9', 'x')).toMatchObject({
      kind: 'error',
    });
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-2-b', 't7-7', 'its socket')).toEqual({
      kind: 'ok',
      on: 'T7-7',
    });
    f.plan = undefined;
    expect(await f.service.mergeAfter(paths.repo, 'task-t1-1-a', 't9-9', 'y')).toEqual({
      kind: 'ok',
      on: 'T9-9',
    });
    await f.service.mergeAfter(paths.repo, 'task-t1-1-a', 'T9-9', undefined);
    expect(afterOf(f, 'task-t1-2-b')).toEqual(['T7-7']);

    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    expect(await f.service.trainBuild(paths.repo, 's-main', ['T1-2'])).toEqual({
      kind: 'error',
      message: "T1-2 isn't ready: it waits on T7-7 (its socket), outside the batch.",
    });
    expect(await f.service.trainBuild(paths.repo, 's-main', ['T1-1'])).toEqual({
      kind: 'error',
      message: "T1-1 isn't ready: no check passed on its head.",
    });
  });
});

// T5-124: a batch branch with no commits of its own, at the base's commit, counted as merged: its train read *2 of 4
// merged* before any gate, and the lead's `gate` reports were refused as *already merging* (the batch of 2026-12-16).
describe('BatchService train, a car with nothing to merge (T5-124)', () => {
  it('keeps a train with a car at the base’s commit built, takes its gate, and merges once its own cars did', async () => {
    const f = await setUpThree();
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    // T1-3 changes nothing: its pushed head is main's.
    const wtC = join(paths.dir, 'wt-c');
    sh(wtC, 'push', '-q', '-u', 'origin', 'task-t1-3-c');
    const c = sh(wtC, 'rev-parse', 'HEAD');
    expect(c).toBe(sh(paths.repo, 'rev-parse', 'origin/main'));
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.report(paths.repo, 'task-t1-3-c', 'check', 'passed', c);

    const built = f.service.trainOf(paths.repo);
    expect(built).toMatchObject({
      state: 'built',
      cars: ['task-t1-1-a', 'task-t1-2-b', 'task-t1-3-c'],
    });
    const commit = built?.commit ?? '';
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.state).toBe('built'); // not *merging*
    expect(
      await f.service.trainReport(paths.repo, 's-main', 'gate', 'running', commit),
    ).toMatchObject({ kind: 'ok' });
    expect(f.service.trainOf(paths.repo)?.state).toBe('gating');
    expect(
      await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit),
    ).toMatchObject({ kind: 'ok' });
    expect(f.service.trainOf(paths.repo)?.state).toBe('passed');

    mergeInOrder(['task-t1-1-a']);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'merging',
      reason: '1 of 2 merged; 1 with nothing to merge',
    });
    const before = told(f, 's-main').length;
    mergeInOrder(['task-t1-2-b']);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.state).toBe('merged');
    expect(told(f, 's-main').slice(before)).toEqual([
      `Train merged as tested: \`origin/main\`'s tree is the train's (\`${commit.slice(0, 7)}\`).`,
    ]);
    expectShortNotices(f);
  });
});

// T5-129: the train's *passed* notice asked the user to merge a car with nothing to merge, which has no pull request,
// and such a car read *working* after its train merged, in the batch and once the batch had dissolved (T4-50's trial).
describe('BatchService train, its notice and a car with nothing to merge (T5-129)', () => {
  it('names only the cars to merge, and reads the empty car merged once the train did, in the batch and after', async () => {
    const f = await setUpThree();
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const wtB = join(paths.dir, 'wt-b');
    sh(wtB, 'push', '-q', '-u', 'origin', 'task-t1-2-b'); // T1-2 changes nothing
    const b = sh(wtB, 'rev-parse', 'HEAD');
    const c = pushFile(join(paths.dir, 'wt-c'), 'task-t1-3-c', 'c.ts', 'c\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    await f.service.report(paths.repo, 'task-t1-3-c', 'check', 'passed', c);
    const commit = f.service.trainOf(paths.repo)?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit);
    expect(told(f, 's-main').at(-1)).toBe(
      `Train passed on \`${commit.slice(0, 7)}\`: ask the user once to merge T1-1, T1-3 in that order, with \`git fetch origin\` after each. T1-2 has nothing to merge: its head is in \`main\` already.`,
    );

    mergeInOrder(['task-t1-1-a', 'task-t1-3-c']);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.state).toBe('merged');
    // From the check that saw the train merge: merged with the others, never *working*.
    expect(branch(f, 'task-t1-2-b')).toMatchObject({
      state: 'merged',
      reason: 'nothing to merge: its head is in main, and its train merged',
    });
    expect(branch(f, 'task-t1-1-a').state).toBe('merged');
    await f.service.check();
    expect(branch(f, 'task-t1-2-b').state).toBe('merged');

    // The batch dissolved (its lead cleared): a train of one now, still merged.
    await f.service.setCoordinator(paths.repo, undefined);
    await f.service.check();
    expect(branch(f, 'task-t1-2-b')).toMatchObject({ state: 'merged' });
    expect(branch(f, 'task-t1-2-b').batched).toBeUndefined();
    expectShortNotices(f);
  });

  it('says so when no car has anything to merge', async () => {
    const f = await setUpTrain();
    for (const [wt, name] of [
      ['wt-a', 'task-t1-1-a'],
      ['wt-b', 'task-t1-2-b'],
    ] as const) {
      const at = join(paths.dir, wt);
      sh(at, 'push', '-q', '-u', 'origin', name);
      await f.service.report(paths.repo, name, 'check', 'passed', sh(at, 'rev-parse', 'HEAD'));
    }
    const commit = f.service.trainOf(paths.repo)?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit);
    expect(told(f, 's-main').at(-1)).toBe(
      `Train passed on \`${commit.slice(0, 7)}\`: none of its branches has anything to merge: each head is in \`main\` already.`,
    );
  });
});

// T5-133: a `batch` or `train` read just after a start's Confirm listed only the branches whose sessions had started,
// and the mode before the user's tick applied (both batches of 2026-12-16).
describe('BatchService reads while a confirmed start starts (T5-133)', () => {
  it('answers from the whole confirmed list and its tick until the start ended', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.service.startConfirmed(paths.repo, 's-main', ['task-t1-1-a', 'T1-2'], 'semi-auto');
    expect(f.service.modeOf(paths.repo)).toBe('semi-auto'); // the tick, before any branch joined
    expect(f.service.startingOf(paths.repo)).toEqual({
      lead: 's-main',
      names: ['task-t1-1-a', 'T1-2'],
    });

    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(f.service.startingOf(paths.repo)).toEqual({ lead: 's-main', names: ['T1-2'] });
    expect(f.service.trainOf(paths.repo)).toMatchObject({
      state: 'building',
      reason: '0 of 2 ready; 1 still starting',
    });
    // A branch joins by its item too.
    await f.service.join(paths.repo, 'task-t1-2-b', 's-main');
    expect(f.service.startingOf(paths.repo)).toBeUndefined();
    expect(f.service.trainOf(paths.repo)?.reason).toBe('0 of 2 ready');

    // Once the start ended, the mode is the batch's own: semi-auto only if the tick was set on it.
    f.service.startEnded(paths.repo, 's-main');
    expect(f.service.modeOf(paths.repo)).toBe('manual');
    expect(await f.service.setMode(paths.repo, 's-main', 'semi-auto')).toBe(true);
    expect(f.service.modeOf(paths.repo)).toBe('semi-auto');
  });

  it('keeps the batch’s mode for a start with no tick, and forgets a start that never joined', async () => {
    const f = await setUpTrain();
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    f.service.startConfirmed(paths.repo, 's-main', ['T1-3'], undefined);
    expect(f.service.modeOf(paths.repo)).toBe('semi-auto');
    expect(f.service.trainOf(paths.repo)?.reason).toBe('0 of 3 ready; 1 still starting');
    f.service.startEnded(paths.repo, 's-other'); // not its asker: nothing
    expect(f.service.startingOf(paths.repo)?.names).toEqual(['T1-3']);
    f.service.startEnded(paths.repo, 's-main'); // its session failed to start
    expect(f.service.startingOf(paths.repo)).toBeUndefined();
    expect(f.service.trainOf(paths.repo)?.reason).toBe('0 of 2 ready');
  });
});

// T5-125: a lead whose session is gone was dropped only by a check of a repo with batch branches, or a start's join;
// the `batch` read of a repo with none named it (2026-12-16).
describe('BatchService a gone lead in a repo with no batch branch (T5-125)', () => {
  it('drops the lead on the next check of its repo, and names none', async () => {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    f.members.splice(0, 2); // no session on a batch branch: the repo's check never reaches `#checkRepo`
    await f.service.check(paths.repo);
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main'); // saved and running: still the lead

    f.members.splice(0, 1); // gone altogether: neither running nor saved
    f.notes.length = 0;
    await f.service.check(paths.repo); // what the `batch` read runs first
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(f.service.leadOf(paths.repo)).toBeUndefined();
    expect(f.service.all()).toEqual([]);
    expect(f.sent.at(-1)).toEqual({ repoPath: paths.repo, base: '', baseSha: '', branches: [] });
    expect(f.notes).toEqual(["The lead is gone: this repo's branches merge one at a time again."]);
  });
});

// Sprint 7.4 (P7): a full-auto lead's `merge` of its passed train.
describe('BatchService merge (sprint 7.4, P7)', () => {
  /** The train of both task branches built and passed, in a full-auto batch; answers its commit. */
  async function passedTrain(f: Fixture): Promise<string> {
    expect(await f.service.setMode(paths.repo, 's-main', 'full-auto')).toBe(true);
    const a = pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    const b = pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b.ts', 'b\n');
    await f.service.report(paths.repo, 'task-t1-1-a', 'check', 'passed', a);
    await f.service.report(paths.repo, 'task-t1-2-b', 'check', 'passed', b);
    const commit = f.service.trainOf(paths.repo)?.commit ?? '';
    await f.service.trainReport(paths.repo, 's-main', 'gate', 'passed', commit);
    expect(f.service.trainOf(paths.repo)?.state).toBe('passed');
    return commit;
  }

  /** Waits until the merge that runs ends. */
  async function settled(f: Fixture): Promise<void> {
    for (let i = 0; i < 200 && f.service.merging(paths.repo); i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(f.service.merging(paths.repo)).toBe(false);
  }

  it('merges the passed train in order, with a fetch and a check after each, and tells the lead', async () => {
    const f = await setUpTrain();
    const commit = await passedTrain(f);
    expect(told(f, 's-main').at(-1)).toBe(
      `Train passed on \`${commit.slice(0, 7)}\`: call \`merge\` with no question: Canopy merges T1-1, T1-2 in that order, with \`git fetch origin\` after each, and its outcome comes as a notice.`,
    );
    expect(told(f, 's-main')).not.toContain(ISSUES_OFF_NOTICE); // T5-163: Issues is on here
    const order: string[] = [];
    f.mergeCar = (car) => {
      order.push(car.branch);
      mergeInOrder([car.branch]);
      return Promise.resolve({ ok: true });
    };
    expect(await f.service.mergeTrain(paths.repo, 's-a')).toMatchObject({ kind: 'error' });
    expect(await f.service.mergeTrain(paths.repo, 's-main')).toEqual({
      kind: 'ok',
      cars: ['task-t1-1-a', 'task-t1-2-b'],
    });
    expect(await f.service.mergeTrain(paths.repo, 's-main')).toEqual({
      kind: 'error',
      message: 'A merge of this train runs already: its outcome comes as a notice.',
    });
    await settled(f);
    expect(order).toEqual(['task-t1-1-a', 'task-t1-2-b']);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.state).toBe('merged');
    expect(told(f, 's-main')).toContain(
      'Merged T1-1, T1-2 in that order, each with a merge commit and `git fetch origin` after it. Canopy compares the trees next.',
    );
    expect(told(f, 's-main').at(-1)).toMatch(/^Train merged as tested/);
    expectShortNotices(f);
  });

  it('is refused in a semi-auto batch, before the gate passed, and when a head moved on origin', async () => {
    const f = await setUpTrain();
    await f.service.setMode(paths.repo, 's-main', 'semi-auto');
    expect(await f.service.mergeTrain(paths.repo, 's-main')).toEqual({
      kind: 'error',
      message:
        "This batch isn't full-auto: ask the user once to merge, in the train's order, as its passed notice says.",
    });
    await f.service.setMode(paths.repo, 's-main', 'full-auto');
    expect(await f.service.mergeTrain(paths.repo, 's-main')).toMatchObject({
      kind: 'error',
      message: expect.stringMatching(/^The train hasn't passed: /) as unknown,
    });
    await passedTrain(f);
    pushFile(join(paths.dir, 'wt-b'), 'task-t1-2-b', 'b2.ts', 'b2\n');
    expect(await f.service.mergeTrain(paths.repo, 's-main')).toMatchObject({
      kind: 'error',
      message: expect.stringMatching(
        /^T1-2's head on origin is `[0-9a-f]{7}`, not `[0-9a-f]{7}`/,
      ) as unknown,
    });
    expect(f.service.merging(paths.repo)).toBe(false);
  });

  it('stops at the first car that fails', async () => {
    const f = await setUpTrain();
    await passedTrain(f);
    f.mergeCar = (car) => {
      if (car.branch === 'task-t1-2-b')
        return Promise.resolve({ ok: false, reason: '#8 conflicts with its base' });
      mergeInOrder([car.branch]);
      return Promise.resolve({ ok: true });
    };
    await f.service.mergeTrain(paths.repo, 's-main');
    await settled(f);
    expect(told(f, 's-main').at(-1)).toBe(
      'Merge stopped at T1-2 after T1-1 merged: #8 conflicts with its base. Nothing after it was merged; tell the user.',
    );
    expect(f.notes.at(-1)).toMatch(/^The lead's merge \(full-auto\): Merge stopped at T1-2/);
  });

  // T5-163: with the repo's Issues off, `merge` would stop at its first car: the lead hears so just before the passed
  // notice, which keeps its words; with it on, nothing of it (the test above).
  it('tells a full-auto lead the repo’s Issues is off just before its train’s passed notice (T5-163)', async () => {
    const f = await setUpTrain();
    f.issuesOn = false;
    const commit = await passedTrain(f);
    expect(told(f, 's-main').slice(-2)).toEqual([
      "Canopy's own Issues setting for this repo is off (Settings → the repo, in Canopy; not GitHub's or GitLab's): `merge` would stop at its first pull request. Ask the user to turn it on first.",
      `Train passed on \`${commit.slice(0, 7)}\`: call \`merge\` with no question: Canopy merges T1-1, T1-2 in that order, with \`git fetch origin\` after each, and its outcome comes as a notice.`,
    ]);
    expect(ISSUES_OFF_NOTICE.length).toBeLessThanOrEqual(NOTICE_MAX); // sent whole, never cut
  });

  it('merges nothing more once the user set the batch to manual', async () => {
    const g = await setUpTrain();
    await passedTrain(g);
    const merged: string[] = [];
    g.mergeCar = async (car) => {
      merged.push(car.branch);
      await g.service.setManual(paths.repo); // the user's *All to manual* while the first merges
      return { ok: true };
    };
    await g.service.mergeTrain(paths.repo, 's-main');
    await settled(g);
    expect(merged).toEqual(['task-t1-1-a']);
    expect(told(g, 's-main').at(-1)).toMatch(
      /^Merge stopped at T1-2 after T1-1 merged: the user set the batch to manual\./,
    );
  });
  // T5-158: the second batch of 2026-12-18 ended *its semi-auto with it* after a merge that stopped on Issues, then
  // passed. Nothing on the merge's path writes the mode: it stays full-auto to the batch's end, which says so.
  it('ends a full-auto batch whose merge stopped, then passed, as full-auto (T5-158)', async () => {
    const f = await setUpTrain();
    await passedTrain(f);
    let issues = false;
    f.mergeCar = (car) => {
      if (!issues) return Promise.resolve({ ok: false, reason: MERGE_ISSUES_OFF });
      mergeInOrder([car.branch]);
      return Promise.resolve({ ok: true });
    };
    await f.service.mergeTrain(paths.repo, 's-main');
    await settled(f);
    expect(told(f, 's-main').at(-1)).toBe(
      "Merge stopped at T1-1: Canopy's own Issues setting for this repo (in Canopy's window: Settings → the repo → Issues; not GitHub's or GitLab's issues) is off, so Canopy runs no `gh` or `glab` for it. Nothing after it was merged; tell the user.",
    );
    expect(f.service.modeOf(paths.repo)).toBe('full-auto');

    issues = true; // the user turned Issues on
    expect(await f.service.mergeTrain(paths.repo, 's-main')).toMatchObject({ kind: 'ok' });
    await settled(f);
    await f.service.check();
    expect(f.service.trainOf(paths.repo)?.state).toBe('merged');
    expect(f.service.modeOf(paths.repo)).toBe('full-auto');

    // The workers' sessions end and their worktrees go: the batch is done, and its end names full-auto.
    for (const [id, wt] of [
      ['s-a', 'wt-a'],
      ['s-b', 'wt-b'],
    ] as const) {
      f.members.splice(
        f.members.findIndex((m) => m.sessionId === id),
        1,
      );
      sh(paths.repo, 'worktree', 'remove', join(paths.dir, wt));
    }
    f.notices.length = 0;
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(told(f, 's-main')).toEqual([doneNotice('full-auto')]);
    expect(told(f, 's-main')[0]).toContain(', and its full-auto with it:');
    expect(f.notes.at(-1)).toMatch(/, and its full-auto ended with it\.$/);
  });
});

// T5-142: the guard for the class `lead-change`, with T7-49's end notice and T5-102's closed lead.
describe('BatchService every change of a lead tells the old and the new (T5-142)', () => {
  /** Every session running, `s-main` named Session 4, and `s-new` on main, Session 5. */
  function setUpLeads(): Fixture {
    const f = setUp();
    f.members.forEach((m, i) => (f.members[i] = { ...m, running: true }));
    f.members[2] = { ...f.members[2], name: 'Session 4' } as BatchMember;
    f.members.push({
      sessionId: 's-new',
      repoPath: paths.repo,
      branch: 'main',
      running: true,
      name: 'Session 5',
    });
    return f;
  }
  /** `id`'s session closed: saved, not running. */
  const close = (f: Fixture, id: string) => {
    f.members.forEach((m, i) => (f.members[i] = m.sessionId === id ? { ...m, running: false } : m));
  };
  /** The worker on `task-t1-1-a` removed with its worktree: the batch that had only it is done. */
  const endWorker = (f: Fixture) => {
    f.members.splice(
      f.members.findIndex((m) => m.sessionId === 's-a'),
      1,
    );
    sh(paths.repo, 'worktree', 'remove', join(paths.dir, 'wt-a'));
  };
  const MOVED_BY_START =
    "Session 5 became this repo's lead by its own start ask, as you were closed with nothing left to merge: you lead nothing now.";

  it('writes a lead nowhere but #changeLead, so a new way in goes through it', () => {
    const source = readFileSync(new URL('./service.ts', import.meta.url), 'utf8');
    const start = source.indexOf('  async #changeLead(');
    const end = source.indexOf('\n  }\n', start);
    expect(start).toBeGreaterThan(0);
    const outside = (needle: string): string[] => {
      const lines: string[] = [];
      for (let i = source.indexOf(needle); i >= 0; i = source.indexOf(needle, i + 1))
        if (i < start || i > end)
          lines.push(source.slice(source.lastIndexOf('\n', i) + 1, source.indexOf('\n', i)).trim());
      return lines;
    };
    // `#dropLead` is the one other writer, and only `#changeLead` calls it.
    expect(outside('this.#dropLead(')).toEqual([]);
    expect(outside('.lead = ')).toEqual([]);
    // The store's load is the one other place a train, and so a lead, is set.
    expect(outside('this.#trains.set(')).toEqual([
      'for (const t of trains) this.#trains.set(t.repoPath, { ...t });',
    ]);
    expect(outside('this.#trains.delete(')).toEqual(['this.#trains.delete(repoPath);']);
  });

  it("the card's mark: the new lead hears the user picked it, the old that it leads nothing", async () => {
    const f = setUpLeads();
    await f.service.check();
    expect(await f.service.setCoordinator(paths.repo, 's-main')).toBe(true);
    expect(told(f, 's-main')).toEqual([MARKED_LEAD]);
    expect(await f.service.setCoordinator(paths.repo, 's-new')).toBe(true);
    expect(told(f, 's-new')).toEqual([MARKED_LEAD]);
    expect(told(f, 's-main')).toEqual([
      MARKED_LEAD,
      "The user made Session 5 this repo's lead: you lead nothing now.",
    ]);
  });

  it('No lead: the old lead hears it, and no one leads', async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(told(f, 's-main')).toEqual([NEW_LEAD, CLEARED_LEAD]);
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    // Cleared again: no one is told anything more.
    expect(await f.service.setCoordinator(paths.repo, undefined)).toBe(true);
    expect(told(f, 's-main')).toHaveLength(2);
  });

  it('join, a start ask with no lead: the asker hears it leads, and no one else is told', async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    expect(told(f, 's-main')).toEqual([NEW_LEAD]);
    expect(f.notices.filter((n) => n.to !== 's-main')).toEqual([]);
  });

  it('join over a closed lead with nothing left to merge: the asker hears it leads, the old who took over', async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check(paths.repo);
    mergeOnOrigin('task-t1-1-a');
    await f.service.check(paths.repo);
    close(f, 's-main');
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBeUndefined();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');
    expect(told(f, 's-new')).toEqual([NEW_LEAD]);
    expect(told(f, 's-main').at(-1)).toBe(MOVED_BY_START);
  });

  it("join over a lead that's gone: the asker hears it leads, and the gone one is told nothing", async () => {
    const f = setUpLeads();
    await f.service.setCoordinator(paths.repo, 's-main');
    f.members.splice(
      f.members.findIndex((m) => m.sessionId === 's-main'),
      1,
    );
    f.notices.length = 0;
    expect(await f.service.join(paths.repo, 'task-t1-2-b', 's-new')).toBeUndefined();
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-new');
    expect(f.notices).toEqual([{ to: 's-new', text: NEW_LEAD }]);
  });

  it("a check over a lead that's gone: no one leads, and no one is told", async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    f.members.splice(
      f.members.findIndex((m) => m.sessionId === 's-main'),
      1,
    );
    f.notices.length = 0;
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(told(f, 's-main')).toEqual([]);
    expect(f.notes.at(-1)).toBe(
      "The lead is gone: this repo's branches merge one at a time again.",
    );
  });

  // T7-49: the end notice names the batch's own mode; a full-auto batch's said semi-auto.
  for (const mode of ['manual', 'semi-auto', 'full-auto'] as const) {
    it(`the batch's end: its ${mode} lead hears it, naming its mode (T7-49)`, async () => {
      const f = setUpLeads();
      await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
      if (mode !== 'manual') expect(await f.service.setMode(paths.repo, 's-main', mode)).toBe(true);
      f.notices.length = 0;
      endWorker(f);
      await f.service.check();
      expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
      const named = mode === 'manual' ? '' : `, and its ${mode} with it`;
      expect(told(f, 's-main')).toEqual([
        `Your batch is done${named}: you are no longer this repo's lead. The next session to start plan items leads the next batch.`,
      ]);
      expect(f.notes.at(-1)).toBe(
        `This batch is done: Session 4 is no longer this repo's lead${mode === 'manual' ? '' : `, and its ${mode} ended with it`}.`,
      );
      expectShortNotices(f);
    });
  }

  it("the batch's end: a closed lead is told nothing, and leads nothing", async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    close(f, 's-main');
    f.notices.length = 0;
    endWorker(f);
    await f.service.check();
    expect(f.service.coordinatorOf(paths.repo)).toBeUndefined();
    expect(told(f, 's-main')).toEqual([]);
  });

  it('words the end of each mode in one line under the notice limit (T7-49)', () => {
    expect(doneNotice(undefined)).toBe(
      "Your batch is done: you are no longer this repo's lead. The next session to start plan items leads the next batch.",
    );
    expect(doneNotice('full-auto')).toContain(', and its full-auto with it:');
    expect(doneLine(undefined, 'semi-auto')).toBe(
      "This batch is done: its lead is no longer this repo's lead, and its semi-auto ended with it.",
    );
    for (const mode of [undefined, 'semi-auto', 'full-auto'] as const)
      expect(doneNotice(mode).length).toBeLessThanOrEqual(200);
  });

  // T5-102: a `/canopy:batch` start is refused while the lead is closed with branches to merge (`secondLead`).
  it('names a closed lead with branches of its batch to merge, and none that runs or has nothing left (T5-102)', async () => {
    const f = setUpLeads();
    expect(f.service.closedLead(paths.repo)).toBeUndefined(); // no lead
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    await f.service.join(paths.repo, 'task-t1-2-b', 's-main');
    expect(f.service.closedLead(paths.repo)).toBeUndefined(); // it runs
    close(f, 's-main');
    await f.service.check();
    expect(f.service.closedLead(paths.repo)).toEqual({ id: 's-main', name: 'Session 4', left: 2 });
  });

  it('names no closed lead once nothing of its batch is left to merge, as a start takes over (T5-102, T5-59)', async () => {
    const f = setUpLeads();
    await f.service.join(paths.repo, 'task-t1-1-a', 's-main');
    pushFile(join(paths.dir, 'wt-a'), 'task-t1-1-a', 'a.ts', 'a\n');
    await f.service.check(paths.repo);
    mergeOnOrigin('task-t1-1-a');
    close(f, 's-main');
    await f.service.check(paths.repo);
    expect(f.service.coordinatorOf(paths.repo)).toBe('s-main');
    expect(f.service.closedLead(paths.repo)).toBeUndefined();
  });
});
