/**
 * The modes (sprint 7.6; the leads brief's decisions 4 and 6, as amended 2026-12-13): *Manual* and *Semi-auto*, chosen
 * per batch by a tick on the batch's start ask, which is always confirmed. The global default and a repo's own mode
 * only pre-set that tick (P2, P3); neither acts on its own. In a batch the user confirmed as semi-auto, its lead's later
 * asks about its own batch run with no *Confirm* (P4), each checked as at a *Confirm*, logged, and shown *done* where
 * the lead's asks dock.
 */

export type Mode = 'manual' | 'semi-auto';

/** A repo's own mode: one of the modes, or the global default. */
export type RepoMode = 'default' | Mode;

export const MODES: readonly Mode[] = ['manual', 'semi-auto'];

export function isMode(value: unknown): value is Mode {
  return value === 'manual' || value === 'semi-auto';
}

export function isRepoMode(value: unknown): value is RepoMode {
  return value === 'default' || isMode(value);
}

/** The mode a batch's start tick is pre-set to (P3): the repo's own, else the global default. */
export function presetMode(repoMode: RepoMode | undefined, globalDefault: Mode): Mode {
  return repoMode === undefined || repoMode === 'default' ? globalDefault : repoMode;
}

/** The id of the start ask's *Semi-auto for this batch* tick (P3). */
export const SEMI_AUTO_CHOICE = 'semi-auto';

/** The tick's label, in the ask and the docs. */
export const SEMI_AUTO_LABEL = 'Semi-auto for this batch';

/** What the tick lets the batch's lead do with no *Confirm* (P3), each line as the ask lists it. */
export const SEMI_AUTO_LETS: readonly string[] = [
  'remove its merged worktrees and delete their merged branches, here and on origin',
  "end this batch's sessions",
  'start a worker again in its worktree',
  'adopt an open branch into the batch',
];

/** What the tick never covers (decisions at planning), under the list. */
export const SEMI_AUTO_STILL =
  'A new item’s start, the merge and any other session’s ask still wait for your Confirm.';

/**
 * An ask a semi-auto batch's lead made that ran with no *Confirm* (P4): shown *done*, with no buttons, where the lead's
 * asks dock (P1's look: one line each, the last three, each kept for a minute), and logged in its repo's *Messages*.
 */
export interface DoneAsk {
  readonly id: string;
  /** The asking session, the batch's lead, and the name it's shown by. */
  readonly sessionId: string;
  readonly name: string;
  readonly repoPath: string;
  /** What ran, as its ask's title: "End 2 sessions". */
  readonly title: string;
  /** Its outcome, one line per row as the caller was told. */
  readonly outcome: string;
  /** When it ran, in ms since the epoch. */
  readonly at: number;
}

/** How long a *done* line stays in the dock (P1), and how many show at once. */
export const DONE_KEEP_MS = 60_000;
export const DONE_SHOWN = 3;

/** The *done* lines a session's dock shows at `now`: its own, newest first, at most `DONE_SHOWN`, none older. */
export function doneFor(all: readonly DoneAsk[], sessionId: string, now: number): DoneAsk[] {
  return all
    .filter((d) => d.sessionId === sessionId && now - d.at < DONE_KEEP_MS)
    .sort((a, b) => b.at - a.at)
    .slice(0, DONE_SHOWN);
}
