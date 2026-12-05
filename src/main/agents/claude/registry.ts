/**
 * Claude Code's session registry, read-only (ADR 0003): each interactive session writes `<config>/sessions/<pid>.json`
 * with its `sessionId` and a `status`. Undocumented, so Canopy reads only those two fields of `<pid>.json` — never the
 * `.key` files beside it — and uses it for two things: ending a turn the hooks still show as working, and (sprint
 * 1.5) not reopening a conversation that another process is running.
 */
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Where Claude Code keeps its registry: `$CLAUDE_CONFIG_DIR/sessions`, or `~/.claude/sessions`. */
export function registryDir(env: Readonly<Record<string, string | undefined>>): string {
  const config = env['CLAUDE_CONFIG_DIR'];
  return join(
    config !== undefined && config !== '' ? config : join(homedir(), '.claude'),
    'sessions',
  );
}

/** Whether process `pid` is alive. An entry left by a killed process outlives it. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists, but belongs to another user.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * The pid of a live process whose entry holds `sessionId`, or undefined. Reads only `<pid>.json` files, and only their
 * `sessionId`. A second `claude --resume <id>` starts without a warning and reports the same id (sprint 1.5 trial), so
 * this is how Canopy sees one.
 */
export async function findLiveSession(dir: string, sessionId: string): Promise<number | undefined> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return undefined;
  }
  for (const name of names) {
    const match = /^(\d+)\.json$/.exec(name);
    if (match?.[1] === undefined) continue;
    const pid = Number(match[1]);
    try {
      const data = JSON.parse(await readFile(join(dir, name), 'utf8')) as { sessionId?: unknown };
      if (data.sessionId === sessionId && alive(pid)) return pid;
    } catch {
      // Gone or being rewritten: not this one.
    }
  }
  return undefined;
}

/**
 * The `status` of process `pid`'s entry, if that entry belongs to `sessionId`. `missing` when there is no entry;
 * undefined when it can't be read, belongs to another session, or has no string status — none of which says anything.
 */
export async function readRegistryStatus(
  dir: string,
  pid: number,
  sessionId: string,
): Promise<string | undefined> {
  let text: string;
  try {
    text = await readFile(join(dir, `${String(pid)}.json`), 'utf8');
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : undefined;
  }
  try {
    const data = JSON.parse(text) as { sessionId?: unknown; status?: unknown };
    if (data.sessionId !== sessionId) return undefined;
    return typeof data.status === 'string' ? data.status : undefined;
  } catch {
    // Being rewritten; the next poll reads it.
    return undefined;
  }
}
