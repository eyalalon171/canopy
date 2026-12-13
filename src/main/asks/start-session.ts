/**
 * `start_session`'s ask (sprint 5.11, P2), and `start_sessions`' rows (sprint 5.17, P2): a session in a known repo's own
 * folder, in a new worktree on a named branch from the default branch, or in an existing worktree by its branch, with
 * an optional first command. Everything is checked when the ask is made, so the confirm says exactly what will happen;
 * nothing is made before *Confirm* (the plans brief's criterion: a declined ask leaves no worktree, branch or session
 * behind). The first command is Claude's own launch prompt, once any setup script of the worktree passed (5.17, P4;
 * 5.21, P1, P2); one the agent would read as something else is refused at the ask (5.21, P6a). A new
 * worktree for a plan item is named by the item (T5-27): its branch and folder as *Start* names them.
 *
 * T5-32: an existing worktree may already have a session, such as the one Canopy starts in a worktree added while it
 * runs (sprint 5.14). Several sessions in one folder are allowed, so the ask isn't refused: its confirm names each
 * session running there, so the user sees that confirming starts another beside it.
 */
import { basename } from 'node:path';

import type { AskChoice } from '../../shared/asks';
import type { AskSpec } from './list';
import { deleteOnOrigin, type GitRun } from './remove-worktree';
import { shownFolder } from './shown-path';
import type { MainStart, MainStartOutcome } from '../main-starts';
import { branchFolderName, findItem, itemBranch, itemFolderName, itemLabel } from '../plans/start';
import type { Base, CreateResult, Worktree } from '../worktrees';
import { keyedId, splitKeyedId, type RepoPlan } from '../../shared/plan';

/** A prompt's limit, in bytes of UTF-8. */
export const PROMPT_MAX_BYTES = 8 * 1024;

export type StartWhere = 'folder' | 'new_worktree' | 'worktree';

export interface StartRepo {
  readonly name: string;
  readonly path: string;
}

/** What starting needs from main: git, the sidebar's worktree rows, and the window's start. */
export interface StartWorld {
  /** The default branch's commit, as git last heard it (ADR 0009): undefined when the repo has no commits. */
  defaultBase(repoPath: string): Promise<Base | undefined>;
  /** Why `name` can't be a new worktree's branch, or `folder` its folder, or undefined when they can. */
  checkName(repoPath: string, name: string, folder: string): Promise<string | undefined>;
  /** The folder a new worktree named `name` gets: `<repo>-<name>` beside the repo. */
  worktreeFolder(repoPath: string, name: string): string;
  listWorktrees(repoPath: string): Promise<readonly Worktree[]>;
  /** The sessions running in `folder` now, as the sidebar names them (T5-32). */
  sessionsIn(folder: string): Promise<readonly RunningSession[]>;
  /** The repo's plan, or a keyed one (T5-27): where an `item` is looked for, as *Start* finds it. */
  plan(repoPath: string, key?: string): Promise<RepoPlan | undefined>;
  /** The repo's local branches: a task's branch already open is its branch (`itemBranch`). */
  localBranches(repoPath: string): Promise<readonly string[]>;
  createWorktree(
    repoPath: string,
    name: string,
    baseCommit: string,
    folder: string,
  ): Promise<CreateResult>;
  /** Canopy made this worktree for a session: its setup script runs, as for *Start* (sprint 5.2, P9). */
  madeWorktree(path: string): void;
  /** Asks the window to start the session (P2), and answers how that went (5.17, P3). */
  startFromMain(start: MainStart): Promise<MainStartOutcome>;
  /** The agent's own refusal of a first prompt at launch (sprint 5.21, P6a), or undefined when it takes it. */
  checkPrompt(prompt: string): string | undefined;
  /**
   * Sprint 5.24 (P10): `git -C <folder> <args>`, to read a new branch's name on `origin` as last fetched (Canopy
   * fetches nothing) and to run the user's own leased `git push --delete` of a merged copy the user ticked. Without
   * it, a start doesn't look at `origin`.
   */
  git?(folder: string, args: readonly string[]): Promise<GitRun>;
}

/** A session running in a folder, as the confirm names it. */
export interface RunningSession {
  readonly id: string;
  readonly name: string;
}

export interface StartArgs {
  readonly where: unknown;
  readonly branch: unknown;
  readonly prompt: unknown;
  /** A plan item's id (`T1-3`, `5.2`, keyed `ops-T1-3`), naming a new worktree's branch and folder (T5-27). */
  readonly item?: unknown;
}

/** One checked start, to confirm alone or as a row of a batch. */
export interface StartEntry {
  readonly where: StartWhere;
  /**
   * What it starts as a batch's row, in one line that names the branch, its base and the folder's name (sprint 5.25,
   * P3; decision 12): "A new worktree app-5.2 on sprint-5.2-x, from origin/main".
   */
  readonly title: string;
  /** What it starts as an ask of its own (5.11's words): "Start a session in a new worktree of app". */
  readonly askTitle: string;
  /** Where: the folder by its name and from the home folder, and a new branch's base; no absolute path (P3). */
  readonly details: readonly string[];
  /** The first command, shown in full. */
  readonly prompt?: string;
  /** A new worktree's branch, or the existing worktree's: two rows of a batch can't share one. */
  readonly branch?: string;
  readonly folder: string;
  /** Sprint 5.24 (P10): the tick that deletes a merged copy of the branch on `origin`, off unless ticked. */
  readonly originTick?: string;
  /**
   * Checks again, makes a new worktree, and starts the session: its outcome ("a session in /w/app: started as …"), or
   * a throw with why not. `deleteOrigin`: the user ticked `originTick` (P10).
   */
  start(deleteOrigin?: boolean): Promise<string>;
}

// Sprint 5.24 (P10): a new branch whose name `origin` already has.

/** The id of a start's tick that deletes a merged copy on `origin` (P10); a batch's row prefixes it with its own. */
export const DELETE_ORIGIN = 'delete-origin';

/** A commit as git names it, or undefined. */
async function commitOf(
  world: StartWorld,
  repoPath: string,
  ref: string,
): Promise<string | undefined> {
  const out = await world.git?.(repoPath, [
    'rev-parse',
    '--verify',
    '--quiet',
    '--end-of-options',
    `${ref}^{commit}`,
  ]);
  const sha = out?.ok === true ? out.out.trim() : '';
  return sha === '' ? undefined : sha;
}

/**
 * The copy of `branch` the last fetch left on `origin`, and whether it is merged: in `origin/<default>`
 * (`origin/HEAD`, else `origin/main`, else `origin/master`). Undefined when there is none, or no `git` to ask.
 */
async function originCopy(
  world: StartWorld,
  repoPath: string,
  branch: string,
): Promise<{ readonly sha: string; readonly merged: boolean } | undefined> {
  const sha = await commitOf(world, repoPath, `refs/remotes/origin/${branch}`);
  if (sha === undefined) return undefined;
  for (const ref of [
    'refs/remotes/origin/HEAD',
    'refs/remotes/origin/main',
    'refs/remotes/origin/master',
  ]) {
    const base = await commitOf(world, repoPath, ref);
    if (base === undefined) continue;
    const merged = await world.git?.(repoPath, ['merge-base', '--is-ancestor', sha, base]);
    return { sha, merged: merged?.ok === true };
  }
  return { sha, merged: false };
}

/** The next free name after `branch`: `<branch>-2`, then `-3` …, free here and on `origin` as last fetched. */
async function nextFree(
  world: StartWorld,
  repoPath: string,
  branch: string,
  folder: string,
): Promise<string> {
  for (let n = 2; ; n++) {
    const name = `${branch}-${String(n)}`;
    if ((await world.checkName(repoPath, name, folder)) !== undefined) continue;
    if ((await commitOf(world, repoPath, `refs/remotes/origin/${name}`)) !== undefined) continue;
    return name;
  }
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/**
 * Why `prompt` can't be a first command, or undefined when it can: one line of plain text, at most 8 KiB. It is the
 * agent's launch prompt (sprint 5.21), but typed when the setup script fails (P3), so it stays one line.
 */
export function promptProblem(prompt: string): string | undefined {
  if (Buffer.byteLength(prompt, 'utf8') > PROMPT_MAX_BYTES)
    return `The prompt is over ${String(PROMPT_MAX_BYTES / 1024)} KiB.`;
  // Typed as keys when the setup fails: a newline would send it, and an escape would drive the terminal.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(prompt))
    return 'The prompt must be one line, with no control characters: it may be typed, and a newline would send it.';
  return undefined;
}

/** How a started session reads in an outcome. */
function startedLine(outcome: MainStartOutcome, prompt: string | undefined): string {
  if (outcome.kind === 'failed') throw new Error(outcome.reason);
  const who = `${outcome.name ?? 'a session'} (id \`${outcome.sessionId}\`)`;
  // T5-59: a start for a plan item that joined no lead's batch says why.
  const joined =
    outcome.joinsNoBatch === undefined ? '' : `; it joined no batch: ${outcome.joinsNoBatch}`;
  return prompt === undefined
    ? `started as ${who}${joined}`
    : `started as ${who}; Claude starts with its first command once any setup script has passed${joined}`;
}

/** A start, checked; or why it can't be. `askedBy` is told if its first command isn't sent (P4a). */
export async function checkStart(
  world: StartWorld,
  repo: StartRepo,
  args: StartArgs,
  askedBy: string,
): Promise<StartEntry | string> {
  // An item is started in a new worktree, as *Start* starts it, unless `where` says otherwise (and is refused).
  const where = args.where ?? (args.item === undefined ? 'folder' : 'new_worktree');
  if (where !== 'folder' && where !== 'new_worktree' && where !== 'worktree')
    return '`where` is `folder`, `new_worktree` or `worktree`.';
  const prompt = args.prompt === undefined ? undefined : text(args.prompt);
  if (args.prompt !== undefined && prompt === undefined)
    return 'The prompt is empty: leave it out for none.';
  const problem =
    prompt === undefined ? undefined : (promptProblem(prompt) ?? world.checkPrompt(prompt)); // 5.21, P6a
  if (problem !== undefined) return problem;
  const main = (folder: string): MainStart => ({
    repoPath: repo.path,
    folder,
    ...(prompt === undefined ? {} : { prompt, send: true as const, askedBy }),
    // Sprint 5.18: a plan item started by a session's ask joins that session's batch.
    ...(args.item !== undefined && where === 'new_worktree' ? { joinsBatchOf: askedBy } : {}),
  });
  const withPrompt = prompt === undefined ? {} : { prompt };

  if (args.item !== undefined && where !== 'new_worktree')
    return 'An `item` names a new worktree: use `where: new_worktree`, or name an existing worktree by its `branch`.';

  if (where === 'folder') {
    if (args.branch !== undefined) return 'A session in the repo’s own folder takes no `branch`.';
    return {
      where,
      title: `A session in ${repo.name}’s own folder`,
      askTitle: `Start a session in ${repo.name}’s own folder`,
      details: [`Folder: ${shownFolder(repo.path)}`],
      folder: repo.path,
      ...withPrompt,
      start: async () =>
        `a session in ${repo.path}: ${startedLine(await world.startFromMain(main(repo.path)), prompt)}`,
    };
  }

  if (where === 'worktree') {
    const branch = text(args.branch);
    if (branch === undefined) return 'Name the worktree by its branch: `branch`.';
    const found = await findWorktree(world, repo.path, branch);
    if (typeof found === 'string') return found;
    const { folder } = found;
    const running = await world.sessionsIn(folder);
    const already = runningLine(running);
    return {
      where,
      // The sessions already there stay in view on a row, whose details fold (P3; T5-32).
      title: `A session in ${repo.name}’s worktree on ${branch} (${basename(folder)})${running.length === 0 ? '' : ` · beside ${running.map((r) => r.name).join(', ')}`}`,
      askTitle: `Start a session in ${repo.name}’s worktree on ${branch}`,
      details: [`Folder: ${shownFolder(folder)}`, ...(already === undefined ? [] : [already])],
      branch,
      folder,
      ...withPrompt,
      start: async () => {
        const still = await findWorktree(world, repo.path, branch);
        if (typeof still === 'string' || still.folder !== folder)
          throw new Error(`the worktree on ${branch} is no longer at ${folder}`);
        return `a session in ${folder}, on ${branch}: ${startedLine(await world.startFromMain(main(folder)), prompt)}`;
      },
    };
  }

  const named = await newWorktreeNames(world, repo, args);
  if (typeof named === 'string') return named;
  const { branch, label } = named;
  const folder = world.worktreeFolder(repo.path, named.folderName);
  const taken = await world.checkName(repo.path, branch, folder);
  if (taken !== undefined)
    return label === undefined
      ? taken
      : `${label}: ${taken} If a worktree has ${branch} checked out, start there: \`where: worktree\`, \`branch: ${branch}\`.`;
  const base = await world.defaultBase(repo.path);
  if (base === undefined) return `${repo.name} has no commits to start a branch from.`;
  // Sprint 5.24 (P10): a name `origin` already has, merged (a tick to delete it) or not (the next free name).
  const copy = await originCopy(world, repo.path, branch);
  const fallback =
    copy === undefined ? undefined : await nextFree(world, repo.path, branch, folder);
  const shown = copy !== undefined && !copy.merged && fallback !== undefined ? fallback : branch;
  const clash =
    copy === undefined || fallback === undefined
      ? []
      : copy.merged
        ? [
            `origin has ${branch} already, merged (at ${copy.sha.slice(0, 7)}): ticked below, that copy is deleted and the session starts on ${branch}; unticked, on ${fallback}.`,
          ]
        : [
            `origin has ${branch} already, with commits not merged (at ${copy.sha.slice(0, 7)}): the session starts on ${fallback}.`,
          ];
  return {
    where,
    title: `A new worktree ${basename(folder)} on ${shown}, from ${base.label}`,
    askTitle: `Start a session in a new worktree of ${repo.name}`,
    details: [
      ...(label === undefined ? [] : [`For ${label}`]),
      `New branch ${shown}, from ${base.label} (${base.short})`,
      ...clash,
      `Folder: ${shownFolder(folder)}`,
    ],
    branch: shown,
    folder,
    ...withPrompt,
    ...(copy?.merged === true
      ? {
          originTick: `Also delete its copy on origin with git push --delete (merged, at ${copy.sha.slice(0, 7)})`,
        }
      : {}),
    start: async (deleteOrigin?: boolean) => {
      let name = branch;
      let onOrigin = '';
      if (copy !== undefined && world.git !== undefined) {
        // The copy the ask showed: the lease is on its commit, so one pushed to since is kept (T5-56's delete).
        const deleted =
          copy.merged && deleteOrigin === true
            ? await deleteOnOrigin(
                { git: (f, a) => world.git?.(f, a) ?? gitMissing },
                repo.path,
                branch,
                copy.sha,
              )
            : undefined;
        if (deleted === ' Its copy on origin is deleted.')
          onOrigin = ', its merged copy on origin deleted,';
        else {
          name = await nextFree(world, repo.path, branch, folder);
          onOrigin =
            deleted === undefined
              ? ` in place of ${branch}, which origin has,`
              : ` in place of ${branch}, whose copy on origin is kept (${deleted.trim()}),`;
        }
      }
      const created = await world.createWorktree(repo.path, name, base.commit, folder);
      if (created.kind === 'refused') throw new Error(created.reason);
      world.madeWorktree(created.path);
      const outcome = await world.startFromMain(main(created.path));
      if (outcome.kind === 'failed')
        throw new Error(`the worktree ${created.path} was made, but ${outcome.reason}`);
      return `a session in a new worktree, ${created.path}, on a new branch ${name}${onOrigin} from ${base.label} (${base.short}): ${startedLine(outcome, prompt)}`;
    },
  };
}

/** `git` when a start's world has none (P10): never run, as a start without it reads no `origin`. */
const gitMissing: Promise<GitRun> = Promise.resolve({ ok: false, error: 'git is not available' });

/**
 * A new worktree's branch and the name of its folder after `<repo>-`, or why there are none. Named by `branch`: a plan
 * item's branch by the format's names gets its folder by the item's id, as *Start* does (5.17, P7; ADR 0009). Named by
 * `item` (T5-27): the item found in the repo's plan, open, and both names *Start*'s, with the item's label.
 */
async function newWorktreeNames(
  world: StartWorld,
  repo: StartRepo,
  args: StartArgs,
): Promise<{ branch: string; folderName: string; label?: string } | string> {
  if (args.item === undefined) {
    const branch = text(args.branch);
    if (branch === undefined)
      return 'Name the new worktree’s branch, `branch`, or the plan item it is for, `item`.';
    return { branch, folderName: branchFolderName(branch) };
  }
  if (args.branch !== undefined)
    return 'Give an `item` or a `branch`, not both: the item names its own branch.';
  const ref = typeof args.item === 'string' ? splitKeyedId(args.item.trim()) : undefined;
  if (ref === undefined)
    return '`item` is a plan item’s id, as the `plan` tool gives it: `5.2`, `T1-3`, or keyed `ops-T1-3`.';
  const named = keyedId(ref.id, ref.key);
  const plan = await world.plan(repo.path, ref.key);
  if (plan?.kind !== 'plan')
    return ref.key === undefined
      ? `${repo.name} has no plan Canopy can read.`
      : `${repo.name} has no plan keyed ${ref.key} that Canopy can read.`;
  const found = findItem(plan, {
    kind: ref.id.startsWith('T') ? 'task' : 'sprint',
    id: ref.id,
    ...(ref.key === undefined ? {} : { key: ref.key }),
  });
  if (found === undefined)
    return `${named} isn’t an open item of ${repo.name}’s plan: it isn’t there, or it is done or dropped.`;
  return {
    branch: itemBranch(found, await world.localBranches(repo.path)),
    folderName: itemFolderName(found),
    label: itemLabel(found),
  };
}

/** The ask for `start_session`, or why it can't be made. */
export async function startAsk(
  world: StartWorld,
  repo: StartRepo,
  args: StartArgs,
  askedBy: string,
): Promise<AskSpec | string> {
  const entry = await checkStart(world, repo, args, askedBy);
  if (typeof entry === 'string') return entry;
  // Sprint 5.24 (P10): a merged copy on `origin` gets its tick, off.
  const choices: AskChoice[] =
    entry.originTick === undefined
      ? []
      : [{ id: DELETE_ORIGIN, label: entry.originTick, on: false }];
  // Sprint 5.25, P4 (T5-64): the first command is the ask's own, shown whole as a batch row's is, not a detail line.
  return {
    kind: 'start_session',
    title: entry.askTitle,
    details: entry.prompt === undefined ? [...entry.details, 'No first command.'] : entry.details,
    notes:
      entry.prompt === undefined
        ? []
        : [
            'Claude starts with its first command, as its own prompt, once any setup script has passed.',
          ],
    ...(entry.prompt === undefined ? {} : { prompt: entry.prompt }),
    choices,
    act: async (on) => `The user confirmed ${await entry.start(on.has(DELETE_ORIGIN))}.`,
  };
}

/** The confirm's line for the sessions already running in a folder, or undefined when none runs there (T5-32). */
export function runningLine(running: readonly RunningSession[]): string | undefined {
  if (running.length === 0) return undefined;
  const names = running.map((s) => `${s.name} (id \`${s.id}\`)`).join(', ');
  return running.length === 1
    ? `A session runs here already: ${names}. Confirming starts a second one beside it.`
    : `Sessions run here already: ${names}. Confirming starts another beside them.`;
}

/** The folder of the repo's linked worktree with `branch` checked out, or why there's none. */
async function findWorktree(
  world: StartWorld,
  repoPath: string,
  branch: string,
): Promise<{ readonly folder: string } | string> {
  const all = await world.listWorktrees(repoPath);
  const found = all.find((w) => w.branch === branch);
  if (found === undefined) return `No worktree of this repo has ${branch} checked out.`;
  if (found.main)
    return `${branch} is checked out in the repo’s own folder: use \`where: folder\`.`;
  if (found.missing) return `The worktree on ${branch} is gone from disk.`;
  return { folder: found.path };
}
