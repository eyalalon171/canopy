/**
 * `start_session`'s ask (sprint 5.11, P2): a session in a known repo's own folder, in a new worktree on a named branch
 * from the default branch, or in an existing worktree by its branch, with an optional prompt typed and not sent.
 * Everything is checked when the ask is made, so the confirm says exactly what will happen; nothing is made before
 * *Confirm* (the plans brief's criterion: a declined ask leaves no worktree, branch or session behind).
 */
import type { AskSpec } from './list';
import type { MainStart } from '../main-starts';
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
  /** Why `name` can't be a new worktree's branch and folder, or undefined when it can. */
  checkName(repoPath: string, name: string): Promise<string | undefined>;
  /** The folder a new worktree on `name` gets. */
  worktreeFolder(repoPath: string, name: string): string;
  listWorktrees(repoPath: string): Promise<readonly Worktree[]>;
  createWorktree(repoPath: string, name: string, baseCommit: string): Promise<CreateResult>;
  /** Canopy made this worktree for a session: its setup script runs, as for *Start* (sprint 5.2, P9). */
  madeWorktree(path: string): void;
  /** Asks the window to start the session (P2). */
  startFromMain(start: MainStart): void;
}

export interface StartArgs {
  readonly where: unknown;
  readonly branch: unknown;
  readonly prompt: unknown;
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

/** The ask for `start_session`, or why it can't be made. */
export async function startAsk(
  world: StartWorld,
  repo: StartRepo,
  args: StartArgs,
): Promise<AskSpec | string> {
  const where = args.where ?? 'folder';
  if (where !== 'folder' && where !== 'new_worktree' && where !== 'worktree')
    return '`where` is `folder`, `new_worktree` or `worktree`.';
  const prompt = args.prompt === undefined ? undefined : text(args.prompt);
  if (args.prompt !== undefined && prompt === undefined)
    return 'The prompt is empty: leave it out for none.';
  const problem = prompt === undefined ? undefined : promptProblem(prompt);
  if (problem !== undefined) return problem;
  const promptLine =
    prompt === undefined ? 'No prompt.' : `Its prompt, typed and not sent: ${prompt}`;
  const withPrompt = (start: Omit<MainStart, 'prompt'>): MainStart =>
    prompt === undefined ? start : { ...start, prompt };
  const startedLine =
    prompt === undefined
      ? 'Canopy is starting it.'
      : 'Canopy is starting it, with its prompt typed and not sent.';

  if (where === 'folder') {
    if (args.branch !== undefined) return 'A session in the repo’s own folder takes no `branch`.';
    return {
      kind: 'start_session',
      title: `Start a session in ${repo.name}’s own folder`,
      details: [`Folder: ${repo.path}`, promptLine],
      act: () => {
        world.startFromMain(withPrompt({ repoPath: repo.path, folder: repo.path }));
        return Promise.resolve(`The user confirmed a session in ${repo.path}. ${startedLine}`);
      },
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
    return {
      kind: 'start_session',
      title: `Start a session in ${repo.name}’s worktree on ${branch}`,
      details: [`Folder: ${folder}`, promptLine],
      act: async () => {
        const still = await findWorktree(world, repo.path, branch);
        if (typeof still === 'string' || still.folder !== folder)
          throw new Error(`the worktree on ${branch} is no longer at ${folder}`);
        world.startFromMain(withPrompt({ repoPath: repo.path, folder }));
        return `The user confirmed a session in ${folder}, on ${branch}. ${startedLine}`;
      },
    };
  }

  const taken = await world.checkName(repo.path, branch);
  if (taken !== undefined) return taken;
  const base = await world.defaultBase(repo.path);
  if (base === undefined) return `${repo.name} has no commits to start a branch from.`;
  const folder = world.worktreeFolder(repo.path, branch);
  return {
    kind: 'start_session',
    title: `Start a session in a new worktree of ${repo.name}`,
    details: [
      `New branch ${branch}, from ${base.label} (${base.short})`,
      `Folder: ${folder}`,
      promptLine,
    ],
    act: async () => {
      const created = await world.createWorktree(repo.path, branch, base.commit);
      if (created.kind === 'refused') throw new Error(created.reason);
      world.madeWorktree(created.path);
      world.startFromMain(withPrompt({ repoPath: repo.path, folder: created.path }));
      return `The user confirmed a session in a new worktree, ${created.path}, on a new branch ${branch} from ${base.label} (${base.short}). ${startedLine}`;
    },
  };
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
