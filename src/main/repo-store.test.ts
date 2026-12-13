import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { RepoStore } from './repo-store';

/** How a repo with nothing set is shown to the window, from version 3 (`plan` from 4). */
const SHOWN = {
  found: 'show',
  collapsed: false,
  collapsedGroups: [],
  plan: { kind: 'none' },
} as const;

/** How a repo with nothing set is saved, from version 3. */
const FRESH = { ...SHOWN, added: [], dismissed: [] } as const;

describe('RepoStore', () => {
  let dir = '';
  let file = '';
  let app = '';
  let lib = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-repos-'));
    file = join(dir, 'data', 'repos.json');
    app = join(dir, 'app');
    lib = join(dir, 'lib');
    mkdirSync(app);
    mkdirSync(lib);
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('starts empty when there is no file', async () => {
    expect(await new RepoStore(file).load()).toEqual({ repos: [] });
  });

  it('keeps repos across a restart, in the order they were added, privately', async () => {
    const store = new RepoStore(file);
    await store.load();
    expect(await store.add({ path: lib, name: 'lib' })).toBe(true);
    expect(await store.add({ path: app, name: 'app' })).toBe(true);
    expect(await store.add({ path: lib, name: 'lib' })).toBe(false);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      version: 4,
      repos: [
        { path: lib, name: 'lib', worktrees: 'ask', ...FRESH },
        { path: app, name: 'app', worktrees: 'ask', ...FRESH },
      ],
    });

    const again = await new RepoStore(file).load();
    expect(again.repos.map((r) => r.name)).toEqual(['lib', 'app']);
    // No temporary files are left beside it.
    expect(readdirSync(join(dir, 'data'))).toEqual(['repos.json']);
  });

  it('removes a repo from the list without touching its folder', async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    await store.remove(app);
    expect((await new RepoStore(file).load()).repos).toEqual([]);
    expect(statSync(app).isDirectory()).toBe(true);
  });

  it('marks a repo with an origin, asking only about a folder that is there (T5-28)', async () => {
    const asked: string[] = [];
    const store = new RepoStore(
      file,
      () => Promise.resolve(undefined),
      (path) => {
        asked.push(path);
        return path === app ? Promise.resolve(true) : Promise.reject(new Error('no git'));
      },
    );
    await store.load();
    await store.add({ path: app, name: 'app' });
    await store.add({ path: lib, name: 'lib' });
    await store.add({ path: join(dir, 'gone'), name: 'gone' });
    expect((await store.list()).map((r) => [r.name, r.origin, r.missing])).toEqual([
      ['app', true, undefined],
      ['lib', undefined, undefined],
      ['gone', undefined, true],
    ]);
    expect([...asked].sort()).toEqual([app, lib].sort());
  });

  it('marks a repo whose folder is gone as missing', async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    rmSync(app, { recursive: true });
    expect((await new RepoStore(file).load()).repos).toEqual([
      { path: app, name: 'app', worktrees: 'ask', ...SHOWN, missing: true },
    ]);
  });

  it('sets a corrupt file aside, keeps it, and starts empty', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(file, '{"version":1,"repos":[{"pa');
    const loaded = await new RepoStore(file).load();
    expect(loaded.repos).toEqual([]);
    expect(loaded.warning).toMatch(/set aside as repos\.json\.corrupt-/);
    const aside = readdirSync(join(dir, 'data')).find((f) => f.startsWith('repos.json.corrupt-'));
    expect(aside).toBeDefined();
    expect(readFileSync(join(dir, 'data', aside ?? ''), 'utf8')).toBe('{"version":1,"repos":[{"pa');
  });

  it('treats valid JSON of the wrong shape as corrupt', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(file, JSON.stringify({ version: 1, repos: [{ path: 3 }] }));
    expect((await new RepoStore(file).load()).warning).toMatch(/set aside/);
  });

  it('treats a version-2 repo without a valid worktree choice as corrupt', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({ version: 2, repos: [{ path: app, name: 'app', worktrees: 'sometimes' }] }),
    );
    expect((await new RepoStore(file).load()).warning).toMatch(/set aside/);
  });

  it('keeps a repo’s plan source, and treats a version-4 file with a bad one as corrupt', async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    expect(await store.setPlan(app, { kind: 'canopy', path: 'docs/roadmap.md' })).toBe(true);
    expect(await store.setPlan(lib, { kind: 'none' })).toBe(false);
    expect((await new RepoStore(file).load()).repos[0]?.plan).toEqual({
      kind: 'canopy',
      path: 'docs/roadmap.md',
    });
    for (const plan of [
      { kind: 'canopy', path: '../x.md' },
      { kind: 'canopy' },
      { kind: 'other' },
      undefined,
    ]) {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as { repos: Record<string, unknown>[] };
      writeFileSync(file, JSON.stringify({ version: 4, repos: [{ ...saved.repos[0], plan }] }));
      expect((await new RepoStore(file).load()).warning).toMatch(/set aside/);
      writeFileSync(file, JSON.stringify(saved));
    }
  });

  it('treats a version-3 repo without its found-worktrees choice or lists as corrupt', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({ version: 3, repos: [{ path: app, name: 'app', worktrees: 'ask' }] }),
    );
    expect((await new RepoStore(file).load()).warning).toMatch(/set aside/);
  });

  it('reads a version-1 file as "ask" and "show", and writes version 4 on the next save', async () => {
    mkdirSync(join(dir, 'data'));
    const v1 = JSON.stringify({ version: 1, repos: [{ path: app, name: 'app' }] });
    writeFileSync(file, v1);
    const store = new RepoStore(file);
    expect((await store.load()).repos).toEqual([
      { path: app, name: 'app', worktrees: 'ask', ...SHOWN },
    ]);
    // Loading alone changes nothing on disk.
    expect(readFileSync(file, 'utf8')).toBe(v1);
    await store.add({ path: lib, name: 'lib' });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      version: 4,
      repos: [
        { path: app, name: 'app', worktrees: 'ask', ...FRESH },
        { path: lib, name: 'lib', worktrees: 'ask', ...FRESH },
      ],
    });
  });

  it('reads a version-2 file with each choice kept, and nothing added or dismissed', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({ version: 2, repos: [{ path: app, name: 'app', worktrees: 'always' }] }),
    );
    const store = new RepoStore(file);
    expect((await store.load()).repos).toEqual([
      { path: app, name: 'app', worktrees: 'always', ...SHOWN },
    ]);
    expect(store.marks(app)).toEqual({ added: [], dismissed: [] });
  });

  it("keeps each repo's found-worktrees choice and its added and dismissed worktrees (sprint 2.4, P8)", async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    const [one, two, three] = ['/w/one', '/w/two', '/w/three'];
    expect(await store.setFound(app, 'add')).toBe(true);
    expect(await store.mark(app, [one, two], 'added')).toBe(true);
    expect(await store.mark(app, [three], 'dismissed')).toBe(true);
    // A folder is in one list at most: dismissing an added one moves it.
    expect(await store.mark(app, [two], 'dismissed')).toBe(true);
    expect(await store.mark(join(dir, 'unknown'), [one], 'added')).toBe(false);
    expect(await store.setFound(join(dir, 'unknown'), 'hide')).toBe(false);
    const again = new RepoStore(file);
    await again.load();
    expect(again.marks(app)).toEqual({ added: [one], dismissed: [three, two] });
    expect(again.marks(lib)).toBeUndefined();
    expect((await again.get(app))?.found).toBe('add');
  });

  it('keeps what is collapsed in the sidebar across a restart (sprint 2.4, P13)', async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    expect(await store.setCollapsed(app, true)).toBe(true);
    expect(await store.setCollapsed(app, true, app)).toBe(true);
    expect(await store.setCollapsed(app, true, '/w/fix')).toBe(true);
    expect(await store.setCollapsed(app, false, app)).toBe(true);
    expect(await store.setCollapsed(join(dir, 'unknown'), true)).toBe(false);
    const again = new RepoStore(file);
    await again.load();
    expect(await again.get(app)).toMatchObject({ collapsed: true, collapsedGroups: ['/w/fix'] });
  });

  it('reads a version-3 repo without its collapsed state as nothing collapsed', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({
        version: 3,
        repos: [
          { path: app, name: 'app', worktrees: 'ask', found: 'hide', added: [], dismissed: [] },
        ],
      }),
    );
    expect((await new RepoStore(file).load()).repos).toEqual([
      {
        path: app,
        name: 'app',
        worktrees: 'ask',
        found: 'hide',
        collapsed: false,
        collapsedGroups: [],
        plan: { kind: 'none' },
      },
    ]);
  });

  it("keeps each repo's worktree choice across a restart", async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    await store.add({ path: lib, name: 'lib' });
    expect(await store.setWorktrees(app, 'always')).toBe(true);
    expect(await store.setWorktrees(lib, 'never')).toBe(true);
    expect(await store.setWorktrees(join(dir, 'unknown'), 'never')).toBe(false);
    const again = new RepoStore(file);
    await again.load();
    expect((await again.list()).map((r) => [r.name, r.worktrees])).toEqual([
      ['app', 'always'],
      ['lib', 'never'],
    ]);
    expect(await again.get(lib)).toEqual({
      path: lib,
      name: 'lib',
      worktrees: 'never',
      ...SHOWN,
    });
  });

  it('folds a saved worktree into its repo on load, keeping its place and choice', async () => {
    const wtA = join(dir, 'app-fix');
    const wtB = join(dir, 'app-docs');
    const other = join(dir, 'other-wt');
    for (const folder of [wtA, wtB, other]) mkdirSync(folder);
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({
        version: 2,
        repos: [
          { path: wtA, name: 'app-fix', worktrees: 'always' },
          { path: lib, name: 'lib', worktrees: 'ask' },
          // A second worktree of the same repo, and one whose repo is listed already: both go.
          { path: wtB, name: 'app-docs', worktrees: 'never' },
          { path: other, name: 'other-wt', worktrees: 'ask' },
        ],
      }),
    );
    const worktreeOf: Record<string, { path: string; name: string }> = {
      [wtA]: { path: app, name: 'app' },
      [wtB]: { path: app, name: 'app' },
      [other]: { path: lib, name: 'lib' },
    };
    const store = new RepoStore(file, (path) => Promise.resolve(worktreeOf[path]));
    expect((await store.load()).repos).toEqual([
      { path: app, name: 'app', worktrees: 'always', ...SHOWN },
      { path: lib, name: 'lib', worktrees: 'ask', ...SHOWN },
    ]);
    // Saved at once, and the worktree folders are untouched.
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      version: 4,
      repos: [{ path: app }, { path: lib }],
    });
    for (const folder of [wtA, wtB, other]) expect(statSync(folder).isDirectory()).toBe(true);
  });

  it('leaves a saved folder that is gone, without asking git about it', async () => {
    const store = new RepoStore(file, () => Promise.reject(new Error('not asked')));
    await store.load();
    await store.add({ path: app, name: 'app' });
    rmSync(app, { recursive: true });
    const seen: string[] = [];
    const again = new RepoStore(file, (path) => {
      seen.push(path);
      return Promise.resolve(undefined);
    });
    expect((await again.load()).repos).toEqual([
      { path: app, name: 'app', worktrees: 'ask', ...SHOWN, missing: true },
    ]);
    expect(seen).toEqual([]);
  });

  it("keeps a repo's start-in choices and setup script, optional, with no new version (sprint 5.2)", async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    await store.setStartIn(app, 'task', 'folder');
    await store.setStartIn(app, 'sprint', 'ask');
    await store.setSetupScript(app, '.canopy/setup.sh');
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { version: number; repos: unknown[] };
    expect(saved.version).toBe(4);
    expect(saved.repos[0]).toMatchObject({
      startIn: { tasks: 'folder', sprints: 'ask' },
      setupScript: '.canopy/setup.sh',
    });
    expect((await new RepoStore(file).load()).repos[0]).toMatchObject({
      startIn: { tasks: 'folder', sprints: 'ask' },
      setupScript: '.canopy/setup.sh',
    });

    // Back to the app-wide choice, and off: the fields go.
    await store.setStartIn(app, 'task', undefined);
    await store.setStartIn(app, 'sprint', undefined);
    await store.setSetupScript(app, undefined);
    const repo = (await store.list())[0];
    expect(repo).not.toHaveProperty('startIn');
    expect(repo).not.toHaveProperty('setupScript');
  });

  it('keeps the setup script’s trusted text beside it, never shown to the window, and forgets it when off (T5-63)', async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    await store.setSetupScript(app, '.canopy/setup.sh', '#!/bin/sh\necho one\n');
    expect(store.setupTrusted(app, '.canopy/setup.sh')).toBe('#!/bin/sh\necho one\n');
    expect(store.setupTrusted(app, 'other.sh')).toBeUndefined();
    expect((await store.list())[0]).not.toHaveProperty('setupTrusted');
    const again = new RepoStore(file);
    await again.load();
    expect(again.setupTrusted(app, '.canopy/setup.sh')).toBe('#!/bin/sh\necho one\n');

    // Trusted again only while it's still the repo's script.
    expect(await store.trustSetup(app, '.canopy/setup.sh', '#!/bin/sh\necho two\n')).toBe(true);
    expect(await store.trustSetup(app, 'other.sh', 'x')).toBe(false);
    expect(store.setupTrusted(app, '.canopy/setup.sh')).toBe('#!/bin/sh\necho two\n');

    // A new path with no text, and off: the text goes.
    await store.setSetupScript(app, 'other.sh');
    expect(store.setupTrusted(app, 'other.sh')).toBeUndefined();
    await store.setSetupScript(app, '.canopy/setup.sh', 'x');
    await store.setSetupScript(app, undefined);
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { repos: object[] };
    expect(saved.repos[0]).not.toHaveProperty('setupTrusted');
  });

  it('reads trusted text with no script, or with a NUL, as absent (T5-63)', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({
        version: 4,
        repos: [
          { path: app, name: 'app', worktrees: 'ask', ...FRESH, setupTrusted: 'x' },
          {
            path: join(dir, 'b'),
            name: 'b',
            worktrees: 'ask',
            ...FRESH,
            setupScript: 's.sh',
            setupTrusted: 'a\u0000b',
          },
        ],
      }),
    );
    const store = new RepoStore(file);
    await store.load();
    expect(store.setupTrusted(join(dir, 'b'), 's.sh')).toBeUndefined();
    await store.setWorkflow(app, true);
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { repos: object[] };
    expect(saved.repos[0]).not.toHaveProperty('setupTrusted');
    expect(saved.repos[1]).not.toHaveProperty('setupTrusted');
  });

  it('reads a start-in choice or setup script that doesn’t check out as absent, keeping the repo', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({
        version: 4,
        repos: [
          {
            path: app,
            name: 'app',
            worktrees: 'ask',
            ...FRESH,
            startIn: { sprints: 'somewhere', tasks: 'folder' },
            setupScript: '../outside.sh',
          },
        ],
      }),
    );
    const repo = (await new RepoStore(file).load()).repos[0];
    expect(repo?.startIn).toEqual({ tasks: 'folder' });
    expect(repo).not.toHaveProperty('setupScript');
  });

  it("keeps a repo's other plans and where it looks for them, optional, with no new version (sprint 5.13)", async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    await store.setPlan(app, { kind: 'canopy', path: 'docs/roadmap.md' });
    await store.setMorePlans(app, [{ path: 'ops/roadmap.md', key: 'ops' }]);
    await store.setPlanSearch(app, 'docs');
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { version: number; repos: unknown[] };
    expect(saved.version).toBe(4);
    // The first plan stays as a Canopy one sprint older reads it: `plan` alone, with its two keys.
    expect(saved.repos[0]).toMatchObject({
      plan: { kind: 'canopy', path: 'docs/roadmap.md' },
      morePlans: [{ path: 'ops/roadmap.md', key: 'ops' }],
      planSearch: 'docs',
    });
    expect((await new RepoStore(file).load()).repos[0]).toMatchObject({
      morePlans: [{ path: 'ops/roadmap.md', key: 'ops' }],
      planSearch: 'docs',
    });

    await store.setMorePlans(app, []);
    await store.setPlanSearch(app, undefined);
    const repo = (await store.list())[0];
    expect(repo).not.toHaveProperty('morePlans');
    expect(repo).not.toHaveProperty('planSearch');
  });

  it('reads other plans or a search folder that don’t check out as absent, keeping the repo', async () => {
    mkdirSync(join(dir, 'data'));
    writeFileSync(
      file,
      JSON.stringify({
        version: 4,
        repos: [
          {
            path: app,
            name: 'app',
            worktrees: 'ask',
            ...FRESH,
            plan: { kind: 'canopy', path: 'docs/roadmap.md' },
            morePlans: [
              { path: 'ops/roadmap.md', key: 'ops' },
              { path: '../outside.md', key: 'out' },
              { path: 'docs/roadmap.md', key: 'first' },
              { path: 'infra.md', key: 'ops' },
            ],
            planSearch: '../outside',
          },
          { path: lib, name: 'lib', worktrees: 'ask', ...FRESH, morePlans: 'junk' },
        ],
      }),
    );
    const repos = (await new RepoStore(file).load()).repos;
    expect(repos[0]?.morePlans).toEqual([{ path: 'ops/roadmap.md', key: 'ops' }]);
    expect(repos[0]).not.toHaveProperty('planSearch');
    expect(repos[1]).not.toHaveProperty('morePlans');
  });

  it('never overwrites a file from a newer Canopy', async () => {
    mkdirSync(join(dir, 'data'));
    // A newer shape that this version can't read must still be left alone, not set aside.
    const future = JSON.stringify({ version: 5, repositories: { a: 1 } });
    writeFileSync(file, future);
    const store = new RepoStore(file);
    const loaded = await store.load();
    expect(loaded.warning).toMatch(/newer version of Canopy/);
    await store.add({ path: app, name: 'app' });
    expect(readFileSync(file, 'utf8')).toBe(future);
    expect((await store.list()).map((r) => r.name)).toEqual(['app']);
    expect(readdirSync(join(dir, 'data'))).toEqual(['repos.json']);
  });
});

// The workflow plugin (sprint 5.3)
describe('RepoStore: the workflow plugin', () => {
  let dir = '';
  let file = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-repos-workflow-'));
    file = join(dir, 'repos.json');
    mkdirSync(join(dir, 'app'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('is off by default, kept per repo across a restart, and written only when on', async () => {
    const store = new RepoStore(file);
    await store.load();
    const app = join(dir, 'app');
    await store.add({ path: app, name: 'app' });
    expect(store.workflow(app)).toBe(false);
    expect((await store.get(app))?.workflow).toBeUndefined();
    expect(await store.setWorkflow(app, true)).toBe(true);
    expect(await store.setWorkflow(join(dir, 'other'), true)).toBe(false);

    const again = new RepoStore(file);
    await again.load();
    expect(again.workflow(app)).toBe(true);
    expect((await again.get(app))?.workflow).toBe(true);

    await again.setWorkflow(app, false);
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { repos: Record<string, unknown>[] };
    expect(saved.repos[0]).not.toHaveProperty('workflow');
  });

  it('reads a version-4 file without it as off, and treats a bad value as corrupt', async () => {
    const app = join(dir, 'app');
    const repo = {
      path: app,
      name: 'app',
      worktrees: 'ask',
      ...{ found: 'show', added: [], dismissed: [] },
    };
    writeFileSync(
      file,
      JSON.stringify({ version: 4, repos: [{ ...repo, plan: { kind: 'none' } }] }),
    );
    const store = new RepoStore(file);
    expect((await store.load()).repos).toHaveLength(1);
    expect(store.workflow(app)).toBe(false);

    writeFileSync(
      file,
      JSON.stringify({ version: 4, repos: [{ ...repo, plan: { kind: 'none' }, workflow: 'yes' }] }),
    );
    const bad = await new RepoStore(file).load();
    expect(bad.repos).toHaveLength(0);
    expect(bad.warning).toMatch(/set aside/);
  });
});

// Issues (sprint 5.8)
describe('RepoStore: issues', () => {
  let dir = '';
  let file = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-repos-issues-'));
    file = join(dir, 'repos.json');
    mkdirSync(join(dir, 'app'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('is off by default, kept per repo across a restart, and written only when on', async () => {
    const store = new RepoStore(file);
    await store.load();
    const app = join(dir, 'app');
    await store.add({ path: app, name: 'app' });
    expect(store.issues(app)).toBe(false);
    expect((await store.get(app))?.issues).toBeUndefined();
    expect(await store.setIssues(app, true)).toBe(true);
    expect(await store.setIssues(join(dir, 'other'), true)).toBe(false);

    const again = new RepoStore(file);
    await again.load();
    expect(again.issues(app)).toBe(true);
    expect((await again.get(app))?.issues).toBe(true);
    expect(again.workflow(app)).toBe(false);

    await again.setIssues(app, false);
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { repos: Record<string, unknown>[] };
    expect(saved.repos[0]).not.toHaveProperty('issues');
  });

  it('treats a bad value as corrupt', async () => {
    const app = join(dir, 'app');
    writeFileSync(
      file,
      JSON.stringify({
        version: 4,
        repos: [
          {
            path: app,
            name: 'app',
            worktrees: 'ask',
            found: 'show',
            added: [],
            dismissed: [],
            plan: { kind: 'none' },
            issues: 'yes',
          },
        ],
      }),
    );
    const bad = await new RepoStore(file).load();
    expect(bad.repos).toHaveLength(0);
    expect(bad.warning).toMatch(/set aside/);
  });
});

// A session in each added worktree (sprint 5.14, P4)
describe('RepoStore: the old *Start a session in a new worktree* (sprint 5.14, taken out in 5.22)', () => {
  let dir = '';
  let file = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-repos-new-worktree-'));
    file = join(dir, 'repos.json');
    mkdirSync(join(dir, 'app'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads a file that has it, whatever its value, and drops it on the next save (P6)', async () => {
    const app = join(dir, 'app');
    const repo = {
      path: app,
      name: 'app',
      worktrees: 'ask',
      found: 'add',
      added: [],
      dismissed: [],
      plan: { kind: 'none' },
    };
    for (const value of [false, 'no']) {
      writeFileSync(
        file,
        JSON.stringify({ version: 4, repos: [{ ...repo, newWorktreeSession: value }] }),
      );
      const store = new RepoStore(file);
      const loaded = await store.load();
      expect(loaded.repos).toHaveLength(1);
      expect(loaded.warning).toBeUndefined();
      expect(loaded.repos[0]).not.toHaveProperty('newWorktreeSession');
      await store.setCollapsed(app, true);
      const saved = JSON.parse(readFileSync(file, 'utf8')) as { repos: Record<string, unknown>[] };
      expect(saved.repos[0]).not.toHaveProperty('newWorktreeSession');
    }
  });
});
