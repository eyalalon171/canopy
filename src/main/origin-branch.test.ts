/** The next free name after a branch `origin` has (sprint 5.24, P10), and its end when none can be (T5-82). */
import { describe, expect, it } from 'vitest';

import type { GitRun } from './asks/remove-worktree';
import { NEXT_FREE_TRIES, nextFree, type OriginWorld } from './origin-branch';

/** More calls than any finite search makes: a stub that gets them throws, so a loop fails the test, not hangs it. */
const LOOPED = 10 * NEXT_FREE_TRIES;

/** A world whose `checkName` is `refuse`, counted, and whose `origin` has the branches named. */
function world(refuse: (name: string) => string | undefined, onOrigin: readonly string[] = []) {
  const calls = { checkName: 0 };
  const w: OriginWorld = {
    checkName: (_repo, name) => {
      if (++calls.checkName > LOOPED) throw new Error('looped');
      return Promise.resolve(refuse(name));
    },
    git: (_folder, args): Promise<GitRun> => {
      const ref = args.at(-1) ?? '';
      const name = ref.replace(/^refs\/remotes\/origin\//, '').replace(/\^\{commit\}$/, '');
      return Promise.resolve(
        onOrigin.includes(name)
          ? { ok: true, out: 'c0ffee'.padEnd(40, '0') }
          : { ok: false, error: '' },
      );
    },
  };
  return { w, calls };
}

describe('nextFree', () => {
  it('skips a name taken here and one origin has', async () => {
    const { w } = world(
      (name) => (name === 'x-2' ? `A branch named “${name}” already exists.` : undefined),
      ['x-3'],
    );
    expect(await nextFree(w, '/r', 'x', '/r-x')).toBe('x-4');
  });

  it('gives up at once when the folder is taken, as no name can then be used (T5-82)', async () => {
    const folder = 'A folder named “app-t1-1” already exists beside the repo.';
    const { w, calls } = world(() => folder);
    await expect(nextFree(w, '/r', 'x', '/app-t1-1')).rejects.toThrow(
      `No name after x can be used: ${folder}`,
    );
    expect(calls.checkName).toBe(2);
  });

  it('gives up after its tries when every name is taken (T5-82)', async () => {
    const { w, calls } = world((name) => `A branch named “${name}” already exists.`);
    await expect(nextFree(w, '/r', 'x', '/r-x')).rejects.toThrow(
      `No name after x is free: x-2 to x-${String(1 + NEXT_FREE_TRIES)} are all taken, here or on origin.`,
    );
    expect(calls.checkName).toBe(NEXT_FREE_TRIES);
  });
});
