/**
 * A repo's plan as Canopy reads it (sprint 5.1): its phases, sprints, tasks, Deferred pile and Changelog, from a plan
 * source (ADR 0018). Shared by main, which parses, and the window, which only shows. The format is
 * `docs/plan-format.md`.
 */

/** The five status marks (⚪ 🟡 🟢 ⏸ ✖). */
export type PlanMark = 'planned' | 'in-progress' | 'done' | 'on-hold' | 'dropped';

export interface PlanStatus {
  readonly mark: PlanMark;
  /** What follows the mark in its cell (`sprint 2.4` in `🟢 sprint 2.4`), or empty. */
  readonly note: string;
}

export interface PlanPhase {
  /** The phase's number, as written (`0`, `5`). */
  readonly number: string;
  readonly name: string;
  readonly status: PlanStatus;
  readonly doneWhen: string;
  readonly ships: string;
  /** The roadmap's line the row is on, from 1. */
  readonly line: number;
}

export interface PlanProgress {
  /** Checkboxes ticked in the sprint file's *Plan*. */
  readonly done: number;
  readonly total: number;
  /** The sprint file's last *Log* entry, or undefined when it has none. */
  readonly lastLog?: string;
}

export interface PlanSprint {
  /** `<phase>.<n>`. */
  readonly id: string;
  readonly slug: string;
  /** The phase the id names. */
  readonly phase: string;
  readonly status: PlanStatus;
  /** The queue's *Notes*, else the phase table's *Focus*. */
  readonly notes: string;
  /** Its place in the Execution queue, from 0; undefined when only a phase table lists it. */
  readonly queue?: number;
  /** The sprint file, relative to the repo's folder; undefined when the sprint has none. */
  readonly file?: string;
  /** The branch its work runs on: the sprint file's `branch:`, else `sprint-<id>-<slug>`. */
  readonly branch: string;
  /** From the sprint file; undefined when there's no file, or it couldn't be read. */
  readonly progress?: PlanProgress;
  /** The issues its file's front matter lists (`issues: [12, 15]`, sprint 5.8); absent when none. */
  readonly issues?: readonly number[];
  /** The sprints its file's front matter says it depends on (`depends_on: [5.6]`, sprint 5.7); absent when none. */
  readonly dependsOn?: readonly string[];
  readonly line: number;
}

export interface PlanTask {
  /** `T<phase>-<n>`. */
  readonly id: string;
  /** The phase whose section lists it. */
  readonly phase: string;
  readonly text: string;
  readonly status: PlanStatus;
  readonly next: string;
  /** The issues its *Source* cell names as `#<n>` (sprint 5.8); absent when none. Other cells name nothing. */
  readonly issues?: readonly number[];
  readonly line: number;
}

export interface PlanDeferred {
  readonly item: string;
  readonly trigger: string;
  readonly line: number;
}

export interface PlanChange {
  /** `YYYY-MM-DD`. */
  readonly date: string;
  readonly title: string;
  /** The entry's list items, each as one line of text. */
  readonly items: readonly string[];
  readonly line: number;
}

export interface PlanProblem {
  /** The file, relative to the repo's folder. */
  readonly file: string;
  /** From 1; 0 when the problem is the whole file. */
  readonly line: number;
  readonly message: string;
  /** For a table row that couldn't be read, its cells: an overlay doesn't take it for a deleted row. */
  readonly cells?: readonly string[];
}

/** One version of a plan: a roadmap file and the sprint files it links, on one branch or folder. */
export interface Plan {
  readonly phases: readonly PlanPhase[];
  readonly sprints: readonly PlanSprint[];
  readonly tasks: readonly PlanTask[];
  readonly deferred: readonly PlanDeferred[];
  readonly changelog: readonly PlanChange[];
  readonly problems: readonly PlanProblem[];
}

/** How a branch left a row, against the default branch at the point the branch left it. */
export type OverlayChange = 'added' | 'changed' | 'deleted';

/**
 * A row as the view shows it: the default branch's (no `change`), or as one or more open branches have it. A row two
 * branches changed the same way is one row with both branches; changed differently, it's two rows.
 */
export interface Overlaid<T> {
  readonly row: T;
  readonly change?: OverlayChange;
  /** The branches that left the row so, empty for the default branch's own row. */
  readonly branches: readonly string[];
}

/** A problem, with the branch whose copy of the plan has it (undefined for the default branch). */
export interface BranchProblem extends PlanProblem {
  readonly branch?: string;
}

/** Where a repo's plan comes from: nothing, or Canopy's format at a path inside the repo (ADR 0018). */
export type PlanSource =
  { readonly kind: 'none' } | { readonly kind: 'canopy'; readonly path: string };

/** A sprint's branch by the format's name, `sprint-<id>-<slug>` with spaces as `-`. */
export function sprintBranch(id: string, slug: string): string {
  return `sprint-${id}-${slug.trim().replace(/\s+/g, '-')}`;
}

/** A task's branch prefix, `task-t<phase>-<n>-`: a branch named so is that task's. */
export function taskBranchPrefix(id: string): string {
  return `task-${id.toLowerCase()}-`;
}

/** The default path of a Canopy-format roadmap. */
export const DEFAULT_PLAN_PATH = 'docs/roadmap.md';

/** An open branch whose plan was read, and where from. */
export interface PlanBranch {
  readonly name: string;
  /** A folder Canopy knows has it checked out, read live; undefined when it was read with `git show`. */
  readonly folder?: string;
}

/** A repo's plan with each open branch's rows over the default branch's (sprint 5.1, P6). */
export type RepoPlan =
  | {
      readonly kind: 'plan';
      readonly repo: string;
      /** The default branch the base was read from (`main`). */
      readonly base: string;
      readonly branches: readonly PlanBranch[];
      readonly phases: readonly Overlaid<PlanPhase>[];
      readonly sprints: readonly Overlaid<PlanSprint>[];
      readonly tasks: readonly Overlaid<PlanTask>[];
      readonly deferred: readonly Overlaid<PlanDeferred>[];
      readonly changelog: readonly Overlaid<PlanChange>[];
      readonly problems: readonly BranchProblem[];
    }
  /** The source is on but its file isn't there (on the default branch), or the repo isn't a git repo. */
  | {
      readonly kind: 'missing';
      readonly repo: string;
      readonly path: string;
      readonly reason: string;
    };
