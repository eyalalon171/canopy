/**
 * A batch's merge order as main works it out and the window and the session API show it (sprint 5.7, ADR 0023), and a
 * lead's batch merged as a train (sprint 5.18, ADR 0024).
 */
import type { BatchMode } from './modes'; // sprint 7.4

/**
 * A branch's state. *ready* (sprint 5.18) is a branch of a lead's batch with a check passed on its pushed head, which
 * waits for the train; the others are 5.7's, and a branch of a batch is *clear* once its train's gate passed.
 */
export type BatchState =
  'working' | 'gating' | 'waiting' | 'needs-main' | 'ready' | 'clear' | 'held' | 'merged';

/**
 * A train's state (sprint 5.18, P4): *building* while some branch of the batch isn't ready yet; *conflict* when two
 * branches stopped its build; *built*, then *gating*, *passed* or *failed* by the lead's gate on its commit; *merging*
 * once one of its branches merged; *merged* once all did.
 */
export type TrainState =
  'building' | 'conflict' | 'built' | 'gating' | 'passed' | 'failed' | 'merging' | 'merged';

/** A lead's batch's train, as of the repo's last check (sprint 5.18). */
export interface TrainView {
  readonly state: TrainState;
  /** The lead's session. */
  readonly lead: string;
  /** The `plan-*` branch the lead named as its own (sprint 5.22, P1), which rides last from any worktree. */
  readonly plan?: string;
  /** Its commit, kept in `refs/canopy/train/<default>`; absent before a build or after a conflict. */
  readonly commit?: string;
  /** Its branches in order: as built, or as it would be built while *building*. */
  readonly cars: readonly string[];
  /** Built from the branches the lead named (a bisect, P6), not the whole batch. */
  readonly subset?: boolean;
  /** The pair that stopped the build. */
  readonly conflict?: {
    readonly branch: string;
    /** The earlier branch; absent when it conflicts with the default branch itself. */
    readonly with?: string;
    readonly files: readonly string[];
  };
  /** The lead's gate on its commit. */
  readonly gate?: {
    readonly sha: string;
    readonly result: 'running' | 'passed' | 'failed';
    readonly at: number;
  };
  /** One line saying why it's in this state. */
  readonly reason: string;
  /** Sprint 7.6 (P3, P6): the batch's mode, the user's tick on its start ask; absent is manual. 7.4: or full-auto. */
  readonly mode?: BatchMode;
}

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
  /** In its repo's lead's batch, so it merges in the train (sprint 5.18). */
  readonly batched?: true;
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
   * concerned gets them. Kept in memory only. T5-93: a repo with a lead and no batch is sent with no branches and
   * this alone, so the window marks the lead's card and offers *No lead*.
   */
  readonly coordinator?: string;
  readonly branches: readonly BatchBranch[];
  /** The lead's batch's train (sprint 5.18); absent when the repo has no lead's batch. */
  readonly train?: TrainView;
}
