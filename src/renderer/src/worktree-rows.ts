/**
 * Which of a repo's worktrees the sidebar shows, and how (sprint 2.4, P8). An added worktree is a row of its own, with
 * its sessions under it and its own *New session*. A new one, found in git, is a greyed row with *Add* and *Dismiss*
 * while the repo is set to show found worktrees. A worktree a session runs in always has a row, whatever its mark, so
 * no session is left without a place.
 */
import type { Repo, RepoWorktree } from '../../shared/api';
import { folderName, type SessionEntry } from './model';

export interface WorktreeRow {
  readonly path: string;
  /** The folder's name. */
  readonly name: string;
  /** Undefined when HEAD is detached or git no longer lists it. */
  readonly branch: string | undefined;
  /** The folder is gone, or is no longer one of the repo's worktrees: no session can start there. */
  readonly gone: boolean;
  readonly kind: 'added' | 'new';
}

/** The row's label: its branch, else its folder's name. */
export function rowLabel(row: WorktreeRow): string {
  return row.branch ?? row.name;
}

/** The repo's worktree rows, in git's order, then worktrees only its sessions know of. */
export function worktreeRows(
  repo: Repo,
  listed: readonly RepoWorktree[] | undefined,
  sessions: readonly SessionEntry[],
): WorktreeRow[] {
  const inRepo = sessions.filter((s) => s.repoPath === repo.path && s.folder !== repo.path);
  const hasSessions = (path: string) => inRepo.some((s) => s.folder === path);
  const rows: WorktreeRow[] = [];
  for (const w of listed ?? []) {
    const gone = w.missing === true;
    if (w.mark === 'added' || hasSessions(w.path)) {
      rows.push({ path: w.path, name: w.name, branch: w.branch, gone, kind: 'added' });
    } else if (w.mark === 'new' && repo.found === 'show' && !gone) {
      rows.push({ path: w.path, name: w.name, branch: w.branch, gone, kind: 'new' });
    }
  }
  for (const s of inRepo) {
    if (rows.some((r) => r.path === s.folder)) continue;
    rows.push({
      path: s.folder,
      name: folderName(s.folder),
      branch: s.branch,
      // Before the first listing arrives, trust the session; after it, git didn't list the folder.
      gone: listed === undefined ? s.gone : true,
      kind: 'added',
    });
  }
  return rows;
}

/**
 * The repo's worktrees the sidebar doesn't show, for its page in Settings, each with *Add*: the dismissed ones, and new
 * ones while the repo is set not to show them. Gone ones aren't offered.
 */
export function hiddenWorktrees(
  repo: Repo,
  listed: readonly RepoWorktree[] | undefined,
  sessions: readonly SessionEntry[],
): RepoWorktree[] {
  const shown = new Set(worktreeRows(repo, listed, sessions).map((r) => r.path));
  return (listed ?? []).filter(
    (w) =>
      !shown.has(w.path) &&
      w.missing !== true &&
      (w.mark === 'dismissed' || (w.mark === 'new' && repo.found === 'hide')),
  );
}
