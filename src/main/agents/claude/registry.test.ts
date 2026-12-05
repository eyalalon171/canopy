import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findLiveSession, readRegistryStatus, registryDir } from './registry';

describe('registryDir', () => {
  it("uses CLAUDE_CONFIG_DIR when set, Claude Code's default otherwise", () => {
    expect(registryDir({ CLAUDE_CONFIG_DIR: '/x/claude' })).toBe('/x/claude/sessions');
    expect(registryDir({})).toBe(join(homedir(), '.claude', 'sessions'));
    expect(registryDir({ CLAUDE_CONFIG_DIR: '' })).toBe(join(homedir(), '.claude', 'sessions'));
  });
});

describe('readRegistryStatus', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-registry-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const write = (pid: number, text: string): void => {
    writeFileSync(join(dir, `${String(pid)}.json`), text);
  };

  it("reads the status of the session's own entry", async () => {
    write(42, JSON.stringify({ sessionId: 's1', status: 'busy', other: 'ignored' }));
    expect(await readRegistryStatus(dir, 42, 's1')).toBe('busy');
  });

  it('says missing when there is no entry', async () => {
    expect(await readRegistryStatus(dir, 43, 's1')).toBe('missing');
  });

  it('ignores an entry that belongs to another session (a reused pid)', async () => {
    write(44, JSON.stringify({ sessionId: 'someone-else', status: 'idle' }));
    expect(await readRegistryStatus(dir, 44, 's1')).toBeUndefined();
  });

  it('says nothing for unreadable JSON or a status that is not a string', async () => {
    write(45, '{"sessionId":"s1","sta');
    expect(await readRegistryStatus(dir, 45, 's1')).toBeUndefined();
    write(46, JSON.stringify({ sessionId: 's1', status: 3 }));
    expect(await readRegistryStatus(dir, 46, 's1')).toBeUndefined();
  });

  it('passes an unknown status through for the rule to ignore', async () => {
    write(47, JSON.stringify({ sessionId: 's1', status: 'something-new' }));
    expect(await readRegistryStatus(dir, 47, 's1')).toBe('something-new');
  });
});

describe('findLiveSession', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-registry-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** A pid that was alive and has exited. */
  const deadPid = (): number => {
    const child = spawnSync('/bin/sh', ['-c', 'echo $$'], { encoding: 'utf8' });
    return Number(child.stdout.trim());
  };

  it('finds a live process running the conversation', async () => {
    writeFileSync(join(dir, `${String(process.pid)}.json`), JSON.stringify({ sessionId: 's1' }));
    expect(await findLiveSession(dir, 's1')).toBe(process.pid);
    expect(await findLiveSession(dir, 's2')).toBeUndefined();
  });

  it('ignores an entry a killed process left behind', async () => {
    writeFileSync(join(dir, `${String(deadPid())}.json`), JSON.stringify({ sessionId: 's1' }));
    expect(await findLiveSession(dir, 's1')).toBeUndefined();
  });

  it('reads only <pid>.json entries, and copes with no folder or a half-written entry', async () => {
    writeFileSync(join(dir, `${String(process.pid)}.key`), JSON.stringify({ sessionId: 's1' }));
    writeFileSync(join(dir, `${String(process.pid)}.json`), '{"sessionId":"s');
    expect(await findLiveSession(dir, 's1')).toBeUndefined();
    expect(await findLiveSession(join(dir, 'none'), 's1')).toBeUndefined();
  });
});
