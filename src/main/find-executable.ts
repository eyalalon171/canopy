/**
 * Finds a command the way the user's terminal would. An app opened from the Finder gets a minimal PATH, so when the
 * command isn't on Canopy's own PATH, ask the user's login shell.
 */
import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

function onPath(command: string, path: string | undefined): string | undefined {
  for (const dir of (path ?? '').split(delimiter)) {
    if (dir === '') continue;
    const candidate = join(dir, command);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // not here
    }
  }
  return undefined;
}

export async function findExecutable(command: string): Promise<string | undefined> {
  const direct = onPath(command, process.env['PATH']);
  if (direct !== undefined) return direct;
  const shell = process.env['SHELL'] ?? '/bin/zsh';
  try {
    const { stdout } = await run(shell, ['-l', '-c', `command -v ${command}`], { timeout: 5000 });
    const found = stdout.trim().split('\n').pop();
    return found?.startsWith('/') === true ? found : undefined;
  } catch {
    return undefined;
  }
}

/** Runs a program and gives its standard output; rejects on failure or timeout. */
export type RunProgram = (file: string, args: string[], timeoutMs: number) => Promise<string>;

const runProgram: RunProgram = async (file, args, timeoutMs) =>
  (await run(file, args, { timeout: timeoutMs })).stdout;

const PATH_MARKER = '__CANOPY_PATH__';

/**
 * The PATH the user's terminal has, from their login shell, or `undefined` when the shell fails, takes longer than
 * `timeoutMs` or prints none (sprint 4.1, P7). Interactive too (`-i`), as a terminal is, since many put their PATH in
 * `.zshrc` or `.bashrc`. What the shell's startup files print around it is skipped: the PATH comes after a marker.
 */
export async function loginShellPath(
  env: Readonly<Record<string, string | undefined>>,
  runIt: RunProgram = runProgram,
  timeoutMs = 5000,
): Promise<string | undefined> {
  const shell = env['SHELL']?.startsWith('/') === true ? env['SHELL'] : '/bin/sh';
  try {
    const stdout = await runIt(
      shell,
      ['-l', '-i', '-c', `printf '\\n${PATH_MARKER}%s\\n' "$PATH"`],
      timeoutMs,
    );
    const line = stdout.split('\n').findLast((l) => l.startsWith(PATH_MARKER));
    const path = line?.slice(PATH_MARKER.length).trim();
    return path === undefined || path === '' ? undefined : path;
  } catch {
    return undefined;
  }
}

/**
 * An app opened from the Finder, the Dock or a desktop launcher gets the session's minimal PATH, not the one the
 * user's terminal has. Sessions, their status line commands and shells then miss what the user installed. Started
 * from a terminal (`TERM` is set), Canopy already has the terminal's PATH and keeps it.
 */
export function needsLoginShellPath(env: Readonly<Record<string, string | undefined>>): boolean {
  return env['TERM'] === undefined || env['TERM'] === '';
}
