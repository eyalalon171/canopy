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
    await store.add({ path: lib, name: 'lib' });
    await store.add({ path: app, name: 'app' });
    await store.add({ path: lib, name: 'lib' });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      repos: [
        { path: lib, name: 'lib' },
        { path: app, name: 'app' },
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

  it('marks a repo whose folder is gone as missing', async () => {
    const store = new RepoStore(file);
    await store.load();
    await store.add({ path: app, name: 'app' });
    rmSync(app, { recursive: true });
    expect((await new RepoStore(file).load()).repos).toEqual([
      { path: app, name: 'app', missing: true },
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

  it('never overwrites a file from a newer Canopy', async () => {
    mkdirSync(join(dir, 'data'));
    // A newer shape that this version can't read must still be left alone, not set aside.
    const future = JSON.stringify({ version: 2, repositories: { a: 1 } });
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
