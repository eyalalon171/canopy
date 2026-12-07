/**
 * A repo's *Plan source* (sprint 5.1, P4; ADR 0018): none, or Canopy's format at a path inside the repo. The path is
 * checked as ADR 0013 checks a path the window names: relative, `/` between names, no `.`, `..` or empty name, no
 * control characters, nothing under `.git`. Main checks it again before every read.
 */
import type { PlanSource } from '../../shared/plan';
import { isSafeRelativePath } from '../changes';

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
  if (path.split('/').includes('.git')) return 'The plan can’t be inside .git.';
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
