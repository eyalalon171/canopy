/** Main's calls to start from the plan (sprint 5.2), against real git and a real repo list. */
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import type { PlanStartRequest } from '../../shared/api';
import type { PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import { RepoStore } from '../repo-store';
import { DEFAULT_SETTINGS } from '../settings-store';
import { currentBranch } from '../git';
import { commit, sh, useTempRepo } from '../test-git';
import type { PlansService } from './service';
import {
  isPlanStartRequest,
  planPlaces,
  preparePlanStart,
  hasTaskCommand,
  promptFor,
  saveSetupScript,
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
    path: 'docs/roadmap.md',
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
      folder: 'app-5.2',
      branchExists: false,
      base: { label: 'main', commit: sh(paths.repo, 'rev-parse', 'HEAD') },
      place: 'worktree',
    });
  });

  it('follows the repo’s choice over the app-wide one, and offers the worktree already on the branch first', async () => {
    await store.setStartIn(paths.repo, 'task', 'ask');
    expect(await planPlaces(host, paths.repo, { kind: 'task', id: 'T1-10' })).toMatchObject({
      branch: 'task-t1-10-permission-light',
      folder: 'app-t1-10',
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
  it('makes a new worktree on the item’s branch at the base, in a folder named from its id, adds it, and marks it for setup', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    const result = await preparePlanStart(host, request({ baseCommit: base }));
    const folder = join(paths.dir, 'app-5.2');
    expect(result).toEqual({
      kind: 'ready',
      folder,
      worktree: { path: folder, name: 'app-5.2', branch: 'sprint-5.2-start-from-plan' },
    });
    expect(await currentBranch(folder)).toBe('sprint-5.2-start-from-plan');
    expect(store.marks(paths.repo)?.added).toEqual([folder]);
    expect(made).toEqual([folder]);
  });

  it('takes a name typed over the branch’s for both branch and folder, checked as any new worktree’s', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    expect(
      await preparePlanStart(host, request({ name: 'my-name', baseCommit: base })),
    ).toMatchObject({
      kind: 'ready',
      worktree: { path: join(paths.dir, 'app-my-name'), branch: 'my-name' },
    });
    expect(await preparePlanStart(host, request({ name: 'main', baseCommit: base }))).toEqual({
      kind: 'refused',
      reason: 'A branch named “main” already exists.',
    });
  });

  it('checks out the item’s branch when it exists with no worktree, rather than cutting it again', async () => {
    sh(paths.repo, 'branch', 'sprint-5.2-start-from-plan');
    const places = await planPlaces(host, paths.repo, { kind: 'sprint', id: '5.2' });
    expect(places).toMatchObject({ branchExists: true });
    const result = await preparePlanStart(host, request({}));
    expect(result).toMatchObject({
      kind: 'ready',
      worktree: { path: join(paths.dir, 'app-5.2'), branch: 'sprint-5.2-start-from-plan' },
    });
  });

  it('still names a base when the item’s branch exists, for a name typed over it', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    sh(paths.repo, 'branch', 'sprint-5.2-start-from-plan');
    const places = await planPlaces(host, paths.repo, { kind: 'sprint', id: '5.2' });
    expect(places).toMatchObject({ branchExists: true, base: { label: 'main', commit: base } });
    expect(
      await preparePlanStart(host, request({ name: 'my-name', baseCommit: base })),
    ).toMatchObject({
      kind: 'ready',
      worktree: { path: join(paths.dir, 'app-my-name'), branch: 'my-name' },
    });
  });

  it('names a deleted worktree folder that still holds the item’s branch, and refuses to check it out (5.5)', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    const gone = join(paths.dir, 'app-gone');
    sh(paths.repo, 'worktree', 'add', '-q', '-b', 'sprint-5.2-start-from-plan', gone);
    rmSync(gone, { recursive: true });
    const places = await planPlaces(host, paths.repo, { kind: 'sprint', id: '5.2' });
    expect(places).toMatchObject({ branchExists: true, staleFolder: 'app-gone' });
    expect(places).not.toHaveProperty('existing');
    expect(await preparePlanStart(host, request({}))).toEqual({
      kind: 'refused',
      reason:
        'sprint-5.2-start-from-plan is still checked out in app-gone, a folder that’s gone: git worktree prune clears it.',
    });
    expect(
      await preparePlanStart(host, request({ name: 'my-name', baseCommit: base })),
    ).toMatchObject({ kind: 'ready', worktree: { branch: 'my-name' } });
  });

  it('refuses when the id’s folder is taken, naming it, and makes no branch', async () => {
    const base = sh(paths.repo, 'rev-parse', 'HEAD');
    mkdirSync(join(paths.dir, 'app-t1-10'));
    expect(
      await preparePlanStart(
        host,
        request({ item: { kind: 'task', id: 'T1-10' }, baseCommit: base }),
      ),
    ).toEqual({
      kind: 'refused',
      reason: 'A folder named “app-t1-10” already exists beside the repo.',
    });
    expect(sh(paths.repo, 'branch', '--list')).toBe('* main');
    expect(made).toEqual([]);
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

  it('starts in the repo’s own folder when it has the branch, for a repo listed through a link (T5-85)', async () => {
    // git spells the repo's own folder by its real path, the list here through `via`, as macOS's `/var` is a link.
    symlinkSync(paths.dir, join(paths.dir, 'via'));
    const linked = join(paths.dir, 'via', 'app');
    const viaStore = new RepoStore(join(paths.dir, 'data-via', 'repos.json'));
    await viaStore.load();
    await viaStore.add({ path: linked, name: 'app' });
    const plans = { repoPlan: () => host.plans.repoPlan(paths.repo) } as unknown as PlansService;
    const viaHost: PlanStartHost = { ...host, repos: () => viaStore, plans };
    sh(paths.repo, 'switch', '-q', '-c', 'sprint-5.2-start-from-plan');
    expect(
      await preparePlanStart(viaHost, request({ repoPath: linked, place: 'existing' })),
    ).toEqual({ kind: 'ready', folder: linked });
    expect(viaStore.marks(linked)).toEqual({ added: [], dismissed: [] });
  });

  it('starts in a worktree on the branch by its row’s spelling, for a repo listed through a link (T5-94)', async () => {
    symlinkSync(paths.dir, join(paths.dir, 'via'));
    const linked = join(paths.dir, 'via', 'app');
    const viaStore = new RepoStore(join(paths.dir, 'data-via', 'repos.json'));
    await viaStore.load();
    await viaStore.add({ path: linked, name: 'app' });
    const plans = { repoPlan: () => host.plans.repoPlan(paths.repo) } as unknown as PlansService;
    const viaHost: PlanStartHost = { ...host, repos: () => viaStore, plans };
    // git lists it by its real path; its row has the spelling Canopy made it by.
    sh(
      paths.repo,
      'worktree',
      'add',
      '-q',
      '-b',
      'sprint-5.2-start-from-plan',
      join(paths.dir, 'wt'),
    );
    const row = join(paths.dir, 'via', 'wt');
    await viaStore.mark(linked, [row], 'added');
    expect(
      await preparePlanStart(viaHost, request({ repoPath: linked, place: 'existing' })),
    ).toEqual({
      kind: 'ready',
      folder: row,
      worktree: { path: row, name: 'wt', branch: 'sprint-5.2-start-from-plan' },
    });
    expect(viaStore.marks(linked)).toEqual({ added: [row], dismissed: [] });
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
    expect(existsSync(join(paths.dir, 'app-t9-9'))).toBe(false);
  });
});

// T5-82: *Start* from *Plans* on a branch name `origin` has, as last fetched, with a session's start's check (5.24, P10).
describe('a start from the plan on a name origin has (T5-82)', () => {
  const planned = 'sprint-5.2-start-from-plan';
  const sprintRef = { kind: 'sprint', id: '5.2' } as const;
  const origin = () => join(paths.dir, 'origin.git');

  /** A bare `origin` with `main`, and `name` on it at main's commit (merged) or one past it, fetched. */
  function originWith(at: 'merged' | 'unmerged', name = planned): string {
    const { dir, repo } = paths;
    if (!existsSync(origin())) {
      sh(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
      sh(repo, 'remote', 'add', 'origin', origin());
      sh(repo, 'push', '-q', 'origin', 'main');
    }
    if (at === 'unmerged') {
      sh(repo, 'switch', '-q', '-c', `work-${name}`);
      commit(repo, `${name}.ts`);
      sh(repo, 'push', '-q', 'origin', `work-${name}:refs/heads/${name}`);
      sh(repo, 'switch', '-q', 'main');
      sh(repo, 'branch', '-q', '-D', `work-${name}`);
    } else sh(repo, 'push', '-q', 'origin', `main:refs/heads/${name}`);
    sh(repo, 'fetch', '-q', 'origin');
    return sh(repo, 'rev-parse', `origin/${name}`);
  }
  const onOrigin = (name: string) => sh(origin(), 'branch', '--list', name) !== '';

  /** The places main gives, then the request the menu sends from them, as `PlanStartMenu` builds it. */
  async function fromMenu(ticked: boolean, name?: string): Promise<PlanStartRequest> {
    const places = await planPlaces(host, paths.repo, sprintRef);
    if (places.kind !== 'places' || places.base === undefined) throw new Error('no places');
    return request({
      baseCommit: places.base.commit,
      ...(name === undefined ? {} : { name }),
      ...(ticked && places.origin !== undefined ? { deleteOrigin: places.origin.commit } : {}),
    });
  }

  it('shows a merged copy with its tick, and ticked, deletes it and starts on the plan’s name', async () => {
    const sha = originWith('merged');
    expect(await planPlaces(host, paths.repo, sprintRef)).toMatchObject({
      kind: 'places',
      place: 'worktree',
      origin: {
        commit: sha,
        merged: true,
        fallback: `${planned}-2`,
        line: `origin has ${planned} already, merged (at ${sha.slice(0, 7)}): ticked below, that copy is deleted and the session starts on ${planned}; unticked, on ${planned}-2.`,
        tick: `Also delete its copy on origin with git push --delete (merged, at ${sha.slice(0, 7)})`,
      },
    });
    const folder = join(paths.dir, 'app-5.2');
    expect(await preparePlanStart(host, await fromMenu(true))).toEqual({
      kind: 'ready',
      folder,
      worktree: { path: folder, name: 'app-5.2', branch: planned },
    });
    expect(onOrigin(planned)).toBe(false);
  });

  it('unticked, keeps the merged copy and starts on the next free name, in the item’s folder', async () => {
    originWith('merged');
    expect(await preparePlanStart(host, await fromMenu(false))).toMatchObject({
      kind: 'ready',
      worktree: { name: 'app-5.2', branch: `${planned}-2` },
    });
    expect(onOrigin(planned)).toBe(true);
  });

  it('offers no tick for an unmerged copy, and skips a -2 that origin has too', async () => {
    const sha = originWith('unmerged');
    originWith('merged', `${planned}-2`);
    const places = await planPlaces(host, paths.repo, sprintRef);
    expect(places).toMatchObject({
      origin: {
        commit: sha,
        merged: false,
        fallback: `${planned}-3`,
        line: `origin has ${planned} already, with commits not merged (at ${sha.slice(0, 7)}): the session starts on ${planned}-3.`,
      },
    });
    expect(places.kind === 'places' && places.origin?.tick).toBe(undefined);
    expect(await preparePlanStart(host, await fromMenu(false))).toMatchObject({
      kind: 'ready',
      worktree: { branch: `${planned}-3` },
    });
    expect(onOrigin(planned)).toBe(true);
  });

  it('ticked, starts on the plan’s name when origin’s host had deleted the copy already (T5-88)', async () => {
    originWith('merged');
    const ticked = await fromMenu(true);
    // The host deletes the merged branch itself; this clone's last fetch still has it.
    sh(origin(), 'branch', '-q', '-D', planned);
    expect(await preparePlanStart(host, ticked)).toMatchObject({
      kind: 'ready',
      worktree: { name: 'app-5.2', branch: planned },
    });
    expect(onOrigin(planned)).toBe(false);
  });

  it('refuses a ticked delete whose lease fails, making nothing and keeping the copy', async () => {
    originWith('merged');
    const ticked = await fromMenu(true);
    // Someone pushes to origin's copy after the menu showed it; this clone hasn't fetched it.
    sh(paths.dir, 'clone', '-q', origin(), 'other');
    const other = join(paths.dir, 'other');
    sh(other, 'switch', '-q', planned);
    commit(other, 'more.ts');
    sh(other, 'push', '-q', 'origin', planned);
    const result = await preparePlanStart(host, ticked);
    expect(result).toMatchObject({ kind: 'refused' });
    expect(result.kind === 'refused' && result.reason).toMatch(
      new RegExp(
        `^Its copy on origin is kept: git push said .+ Nothing was made: untick it to start on ${planned}-2\\.$`,
      ),
    );
    expect(onOrigin(planned)).toBe(true);
    expect(existsSync(join(paths.dir, 'app-5.2'))).toBe(false);
    expect(sh(paths.repo, 'branch', '--list')).toBe('* main');
    expect(made).toEqual([]);
  });

  it('refuses a ticked delete of a copy that moved since the menu, as fetched', async () => {
    originWith('merged');
    const ticked = await fromMenu(true);
    sh(paths.repo, 'switch', '-q', '-c', 'later');
    commit(paths.repo, 'later.ts');
    sh(paths.repo, 'push', '-q', 'origin', `later:${planned}`);
    sh(paths.repo, 'switch', '-q', 'main');
    sh(paths.repo, 'branch', '-q', '-D', 'later');
    sh(paths.repo, 'fetch', '-q', 'origin');
    const result = await preparePlanStart(host, ticked);
    expect(result.kind === 'refused' && result.reason).toMatch(
      new RegExp(
        `^origin’s copy of ${planned} changed since the menu showed it, so it is kept\\. origin has ${planned} already, with commits not merged`,
      ),
    );
    expect(onOrigin(planned)).toBe(true);
    expect(made).toEqual([]);
  });

  it('refuses a typed name origin has, naming a free one, and says nothing for a name it hasn’t', async () => {
    originWith('merged', 'my-name');
    expect(await preparePlanStart(host, await fromMenu(false, 'my-name'))).toEqual({
      kind: 'refused',
      reason: `origin has my-name already (at ${sh(paths.repo, 'rev-parse', '--short=7', 'origin/my-name')}): type another name, such as my-name-2.`,
    });
    expect(await planPlaces(host, paths.repo, sprintRef)).not.toHaveProperty('origin');
    expect(made).toEqual([]);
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
    // T5-82: the ticked copy's commit, never a ref.
    expect(isPlanStartRequest({ ...request({}), deleteOrigin: 'a'.repeat(40) })).toBe(true);
    expect(isPlanStartRequest({ ...request({}), deleteOrigin: 'main' })).toBe(false);
  });

  it('derives the prompt from the plan, and nothing for an item no longer there', async () => {
    expect(await promptFor(host, paths.repo, { kind: 'sprint', id: '5.2' })).toBe(
      '/sprint-start 5.2',
    );
    expect(await promptFor(host, paths.repo, { kind: 'task', id: 'T1-10' })).toBe(
      'Work on T1-10 (its row in docs/roadmap.md)',
    );
    await store.setPlan(paths.repo, { kind: 'canopy', path: 'docs/roadmap.md' });
    expect(await promptFor(host, paths.repo, { kind: 'task', id: 'T1-10' })).toBe(
      'Work on T1-10 (its row in docs/roadmap.md)',
    );
    expect(await promptFor(host, paths.repo, { kind: 'sprint', id: '1.1' })).toBeUndefined();
  });

  it('types /task start for a task where the session’s folder has a task command or skill, or the plugin is on (5.5)', async () => {
    const t = { kind: 'task', id: 'T1-10' } as const;
    const wt = join(paths.dir, 'wt');
    mkdirSync(join(wt, '.claude', 'skills', 'task'), { recursive: true });
    writeFileSync(join(wt, '.claude', 'skills', 'task', 'SKILL.md'), '');
    expect(await promptFor(host, paths.repo, t, wt)).toBe('/task start T1-10');
    const wt2 = join(paths.dir, 'wt2');
    mkdirSync(join(wt2, '.claude', 'commands'), { recursive: true });
    writeFileSync(join(wt2, '.claude', 'commands', 'task.md'), '');
    expect(await hasTaskCommand(wt2)).toBe(true);
    expect(await hasTaskCommand(paths.repo)).toBe(false);
    mkdirSync(join(paths.repo, '.claude', 'commands', 'task.md'), { recursive: true });
    expect(await hasTaskCommand(paths.repo)).toBe(false); // a folder named task.md isn't a command
    mkdirSync(join(paths.repo, '.claude', 'commands'), { recursive: true });
    writeFileSync(join(paths.repo, '.claude', 'commands', 'other.md'), '');
    expect(await promptFor(host, paths.repo, t)).toBe('Work on T1-10 (its row in docs/roadmap.md)');
    const plugin: PlanStartHost = {
      ...host,
      promptOptions: () => Promise.resolve({ commandPrefix: 'canopy:' }),
    };
    expect(await promptFor(plugin, paths.repo, t)).toBe('/canopy:task start T1-10');
    expect(await promptFor(plugin, paths.repo, { kind: 'sprint', id: '5.2' })).toBe(
      '/canopy:sprint-start 5.2',
    );
  });
});

// T5-63
describe('saveSetupScript', () => {
  it('keeps the text of the version turned on, and forgets it when turned off', async () => {
    mkdirSync(join(paths.repo, '.canopy'), { recursive: true });
    writeFileSync(join(paths.repo, '.canopy/setup.sh'), '#!/bin/sh\necho one\n', { mode: 0o755 });
    expect(await saveSetupScript(store, paths.repo, '.canopy/setup.sh')).toBeUndefined();
    expect(store.setupTrusted(paths.repo, '.canopy/setup.sh')).toBe('#!/bin/sh\necho one\n');
    expect(await saveSetupScript(store, paths.repo, undefined)).toBeUndefined();
    expect(store.setupTrusted(paths.repo, '.canopy/setup.sh')).toBeUndefined();
  });

  it('refuses a script whose text can’t be kept, and checks the path first', async () => {
    mkdirSync(join(paths.repo, '.canopy'), { recursive: true });
    writeFileSync(join(paths.repo, '.canopy/setup'), Buffer.from([0x7f, 0x45, 0x00]), {
      mode: 0o755,
    });
    expect(await saveSetupScript(store, paths.repo, '.canopy/setup')).toBe(
      'Canopy keeps the script’s text to show you when it changes, and .canopy/setup can’t be kept: it isn’t text.',
    );
    expect((await store.get(paths.repo))?.setupScript).toBeUndefined();
    expect(await saveSetupScript(store, paths.repo, '../x.sh')).toMatch(/inside the repo/);
    expect(await saveSetupScript(store, paths.repo, 3)).toBe('Bad request.');
    expect(await saveSetupScript(store, join(paths.dir, 'nope'), undefined)).toBe(
      'That repo isn’t in the list.',
    );
  });
});
