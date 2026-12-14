/**
 * The session API (sprint 5.4), as main holds it: what it knows of the running sessions (`SessionDirectory`), who may
 * call (`ApiCallers`), and the socket it answers on (`listenForApi`). Main tells it what happens to its sessions, and
 * hands the adapter its socket and tools before any session starts.
 */
import { keyedId } from '../../shared/plan';
import type { PlanItemRef } from '../../shared/start';
import { itemOf } from '../batch/rule';
import { ApiCallers } from './callers';
import { SessionDirectory } from './directory';
import { listenForApi, type ApiServer, type LoggedCall } from './server';
import { allowedTools, type ApiModel } from './tools';

/**
 * The name of a session started from a plan item (P5): `<repo>-<id>`, e.g. `canopy-5.4`, in plain characters; a keyed
 * plan's item by its keyed id, `canopy-ops-1.2` (sprint 5.13).
 */
export function sessionName(repoName: string, item: PlanItemRef): string {
  return `${repoName}-${keyedId(item.id, item.key)}`.replace(/[^A-Za-z0-9._-]+/g, '-');
}

/**
 * The name of a session started in a linked worktree with no plan item (sprint 5.14, P2): after its item on a
 * `sprint-<id>-…` or `task-t<id>-…` branch, as `sessionName` names one from the plan, else `<repo>-<branch>`, `/` and
 * anything else not plain made `-`. Undefined for a detached HEAD: the session keeps Claude Code's own name.
 */
export function worktreeSessionName(
  repoName: string,
  branch: string | undefined,
): string | undefined {
  if (branch === undefined || branch === '') return undefined;
  const id = itemOf(branch);
  return `${repoName}-${id ?? branch}`.replace(/[^A-Za-z0-9._-]+/g, '-');
}

export class SessionApi {
  readonly directory = new SessionDirectory();
  readonly callers = new ApiCallers();
  #server: ApiServer | undefined;
  /** Sprint 5.19 (P3): each tool call the server answered, for *Activity*. */
  onCall: ((entry: LoggedCall) => void) | undefined;

  /** Opens the socket. `model` reads the repos and plans; the sessions come from the directory. */
  async listen(socketPath: string, model: Omit<ApiModel, 'sessions'>): Promise<void> {
    this.#server = await listenForApi(socketPath, {
      model: { ...model, sessions: () => this.directory.list() },
      verify: (sessionId, secret) =>
        this.directory.has(sessionId) && this.callers.verify(sessionId, secret),
      logCall: (entry) => this.onCall?.(entry), // 5.19
    });
  }

  /**
   * What the adapter needs to give a session the API: undefined until the socket is open. `tools` are those its
   * `--settings` allows: never one confirmed in the window (sprint 5.11).
   */
  agentContext(): { readonly socketPath: string; readonly tools: readonly string[] } | undefined {
    if (this.#server === undefined) return undefined;
    return { socketPath: this.#server.socketPath, tools: allowedTools() };
  }

  /** A session ended: it's dropped, and its bridge's connection closed. */
  ended(sessionId: string): void {
    this.directory.ended(sessionId);
    this.callers.forget(sessionId);
    this.#server?.ended(sessionId);
  }

  async close(): Promise<void> {
    await this.#server?.close();
    this.#server = undefined;
  }
}
