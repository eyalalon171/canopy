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
