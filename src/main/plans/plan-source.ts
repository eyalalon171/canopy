/**
 * A repo's *Plan source* (sprint 5.1, P4; ADR 0018): none, or Canopy's format at a path inside the repo. The path is
 * checked as ADR 0013 checks a path the window names: relative, `/` between names, no `.`, `..` or empty name, no
 * control characters, no `.git` name whatever its case (T5-62). Main checks it again before every read.
 */
import {
  MORE_PLANS_CAP,
  planKeyProblem,
  type KeyedPlanPath,
  type PlanSource,
} from '../../shared/plan';
import { isSafeRelativePath } from '../changes';
import { namesGit } from '../git-folder';

/** Longer than any real roadmap path; keeps a hand-edited `repos.json` from holding anything odd. */
const PATH_CAP = 400;

/** Why `path` can't be a plan's path, or undefined when it can. */
export function planPathProblem(path: string): string | undefined {
  if (path.trim() === '') return 'Enter the roadmap’s path inside the repo.';
  if (path.length > PATH_CAP) return 'That path is too long.';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(path)) return 'That path has a control character in it.';
  if (path.includes('\\')) return 'Use / between folders.';
  if (!isSafeRelativePath(path))
    return 'Give a path inside the repo, like docs/roadmap.md, with no . or .. in it.';
  if (namesGit(path)) return 'The plan can’t be inside .git.';
  return undefined;
}

export function isPlanSource(value: unknown): value is PlanSource {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (v['kind'] === 'none') return Object.keys(v).length === 1;
  return (
    v['kind'] === 'canopy' &&
    Object.keys(v).length === 2 &&
    typeof v['path'] === 'string' &&
    planPathProblem(v['path']) === undefined
  );
}

// Several plans (sprint 5.13, P2)

/**
 * Why `folder` can't be where Canopy looks for roadmaps, or undefined when it can: a path inside the repo as a plan's
 * is, and with no glob character or `:`, since it reaches `git grep` inside a `:(glob)` pathspec.
 */
export function planFolderProblem(folder: string): string | undefined {
  if (folder.trim() === '') return 'Enter a folder inside the repo, like docs.';
  if (folder.length > PATH_CAP) return 'That path is too long.';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(folder)) return 'That path has a control character in it.';
  if (folder.includes('\\')) return 'Use / between folders.';
  if (!isSafeRelativePath(folder))
    return 'Give a folder inside the repo, like docs, with no . or .. in it.';
  if (namesGit(folder)) return 'Plans can’t be inside .git.';
  if (/[*?[\]:]/.test(folder)) return 'A folder’s name can’t have * ? [ ] or : in it.';
  return undefined;
}

/**
 * The roadmaps beyond the first the window sent, checked against the first's path: why they're refused, or the list.
 * Each path is a plan's path, none repeated or the first's; each key a key, none repeated.
 */
export function checkMorePlans(
  firstPath: string | undefined,
  value: unknown,
): { plans: KeyedPlanPath[] } | { refused: string } {
  if (!Array.isArray(value)) return { refused: 'Bad request.' };
  if (value.length > MORE_PLANS_CAP)
    return { refused: `At most ${String(MORE_PLANS_CAP)} plans besides the first.` };
  const plans: KeyedPlanPath[] = [];
  for (const entry of value as unknown[]) {
    if (typeof entry !== 'object' || entry === null) return { refused: 'Bad request.' };
    const e = entry as Record<string, unknown>;
    if (typeof e['path'] !== 'string' || typeof e['key'] !== 'string')
      return { refused: 'Bad request.' };
    const path = e['path'].trim();
    const key = e['key'].trim();
    const pathProblem = planPathProblem(path);
    if (pathProblem !== undefined) return { refused: pathProblem };
    const keyProblem = planKeyProblem(key);
    if (keyProblem !== undefined) return { refused: `${key || 'The key'}: ${keyProblem}` };
    if (path === firstPath || plans.some((p) => p.path === path))
      return { refused: `${path} is already a plan of this repo.` };
    if (plans.some((p) => p.key === key))
      return { refused: `Another plan of this repo has the key ${key}.` };
    plans.push({ path, key });
  }
  return { plans };
}

/** The roadmaps beyond the first as saved, with any that don't check out (or repeat one before) dropped. */
export function readMorePlans(firstPath: string | undefined, value: unknown): KeyedPlanPath[] {
  if (!Array.isArray(value)) return [];
  const kept: KeyedPlanPath[] = [];
  for (const entry of (value as unknown[]).slice(0, MORE_PLANS_CAP)) {
    const checked = checkMorePlans(firstPath, [...kept, entry]);
    if ('plans' in checked) kept.splice(0, kept.length, ...checked.plans);
  }
  return kept;
}
