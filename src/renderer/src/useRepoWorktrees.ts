/**
 * Each repo's worktrees, as main lists them from git with their marks (sprint 2.4, P8): read when the window gains
 * focus, every 10 s while it has it, and on `refresh` (after the user adds or dismisses one, or a session starts in
 * one). One read per repo at a time: a slow `git worktree list` is skipped over, not queued.
 */
import { useEffect, useState } from 'react';

import type { Repo, RepoWorktree } from '../../shared/api';

/** How often each repo's worktrees are read while the window has focus. */
export const WORKTREES_POLL_MS = 10_000;

export function useRepoWorktrees(
  repos: readonly Repo[],
  focused: boolean,
): {
  listed: Readonly<Record<string, readonly RepoWorktree[]>>;
  refresh: () => void;
} {
  const [listed, setListed] = useState<Readonly<Record<string, readonly RepoWorktree[]>>>({});
  const [tick, setTick] = useState(0);
  // A repo whose folder is gone has nothing to list; a changed `found` choice changes what main gives.
  const key = repos
    .filter((r) => r.missing !== true)
    .map((r) => `${r.path}\0${r.found}`)
    .join('\0\0');

  useEffect(() => {
    if (key === '') return;
    const paths = key.split('\0\0').map((entry) => entry.slice(0, entry.indexOf('\0')));
    let live = true;
    const reading = new Set<string>();
    const readNow = () => {
      for (const path of paths) {
        if (reading.has(path)) continue;
        reading.add(path);
        void window.canopy
          .repoWorktrees(path)
          .then((worktrees) => {
            if (!live) return;
            setListed((all) =>
              Object.fromEntries([
                ...Object.entries(all).filter(([p]) => p !== path),
                ...(worktrees === undefined ? [] : [[path, worktrees] as const]),
              ]),
            );
          })
          .finally(() => {
            reading.delete(path);
          });
      }
    };
    readNow();
    const timer = focused ? setInterval(readNow, WORKTREES_POLL_MS) : undefined;
    return () => {
      live = false;
      if (timer !== undefined) clearInterval(timer);
    };
  }, [key, focused, tick]);

  return {
    listed,
    refresh: () => {
      setTick((n) => n + 1);
    },
  };
}
