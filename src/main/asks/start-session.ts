/**
 * `start_session`'s ask (sprint 5.11, P2), and `start_sessions`' rows (sprint 5.17, P2): a session in a known repo's own
 * folder, in a new worktree on a named branch from the default branch, or in an existing worktree by its branch, with
 * an optional first command. Everything is checked when the ask is made, so the confirm says exactly what will happen;
 * nothing is made before *Confirm* (the plans brief's criterion: a declined ask leaves no worktree, branch or session
 * behind). The first command is sent once Claude is ready and the worktree's setup script passed (5.17, P4).
 *
 * T5-32: an existing worktree may already have a session, such as the one Canopy starts in a worktree added while it
 * runs (sprint 5.14). Several sessions in one folder are allowed, so the ask isn't refused: its confirm names each
 * session running there, so the user sees that confirming starts another beside it.
 */
import type { AskSpec } from './list';
import type { MainStart, MainStartOutcome } from '../main-starts';
import { branchFolderName } from '../plans/start';
import type { Base, CreateResult, Worktree } from '../worktrees';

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
  sessionsIn(folder: string): readonly RunningSession[];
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
}

/** One checked start, to confirm alone or as a row of a batch. */
export interface StartEntry {
  readonly where: StartWhere;
  /** What it starts as a batch's row, in one line: "A new worktree of app on sprint-5.2-x". */
  readonly title: string;
  /** What it starts as an ask of its own (5.11's words): "Start a session in a new worktree of app". */
  readonly askTitle: string;
  /** Where: the folder, and a new branch's base. */
  readonly details: readonly string[];
  /** The first command, shown in full. */
  readonly prompt?: string;
  /** A new worktree's branch, or the existing worktree's: two rows of a batch can't share one. */
  readonly branch?: string;
  readonly folder: string;
  /**
   * Checks again, makes a new worktree, and starts the session: its outcome ("a session in /w/app: started as …"), or
   * a throw with why not.
   */
  start(): Promise<string>;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/** Why `prompt` can't be typed, or undefined when it can: one line of plain text, at most 8 KiB. */
export function promptProblem(prompt: string): string | undefined {
  if (Buffer.byteLength(prompt, 'utf8') > PROMPT_MAX_BYTES)
    return `The prompt is over ${String(PROMPT_MAX_BYTES / 1024)} KiB.`;
  // Typed as keys: a newline would send it, and an escape would drive the terminal.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(prompt))
    return 'The prompt must be one line, with no control characters: it is typed, and a newline would send it.';
  return undefined;
}

/** How a started session reads in an outcome. */
function startedLine(outcome: MainStartOutcome, prompt: string | undefined): string {
  if (outcome.kind === 'failed') throw new Error(outcome.reason);
  const who = `${outcome.name ?? 'a session'} (id \`${outcome.sessionId}\`)`;
  return prompt === undefined
    ? `started as ${who}`
    : `started as ${who}; its first command is sent once Claude is ready and any setup script has passed`;
}

/** A start, checked; or why it can't be. `askedBy` is told if its first command isn't sent (P4a). */
export async function checkStart(
  world: StartWorld,
  repo: StartRepo,
  args: StartArgs,
  askedBy: string,
): Promise<StartEntry | string> {
  const where = args.where ?? 'folder';
  if (where !== 'folder' && where !== 'new_worktree' && where !== 'worktree')
    return '`where` is `folder`, `new_worktree` or `worktree`.';
  const prompt = args.prompt === undefined ? undefined : text(args.prompt);
  if (args.prompt !== undefined && prompt === undefined)
    return 'The prompt is empty: leave it out for none.';
  const problem = prompt === undefined ? undefined : promptProblem(prompt);
  if (problem !== undefined) return problem;
  const main = (folder: string): MainStart => ({
    repoPath: repo.path,
    folder,
    ...(prompt === undefined ? {} : { prompt, send: true as const, askedBy }),
  });
  const withPrompt = prompt === undefined ? {} : { prompt };

  if (where === 'folder') {
    if (args.branch !== undefined) return 'A session in the repo’s own folder takes no `branch`.';
    return {
      where,
      title: `A session in ${repo.name}’s own folder`,
      askTitle: `Start a session in ${repo.name}’s own folder`,
      details: [`Folder: ${repo.path}`],
      folder: repo.path,
      ...withPrompt,
      start: async () =>
        `a session in ${repo.path}: ${startedLine(await world.startFromMain(main(repo.path)), prompt)}`,
    };
  }

  const branch = text(args.branch);
  if (branch === undefined)
    return where === 'new_worktree'
      ? 'Name the new worktree’s branch: `branch`.'
      : 'Name the worktree by its branch: `branch`.';

  if (where === 'worktree') {
    const found = await findWorktree(world, repo.path, branch);
    if (typeof found === 'string') return found;
    const { folder } = found;
    const already = runningLine(world.sessionsIn(folder));
    return {
      where,
      title: `A session in ${repo.name}’s worktree on ${branch}`,
      askTitle: `Start a session in ${repo.name}’s worktree on ${branch}`,
      details: [`Folder: ${folder}`, ...(already === undefined ? [] : [already])],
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

  // A plan item's branch names its folder by the item's id, as *Start* does (P7; ADR 0009).
  const folder = world.worktreeFolder(repo.path, branchFolderName(branch));
  const taken = await world.checkName(repo.path, branch, folder);
  if (taken !== undefined) return taken;
  const base = await world.defaultBase(repo.path);
  if (base === undefined) return `${repo.name} has no commits to start a branch from.`;
  return {
    where,
    title: `A new worktree of ${repo.name} on ${branch}`,
    askTitle: `Start a session in a new worktree of ${repo.name}`,
    details: [`New branch ${branch}, from ${base.label} (${base.short})`, `Folder: ${folder}`],
    branch,
    folder,
    ...withPrompt,
    start: async () => {
      const created = await world.createWorktree(repo.path, branch, base.commit, folder);
      if (created.kind === 'refused') throw new Error(created.reason);
      world.madeWorktree(created.path);
      const outcome = await world.startFromMain(main(created.path));
      if (outcome.kind === 'failed')
        throw new Error(`the worktree ${created.path} was made, but ${outcome.reason}`);
      return `a session in a new worktree, ${created.path}, on a new branch ${branch} from ${base.label} (${base.short}): ${startedLine(outcome, prompt)}`;
    },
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
  return {
    kind: 'start_session',
    title: entry.askTitle,
    details: [
      ...entry.details,
      entry.prompt === undefined
        ? 'No first command.'
        : `Its first command, sent once Claude is ready and any setup script has passed: ${entry.prompt}`,
    ],
    act: async () => `The user confirmed ${await entry.start()}.`,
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
