/**
 * Claude Code's session registry, read-only (ADR 0003): each interactive session writes `<config>/sessions/<pid>.json`
 * with its `sessionId` and a `status`. Undocumented, so Canopy reads only those two fields of `<pid>.json` — never the
 * `.key` files beside it — and uses it for one thing: ending a turn the hooks still show as working.
 */
import { readFile } from 'node:fs/promises';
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
