/**
 * Whether a saved session may be reopened (sprint 1.5, P4), checked in main (ADR 0007): the window names only an id,
 * and everything else comes from what Canopy saved.
 */
import type { SavedSession } from '../shared/api';
import type { RepoStore } from './repo-store';
import { sessionFolder } from './repos';
import type { SessionStore } from './session-store';

export interface ReopenDeps {
  readonly repos: RepoStore;
  readonly saved: SessionStore;
  /** The adapter's id: a session is reopened by the agent that ran it. */
  readonly agent: string;
  /** Whether Canopy is running the session now. */
  readonly running: (sessionId: string) => boolean;
  /** Whether another process runs the conversation now (`AgentAdapter.openElsewhere`). */
  readonly openElsewhere: (sessionId: string) => Promise<boolean | undefined>;
}

export type ReopenCheck =
  | {
      readonly kind: 'ok';
      readonly session: SavedSession;
      readonly folder: string;
      readonly branch: string | undefined;
    }
  | { readonly kind: 'refused'; readonly reason: string };

export async function checkReopen(deps: ReopenDeps, sessionId: string): Promise<ReopenCheck> {
  const session = deps.saved.get(sessionId);
  if (session === undefined) return { kind: 'refused', reason: "That session isn't remembered." };
  const name = `“${session.label}”`;
  if (deps.running(sessionId)) return { kind: 'refused', reason: `${name} is already running.` };
  if (session.agent !== deps.agent) {
    return { kind: 'refused', reason: `${name} was run by another agent.` };
  }
  // Its own folder only: the repo's, or one of its worktrees, still there (P5).
  const place = await sessionFolder(deps.repos, session.repoPath, session.folder);
  if (place.kind === 'refused') return place;
  if ((await deps.openElsewhere(sessionId)) === true) {
    return {
      kind: 'refused',
      reason: `${name} is open in another terminal. Close it there first.`,
    };
  }
  return { kind: 'ok', session, folder: place.folder, branch: place.branch };
}
