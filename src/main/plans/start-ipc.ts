/**
 * The window's calls to start from the plan (sprint 5.2, P2 and P6), each checked in main. The window names a repo and
 * an item's id; main finds the item in the repo's plan again and derives its branch name itself, so nothing the
 * window sends becomes a branch unchecked. A name the user typed over the branch's is checked as any new worktree's
 * (ADR 0009). The session then starts with the item (`StartSessionRequest.item`), and main types its prompt.
 */
import { stat } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { IpcMainInvokeEvent } from 'electron';

import {
  CHANNELS,
  type PlanOriginClash,
  type PlanPlace,
  type PlanPlacesResult,
  type PlanStartRequest,
  type PlanStartResult,
  type Settings,
  type WorktreeInfo,
} from '../../shared/api';
import { keyedId } from '../../shared/plan';
import { isPlanItemRef, isStartIn, type PlanItemRef } from '../../shared/start';
import type { RepoStore } from '../repo-store';
import { addWorktreeRow } from '../repos'; // T5-94
import { deleteOnOrigin, gitRun, goneFromOrigin } from '../asks/remove-worktree'; // T5-82, T5-88
import { originClash, type OriginWorld } from '../origin-branch'; // T5-82
import { readSetupText, setupFile, setupPathProblem } from '../setup-script';
import {
  baseFor,
  checkName,
  checkoutWorktree,
  createWorktree,
  listWorktrees,
  localBranches,
  worktreeFolder,
  type Worktree,
} from '../worktrees';
import type { PlansService } from './service';
import {
  defaultPlace,
  findItem,
  itemBranch,
  itemFolderName,
  itemLabel,
  startPrompt,
  type FoundItem,
  type PromptOptions,
} from './start';

export interface PlanStartHost {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent) => boolean;
  readonly repos: () => RepoStore | undefined;
  readonly settings: () => Settings;
  readonly plans: PlansService;
  /** A worktree Canopy just made: its first session runs the repo's setup script (P9). */
  readonly madeWorktree: (folder: string) => void;
  /** Options for the typed prompt; 5.3 sets the command's prefix for a repo with its plugin on. */
  readonly promptOptions?: (repoPath: string) => PromptOptions | Promise<PromptOptions>;
}

interface Located {
  readonly repoPath: string;
  readonly item: FoundItem;
  readonly branch: string;
  /** Where a new worktree for the item goes: `<repo>-<id>`, as `/worktree` names it (sprint 5.5, P5). */
  readonly folder: string;
  /** The folder already on the item's branch: a linked worktree, or the repo's own folder. */
  readonly existing?: Worktree;
  readonly branchExists: boolean;
  /** A worktree whose folder is gone that still holds the item's branch (sprint 5.5). */
  readonly stale?: Worktree;
}

type Lookup = Located | { readonly refused: string };

/** Finds an item in a listed repo's plan, with its branch and where that branch is. */
async function locate(host: PlanStartHost, repoPath: string, ref: PlanItemRef): Promise<Lookup> {
  const repo = await host.repos()?.get(repoPath);
  if (repo === undefined || repo.missing === true)
    return { refused: 'That repo isn’t in the list, or its folder is gone.' };
  const plan = await host.plans.repoPlan(repo.path, ref.key); // a keyed plan's: sprint 5.13
  if (plan?.kind !== 'plan') return { refused: `${repo.name}’s plan can’t be read.` };
  const item = findItem(plan, ref);
  if (item === undefined)
    return { refused: `${keyedId(ref.id, ref.key)} isn’t an open item of ${repo.name}’s plan.` };
  const [branches, worktrees] = await Promise.all([
    localBranches(repo.path),
    listWorktrees(repo.path).catch(() => []),
  ]);
  const branch = itemBranch(item, branches);
  const existing = worktrees.find((w) => !w.bare && !w.missing && w.branch === branch);
  const stale = worktrees.find((w) => !w.bare && w.missing && w.branch === branch);
  return {
    repoPath: repo.path,
    item,
    branch,
    folder: worktreeFolder(repo.path, itemFolderName(item)),
    ...(existing === undefined ? {} : { existing }),
    branchExists: existing === undefined && branches.includes(branch),
    ...(existing === undefined && stale !== undefined ? { stale } : {}),
  };
}

function info(w: Worktree): WorktreeInfo {
  return { path: w.path, name: basename(w.path), branch: w.branch };
}

export async function planPlaces(
  host: PlanStartHost,
  repoPath: string,
  ref: PlanItemRef,
): Promise<PlanPlacesResult> {
  const found = await locate(host, repoPath, ref);
  if ('refused' in found) return { kind: 'refused', reason: found.refused };
  const settings = host.settings();
  const repo = await host.repos()?.get(found.repoPath);
  const kind = ref.kind === 'sprint' ? 'sprints' : 'tasks';
  const appWide =
    ref.kind === 'sprint' ? settings.plans.sprintsStartIn : settings.plans.tasksStartIn;
  // Even when the item's branch exists: a name typed over it is a new branch, cut from here (sprint 5.5).
  const base = await baseFor(found.repoPath, settings.worktrees.base);
  const origin = found.branchExists ? undefined : await clashFor(found);
  return {
    kind: 'places',
    label: itemLabel(found.item),
    branch: found.branch,
    folder: basename(found.folder),
    ...(found.existing === undefined ? {} : { existing: info(found.existing) }),
    branchExists: found.branchExists,
    ...(found.stale === undefined ? {} : { staleFolder: basename(found.stale.path) }),
    ...(base === undefined ? {} : { base }),
    ...(origin === undefined ? {} : { origin }),
    place: defaultPlace(found.existing !== undefined, appWide, repo?.startIn?.[kind]),
  };
}

const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const PLACES: readonly unknown[] = ['worktree', 'existing', 'folder'] satisfies PlanPlace[];

export function isPlanStartRequest(value: unknown): value is PlanStartRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['repoPath'] === 'string' &&
    isPlanItemRef(v['item']) &&
    PLACES.includes(v['place']) &&
    (v['name'] === undefined || (typeof v['name'] === 'string' && v['name'].length <= 200)) &&
    (v['baseCommit'] === undefined ||
      (typeof v['baseCommit'] === 'string' && COMMIT.test(v['baseCommit']))) &&
    (v['deleteOrigin'] === undefined || // T5-82
      (typeof v['deleteOrigin'] === 'string' && COMMIT.test(v['deleteOrigin'])))
  );
}

export async function preparePlanStart(
  host: PlanStartHost,
  request: PlanStartRequest,
): Promise<PlanStartResult> {
  const found = await locate(host, request.repoPath, request.item);
  if ('refused' in found) return { kind: 'refused', reason: found.refused };
  const store = host.repos();
  if (store === undefined) return { kind: 'refused', reason: 'The repo list is not loaded.' };
  switch (request.place) {
    case 'folder':
      return { kind: 'ready', folder: found.repoPath };
    case 'existing': {
      if (found.existing === undefined)
        return { kind: 'refused', reason: `No folder has ${found.branch} checked out.` };
      // The repo's own folder, by git's flag: git spells it by its real path, the list maybe through a link (T5-85).
      if (found.existing.main) return { kind: 'ready', folder: found.repoPath };
      // A session in a worktree gives it a row in the sidebar (sprint 2.4, P8), and starts in the spelling that row has
      // (T5-94, as T5-92's asks): git's real path, in a repo listed through a link, would get a second row.
      const folder = await addWorktreeRow(store, found.repoPath, found.existing.path);
      return {
        kind: 'ready',
        folder,
        worktree: { path: folder, name: basename(folder), branch: found.existing.branch },
      };
    }
    case 'worktree': {
      if (found.existing !== undefined)
        return { kind: 'refused', reason: `${found.branch} is already checked out.` };
      // The item's own branch goes in the folder named from its id; a name typed over it names both, as the *New
      // session* dialog's does (sprint 5.5, P5).
      const name = request.name ?? found.branch;
      const folder = name === found.branch ? found.folder : worktreeFolder(found.repoPath, name);
      const checksOut = name === found.branch && found.branchExists;
      // T5-82: a new branch whose name `origin` has, settled before anything is made, as a session's start does.
      const branch =
        checksOut || request.baseCommit === undefined
          ? name
          : await branchOnOrigin(found, name, folder, request.deleteOrigin);
      if (typeof branch !== 'string') return branch;
      const created = checksOut
        ? await checkoutWorktree(found.repoPath, name, folder)
        : request.baseCommit === undefined
          ? ({ kind: 'refused', reason: 'Bad request.' } as const)
          : await createWorktree(found.repoPath, branch, request.baseCommit, folder);
      if (created.kind === 'refused') return created;
      // Canopy made it for a session: it's added at once (sprint 2.4, P8), and runs the setup script (P9).
      await store.mark(found.repoPath, [created.path], 'added');
      host.madeWorktree(created.path);
      return {
        kind: 'ready',
        folder: created.path,
        worktree: { path: created.path, name: basename(created.path), branch: created.branch },
      };
    }
  }
}

// T5-82: *Start* from *Plans* on a branch name `origin` has, with the check a session's start makes (sprint 5.24, P10).

/** `origin` as main's own git reads it, as last fetched: Canopy fetches nothing. */
const ORIGIN: OriginWorld = {
  checkName: (repo, name, folder) => checkName(repo, name, folder),
  git: gitRun,
};

/** What the menu shows when `origin` has the item's new branch; nothing when its name or folder is taken anyway. */
async function clashFor(found: Located): Promise<PlanOriginClash | undefined> {
  if ((await checkName(found.repoPath, found.branch, found.folder)) !== undefined) return undefined;
  const clash = await originClash(ORIGIN, found.repoPath, found.branch, found.folder);
  if (clash === undefined) return undefined;
  return {
    commit: clash.copy.sha,
    merged: clash.copy.merged,
    fallback: clash.fallback,
    line: clash.line,
    ...(clash.tick === undefined ? {} : { tick: clash.tick }),
  };
}

/**
 * The branch a new worktree gets when `origin` may have `name`, read again now: `name` when it hasn't; for the item's
 * own branch, `name` once the merged copy the menu showed (`deleteOrigin`, the lease) is deleted, else the next free
 * name, as a session's start takes it. A typed name `origin` has is refused, naming a free one, as is a ticked delete
 * that can't go ahead: either way nothing is made, so the user sees why in the menu before choosing again.
 */
async function branchOnOrigin(
  found: Located,
  name: string,
  folder: string,
  deleteOrigin: string | undefined,
): Promise<string | { readonly kind: 'refused'; readonly reason: string }> {
  const taken = await checkName(found.repoPath, name, folder);
  if (taken !== undefined) return { kind: 'refused', reason: taken };
  const clash = await originClash(ORIGIN, found.repoPath, name, folder);
  if (clash === undefined) return name;
  const at = clash.copy.sha.slice(0, 7);
  if (name !== found.branch)
    return {
      kind: 'refused',
      reason: `origin has ${name} already (at ${at}): type another name, such as ${clash.fallback}.`,
    };
  if (deleteOrigin === undefined) return clash.fallback;
  if (!clash.copy.merged || clash.copy.sha !== deleteOrigin)
    return {
      kind: 'refused',
      reason: `origin’s copy of ${name} changed since the menu showed it, so it is kept. ${clash.line}`,
    };
  const deleted = await deleteOnOrigin({ git: gitRun }, found.repoPath, name, deleteOrigin);
  if (goneFromOrigin(deleted)) return name;
  return {
    kind: 'refused',
    reason: `${deleted.trim()} Nothing was made: untick it to start on ${clash.fallback}.`,
  };
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/**
 * Whether a session's folder has a `task` command or skill of its own (sprint 5.5, P4): `.claude/commands/task.md`
 * or `.claude/skills/task/SKILL.md`, the two places Claude Code finds one. Only that each exists is looked at, at
 * these two fixed paths; nothing is read, and nothing the window sends names them.
 */
export async function hasTaskCommand(folder: string): Promise<boolean> {
  const found = await Promise.all([
    isFile(join(folder, '.claude', 'commands', 'task.md')),
    isFile(join(folder, '.claude', 'skills', 'task', 'SKILL.md')),
  ]);
  return found.includes(true);
}

/**
 * The prompt to type into a session started from `ref` in `folder`, from the item as the repo's plan has it now;
 * undefined when it's no longer there, so nothing is typed.
 */
export async function promptFor(
  host: PlanStartHost,
  repoPath: string,
  ref: PlanItemRef,
  folder: string = repoPath,
): Promise<string | undefined> {
  const plan = await host.plans.repoPlan(repoPath, ref.key);
  if (plan?.kind !== 'plan') return undefined;
  const item = findItem(plan, ref);
  if (item === undefined) return undefined;
  const options = (await host.promptOptions?.(repoPath)) ?? {};
  if (item.kind === 'sprint') return startPrompt(item, options);
  // The plan's own file (sprint 5.13: a keyed plan's is not the first's).
  return startPrompt(item, {
    ...options,
    taskCommand: await hasTaskCommand(folder),
    planFile: plan.path,
  });
}

/**
 * Sets a repo's setup script from the window (sprint 5.2, P8), or with undefined turns it off; resolves why it was
 * refused. T5-63: the text of the version turned on is kept with it, so a run of any other version asks first.
 */
export async function saveSetupScript(
  store: RepoStore,
  repoPath: string,
  path: unknown,
): Promise<string | undefined> {
  const repo = await store.get(repoPath);
  if (repo === undefined) return 'That repo isn’t in the list.';
  let trusted: string | undefined;
  if (path !== undefined) {
    if (typeof path !== 'string') return 'Bad request.';
    // Its type and form, then what only this machine can say (ADR 0015): an executable file inside the repo.
    const problem = setupPathProblem(path);
    if (problem !== undefined) return problem;
    if (repo.missing === true) return 'The repo’s folder is gone.';
    const file = await setupFile(repo.path, path);
    if (file.kind === 'refused') return file.reason;
    // T5-63: the version turned on is the one that runs; another asks first, showing the change from its text.
    const text = await readSetupText(file.file);
    if (text.kind === 'unshowable')
      return `Canopy keeps the script’s text to show you when it changes, and ${path} can’t be kept: ${text.reason}.`;
    trusted = text.text;
  }
  return (await store.setSetupScript(repo.path, path, trusted))
    ? undefined
    : 'That repo isn’t in the list.';
}

/** Registers the calls; main's `index.ts` calls `promptFor` when a session starts with an item. */
export function registerPlanStart(host: PlanStartHost): void {
  host.handle(CHANNELS.planPlaces, async (event, repoPath, item): Promise<PlanPlacesResult> => {
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string' || !isPlanItemRef(item))
      return { kind: 'refused', reason: 'Bad request.' };
    return planPlaces(host, repoPath, item);
  });
  host.handle(CHANNELS.preparePlanStart, async (event, request): Promise<PlanStartResult> => {
    if (!host.fromOurWindow(event) || !isPlanStartRequest(request))
      return { kind: 'refused', reason: 'Bad request.' };
    return preparePlanStart(host, request);
  });
  host.handle(CHANNELS.setRepoStartIn, async (event, repoPath, kind, value) => {
    const store = host.repos();
    if (
      !host.fromOurWindow(event) ||
      store === undefined ||
      typeof repoPath !== 'string' ||
      (kind !== 'sprint' && kind !== 'task') ||
      (value !== undefined && !isStartIn(value))
    )
      return false;
    return store.setStartIn(repoPath, kind, value);
  });
  host.handle(CHANNELS.setSetupScript, async (event, repoPath, path) => {
    const store = host.repos();
    if (!host.fromOurWindow(event) || store === undefined || typeof repoPath !== 'string')
      return 'Bad request.';
    return saveSetupScript(store, repoPath, path);
  });
}
