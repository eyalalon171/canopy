/**
 * `remove_worktree`'s ask (sprint 5.11, P3; ADR 0005, the safe case only): one of the caller's repo's linked
 * worktrees, by its branch. Main checks, in order, and stops at the first that fails, with its reason:
 *
 * 1. nothing uncommitted or untracked (ignored files aside), and no tracked file on disk marked skip-worktree or
 *    assume-unchanged, whose edits git status doesn't see (T5-60);
 * 2. the branch is merged: its head is in `origin/<default>` as the last fetch left it, or, only in a repo whose
 *    *Issues* is on, a pull request from it merged into the default branch at that head, as the user's own `gh` or
 *    `glab` says (squash-aware, as ADR 0005 asks; ADR 0020, amended);
 * 3. no ignored files beyond the rebuildable ones, links back to the repo's own folder, and copies that folder holds
 *    with the same content (ADR 0005's step 2: only a file the main folder lacks or has with different content is the
 *    worktree's own; T5-46). Compared byte for byte, a folder entry by entry and a link by its target, never followed.
 *    A copy of the local files a new worktree gets (`.claude/settings.local.json`, a top-level `.env*`: T5-54) that
 *    changed here, a regular file in both folders, isn't refused: the ask names it, never its content, for the user
 *    to decide, and such an ask waits for the user's *Confirm* even in a semi-auto batch. A copy of the local settings
 *    the repo folder's file only grew from since (T5-140: Claude Code saves a worktree's *don't ask again* rule there,
 *    never in the copy) is stale, not changed: removed with the worktree, with no ask of its own.
 *
 * Anything else is refused: ADR 0005's file-by-file carry-over stays Phase 3's. On *Confirm* the sessions running there
 * end, then the checks run again (T5-61; refused, the sessions stay ended), and `git worktree remove` runs without
 * `--force`. The branch is deleted only when the
 * user ticks it, its head is in `origin/<default>` as checked again, and no worktree has it checked out: by that head,
 * with `git update-ref -d` (T5-29). `git branch -d` compared it with the repo's own folder's checkout instead, which
 * refused a merged branch while that folder lagged; and never `-D`.
 *
 * Its copy on `origin` has a tick of its own (T5-56): offered when the last fetch left `origin/<branch>` at a merged
 * commit (the checked head, or one in `origin/<default>`), and deleted, when the user ticks it, with the user's own
 * `git push --delete`, leased on that commit, so a copy someone pushed to since is kept. Unticked, it stays. It is the
 * only call Canopy's git makes off the machine, and only on that tick.
 */
import { lstat, readdir, readFile, readlink, realpath } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { AskChoice } from '../../shared/asks';
import { git, GitError } from '../git';
import { ranBy, type AskHow, type AskSpec } from './list';
import { shownFolder } from './shown-path';
import { grewFrom, isLocalFile, LOCAL_SETTINGS } from '../worktree-local-files';
import type { Worktree } from '../worktrees';

/**
 * What a worktree may hold, ignored, and still be removed: what a build or an install makes again. Matched against
 * each part of an ignored entry's path, so a nested `packages/x/node_modules/` counts too, and so does what git lists
 * inside one: a folder that ignores itself with a `.gitignore` of `*` (a Python virtualenv, ruff's, mypy's and
 * pytest's caches) is listed with its own entries, `.venv/.gitignore` among them (T5-87).
 */
export const REBUILDABLE: readonly string[] = [
  'node_modules',
  'out',
  'dist',
  'build',
  'coverage',
  '.cache',
  '.turbo',
  '.next',
  'target',
  '__pycache__',
  '.pytest_cache',
  '.venv',
  '.ruff_cache',
  '.mypy_cache',
  '.import_linter_cache',
  'test-results',
  'playwright-report',
  '.DS_Store',
];

/** A rebuildable file by its name's end. */
const REBUILDABLE_FILE = /\.(tsbuildinfo|pyc)$/;

/** What `git` answered: its output, or its message when it failed. */
export type GitRun =
  { readonly ok: true; readonly out: string } | { readonly ok: false; readonly error: string };

/**
 * Whether a pull request from `branch` merged into `base` at `head`: `unknown` when the CLI couldn't say, `off` when
 * the repo's *Issues* is off, and so nothing may be asked.
 */
export type PrMerged = 'merged' | 'not-merged' | 'unknown' | 'off';

export interface RemoveWorld {
  listWorktrees(repoPath: string): Promise<readonly Worktree[]>;
  git(folder: string, args: readonly string[]): Promise<GitRun>;
  /** Whether `path` is a link whose target resolves inside `folder` (the repo's own, `/worktree`'s links). */
  linksInto(path: string, folder: string): Promise<boolean>;
  /** Asks the user's `gh` or `glab`, only when the repo's *Issues* is on. */
  prMerged(repoPath: string, branch: string, head: string, base: string): Promise<PrMerged>;
  /** The sessions running in `folder`, by the names they're shown by. */
  running(folder: string): Promise<readonly { readonly id: string; readonly name: string }[]>;
  /** Ends a session as the sidebar's *Stop* does, its shells with it; `how` its ask ran, for *Activity* (T5-104). */
  endSession(sessionId: string, how?: AskHow): Promise<void>;
  /**
   * The removed worktree's marks are forgotten, and its ended sessions with their cards (T5-89), so the sidebar lists
   * it no more.
   */
  forget(repoPath: string, folder: string): Promise<void>;
}

export const DELETE_BRANCH = 'delete-branch';
/** The tick that deletes the branch's copy on `origin` (T5-56). */
export const DELETE_REMOTE = 'delete-remote';

/** The branch's copy on `origin`, as the last fetch left it. */
interface OriginCopy {
  readonly sha: string;
  /** At the checked head, or in `origin/<default>`: only then is it offered for deletion. */
  readonly merged: boolean;
}

interface Removable {
  readonly folder: string;
  readonly head: string;
  /** How it's merged, as the user reads it. */
  readonly merged: string;
  /** `origin`'s default branch, by name. */
  readonly base: string;
  /** Whether the head is in `origin/<base>`, not only merged by a pull request: only then is the branch deleted. */
  readonly inBase: boolean;
  /** Ignored entries the repo's own folder holds with the same content: removed with the worktree. */
  readonly copies: readonly string[];
  /** T5-54: copies of the local files changed here, and different from the repo folder's: the user decides. */
  readonly differing: readonly string[];
  /** T5-140: copies of the local settings the repo folder's only grew from: removed with the worktree, no ask. */
  readonly stale: readonly string[];
  /** `origin/<branch>`, when the last fetch left one. */
  readonly remote: OriginCopy | undefined;
}

/** One checked removal, to confirm alone or as a row of a batch (sprint 5.17, P7a). */
export interface RemoveEntry {
  readonly branch: string;
  readonly folder: string;
  /** What it removes, in one line, with the folder's name and the sessions it ends (sprint 5.25, P3). */
  readonly title: string;
  /** In view on an ask of one: the folder, by its name and from the home folder, and the sessions it ends. */
  readonly details: readonly string[];
  /** Behind *Details* (P3): the checks it passed, and what stays. */
  readonly notes: readonly string[];
  /** Its ticks, each off: *delete the branch*, and *delete its copy on origin* when it has a merged one (T5-56). */
  readonly choices: readonly AskChoice[];
  /**
   * T5-54: its copies of the local files that changed and differ from the repo folder's, named in view: an ask with
   * any waits for the user's *Confirm*, even in a semi-auto batch.
   */
  readonly differing: readonly string[];
  /**
   * Ends the sessions there, checks again, removes it and, by the ids of the choices left on, its branch and its copy
   * on `origin`: the outcome. `how` its ask ran goes to each session it ends (T5-104).
   */
  remove(on: ReadonlySet<string>, how?: AskHow): Promise<string>;
}

/** A removal, checked; or why the worktree can't be removed. */
export async function checkRemove(
  world: RemoveWorld,
  repo: { readonly name: string; readonly path: string },
  branchArg: unknown,
): Promise<RemoveEntry | string> {
  const branch = typeof branchArg === 'string' ? branchArg.trim() : '';
  if (branch === '') return 'Name the worktree by its branch: `branch`.';
  const checked = await checkRemovable(world, repo.path, branch);
  if (typeof checked === 'string') return checked;
  const { folder, differing } = checked;
  const running = await world.running(folder);
  const { remote } = checked;
  const choices: AskChoice[] = [
    {
      id: DELETE_BRANCH,
      label: `Also delete the branch ${branch} (only if its head is in origin/${checked.base})`,
      on: false,
    },
  ];
  if (remote?.merged === true)
    choices.push({
      id: DELETE_REMOTE,
      label: `Also delete its copy on origin with git push --delete (only while origin has it at ${remote.sha.slice(0, 7)}, merged)`,
      on: false,
    });
  const ends =
    running.length === 0
      ? []
      : [
          `Ends first: ${running.map((s) => s.name).join(', ')}, running there. The checks then run again, and if one fails the worktree is kept and ${running.length === 1 ? 'it stays' : 'they stay'} ended.`,
        ];
  // T5-54: named in view, by path only, for the user to decide; a batch's row shows only its title.
  const one = differing.length === 1;
  const changed =
    differing.length === 0
      ? []
      : [
          `Changed here, and different from the repo’s own folder: ${differing.join(', ')}. Confirm removes ${one ? 'this copy' : 'these copies'} with the worktree, and the repo folder’s ${one ? 'stays' : 'stay'} as ${one ? 'it is' : 'they are'}; Decline keeps ${one ? 'it' : 'them'}.`,
        ];
  return {
    branch,
    folder,
    title: `${repo.name}’s worktree on ${branch} (${basename(folder)})${running.length === 0 ? '' : ` · ends ${running.map((s) => s.name).join(', ')}`}${differing.length === 0 ? '' : ` · its ${differing.join(', ')} ${one ? 'differs' : 'differ'} from the repo folder’s`}`,
    choices,
    differing,
    details: [`Folder: ${shownFolder(folder)}`, ...changed, ...ends],
    notes: [
      `Its branch is merged: ${checked.merged}. Nothing uncommitted, and no files only it has beyond rebuildable ones.`,
      ...(checked.copies.length === 0
        ? []
        : [`Ignored, and the same in the repo’s own folder: ${listed(checked.copies)}.`]),
      // T5-140: in the notes only, as nothing is the user's to decide.
      ...(checked.stale.length === 0
        ? []
        : [
            `${listed(checked.stale)}: an older copy of the repo folder’s, which only gained lines since, as Claude Code saves a rule there: removed with it.`,
          ]),
      ...(remote === undefined || remote.merged
        ? []
        : [
            'Its copy on origin has commits that aren’t merged, as the last fetch left it: it is kept.',
          ]),
    ],
    remove: async (on, how) => {
      // The sessions there end first, then the checks run again (T5-61): checked before, a session or its
      // background job could still write a file between the check and the removal. Refused, they stay ended.
      const ended = await world.running(folder);
      for (const s of ended) await world.endSession(s.id, how); // T5-104: how, for its line
      const stays =
        ended.length === 0
          ? ''
          : ` ${listed(ended.map((s) => s.name))} ended first, and stay${ended.length === 1 ? 's' : ''} ended.`;
      const again = await checkRemovable(world, repo.path, branch);
      if (typeof again === 'string') throw new Error(`${again}${stays}`);
      if (again.folder !== folder || again.head !== checked.head)
        throw new Error(`the worktree on ${branch} changed while the ask waited.${stays}`);
      // T5-54: only the changed copies the ask named are removed; one that changed since is asked again.
      const since = again.differing.filter((p) => !differing.includes(p));
      if (since.length > 0)
        throw new Error(
          `${since.join(', ')} changed in the worktree on ${branch} while the ask waited, and ${since.length === 1 ? 'differs' : 'differ'} from the repo’s own folder: ask again for the user to decide.${stays}`,
        );
      const removed = await world.git(repo.path, [
        'worktree',
        'remove',
        '--end-of-options',
        folder,
      ]);
      if (!removed.ok) throw new Error(`git worktree remove: ${removed.error}`);
      await world.forget(repo.path, folder);
      let outcome = `the worktree ${folder} is removed.`;
      outcome += on.has(DELETE_BRANCH)
        ? await deleteMerged(world, repo.path, branch, again)
        : ` Its branch ${branch} is kept.`;
      // The copy the ask showed, never one a fetch brought since: the lease is on its commit.
      if (on.has(DELETE_REMOTE) && remote?.merged === true)
        outcome += await deleteOnOrigin(world, repo.path, branch, remote.sha);
      else if (remote !== undefined) outcome += ' Its copy on origin is kept.';
      return outcome;
    },
  };
}

/** What every removal ask says beneath its worktrees. */
export const REMOVE_NOTES: readonly string[] = [
  'Its Claude Code history stays under ~/.claude/projects/, and resuming from the repo’s own folder won’t list it.',
  'Removed with git worktree remove, never forced.',
];

/**
 * The ask for `remove_worktree`, or why the worktree can't be removed; `differing` its changed local copies (T5-54),
 * which keep it waiting for the user's *Confirm*.
 */
export async function removeAsk(
  world: RemoveWorld,
  repo: { readonly name: string; readonly path: string },
  branchArg: unknown,
): Promise<(AskSpec & { readonly differing: readonly string[] }) | string> {
  const entry = await checkRemove(world, repo, branchArg);
  if (typeof entry === 'string') return entry;
  return {
    differing: entry.differing,
    kind: 'remove_worktree',
    title: `Remove ${entry.title}`,
    details: entry.details,
    notes: [...entry.notes, ...REMOVE_NOTES],
    choices: entry.choices,
    act: async (choices, how) => `${ranBy(how)}: ${await entry.remove(choices, how)}`, // 7.6, P4; T5-104
  };
}

/** The worktree on `branch`, once it passes the three checks; else why not. */
export async function checkRemovable(
  world: RemoveWorld,
  repoPath: string,
  branch: string,
): Promise<Removable | string> {
  const all = await world.listWorktrees(repoPath);
  const tree = all.find((w) => w.branch === branch);
  if (tree === undefined) return `No worktree of this repo has ${branch} checked out.`;
  if (tree.main)
    return `${branch} is checked out in the repo’s own folder, which is never removed.`;
  if (tree.missing) return `The worktree on ${branch} is gone from disk already.`;
  if (tree.head === undefined) return `${branch} has no commits.`;
  const folder = tree.path;

  // 1. Nothing uncommitted or untracked.
  const status = await world.git(folder, ['status', '--porcelain', '--untracked-files=all']);
  if (!status.ok) return `git status failed in ${folder}: ${status.error}`;
  const dirty = status.out.split('\n').filter((l) => l.trim() !== '');
  if (dirty.length > 0)
    return `The worktree on ${branch} has uncommitted or untracked changes (${listed(dirty.map((l) => l.slice(3)))}): commit or remove them first.`;
  // Tracked files git status doesn't look at (T5-60): `git worktree remove` deletes their edits unforced.
  const hidden = await hiddenFiles(world, folder);
  if (typeof hidden === 'string') return `git ls-files failed in ${folder}: ${hidden}`;
  if (hidden.length > 0)
    return `The worktree on ${branch} has tracked files git status doesn’t check, marked skip-worktree or assume-unchanged (${listed(hidden)}): their edits would be lost. Clear the marks (git update-index --no-skip-worktree --no-assume-unchanged <file>), then commit or undo the edits first.`;

  // 2. Merged into the default branch.
  const base = await defaultBranch(world, repoPath);
  if (base === undefined)
    return `Canopy can't tell whether ${branch} is merged: the repo has no origin/main, origin/master or origin/HEAD.`;
  let merged: string | undefined;
  const inBase = await isAncestor(world, repoPath, tree.head, base.sha);
  if (inBase) {
    merged = `its head is in origin/${base.name}`;
  } else {
    const pr = await world.prMerged(repoPath, branch, tree.head, base.name);
    if (pr === 'merged') merged = `a pull request from it merged into ${base.name} at its head`;
    else {
      const why =
        pr === 'off'
          ? ' Its pull request isn’t asked about: Canopy’s own Issues setting for this repo is off (in Canopy’s window: Settings → the repo → Issues; not GitHub’s or GitLab’s issues).' // T5-165
          : pr === 'unknown'
            ? ' Its pull request couldn’t be read.'
            : ' No pull request from it merged at its head.';
      return `${branch} isn’t merged: its head isn’t in origin/${base.name} as the last fetch left it.${why}`;
    }
  }

  // 3. No ignored files beyond the rebuildable ones, links back to the repo's own folder and its identical copies.
  const ignored = await world.git(folder, [
    'ls-files',
    '--others',
    '--ignored',
    '--exclude-standard',
    '--directory',
    '-z',
  ]);
  if (!ignored.ok) return `git ls-files failed in ${folder}: ${ignored.error}`;
  const kept: string[] = [];
  const copies: string[] = [];
  const differing: string[] = [];
  const stale: string[] = [];
  for (const entry of ignored.out.split('\0').filter((e) => e !== '')) {
    if (rebuildable(entry)) continue;
    const path = entry.replace(/\/$/, '');
    if (await world.linksInto(`${folder}/${path}`, repoPath)) continue;
    // T5-54: the local files at or under this entry are compared on their own, and the rest of it as before.
    const local = localAt(path);
    const rest =
      local.includes(path) ||
      (await sameIn(
        join(folder, path),
        join(repoPath, path),
        new Set(local.map((l) => join(folder, l))),
      ));
    if (!rest) {
      kept.push(entry);
      continue;
    }
    let same = true;
    for (const l of local) {
      let state: LocalState | 'stale' = await compareLocal(join(folder, l), join(repoPath, l));
      // T5-140: a copy of the local settings the repo folder's file only grew from is stale, and goes with the rest.
      if (
        state === 'differs' &&
        l === LOCAL_SETTINGS &&
        (await grown(join(folder, l), join(repoPath, l)))
      )
        state = 'stale';
      // git may list both a folder and the file in it: each named once.
      if (state === 'stale' && !stale.includes(l)) stale.push(l);
      if (state === 'differs' && !differing.includes(l)) differing.push(l);
      else if (state === 'own' && !kept.includes(l)) kept.push(l);
      if (state === 'differs' || state === 'own') same = false;
    }
    if (same && !stale.includes(path)) copies.push(entry); // a stale copy has its own note
  }
  if (kept.length > 0)
    return `The worktree on ${branch} has ignored files the repo’s own folder lacks or holds with different content (${listed(kept)}): move or remove them first.`;

  // Its copy on origin, if the last fetch left one: merged at the head that was checked, or in origin/<default>.
  const remoteSha = await world.git(repoPath, [
    'rev-parse',
    '--verify',
    '--quiet',
    '--end-of-options',
    `refs/remotes/origin/${branch}^{commit}`,
  ]);
  const sha = remoteSha.ok ? remoteSha.out.trim() : '';
  const remote =
    sha === ''
      ? undefined
      : { sha, merged: sha === tree.head || (await isAncestor(world, repoPath, sha, base.sha)) };

  return {
    folder,
    head: tree.head,
    merged,
    base: base.name,
    inBase,
    copies,
    differing,
    stale,
    remote,
  };
}

/** `deleteOnOrigin`'s outcomes when origin no longer has the copy: deleted by the push, or gone before it (T5-88). */
export const ORIGIN_DELETED = ' Its copy on origin is deleted.';
export const ORIGIN_GONE =
  ' Its copy on origin was gone already: origin’s host had deleted it, as a merge that deletes its source branch does.';

/** Whether `deleteOnOrigin`'s outcome leaves origin without the copy, deleted now or before. */
export function goneFromOrigin(outcome: string): boolean {
  return outcome === ORIGIN_DELETED || outcome === ORIGIN_GONE;
}

/**
 * Deletes the branch's copy on `origin` with the user's own `git push --delete` (T5-56), leased on the commit the ask
 * showed: a copy someone pushed to since is kept, and git says so. The push drops `origin/<branch>` here too. The
 * outcome's sentence, without git's `To <url>` line, whose URL may carry a token.
 *
 * A host that deletes a merged branch itself (GitLab's *delete source branch*) leaves no copy, which the lease reads
 * as `! [rejected] (stale info)`, as it does a copy pushed to since (T5-88). On that answer only, the push runs once
 * more, leased on no copy at all (`<ref>:` with nothing after it): git lets it through only while origin has no such
 * branch, so it deletes nothing that's there, and it drops the stale `origin/<branch>` here. Let through, the copy was
 * gone already; refused, someone pushed to it, and it is kept as before.
 */
export async function deleteOnOrigin(
  world: Pick<RemoveWorld, 'git'>, // exported for a start's tick (sprint 5.24, P10)
  repoPath: string,
  branch: string,
  sha: string,
): Promise<string> {
  const ref = `refs/heads/${branch}`;
  const push = (lease: string) =>
    world.git(repoPath, ['push', `--force-with-lease=${ref}:${lease}`, '--delete', 'origin', ref]);
  const pushed = await push(sha);
  if (pushed.ok) return ORIGIN_DELETED;
  if (staleLease(pushed.error) && (await push('')).ok) return ORIGIN_GONE;
  return ` Its copy on origin is kept: git push said ${pushSaid(pushed.error)}`;
}

/** Whether a refused push's only rejection is its lease's: `! [rejected] … (stale info)`. */
function staleLease(error: string): boolean {
  const rejected = error
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('!'));
  return rejected.length === 1 && rejected[0]?.endsWith('(stale info)') === true;
}

/**
 * What a refused push said, without the remote's URL, which may carry a token: its rejection lines (`! [rejected] …`)
 * when it has any, otherwise its other lines with anything URL-shaped left out.
 */
export function pushSaid(error: string): string {
  const lines = error
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('To '));
  const rejected = lines.filter((l) => l.startsWith('!'));
  if (rejected.length > 0) return rejected.join(' ');
  return lines.map((l) => l.replace(/\S*:\/\/\S*/g, '<origin’s URL>')).join(' ');
}

/**
 * Deletes a removed worktree's branch, once checked again: its head in `origin/<default>` and no worktree on it. By
 * the head that was checked, so a branch that moved since is kept; its `branch.<name>` settings go with it, as
 * `git branch -d` drops them. The outcome's sentence.
 */
async function deleteMerged(
  world: RemoveWorld,
  repoPath: string,
  branch: string,
  checked: Removable,
): Promise<string> {
  if (!checked.inBase)
    return ` Its branch ${branch} is kept: its head isn’t in origin/${checked.base}, and only a branch whose head is there is deleted.`;
  const holder = (await world.listWorktrees(repoPath)).find((w) => w.branch === branch);
  if (holder !== undefined)
    return ` Its branch ${branch} is kept: it is checked out in ${holder.path}.`;
  const deleted = await world.git(repoPath, [
    'update-ref',
    '-d',
    '--end-of-options',
    `refs/heads/${branch}`,
    checked.head,
  ]);
  if (!deleted.ok) return ` Its branch ${branch} is kept: git update-ref said ${deleted.error}`;
  // Settings it may not have: a missing section is no failure.
  await world.git(repoPath, ['config', '--remove-section', '--end-of-options', `branch.${branch}`]);
  return ` Its branch ${branch} is deleted.`;
}

/**
 * The tracked files on disk in `folder` that git status doesn't check (T5-60): those `git ls-files -v` tags `S`
 * (skip-worktree) or in lower case (assume-unchanged). One a sparse checkout left off the disk holds nothing to lose,
 * and is left out. Its message when git fails.
 */
async function hiddenFiles(
  world: RemoveWorld,
  folder: string,
): Promise<readonly string[] | string> {
  const files = await world.git(folder, ['ls-files', '-v', '-z']);
  if (!files.ok) return files.error;
  const hidden: string[] = [];
  for (const entry of files.out.split('\0')) {
    // `<tag> <path>`, the tag one letter.
    const tag = entry.charAt(0);
    if (entry.charAt(1) !== ' ' || (tag !== 'S' && tag === tag.toUpperCase())) continue;
    const path = entry.slice(2);
    if (await onDisk(join(folder, path))) hidden.push(path);
  }
  return hidden;
}

async function onDisk(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** T5-54: the local files a new worktree gets at or under the ignored entry `path` (no trailing `/`). */
function localAt(path: string): string[] {
  if (isLocalFile(path)) return [path];
  return LOCAL_SETTINGS.startsWith(`${path}/`) ? [LOCAL_SETTINGS] : [];
}

/** How a local file in a worktree stands against the repo folder's (`compareLocal`). */
type LocalState = 'absent' | 'same' | 'differs' | 'own';

/** The most a local settings file is read for `grown`: Claude Code's are a few KiB. */
const GROWN_MAX = 1024 * 1024;

/** T5-140: whether the repo folder's `original` only grew from the worktree's `copy` (`grewFrom`), both small files. */
async function grown(copy: string, original: string): Promise<boolean> {
  try {
    const [a, b] = await Promise.all([lstat(copy), lstat(original)]);
    if (!a.isFile() || !b.isFile() || a.size > GROWN_MAX || b.size > GROWN_MAX) return false;
    const [mine, theirs] = await Promise.all([readFile(copy, 'utf8'), readFile(original, 'utf8')]);
    return grewFrom(mine, theirs);
  } catch {
    return false;
  }
}

/**
 * T5-54: a local file in the worktree against the repo folder's: `absent` here, the `same` (as `sameIn` says),
 * `differs` (a regular file in both, other bytes: a copy changed here), or the worktree's `own` (the repo folder has
 * none, or another kind). Compared byte for byte; the bytes go nowhere else.
 */
async function compareLocal(copy: string, original: string): Promise<LocalState> {
  if (!(await onDisk(copy))) return 'absent';
  if (await sameIn(copy, original)) return 'same';
  try {
    const [a, b] = await Promise.all([lstat(copy), lstat(original)]);
    return a.isFile() && b.isFile() ? 'differs' : 'own';
  } catch {
    return 'own';
  }
}

/** Whether an ignored entry is one a build or install makes again, or lies inside one. */
export function rebuildable(entry: string): boolean {
  const parts = entry.replace(/\/$/, '').split('/');
  return (
    parts.some((part) => REBUILDABLE.includes(part)) || REBUILDABLE_FILE.test(parts.at(-1) ?? '')
  );
}

/** `git -C <folder> <args>`, its output or its message. */
export async function gitRun(folder: string, args: readonly string[]): Promise<GitRun> {
  try {
    return { ok: true, out: await git(folder, args, 120_000) };
  } catch (error) {
    const stderr = error instanceof GitError ? error.stderr.trim() : '';
    return { ok: false, error: stderr || String(error) };
  }
}

/** Whether `path` is a link whose target resolves inside `folder`, or is it. */
export async function linksInto(path: string, folder: string): Promise<boolean> {
  try {
    if (!(await lstat(path)).isSymbolicLink()) return false;
    const target = await realpath(path);
    const root = await realpath(folder);
    return target === root || target.startsWith(`${root}/`);
  } catch {
    return false;
  }
}

/**
 * Whether `copy` (in the worktree) is the same as `original` (in the repo's own folder): a file with the same bytes, a
 * link with the same target, a link that resolves to the original itself, as a worktree Canopy made links its local
 * files (T5-45, T5-58), and a folder whose every entry is the same, rebuildable ones and `skip` (paths under `copy`,
 * compared on their own: T5-54) aside. Follows a link only to see whether it is the original; anything else (a socket,
 * a missing original, a read that fails) is not the same.
 */
export async function sameIn(
  copy: string,
  original: string,
  skip: ReadonlySet<string> = new Set(),
): Promise<boolean> {
  try {
    const [a, b] = await Promise.all([lstat(copy), lstat(original)]);
    if (a.isSymbolicLink() && (await realpath(copy)) === (await realpath(original))) return true;
    if (a.isSymbolicLink() && b.isSymbolicLink())
      return (await readlink(copy)) === (await readlink(original));
    if (a.isFile() && b.isFile()) {
      if (a.size !== b.size) return false;
      return (await readFile(copy)).equals(await readFile(original));
    }
    if (a.isDirectory() && b.isDirectory()) {
      for (const name of await readdir(copy)) {
        if (rebuildable(name) || skip.has(join(copy, name))) continue;
        if (!(await sameIn(join(copy, name), join(original, name), skip))) return false;
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** A few paths, for a reason. */
function listed(paths: readonly string[]): string {
  const shown = paths.slice(0, 3).join(', ');
  return paths.length > 3 ? `${shown} and ${String(paths.length - 3)} more` : shown;
}

/** `origin`'s default branch, as the last fetch left it. */
async function defaultBranch(
  world: RemoveWorld,
  repoPath: string,
): Promise<{ name: string; sha: string } | undefined> {
  const head = await world.git(repoPath, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']);
  const ref = head.ok ? head.out.trim() : '';
  const names = ref.startsWith('refs/remotes/origin/')
    ? [ref.slice('refs/remotes/origin/'.length)]
    : ['main', 'master'];
  for (const name of names) {
    const sha = await world.git(repoPath, [
      'rev-parse',
      '--verify',
      '--quiet',
      '--end-of-options',
      `refs/remotes/origin/${name}^{commit}`,
    ]);
    if (sha.ok && sha.out.trim() !== '') return { name, sha: sha.out.trim() };
  }
  return undefined;
}

async function isAncestor(
  world: RemoveWorld,
  repoPath: string,
  ancestor: string,
  of: string,
): Promise<boolean> {
  if (ancestor === of) return true;
  return (await world.git(repoPath, ['merge-base', '--is-ancestor', ancestor, of])).ok;
}
