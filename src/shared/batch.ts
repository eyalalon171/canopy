/**
 * A batch's merge order as main works it out and the window and the session API show it (sprint 5.7, ADR 0023).
 */

export type BatchState =
  'working' | 'gating' | 'waiting' | 'needs-main' | 'clear' | 'held' | 'merged';

/** Something a branch waits on: an item or branch, and why. */
export interface BatchWait {
  /** As the user reads it: the plan item (`2.14`, `T5-5`) or the branch. */
  readonly on: string;
  readonly why: string;
}

/** One open sprint or task branch in a repo's batch. */
export interface BatchBranch {
  readonly branch: string;
  /** The plan item its name gives (`5.7`, `T2-30`); absent for another name. */
  readonly item?: string;
  readonly state: BatchState;
  /** Its place in the merge order, from 1; absent when it isn't in the order (no gate yet, held, merged). */
  readonly place?: number;
  readonly waitsOn: readonly BatchWait[];
  /** One line saying why it's in this state. */
  readonly reason: string;
  /** The sessions on it, running or saved. */
  readonly sessionIds: readonly string[];
  /** Its last gate, as its session reported it. */
  readonly gate?: {
    readonly sha: string;
    readonly result: 'running' | 'passed' | 'failed';
    readonly at: number;
  };
  /** What its session declared it merges after. */
  readonly after: readonly BatchWait[];
  readonly held: boolean;
  readonly ahead: boolean;
}

/** A repo's batch, as of its last check. */
export interface RepoBatch {
  readonly repoPath: string;
  /** The default branch (`main`). */
  readonly base: string;
  /** `origin/<base>` at the last check. */
  readonly baseSha: string;
  /**
   * The session Canopy's notices for this repo go to, picked in the window (sprint 5.12, P3); absent when each session
   * concerned gets them. Kept in memory only.
   */
  readonly coordinator?: string;
  readonly branches: readonly BatchBranch[];
}
