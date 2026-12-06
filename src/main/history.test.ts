import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { History, PushStatus } from '../shared/api';
import { HistoryReader, parseCounts, parseDiffTree, parseLog, parseRefs } from './history';
import { commit, sh, useTempRepo } from './test-git';

const temp = useTempRepo();

function reader(folder = temp.repo): HistoryReader {
  return new HistoryReader((id) => (id === 's1' ? folder : undefined));
}

/** A bare repo beside the app as its `origin`, with `main` pushed and `origin/HEAD` set, as a clone has it. */
function withRemote(): string {
  const remote = join(temp.dir, 'remote.git');
  sh(temp.dir, 'init', '-q', '--bare', '-b', 'main', remote);
  sh(temp.repo, 'remote', 'add', 'origin', remote);
  sh(temp.repo, 'push', '-q', '-u', 'origin', 'main');
  sh(temp.repo, 'remote', 'set-head', 'origin', 'main');
  return remote;
}

/** A second clone of the remote, to push commits the app hasn't seen. */
function otherClone(remote: string): string {
  const other = join(temp.dir, 'other');
  sh(temp.dir, 'clone', '-q', remote, other);
  return other;
}

function listed(history: History): Extract<History, { kind: 'listed' }> {
  if (history.kind !== 'listed') throw new Error(`not listed: ${history.reason}`);
  return history;
}

function subjects(history: History): string[] {
  return listed(history).commits.map((c) => c.subject);
}

describe('parsers', () => {
  it('reads decorations as full refs, skipping a remote HEAD', () => {
    expect(
      parseRefs(
        'HEAD -> refs/heads/main, refs/remotes/origin/main, refs/remotes/origin/HEAD, tag: refs/tags/v1',
      ),
    ).toEqual([
      { name: 'refs/heads/main', kind: 'branch' },
      { name: 'refs/remotes/origin/main', kind: 'remote' },
      { name: 'refs/tags/v1', kind: 'tag' },
    ]);
    expect(parseRefs('')).toEqual([]);
    expect(parseRefs('HEAD')).toEqual([]);
  });

  it('reads counts as behind, then ahead', () => {
    expect(parseCounts('3\t1\n')).toEqual({ behind: 3, ahead: 1 });
    expect(parseCounts('')).toBeUndefined();
  });

  it('reads a log whose message holds the field separator', () => {
    const a = 'a'.repeat(40);
    const b = 'b'.repeat(40);
    const out = [
      [a, b, 'Ann', '100', 'HEAD -> refs/heads/main', 'Subject\n\nBody \x1f kept\n'].join('\x1f'),
      ['\n' + b, '', 'Bo', '50', '', 'First\n'].join('\x1f'),
      '',
    ].join('\0');
    expect(parseLog(out)).toEqual([
      {
        hash: a,
        parents: [b],
        author: 'Ann',
        time: 100,
        subject: 'Subject',
        message: 'Subject\n\nBody \x1f kept',
        refs: [{ name: 'refs/heads/main', kind: 'branch' }],
      },
      {
        hash: b,
        parents: [],
        author: 'Bo',
        time: 50,
        subject: 'First',
        message: 'First',
        refs: [],
      },
    ]);
  });

  it('reads diff-tree records, renames and submodules included', () => {
    const out = [
      ':100644 100644 aaa bbb M',
      'src/a b.ts',
      ':100644 100644 ccc ccc R100',
      'old.txt',
      'new.txt',
      ':000000 160000 000 ddd A',
      'vendor/lib',
      '',
    ].join('\0');
    expect(parseDiffTree(out)).toEqual([
      { letter: 'R', path: 'new.txt', oldPath: 'old.txt' },
      { letter: 'M', path: 'src/a b.ts' },
      { letter: 'A', path: 'vendor/lib', submodule: true },
    ]);
  });
});

describe('push status (P2)', () => {
  it('says why there is none: unknown, gone, not git, no commits', async () => {
    expect(await reader().pushStatus('nope')).toEqual({ kind: 'none', reason: 'unknown' });
    expect(await reader(join(temp.dir, 'missing')).pushStatus('s1')).toEqual({
      kind: 'none',
      reason: 'gone',
    });
    const plain = join(temp.dir, 'plain');
    mkdirSync(plain);
    expect(await reader(plain).pushStatus('s1')).toEqual({ kind: 'none', reason: 'not-git' });
    const empty = join(temp.dir, 'empty');
    mkdirSync(empty);
    sh(empty, 'init', '-q', '-b', 'main');
    expect(await reader(empty).pushStatus('s1')).toEqual({ kind: 'none', reason: 'empty' });
  });

  it('says a branch with no upstream is not published, and a detached HEAD is detached', async () => {
    expect(await reader().pushStatus('s1')).toEqual({
      kind: 'branch',
      branch: 'main',
      upstream: { kind: 'none' },
    });
    sh(temp.repo, 'checkout', '-q', '--detach');
    expect(await reader().pushStatus('s1')).toEqual({ kind: 'detached' });
  });

  it('counts commits to push and to pull against the last fetch, never fetching', async () => {
    const remote = withRemote();
    const status = (await reader().pushStatus('s1')) as Extract<PushStatus, { kind: 'branch' }>;
    expect(status.upstream).toEqual({ kind: 'tracking', name: 'origin/main', ahead: 0, behind: 0 });

    commit(temp.repo, 'mine');
    const other = otherClone(remote);
    commit(other, 'theirs');
    sh(other, 'push', '-q');
    // Not fetched yet: the remote's commit doesn't count.
    expect(await reader().pushStatus('s1')).toMatchObject({
      upstream: { kind: 'tracking', ahead: 1, behind: 0 },
    });
    const before = Date.now();
    sh(temp.repo, 'fetch', '-q');
    const fetched = (await reader().pushStatus('s1')) as Extract<PushStatus, { kind: 'branch' }>;
    expect(fetched.upstream).toEqual({
      kind: 'tracking',
      name: 'origin/main',
      ahead: 1,
      behind: 1,
    });
    expect(fetched.fetchedAt).toBeGreaterThanOrEqual(before - 2000);
  });

  it('counts what a first push would send on a branch that is not published', async () => {
    withRemote();
    sh(temp.repo, 'checkout', '-q', '-b', 'topic');
    commit(temp.repo, 'a');
    commit(temp.repo, 'b');
    expect(await reader().pushStatus('s1')).toMatchObject({
      branch: 'topic',
      upstream: { kind: 'none', unpushed: 2 },
    });
  });

  it('says an upstream whose remote branch is gone is gone', async () => {
    withRemote();
    sh(temp.repo, 'checkout', '-q', '-b', 'topic');
    sh(temp.repo, 'push', '-q', '-u', 'origin', 'topic');
    sh(temp.repo, 'push', '-q', 'origin', '--delete', 'topic');
    expect(await reader().pushStatus('s1')).toMatchObject({
      branch: 'topic',
      upstream: { kind: 'gone', name: 'origin/topic' },
    });
  });

  it('sees a fetch made from another worktree of the repo', async () => {
    withRemote();
    const tree = join(temp.dir, 'app-wt');
    sh(temp.repo, 'worktree', 'add', '-q', '-b', 'wt', tree);
    const before = Date.now();
    sh(temp.repo, 'fetch', '-q');
    expect((await reader(tree).pushStatus('s1')) as { fetchedAt?: number }).toMatchObject({
      fetchedAt: expect.any(Number) as number,
    });
    expect(
      ((await reader(tree).pushStatus('s1')) as { fetchedAt: number }).fetchedAt,
    ).toBeGreaterThanOrEqual(before - 2000);
  });
});

describe('history (P4)', () => {
  it('lists a linear history newest first, with HEAD and its branch', async () => {
    commit(temp.repo, 'two');
    commit(temp.repo, 'three');
    const history = listed(await reader().read('s1', 50));
    expect(history.commits.map((c) => c.subject)).toEqual(['three', 'two', 'one']);
    expect(history.head).toBe(sh(temp.repo, 'rev-parse', 'HEAD'));
    expect(history.current).toBe('refs/heads/main');
    expect(history.more).toBe(false);
    expect(history.commits[0]?.refs).toEqual([{ name: 'refs/heads/main', kind: 'branch' }]);
    expect(history.commits[2]?.parents).toEqual([]);
  });

  it('pages: a longer read starts with the shorter one, skipping none', async () => {
    for (const name of ['b', 'c', 'd', 'e']) commit(temp.repo, name);
    const first = listed(await reader().read('s1', 2));
    expect(first.more).toBe(true);
    const longer = listed(await reader().read('s1', 4));
    expect(longer.commits.slice(0, 2)).toEqual(first.commits);
    expect(new Set(longer.commits.map((c) => c.hash)).size).toBe(4);
    expect(listed(await reader().read('s1', 50)).commits).toHaveLength(5);
  });

  it("shows a branch against its upstream and the repo's default branch", async () => {
    withRemote();
    sh(temp.repo, 'checkout', '-q', '-b', 'topic');
    commit(temp.repo, 'pushed');
    sh(temp.repo, 'push', '-q', '-u', 'origin', 'topic');
    commit(temp.repo, 'to push');
    sh(temp.repo, 'checkout', '-q', 'main');
    commit(temp.repo, 'on main');
    sh(temp.repo, 'push', '-q');
    sh(temp.repo, 'checkout', '-q', 'topic');

    const history = listed(await reader().read('s1', 50));
    expect(history.current).toBe('refs/heads/topic');
    expect(history.upstream?.ref).toBe('refs/remotes/origin/topic');
    expect(history.base).toBe('refs/remotes/origin/main');
    expect(history.mergeBase).toBe(sh(temp.repo, 'rev-parse', 'origin/topic'));
    expect(subjects(history).sort()).toEqual(['on main', 'one', 'pushed', 'to push']);
    expect(history.status).toMatchObject({ upstream: { kind: 'tracking', ahead: 1, behind: 0 } });
  });

  it('lists a merge with both parents', async () => {
    sh(temp.repo, 'checkout', '-q', '-b', 'side');
    commit(temp.repo, 'side');
    sh(temp.repo, 'checkout', '-q', 'main');
    commit(temp.repo, 'main');
    sh(temp.repo, 'merge', '-q', '--no-ff', '-m', 'merge side', 'side');
    const history = listed(await reader().read('s1', 50));
    expect(history.commits[0]?.subject).toBe('merge side');
    expect(history.commits[0]?.parents).toHaveLength(2);
  });

  it('says an empty repo has no history', async () => {
    const empty = join(temp.dir, 'empty');
    mkdirSync(empty);
    sh(empty, 'init', '-q', '-b', 'main');
    expect(await reader(empty).read('s1', 50)).toEqual({ kind: 'none', reason: 'empty' });
  });
});

describe("a commit's files and sides (P6, ADR 0013 amended)", () => {
  it('lists what a commit changed against its first parent, and each side', async () => {
    writeFileSync(join(temp.repo, 'edit.txt'), 'before\n');
    writeFileSync(join(temp.repo, 'gone.txt'), 'bye\n');
    writeFileSync(join(temp.repo, 'move.txt'), 'a long enough line to be found as a rename\n');
    sh(temp.repo, 'add', '.');
    sh(temp.repo, 'commit', '-q', '-m', 'setup');
    writeFileSync(join(temp.repo, 'edit.txt'), 'after\n');
    rmSync(join(temp.repo, 'gone.txt'));
    mkdirSync(join(temp.repo, 'dir'));
    renameSync(join(temp.repo, 'move.txt'), join(temp.repo, 'dir', 'moved.txt'));
    writeFileSync(join(temp.repo, 'new.txt'), 'hello\n');
    sh(temp.repo, 'add', '-A');
    sh(temp.repo, 'commit', '-q', '-m', 'work');

    const r = reader();
    const hash = listed(await r.read('s1', 50)).commits[0]?.hash ?? '';
    expect(await r.files('s1', hash)).toEqual({
      kind: 'listed',
      files: [
        { letter: 'R', path: 'dir/moved.txt', oldPath: 'move.txt' },
        { letter: 'M', path: 'edit.txt' },
        { letter: 'D', path: 'gone.txt' },
        { letter: 'A', path: 'new.txt' },
      ],
      more: 0,
    });
    expect(await r.diff({ sessionId: 's1', hash, path: 'edit.txt' })).toEqual({
      kind: 'text',
      original: 'before\n',
      modified: 'after\n',
    });
    expect(await r.diff({ sessionId: 's1', hash, path: 'new.txt' })).toEqual({
      kind: 'text',
      original: '',
      modified: 'hello\n',
    });
    expect(await r.diff({ sessionId: 's1', hash, path: 'gone.txt' })).toEqual({
      kind: 'text',
      original: 'bye\n',
      modified: '',
    });
    expect(await r.diff({ sessionId: 's1', hash, path: 'dir/moved.txt' })).toMatchObject({
      kind: 'text',
    });
  });

  it("lists a root commit's files as added", async () => {
    const r = reader();
    const hash = listed(await r.read('s1', 50)).commits[0]?.hash ?? '';
    expect(await r.files('s1', hash)).toEqual({
      kind: 'listed',
      files: [{ letter: 'A', path: 'one' }],
      more: 0,
    });
    expect(await r.diff({ sessionId: 's1', hash, path: 'one' })).toEqual({
      kind: 'text',
      original: '',
      modified: 'one',
    });
  });

  it('refuses a commit it did not list, and a file not in the commit’s list', async () => {
    const r = reader();
    const listedHash = sh(temp.repo, 'rev-parse', 'HEAD');
    commit(temp.repo, 'later');
    const later = sh(temp.repo, 'rev-parse', 'HEAD');
    await r.read('s1', 1);
    expect(await r.files('s1', listedHash)).toEqual({ kind: 'none', reason: 'stale' });
    expect(await r.files('s1', 'HEAD')).toEqual({ kind: 'none', reason: 'stale' });
    expect(await r.files('s1', '--output=/tmp/x')).toEqual({ kind: 'none', reason: 'stale' });
    expect(await r.files('other', later)).toEqual({ kind: 'none', reason: 'stale' });
    // Files not yet listed for the commit, or never in it.
    expect(await r.diff({ sessionId: 's1', hash: later, path: 'later' })).toEqual({
      kind: 'none',
      reason: 'stale',
    });
    await r.files('s1', later);
    for (const path of ['one', '../later', 'later/..', '-p']) {
      expect(await r.diff({ sessionId: 's1', hash: later, path })).toEqual({
        kind: 'none',
        reason: 'stale',
      });
    }
    expect(await r.diff({ sessionId: 's1', hash: later, path: 'later' })).toMatchObject({
      kind: 'text',
    });
  });
});
