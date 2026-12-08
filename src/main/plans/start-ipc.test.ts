/** Main's calls to start from the plan (sprint 5.2), against real git and a real repo list. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import type { PlanStartRequest } from '../../shared/api';
import type { PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import { RepoStore } from '../repo-store';
import { DEFAULT_SETTINGS } from '../settings-store';
import { currentBranch } from '../git';
import { sh, useTempRepo } from '../test-git';
import type { PlansService } from './service';
import {
  isPlanStartRequest,
  planPlaces,
  preparePlanStart,
  promptFor,
  type PlanStartHost,
} from './start-ipc';

const paths = useTempRepo();

const sprint: PlanSprint = {
  id: '5.2',
  slug: 'start-from-plan',
  phase: '5',
  status: { mark: 'planned', note: '' },
  notes: '',
  branch: 'sprint-5.2-start-from-plan',
  line: 1,
};
const task: PlanTask = {
  id: 'T1-10',
  phase: '1',
  text: 'Permission light',
  status: { mark: 'planned', note: '' },
  next: '',
  line: 2,
};

let store: RepoStore;
let made: string[] = [];
let host: PlanStartHost;

beforeEach(async () => {
  store = new RepoStore(join(paths.dir, 'data', 'repos.json'));
  await store.load();
  await store.add({ path: paths.repo, name: 'app' });
  made = [];
  const plan: RepoPlan = {
    kind: 'plan',
    repo: paths.repo,
    base: 'main',
    branches: [],
    phases: [],
    sprints: [{ row: sprint, branches: [] }],
    tasks: [{ row: task, branches: [] }],
    deferred: [],
    changelog: [],
    problems: [],
  };
  host = {
    handle: () => undefined,
    fromOurWindow: () => true,
    repos: () => store,
    settings: () => DEFAULT_SETTINGS,
    plans: {
      repoPlan: (path: string) => Promise.resolve(path === paths.repo ? plan : undefined),
    } as unknown as PlansService,
    madeWorktree: (folder) => made.push(folder),
  };
});

const request = (over: Partial<PlanStartRequest>): PlanStartRequest => ({
  repoPath: paths.repo,
  item: { kind: 'sprint', id: '5.2' },
  place: 'worktree',
  ...over,
});

describe('planPlaces', () => {
  it("names the item's branch, its base, and a new worktree by default", async () => {
    const places = await planPlaces(host, paths.repo, { kind: 'sprint', id: '5.2' });
    expect(places).toMatchObject({
      kind: 'places',
      label: '5.2 start-from-plan',
      branch: 'sprint-5.2-start-from-plan',
      branchExists: false,
      base: { label: 'main', commit: sh(paths.repo, 'rev-parse', 'HEAD') },
      place: 'worktree',
    });
  });

  it('follows the repo’s choice over the app-wide one, and offers the worktree already on the branch first', async () => {
    await store.setStartIn(paths.repo, 'task', 'ask');
    expect(await planPlaces(host, paths.repo, { kind: 'task', id: 'T1-10' })).toMatchObject({
      branch: 'task-t1-10-permission-light',
      place: 'ask',
    });
    sh(paths.repo, 'worktree', 'add', '-q', '-b', 'task-t1-10-other', join(paths.dir, 'wt'));
    expect(await planPlaces(host, paths.repo, { kind: 'task', id: 'T1-10' })).toMatchObject({
      branch: 'task-t1-10-other',
      existing: { path: join(paths.dir, 'wt'), branch: 'task-t1-10-other' },
      branchExists: false,
      place: 'existing',
    });
  });

  it('refuses an id that isn’t in the repo’s plan, and a repo that isn’t listed', async () => {
    expect(await planPlaces(host, paths.repo, { kind: 'sprint', id: '9.9' })).toEqual({
      kind: 'refused',
      reason: '9.9 isn’t an open item of app’s plan.',
    });
    expect(await planPlaces(host, '/elsewhere', { kind: 'sprint', id: '5.2' })).toMatchObject({
      kind: 'refused',
    });
  });
});

describe('preparePlanStart', () => {
  it('makes a new worktree on the item’s branch at the base, adds it, and marks it for setup', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    const result = await preparePlanStart(host, request({ baseCommit: base }));
    const folder = join(paths.dir, 'app-sprint-5.2-start-from-plan');
    expect(result).toEqual({
      kind: 'ready',
      folder,
      worktree: {
        path: folder,
        name: 'app-sprint-5.2-start-from-plan',
        branch: 'sprint-5.2-start-from-plan',
      },
    });
    expect(await currentBranch(folder)).toBe('sprint-5.2-start-from-plan');
    expect(store.marks(paths.repo)?.added).toEqual([folder]);
    expect(made).toEqual([folder]);
  });

  it('takes a name typed over the branch’s, checked as any new worktree’s', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    expect(
      await preparePlanStart(host, request({ name: 'my-name', baseCommit: base })),
    ).toMatchObject({ kind: 'ready', worktree: { branch: 'my-name' } });
    expect(await preparePlanStart(host, request({ name: 'main', baseCommit: base }))).toEqual({
      kind: 'refused',
      reason: 'A branch named “main” already exists.',
    });
  });

  it('checks out the item’s branch when it exists with no worktree, rather than cutting it again', async () => {
    sh(paths.repo, 'branch', 'sprint-5.2-start-from-plan');
    const places = await planPlaces(host, paths.repo, { kind: 'sprint', id: '5.2' });
    expect(places).toMatchObject({ branchExists: true });
    expect(places).not.toHaveProperty('base');
    const result = await preparePlanStart(host, request({}));
    expect(result).toMatchObject({
      kind: 'ready',
      worktree: { branch: 'sprint-5.2-start-from-plan' },
    });
  });

  it('starts in the repo’s folder or the worktree on the branch, making nothing', async () => {
    expect(await preparePlanStart(host, request({ place: 'folder' }))).toEqual({
      kind: 'ready',
      folder: paths.repo,
    });
    expect(await preparePlanStart(host, request({ place: 'existing' }))).toMatchObject({
      kind: 'refused',
    });
    sh(
      paths.repo,
      'worktree',
      'add',
      '-q',
      '-b',
      'sprint-5.2-start-from-plan',
      join(paths.dir, 'wt'),
    );
    expect(await preparePlanStart(host, request({ place: 'existing' }))).toMatchObject({
      kind: 'ready',
      folder: join(paths.dir, 'wt'),
    });
    expect(made).toEqual([]);
  });

  it('refuses an item not in the plan, leaving nothing behind', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    expect(
      await preparePlanStart(
        host,
        request({ item: { kind: 'task', id: 'T9-9' }, baseCommit: base }),
      ),
    ).toMatchObject({ kind: 'refused' });
    expect(sh(paths.repo, 'branch', '--list')).toBe('* main');
    expect(existsSync(join(paths.dir, 'app-task-t9-9'))).toBe(false);
  });
});

describe('requests and prompts', () => {
  it('checks what the window sends', () => {
    expect(isPlanStartRequest(request({}))).toBe(true);
    expect(isPlanStartRequest({ ...request({}), item: { kind: 'sprint', id: '5.2; rm' } })).toBe(
      false,
    );
    expect(isPlanStartRequest({ ...request({}), place: 'elsewhere' })).toBe(false);
    expect(isPlanStartRequest({ ...request({}), baseCommit: 'HEAD' })).toBe(false);
    expect(isPlanStartRequest({ ...request({}), name: 'x'.repeat(201) })).toBe(false);
  });

  it('derives the prompt from the plan, and nothing for an item no longer there', async () => {
    expect(await promptFor(host, paths.repo, { kind: 'sprint', id: '5.2' })).toBe(
      '/sprint-start 5.2',
    );
    expect(await promptFor(host, paths.repo, { kind: 'task', id: 'T1-10' })).toBe(
      'Work on T1-10: Permission light',
    );
    expect(await promptFor(host, paths.repo, { kind: 'sprint', id: '1.1' })).toBeUndefined();
  });
});
