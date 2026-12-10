/**
 * Whether a branch's pull request is merged (sprint 5.11, P3; ADR 0020, amended), for `remove_worktree`'s check of a
 * squash-merged branch, whose head never reaches the default branch. Asked through the user's own `gh` or `glab`,
 * only for a repo whose *Issues* setting is on, with fixed arguments and the environment `cliEnv` sets, and only after
 * git's own check failed. The repo is named with `-R` from `origin`, as for its issues (`remote.ts`).
 *
 * Measured with `gh` 2.106.1 (sprint 5.11 Log): `pr list --head <branch> --state merged --json …` prints a JSON array,
 * `[]` for none, each with `headRefOid` and `baseRefName`. `glab mr list --source-branch … --merged -F json` prints
 * GitLab's merge requests, each with `sha` (its head) and `target_branch` (GitLab's API).
 */
import type { PrMerged } from '../asks/remove-worktree';
import { cliEnv, type IssueDeps, type RunResult } from './cli';
import type { IssueRemote } from './remote';

const TIMEOUT_MS = 20_000;

export function mergedArgs(remote: IssueRemote, branch: string): string[] {
  return remote.cli === 'gh'
    ? [
        'pr',
        'list',
        '-R',
        remote.repoUrl,
        '--head',
        branch,
        '--state',
        'merged',
        '--json',
        'number,headRefOid,baseRefName',
        '-L',
        '20',
      ]
    : [
        'mr',
        'list',
        '-R',
        remote.repoUrl,
        '--source-branch',
        branch,
        '--merged',
        '-F',
        'json',
        '-P',
        '20',
      ];
}

/** What one run says: merged when one of its pull requests merged into `base` at `head`. */
export function mergedFrom(
  remote: IssueRemote,
  result: RunResult,
  head: string,
  base: string,
): PrMerged {
  if (result.failed !== undefined || result.code !== 0) return 'unknown';
  let list: unknown;
  try {
    list = JSON.parse(result.stdout);
  } catch {
    return 'unknown';
  }
  if (!Array.isArray(list)) return 'unknown';
  const found = list.some((item: unknown) => {
    if (typeof item !== 'object' || item === null) return false;
    const pr = item as Record<string, unknown>;
    return remote.cli === 'gh'
      ? pr['headRefOid'] === head && pr['baseRefName'] === base
      : pr['sha'] === head && pr['target_branch'] === base;
  });
  return found ? 'merged' : 'not-merged';
}

export async function readPrMerged(
  remote: IssueRemote,
  branch: string,
  head: string,
  base: string,
  deps: IssueDeps,
): Promise<PrMerged> {
  const file = await deps.find(remote.cli);
  if (file === undefined) return 'unknown';
  const result = await deps.run(file, mergedArgs(remote, branch), {
    env: cliEnv(deps.env),
    timeoutMs: TIMEOUT_MS,
  });
  return mergedFrom(remote, result, head, base);
}
