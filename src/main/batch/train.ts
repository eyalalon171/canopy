/**
 * A batch's train (sprint 5.18, P2; ADR 0024): one local commit of `origin/<default>` with each ready branch's pushed
 * head merged in, in order, which the lead gates once. Built as the sprint's P1 trial found, from git objects alone:
 * for each branch, `git merge-tree --write-tree` of the train so far and the branch's head, then `git commit-tree` of
 * that tree with both as parents. No checkout, index or worktree is touched, nothing is fetched or pushed, and the last
 * commit is kept in one ref, `refs/canopy/train/<default>`, which `git push --all` doesn't send and Canopy's own branch
 * lists don't read. A conflict stops the build and names the pair; nothing is guessed.
 *
 * After the merges, `treeCheck` compares `origin/<default>`'s tree with the train's (P5): a merge commit made by the
 * same `ort` strategy from the same parents gives the same tree, so equal trees mean the default branch is what was
 * tested.
 */
import type { GitExit } from '../git';

/** Runs `git -C <folder> <args>` with extra variables, answering its exit code and output (`gitExit`). */
export type GitRun = (
  folder: string,
  args: readonly string[],
  env?: Readonly<Record<string, string>>,
) => Promise<GitExit>;

/** Where a repo's train is kept: one ref per default branch, local only. */
export const TRAIN_REF_PREFIX = 'refs/canopy/train/';

export function trainRef(base: string): string {
  return `${TRAIN_REF_PREFIX}${base}`;
}

/**
 * The identity a train commit is made with (P1: `commit-tree` needs one): Canopy's own, so a build doesn't depend on the
 * user's git config. The commit never leaves the machine.
 */
export const TRAIN_IDENTITY: Readonly<Record<string, string>> = {
  GIT_AUTHOR_NAME: 'Canopy',
  GIT_AUTHOR_EMAIL: 'canopy@localhost',
  GIT_COMMITTER_NAME: 'Canopy',
  GIT_COMMITTER_EMAIL: 'canopy@localhost',
};

/**
 * The subject of each merge in a train: `ci:report --train` reads the train's branches back from them, the second
 * parent being the head each was built from (`scripts/ci-report.ts`, `TRAIN_SUBJECT`).
 */
export const TRAIN_SUBJECT = 'Canopy train: merge ';

/** A branch in a train, at the pushed head it was built from. */
export interface TrainCar {
  readonly branch: string;
  readonly head: string;
}

export type TrainBuild =
  | {
      readonly kind: 'built';
      /** The train's commit, kept in `trainRef(base)`. */
      readonly commit: string;
      readonly tree: string;
    }
  | {
      readonly kind: 'conflict';
      /** The branch whose merge stopped the build. */
      readonly branch: string;
      /** The earlier branch it conflicts with; undefined when it conflicts with the default branch itself. */
      readonly with?: string;
      /** The files in conflict. */
      readonly files: readonly string[];
    }
  | { readonly kind: 'error'; readonly message: string };

/** `merge-tree --write-tree --name-only --no-messages -z`'s answer: the tree, and the conflicted files when it exits 1. */
async function mergeTree(
  run: GitRun,
  repoPath: string,
  ours: string,
  theirs: string,
): Promise<{ tree: string; files: string[] } | undefined> {
  const out = await run(repoPath, [
    'merge-tree',
    '--write-tree',
    '--name-only',
    '--no-messages',
    '-z',
    ours,
    theirs,
  ]);
  if (out.code !== 0 && out.code !== 1) return undefined;
  const [tree = '', ...rest] = out.stdout.split('\u0000');
  if (!/^[0-9a-f]{40,64}$/.test(tree)) return undefined;
  const files = out.code === 1 ? [...new Set(rest.filter((f) => f !== ''))] : [];
  // Exit 1 with no file named is still a conflict (a rename or mode one): it is reported, with no file.
  return { tree, files: out.code === 1 && files.length === 0 ? ['(no file named)'] : files };
}

/**
 * Builds the train: `base` (the default branch's commit) with each car merged in, in order. On a conflict, finds the
 * earliest part of the train the branch conflicts with, so the pair named is the one to resolve: the default branch,
 * or the first earlier branch whose merge brings the conflict in.
 */
export async function buildTrain(
  run: GitRun,
  repoPath: string,
  base: { readonly name: string; readonly sha: string },
  cars: readonly TrainCar[],
): Promise<TrainBuild> {
  if (cars.length === 0) return { kind: 'error', message: 'A train needs at least one branch.' };
  /** The train after each car: `prefixes[0]` is the base, `prefixes[i]` has the first `i` cars in. */
  const prefixes: string[] = [base.sha];
  for (const [i, car] of cars.entries()) {
    const current = prefixes[i] ?? base.sha;
    const merged = await mergeTree(run, repoPath, current, car.head);
    if (merged === undefined) {
      return { kind: 'error', message: `git merge-tree failed on ${car.branch}.` };
    }
    if (merged.files.length > 0) {
      for (let j = 0; j < i; j++) {
        const earlier = await mergeTree(run, repoPath, prefixes[j] ?? base.sha, car.head);
        if (earlier === undefined || earlier.files.length === 0) continue;
        const other = j === 0 ? undefined : cars[j - 1]?.branch;
        return {
          kind: 'conflict',
          branch: car.branch,
          ...(other === undefined ? {} : { with: other }),
          files: earlier.files,
        };
      }
      const other = i === 0 ? undefined : cars[i - 1]?.branch;
      return {
        kind: 'conflict',
        branch: car.branch,
        ...(other === undefined ? {} : { with: other }),
        files: merged.files,
      };
    }
    const made = await run(
      repoPath,
      [
        'commit-tree',
        '--no-gpg-sign',
        merged.tree,
        '-p',
        current,
        '-p',
        car.head,
        '-m',
        `${TRAIN_SUBJECT}${car.branch}`,
      ],
      TRAIN_IDENTITY,
    );
    const commit = made.stdout.trim();
    if (made.code !== 0 || !/^[0-9a-f]{40,64}$/.test(commit)) {
      return { kind: 'error', message: `git commit-tree failed on ${car.branch}.` };
    }
    prefixes.push(commit);
  }
  const commit = prefixes[prefixes.length - 1] ?? base.sha;
  const ref = await run(repoPath, ['update-ref', trainRef(base.name), commit]);
  if (ref.code !== 0)
    return { kind: 'error', message: `git update-ref ${trainRef(base.name)} failed.` };
  const tree = (await run(repoPath, ['rev-parse', `${commit}^{tree}`])).stdout.trim();
  return { kind: 'built', commit, tree };
}

/** Removes a repo's train ref, once its train merged or broke up. Answers whether git did. */
export async function dropTrainRef(run: GitRun, repoPath: string, base: string): Promise<boolean> {
  return (await run(repoPath, ['update-ref', '-d', trainRef(base)])).code === 0;
}

export type TreeCheck =
  | { readonly kind: 'equal' }
  | { readonly kind: 'differs'; readonly paths: readonly string[] }
  | { readonly kind: 'error'; readonly message: string };

/** Compares the default branch's tree with the train's (P5): equal, or the paths that differ. */
export async function treeCheck(
  run: GitRun,
  repoPath: string,
  trainCommit: string,
  baseSha: string,
): Promise<TreeCheck> {
  const trees = await run(repoPath, ['rev-parse', `${trainCommit}^{tree}`, `${baseSha}^{tree}`]);
  const [train, base] = trees.stdout.trim().split('\n');
  if (trees.code !== 0 || train === undefined || base === undefined) {
    return { kind: 'error', message: "git couldn't read the two trees." };
  }
  if (train === base) return { kind: 'equal' };
  const diff = await run(repoPath, ['diff', '--name-only', '-z', trainCommit, baseSha, '--']);
  if (diff.code !== 0) return { kind: 'error', message: "git couldn't compare the two trees." };
  return { kind: 'differs', paths: diff.stdout.split('\u0000').filter((p) => p !== '') };
}
