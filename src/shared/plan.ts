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
  /**
   * Sprint 7.7 (P4): each *Plan* checkbox in order, its first line's text and whether it is ticked, for *Fly*'s
   * context rail; absent when the file has none. The session API's `plan` tool leaves it out.
   */
  readonly steps?: readonly PlanStep[];
}

/** One checkbox of a sprint file's *Plan* (sprint 7.7): its first line, the box left out, and its tick. */
export interface PlanStep {
  readonly text: string;
  readonly done: boolean;
}

export interface PlanSprint {
  /** `<phase>.<n>`, with any further `.<n>` levels (`2.4.1`). */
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
  /**
   * The files and folders (ending in `/`) its file's front matter says it touches (`touches:`, sprint 5.12), relative
   * to the repo's folder; absent when none. Canopy warns a session that edits one from another branch.
   */
  readonly touches?: readonly string[];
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

/**
 * A plan's key (sprint 5.13, P1; ADR 0018, amended): each roadmap of a repo beyond its first has one, which its items
 * carry wherever an id names them outside its own files (`ops-1.2`, `sprint-ops-1.2-…`). Lowercase letters and digits,
 * starting with a letter, at most 10.
 */
const KEY = '[a-z][a-z0-9]{0,9}';
/**
 * A sprint's id (ADR 0018; further levels since sprint 5.15, #65): `<phase>.<n>`, and any number of further `.<n>`
 * levels for a sprint numbered under another (`2.4.1`, `2.4.1.2`). The phase is the first number. Every place that
 * reads a sprint id takes this one pattern.
 */
export const SPRINT_ID = '\\d+(?:\\.\\d+)+';
const TASK_ID = 'T\\d+-\\d+';

/** Whether `text` is a whole sprint id, at any depth. */
export function isSprintId(text: string): boolean {
  return new RegExp(`^${SPRINT_ID}$`).test(text);
}

/** Why `key` can't be a plan's key, or undefined when it can. Uniqueness within a repo is checked by the caller. */
export function planKeyProblem(key: string): string | undefined {
  if (key === '') return 'Give the plan a key.';
  if (!new RegExp(`^${KEY}$`).test(key))
    return 'A key is lowercase letters and digits, starting with a letter, at most 10.';
  // `task-t1-t1-3-…` would read like a bare task's branch at a glance.
  if (/^t\d+$/.test(key)) return 'A key can’t look like a task’s phase (t1, t2, …).';
  return undefined;
}

/** An item's id as named outside its own plan's files: `<key>-<id>` for a keyed plan, the bare id for the first. */
export function keyedId(id: string, key?: string): string {
  return key === undefined ? id : `${key}-${id}`;
}

/** A sprint or task id as written outside its plan (`ops-1.2`, `ops-T1-3`, `1.2`), split; undefined if it isn't one. */
export function splitKeyedId(
  text: string,
): { readonly key?: string; readonly id: string } | undefined {
  const m = new RegExp(`^(?:(${KEY})-)?(${SPRINT_ID}|${TASK_ID})$`).exec(text);
  if (!m) return undefined;
  const id = m[2] ?? '';
  return m[1] === undefined ? { id } : { key: m[1], id };
}

/** A sprint's branch by the format's name, `sprint-<id>-<slug>` with spaces as `-`; a keyed plan's `sprint-<key>-…`. */
export function sprintBranch(id: string, slug: string, key?: string): string {
  return `sprint-${keyedId(id, key)}-${slug.trim().replace(/\s+/g, '-')}`;
}

/**
 * A task's branch prefix, `task-t<phase>-<n>-`, or a keyed plan's `task-<key>-t<phase>-<n>-`: a branch named so is
 * that task's. A bare prefix never starts a keyed branch, since no key looks like `t<digits>`.
 */
export function taskBranchPrefix(id: string, key?: string): string {
  return `task-${keyedId(id.toLowerCase(), key)}-`;
}

/**
 * The plan item a branch is for, by the format's names (sprint 5.13, P1): `sprint-5.7-…` → `5.7`, `task-t2-30-…` →
 * `T2-30`, `sprint-ops-1.2-…` → `1.2` of the plan keyed `ops`. A branch with no key is the first plan's. Undefined for
 * any other branch. A sprint file's own `branch:` isn't seen here: that's the plan's to match.
 */
export function branchItem(
  branch: string,
): { readonly key?: string; readonly id: string } | undefined {
  const sprint = new RegExp(`^sprint-(?:(${KEY})-)?(${SPRINT_ID})-`).exec(branch);
  const task = sprint ? null : new RegExp(`^task-(?:(${KEY})-)?t(\\d+)-(\\d+)-`).exec(branch);
  if (!sprint && !task) return undefined;
  const key = (sprint ?? task)?.[1];
  const id = sprint ? (sprint[2] ?? '') : `T${task?.[2] ?? ''}-${task?.[3] ?? ''}`;
  return key === undefined ? { id } : { key, id };
}

/** The default path of a Canopy-format roadmap. */
export const DEFAULT_PLAN_PATH = 'docs/roadmap.md';

/** A roadmap of a repo beyond its first, and its key (sprint 5.13, P2). */
export interface KeyedPlanPath {
  readonly path: string;
  readonly key: string;
}

/** At most this many roadmaps beyond the first, so a hand-edited `repos.json` can't make Canopy read dozens. */
export const MORE_PLANS_CAP = 9;

/**
 * A key to offer for a roadmap found at `path` (P2): its file's name without `.md` and the word *roadmap*, else its
 * folder's name, cut to a key's shape; `plan2`, `plan3`… when that's empty, refused or taken. The user may change it.
 */
export function suggestPlanKey(path: string, taken: readonly string[]): string {
  const parts = path.split('/');
  const shaped = (name: string) =>
    name
      .toLowerCase()
      .replace(/\.md$/, '')
      .replace(/roadmap/g, '')
      .replace(/[^a-z0-9]/g, '')
      .replace(/^[0-9]+/, '')
      .slice(0, 10);
  for (const name of [parts.at(-1) ?? '', parts.at(-2) ?? '']) {
    const key = shaped(name);
    if (planKeyProblem(key) === undefined && !taken.includes(key)) return key;
  }
  for (let n = 2; ; n++) if (!taken.includes(`plan${String(n)}`)) return `plan${String(n)}`;
}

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
      /** The roadmap's path inside the repo (sprint 5.13: a repo may have several). */
      readonly path: string;
      /** The plan's key; absent for the repo's first plan (sprint 5.13, P1). */
      readonly key?: string;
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
      /** As a read plan's (sprint 5.13). */
      readonly key?: string;
      readonly reason: string;
    };

/**
 * Whether an open branch's changes belong over a plan (sprint 5.13, P3): a branch named for an item of a keyed plan
 * (`sprint-ops-1.2-…`) over that plan only, one named for a bare item (`sprint-1.2-…`) over the first plan only, and
 * any other branch, or one whose key no plan of the repo has, over every plan it changed.
 */
export function branchTiedTo(
  branch: string,
  key: string | undefined,
  keys: readonly string[],
): boolean {
  const item = branchItem(branch);
  if (item === undefined) return true;
  if (item.key !== undefined && !keys.includes(item.key)) return true;
  return item.key === key;
}
