import { basename } from 'node:path';

import type { PickRepoResult } from '../shared/api';
import { resolveRepo } from './worktrees';

/**
 * A folder is accepted when git says it's inside a working tree. The repo is that tree's top folder — or, for a
 * linked worktree, the repo it belongs to (sprint 1.4, P5).
 */
export async function checkRepo(folder: string): Promise<PickRepoResult> {
  const resolved = await resolveRepo(folder);
  if (resolved === undefined) {
    return { kind: 'refused', reason: `${basename(folder)} isn't a git repository.` };
  }
  return { kind: 'picked', repo: { ...resolved.repo, worktrees: 'ask' } };
}
