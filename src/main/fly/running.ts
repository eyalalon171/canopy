/**
 * The tools each session runs now (T7-21, #226), as the window shows them in Fly's pop-out band and the HUD's head. Kept
 * in main's memory for the open turn only: a session whose turn ended, or that ended, has none. A path is shown only
 * inside the session's folder, relative to it (ADR 0013's rule for what the window sees of the user's files).
 */
import { realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';

import {
  FLY_RUNNING_MAX,
  oneLine,
  type FlyRunning,
  type FlyRunningCall,
  type FlyRunningTool,
} from '../../shared/fly';

/**
 * `path` with its links resolved (T7-43): the folder Canopy keeps may go through one (macOS's `/var` is a link to
 * `/private/var`) while a hook names the file by its real path. A file not yet on disk, as a `Write` makes, is resolved
 * through its nearest parent that is; a path none of whose parents resolve is kept as it is.
 */
function real(path: string): string {
  const rest: string[] = [];
  for (let at = path; ; at = dirname(at)) {
    try {
      return join(realpathSync(at), ...rest);
    } catch {
      if (dirname(at) === at) return path;
      rest.unshift(basename(at));
    }
  }
}

/** A call as the window shows it: a path only when it lies inside `folder`, relative to it, both links resolved. */
export function shownTool(call: FlyRunningCall, folder: string | undefined): FlyRunningTool {
  const agent = call.agent === true ? { agent: true as const } : {};
  if (call.command !== undefined) return { tool: call.tool, text: oneLine(call.command), ...agent };
  if (call.path === undefined || folder === undefined) return { tool: call.tool, ...agent };
  const inside = relative(real(folder), real(call.path));
  if (inside === '' || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside))
    return { tool: call.tool, ...agent };
  return { tool: call.tool, text: oneLine(inside), ...agent };
}

export class RunningTools {
  readonly #bySession = new Map<string, readonly FlyRunningTool[]>();

  constructor(
    private readonly folderOf: (sessionId: string) => string | undefined,
    private readonly changed: (running: FlyRunning) => void,
  ) {}

  /** A session's running calls, all of them, as its adapter reported them. */
  set(sessionId: string, calls: readonly FlyRunningCall[]): void {
    const folder = this.folderOf(sessionId);
    const tools = calls.slice(-FLY_RUNNING_MAX).map((c) => shownTool(c, folder));
    const before = this.#bySession.get(sessionId) ?? [];
    if (tools.length === 0) this.#bySession.delete(sessionId);
    else this.#bySession.set(sessionId, tools);
    if (JSON.stringify(before) !== JSON.stringify(tools)) this.changed({ sessionId, tools });
  }

  /** The session ended: nothing of it is kept. */
  forget(sessionId: string): void {
    if (this.#bySession.delete(sessionId)) this.changed({ sessionId, tools: [] });
  }

  /** Every session's running tools now, for a window that opens. */
  all(): FlyRunning[] {
    return [...this.#bySession].map(([sessionId, tools]) => ({ sessionId, tools }));
  }
}
