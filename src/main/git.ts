/**
 * Git, run as the `git` command in a repo's folder. Only local commands: nothing here fetches, and the one push is a
 * removed worktree's branch deleted on `origin`, on the user's own tick in that ask (`asks/remove-worktree.ts`, T5-56),
 * so nothing else leaves the machine (brief, product rules).
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

/**
 * Variables that point git at another repo or index. Canopy can be started from a shell (or a git hook) that has them
 * set; they must not redirect commands meant for the folder given.
 */
const REDIRECTS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
];

function gitEnv(): NodeJS.ProcessEnv {
  // No optional locks (sprint 2.2): `git status` otherwise refreshes the index under its lock, and Canopy reads it
  // every few seconds while Claude or the user may be running git in the same folder.
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
  };
  for (const name of REDIRECTS) Reflect.deleteProperty(env, name);
  return env;
}

export class GitError extends Error {
  constructor(
    message: string,
    /** git's own message, for the user. */
    readonly stderr: string,
  ) {
    super(message);
    this.name = 'GitError';
  }
}

/** Runs `git -C <folder> <args>` and returns its output. Throws `GitError` with git's message when it fails. */
export async function git(
  folder: string,
  args: readonly string[],
  timeout = 10_000,
): Promise<string> {
  try {
    const { stdout } = await exec('git', ['-C', folder, ...args], {
      env: gitEnv(),
      timeout,
      maxBuffer: 16 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    const raw = (error as { stderr?: unknown }).stderr;
    const stderr = typeof raw === 'string' ? raw.trim() : '';
    throw new GitError(`git ${args[0] ?? ''} failed: ${stderr || String(error)}`, stderr);
  }
}

/** How a git command ended: its exit code (null when it was killed) and its output, for commands whose code is data. */
export interface GitExit {
  readonly code: number | null;
  readonly stdout: string;
}

/**
 * Like `git`, but answers the exit code with the output instead of throwing (sprint 5.18, P2): `merge-tree` exits 1 on
 * a conflict and still prints what it found. `env` adds variables, such as the identity `commit-tree` needs.
 */
export async function gitExit(
  folder: string,
  args: readonly string[],
  env: Readonly<Record<string, string>> = {},
  timeout = 10_000,
): Promise<GitExit> {
  try {
    const { stdout } = await exec('git', ['-C', folder, ...args], {
      env: { ...gitEnv(), ...env },
      timeout,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { code: 0, stdout };
  } catch (error) {
    const e = error as { code?: unknown; stdout?: unknown };
    return {
      code: typeof e.code === 'number' ? e.code : null,
      stdout: typeof e.stdout === 'string' ? e.stdout : '',
    };
  }
}

/** Like `git`, but returns the output's bytes: for file contents, which may not be text (sprint 2.2). */
export async function gitBytes(
  folder: string,
  args: readonly string[],
  timeout = 10_000,
): Promise<Buffer> {
  try {
    const { stdout } = await exec('git', ['-C', folder, ...args], {
      env: gitEnv(),
      timeout,
      maxBuffer: 16 * 1024 * 1024,
      encoding: 'buffer',
    });
    return stdout;
  } catch (error) {
    const raw = (error as { stderr?: unknown }).stderr;
    const stderr = Buffer.isBuffer(raw) ? raw.toString('utf8').trim() : '';
    throw new GitError(`git ${args[0] ?? ''} failed: ${stderr || String(error)}`, stderr);
  }
}

/**
 * Like `gitMaybe`, with `input` on git's stdin (sprint 2.3: `check-ignore --stdin -z`, whose `-z` needs it). A failure
 * means "no".
 */
export function gitMaybeWithInput(
  folder: string,
  args: readonly string[],
  input: string,
): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = execFile(
      'git',
      ['-C', folder, ...args],
      { env: gitEnv(), timeout: 10_000, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => {
        resolve(error === null ? stdout : undefined);
      },
    );
    child.stdin?.end(input);
  });
}

/** Like `git`, but a failure means "no": for commands whose exit code is the answer. */
export async function gitMaybe(
  folder: string,
  args: readonly string[],
): Promise<string | undefined> {
  try {
    return await git(folder, args);
  } catch {
    return undefined;
  }
}

/** The branch checked out in `folder`, or undefined when its HEAD is detached (or it isn't a git folder). */
export async function currentBranch(folder: string): Promise<string | undefined> {
  const out = await gitMaybe(folder, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  return out?.trim() || undefined;
}
