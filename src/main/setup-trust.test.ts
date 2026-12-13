import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { RepoStore } from './repo-store';
import { readSetupState, SetupAsks, trustShownSetup } from './setup-trust';

const SCRIPT = '.canopy/setup.sh';
const ONE = '#!/bin/sh\necho one\n';
const TWO = '#!/bin/sh\necho two\n';

describe('SetupAsks (sprint 5.26, P1)', () => {
  it('a trust takes each ask of the same repo, script and shown text, and leaves the rest waiting', () => {
    const asks = new SetupAsks();
    asks.set('a', { repoPath: '/r', script: SCRIPT, shown: TWO });
    asks.set('b', { repoPath: '/r', script: SCRIPT, shown: TWO });
    asks.set('other-text', { repoPath: '/r', script: SCRIPT, shown: ONE });
    asks.set('other-repo', { repoPath: '/s', script: SCRIPT, shown: TWO });
    asks.set('other-script', { repoPath: '/r', script: 'setup.sh', shown: TWO });
    asks.set('unshown', { repoPath: '/r', script: SCRIPT });

    expect(asks.takeShown('/r', SCRIPT, TWO)).toEqual(['a', 'b']);
    expect(asks.get('a')).toBeUndefined();
    expect(asks.get('b')).toBeUndefined();
    for (const id of ['other-text', 'other-repo', 'other-script', 'unshown'])
      expect(asks.get(id)).toBeDefined();
    // Taken once: a second trust of the same text answers nothing more.
    expect(asks.takeShown('/r', SCRIPT, TWO)).toEqual([]);
  });

  it('Run once and Skip answer only their own ask', () => {
    const asks = new SetupAsks();
    asks.set('a', { repoPath: '/r', script: SCRIPT, shown: TWO });
    asks.set('b', { repoPath: '/r', script: SCRIPT, shown: TWO });
    // `answerSetup` deletes the ask it answers, whatever the answer; only a trust takes others.
    expect(asks.delete('a')).toBe(true);
    expect(asks.get('b')).toEqual({ repoPath: '/r', script: SCRIPT, shown: TWO });
  });
});

describe('the setup script from the repo settings (sprint 5.26, P2–P4)', () => {
  let dir = '';
  let repo = '';
  let store: RepoStore;

  const write = (text: string) => {
    writeFileSync(join(repo, SCRIPT), text);
    chmodSync(join(repo, SCRIPT), 0o755);
  };

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-setup-trust-'));
    repo = join(dir, 'repo');
    mkdirSync(join(repo, '.canopy'), { recursive: true });
    write(ONE);
    store = new RepoStore(join(dir, 'data', 'repos.json'));
    await store.load();
    await store.add({ path: repo, name: 'repo' });
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('readSetupState', () => {
    it('is off with no script, and for a repo that isn’t listed', async () => {
      expect(await readSetupState(store, repo)).toEqual({ kind: 'off' });
      expect(await readSetupState(store, join(dir, 'elsewhere'))).toEqual({ kind: 'off' });
    });

    it('is trusted while the file holds the trusted text', async () => {
      await store.setSetupScript(repo, SCRIPT, ONE);
      expect(await readSetupState(store, repo)).toEqual({ kind: 'trusted', script: SCRIPT });
    });

    it('is changed once the file changed, with the change from the trusted text', async () => {
      await store.setSetupScript(repo, SCRIPT, ONE);
      write(TWO);
      expect(await readSetupState(store, repo)).toEqual({
        kind: 'changed',
        change: { script: SCRIPT, trusted: ONE, current: TWO },
      });
    });

    it('is changed, with no trusted text, for a script turned on before T5-63', async () => {
      await store.setSetupScript(repo, SCRIPT);
      expect(await readSetupState(store, repo)).toEqual({
        kind: 'changed',
        change: { script: SCRIPT, current: ONE },
      });
    });

    it('is unreadable when the file can’t be run or shown', async () => {
      await store.setSetupScript(repo, SCRIPT, ONE);
      chmodSync(join(repo, SCRIPT), 0o644);
      expect(await readSetupState(store, repo)).toMatchObject({
        kind: 'unreadable',
        script: SCRIPT,
        reason: expect.stringMatching(/executable/) as unknown,
      });
      write('#!/bin/sh\n\0\n');
      expect(await readSetupState(store, repo)).toMatchObject({
        kind: 'unreadable',
        reason: expect.stringMatching(/can’t be shown/) as unknown,
      });
      rmSync(join(repo, SCRIPT));
      expect(await readSetupState(store, repo)).toMatchObject({ kind: 'unreadable' });
    });
  });

  describe('trustShownSetup', () => {
    it('keeps the shown text as the trusted version, which then reads as trusted', async () => {
      await store.setSetupScript(repo, SCRIPT, ONE);
      write(TWO);
      expect(await trustShownSetup(store, repo, SCRIPT, TWO)).toEqual({
        kind: 'trusted',
        repoPath: repo,
      });
      expect(store.setupTrusted(repo, SCRIPT)).toBe(TWO);
      expect(await readSetupState(store, repo)).toEqual({ kind: 'trusted', script: SCRIPT });
    });

    it('is refused when the file changed since it was read, with the new change', async () => {
      await store.setSetupScript(repo, SCRIPT, ONE);
      write(TWO);
      const three = '#!/bin/sh\necho three\n';
      write(three);
      expect(await trustShownSetup(store, repo, SCRIPT, TWO)).toEqual({
        kind: 'changed',
        state: { kind: 'changed', change: { script: SCRIPT, trusted: ONE, current: three } },
      });
      expect(store.setupTrusted(repo, SCRIPT)).toBe(ONE);
    });

    it('is refused when the script isn’t the repo’s, or the repo isn’t listed', async () => {
      await store.setSetupScript(repo, SCRIPT, ONE);
      writeFileSync(join(repo, 'other.sh'), TWO);
      chmodSync(join(repo, 'other.sh'), 0o755);
      expect(await trustShownSetup(store, repo, 'other.sh', TWO)).toEqual({
        kind: 'refused',
        reason: 'That isn’t the repo’s setup script.',
      });
      expect(await trustShownSetup(store, join(dir, 'elsewhere'), SCRIPT, ONE)).toMatchObject({
        kind: 'refused',
      });
      expect(store.setupTrusted(repo, SCRIPT)).toBe(ONE);
    });
  });
});
