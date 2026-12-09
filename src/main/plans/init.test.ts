/** Starting a plan for a repo with none (sprint 5.9), against a real repo list and real files. */
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { RepoStore } from '../repo-store';
import { useTempRepo } from '../test-git';
import { noPlanState, PLAN_INIT_COMMAND, planInitPrompt, planInitPromptFor } from './init';
import { suggestsPlan } from './ipc';

const paths = useTempRepo();
let store: RepoStore;

const ROADMAP = '# Plan\n\n## Phase overview\n\n## Execution queue\n';

function writeRoadmap(text: string): void {
  mkdirSync(join(paths.repo, 'docs'), { recursive: true });
  writeFileSync(join(paths.repo, 'docs', 'roadmap.md'), text);
}

beforeEach(async () => {
  store = new RepoStore(join(paths.dir, 'data', 'repos.json'));
  await store.load();
  await store.add({ path: paths.repo, name: 'app' });
});

describe('noPlanState', () => {
  it('is none with nothing at the default path, so Start a plan shows', async () => {
    expect(await noPlanState(store, paths.repo)).toBe('none');
  });

  it('is format once a roadmap in the format is there, uncommitted, as the skill leaves it', async () => {
    writeRoadmap(ROADMAP);
    expect(await noPlanState(store, paths.repo)).toBe('format');
    expect(await suggestsPlan(store, paths.repo)).toBe(true);
  });

  it('is other for a file not in the format, which the skill would refuse to overwrite', async () => {
    writeRoadmap('# Roadmap\n\n- ship it\n');
    expect(await noPlanState(store, paths.repo)).toBe('other');
    expect(await suggestsPlan(store, paths.repo)).toBe(false);
  });

  it('is other for a link at the path, which is never followed', async () => {
    writeFileSync(join(paths.dir, 'elsewhere.md'), ROADMAP);
    mkdirSync(join(paths.repo, 'docs'));
    symlinkSync(join(paths.dir, 'elsewhere.md'), join(paths.repo, 'docs', 'roadmap.md'));
    expect(await noPlanState(store, paths.repo)).toBe('other');
  });

  it("reads the source's own path when it's on, whose file may be missing", async () => {
    await store.setPlan(paths.repo, { kind: 'canopy', path: 'plan/ROADMAP.md' });
    writeRoadmap(ROADMAP);
    expect(await noPlanState(store, paths.repo)).toBe('none');
    expect(await suggestsPlan(store, paths.repo)).toBe(false);
    mkdirSync(join(paths.repo, 'plan'));
    writeFileSync(join(paths.repo, 'plan', 'ROADMAP.md'), ROADMAP);
    expect(await noPlanState(store, paths.repo)).toBe('format');
  });

  it('is undefined for a repo not listed, or one whose folder is gone', async () => {
    expect(await noPlanState(store, join(paths.dir, 'nope'))).toBeUndefined();
    rmSync(paths.repo, { recursive: true });
    const reloaded = new RepoStore(join(paths.dir, 'data', 'repos.json'));
    await reloaded.load();
    expect(await noPlanState(reloaded, paths.repo)).toBeUndefined();
  });
});

describe('planInitPrompt', () => {
  it('is the prefixed skill alone with no source, or the default path', () => {
    expect(planInitPrompt({ kind: 'none' })).toBe('/canopy:plan-init');
    expect(planInitPrompt({ kind: 'canopy', path: 'docs/roadmap.md' })).toBe(PLAN_INIT_COMMAND);
  });

  it("names a source's other path, so the skill writes where Canopy reads", () => {
    expect(planInitPrompt({ kind: 'canopy', path: 'plan/ROADMAP.md' })).toBe(
      '/canopy:plan-init plan/ROADMAP.md',
    );
  });

  it('leaves out a path main would refuse, or one with a space', () => {
    expect(planInitPrompt({ kind: 'canopy', path: '../roadmap.md' })).toBe(PLAN_INIT_COMMAND);
    expect(planInitPrompt({ kind: 'canopy', path: 'my plan.md' })).toBe(PLAN_INIT_COMMAND);
    expect(planInitPrompt({ kind: 'canopy', path: 'a\r/b.md' })).toBe(PLAN_INIT_COMMAND);
  });
});

describe('planInitPromptFor', () => {
  it('types the skill in the repo’s own folder once its Workflow plugin is on', async () => {
    expect(await planInitPromptFor(store, paths.repo, paths.repo)).toBeUndefined();
    await store.setWorkflow(paths.repo, true);
    expect(await planInitPromptFor(store, paths.repo, paths.repo)).toBe('/canopy:plan-init');
  });

  it('types nothing in another folder, or for a repo not listed', async () => {
    await store.setWorkflow(paths.repo, true);
    expect(await planInitPromptFor(store, paths.repo, join(paths.dir, 'app-1'))).toBeUndefined();
    expect(
      await planInitPromptFor(store, join(paths.dir, 'nope'), join(paths.dir, 'nope')),
    ).toBeUndefined();
  });
});
