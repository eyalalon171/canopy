/**
 * Finding a repo's roadmaps to offer (sprint 5.13, P2; ADR 0013, amended): the tracked Markdown files on the default
 * branch's commit that have both of the format's needed headings, under the repo's `planSearch` folder or anywhere.
 * One `git grep` on the commit, so only committed files count and nothing in the working tree is read. Main returns
 * the paths alone, never a file's text. The folder reaches git inside a `:(glob)` pathspec, checked first to hold no
 * glob character.
 */
import { gitMaybe } from '../git';
import { planFolderProblem } from './plan-source';
import { planBase } from './read';

/** At most this many files are offered. */
export const FOUND_PLANS_CAP = 20;

/** The two headings a roadmap needs (`docs/plan-format.md`), as `looksLikeCanopyFormat` reads them. */
const heading = (name: string) => `^##[[:space:]]+${name}[[:space:]]*#*[[:space:]]*$`;

/** The pathspec for the Markdown files under `folder`, or anywhere when it's undefined; undefined for a bad folder. */
export function markdownPathspec(folder: string | undefined): string | undefined {
  if (folder === undefined) return ':(glob)**/*.md';
  if (planFolderProblem(folder) !== undefined) return undefined;
  return `:(glob)${folder}/**/*.md`;
}

/** The roadmaps in the format at the repo's default branch, sorted; empty when there's no default branch or none. */
export async function findPlanFiles(
  repoPath: string,
  folder: string | undefined,
): Promise<string[]> {
  const pathspec = markdownPathspec(folder);
  const base = await planBase(repoPath);
  if (pathspec === undefined || base === undefined || !/^[0-9a-f]{40,64}$/.test(base.commit))
    return [];
  // Exit 1 (nothing found) reads as undefined, as an error does: either way there's nothing to offer.
  const out = await gitMaybe(repoPath, [
    'grep',
    '-I',
    '-l',
    '-z',
    '-i',
    '-E',
    '--all-match',
    '-e',
    heading('phase overview'),
    '-e',
    heading('execution queue'),
    base.commit,
    '--',
    pathspec,
  ]);
  if (out === undefined) return [];
  const prefix = `${base.commit}:`;
  return out
    .split('\0')
    .filter((entry) => entry.startsWith(prefix))
    .map((entry) => entry.slice(prefix.length))
    .sort()
    .slice(0, FOUND_PLANS_CAP);
}
