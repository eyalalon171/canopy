/**
 * The *Plans* view's logic (sprint 5.1, P7), apart from React so it can be tested: a cell's inline Markdown as plain
 * pieces, which sessions run on a sprint's or task's branch, and which sprints count as open.
 */
import type {
  Overlaid,
  OverlayChange,
  PlanMark,
  PlanSprint,
  PlanTask,
  RepoPlan,
} from '../../shared/plan';
import type { NoPlanState, Repo } from '../../shared/api';
import { taskBranchPrefix } from '../../shared/plan';
import type { PlanItemRef } from '../../shared/start';
import type { Light } from './model';

/** A piece of a cell's text: plain, code, bold or emphasised. Links keep their text only: the view opens nothing. */
export interface Piece {
  readonly kind: 'text' | 'code' | 'strong' | 'em';
  readonly text: string;
}

/** Splits a cell's inline Markdown into pieces: `code`, **bold**, *em* or _em_, and [text](link) as its text. */
export function inlinePieces(source: string): Piece[] {
  const pieces: Piece[] = [];
  const push = (kind: Piece['kind'], text: string) => {
    const last = pieces.at(-1);
    if (kind === 'text' && last?.kind === 'text')
      pieces[pieces.length - 1] = { kind, text: last.text + text };
    else if (text !== '') pieces.push({ kind, text });
  };
  const pattern =
    /`([^`]+)`|\*\*(.+?)\*\*|\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])|\[([^\]]+)\]\([^)\s]*\)/g;
  let at = 0;
  for (const match of source.matchAll(pattern)) {
    push('text', source.slice(at, match.index));
    if (match[1] !== undefined) push('code', match[1]);
    else if (match[2] !== undefined)
      push('strong', stripLinks(match[2]).replace(/[*_]([^*_]+)[*_]/g, '$1'));
    else if (match[3] !== undefined) push('em', stripLinks(match[3]));
    else if (match[4] !== undefined) push('em', match[4]);
    else push('text', match[5] ?? '');
    at = match.index + match[0].length;
  }
  push('text', source.slice(at));
  return pieces;
}

function stripLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)\s]*\)/g, '$1');
}

/** The mark's symbol, as the format writes it. */
export const MARK_SYMBOL: Readonly<Record<PlanMark, string>> = {
  planned: '⚪',
  'in-progress': '🟡',
  done: '🟢',
  'on-hold': '⏸',
  dropped: '✖',
};

export const MARK_NAME: Readonly<Record<PlanMark, string>> = {
  planned: 'Planned',
  'in-progress': 'In progress',
  done: 'Done',
  'on-hold': 'On hold',
  dropped: 'Dropped',
};

/** The sign before a branch's tag: added, changed, deleted. */
export const CHANGE_SIGN: Readonly<Record<OverlayChange, string>> = {
  added: '+',
  changed: '~',
  deleted: '−',
};

export const CHANGE_WORD: Readonly<Record<OverlayChange, string>> = {
  added: 'Added on',
  changed: 'Changed on',
  deleted: 'Deleted on',
};

/** A session the view can mark: its repo, branch and light, and (sprint 5.2) its key and the item it started from. */
export interface PlanSession {
  readonly key: string;
  readonly repoPath: string;
  readonly branch: string | undefined;
  readonly light: Light;
  readonly label: string;
  readonly item?: PlanItemRef;
}

/**
 * The sessions running on a sprint's branch, or started from it in this run (sprint 5.2, P1); a keyed plan's sprint
 * by its keyed branch, or a start that named its key (sprint 5.13).
 */
export function sprintSessions(
  repo: string,
  sprint: PlanSprint,
  sessions: readonly PlanSession[],
  key?: string,
): PlanSession[] {
  return sessions.filter(
    (s) =>
      s.repoPath === repo &&
      (s.branch === sprint.branch ||
        (s.item?.kind === 'sprint' && s.item.id === sprint.id && s.item.key === key)),
  );
}

/**
 * The sessions running on a task's branch (`task-t<phase>-<n>-…`, a keyed plan's `task-<key>-t…`), or started from it
 * in this run (an item of the same plan: sprint 5.13).
 */
export function taskSessions(
  repo: string,
  task: PlanTask,
  sessions: readonly PlanSession[],
  key?: string,
): PlanSession[] {
  const prefix = taskBranchPrefix(task.id, key);
  return sessions.filter(
    (s) =>
      s.repoPath === repo &&
      (s.branch?.toLowerCase().startsWith(prefix) === true ||
        (s.item?.kind === 'task' && s.item.id === task.id && s.item.key === key)),
  );
}

/** Whether a sprint row can start a session (sprint 5.2, P1): planned, in progress or on hold, and not deleted. */
export function canStartSprint(sprint: Overlaid<PlanSprint>): boolean {
  const mark = sprint.row.status.mark;
  return sprint.change !== 'deleted' && mark !== 'done' && mark !== 'dropped';
}

/** Whether a task row can start a session: open, and not deleted. */
export function canStartTask(task: Overlaid<PlanTask>): boolean {
  return task.change !== 'deleted' && OPEN_TASK.has(task.row.status.mark);
}

/** The open branch that is a task's, if the plan read one. */
export function taskBranch(
  plan: Extract<RepoPlan, { kind: 'plan' }>,
  task: PlanTask,
): string | undefined {
  const prefix = taskBranchPrefix(task.id, plan.key);
  return plan.branches.find((b) => b.name.toLowerCase().startsWith(prefix))?.name;
}

/** Whether a sprint's branch is one the plan read (open, or checked out in a folder Canopy knows). */
export function hasBranch(plan: Extract<RepoPlan, { kind: 'plan' }>, branch: string): boolean {
  return plan.branches.some((b) => b.name === branch);
}

const OPEN_TASK: ReadonlySet<PlanMark> = new Set(['planned', 'in-progress', 'on-hold']);

/**
 * The tasks, done and dropped ones apart so they can fold away (T5-7), as `splitDone` does sprints. A row a branch
 * changed stays out: a task closed on its branch, or a deleted row struck through, shows until the branch merges.
 */
export function splitTasks(tasks: readonly Overlaid<PlanTask>[]): {
  closed: Overlaid<PlanTask>[];
  open: Overlaid<PlanTask>[];
} {
  const closed: Overlaid<PlanTask>[] = [];
  const open: Overlaid<PlanTask>[] = [];
  for (const task of tasks) {
    if (!OPEN_TASK.has(task.row.status.mark) && task.change === undefined) closed.push(task);
    else open.push(task);
  }
  return { closed, open };
}

/** Sprints with progress to show: in progress, or planned with a file already. */
export function openSprints(sprints: readonly Overlaid<PlanSprint>[]): Overlaid<PlanSprint>[] {
  return sprints.filter(
    (s) =>
      s.change !== 'deleted' &&
      s.row.progress !== undefined &&
      (s.row.status.mark === 'in-progress' ||
        (s.row.status.mark === 'planned' && s.row.file !== undefined)),
  );
}

/** The sprints in queue order, done ones apart so they can fold away. */
export function splitDone(sprints: readonly Overlaid<PlanSprint>[]): {
  done: Overlaid<PlanSprint>[];
  rest: Overlaid<PlanSprint>[];
} {
  const done: Overlaid<PlanSprint>[] = [];
  const rest: Overlaid<PlanSprint>[] = [];
  for (const sprint of sprints) {
    if (sprint.row.status.mark === 'done' && sprint.change === undefined) done.push(sprint);
    else rest.push(sprint);
  }
  return { done, rest };
}

/** A row of the *Sprints* card: a sprint, how deep it sits under the sprints it extends, and whether it's dimmed. */
export interface SprintTreeRow {
  readonly sprint: Overlaid<PlanSprint>;
  /** 0 for a sprint with no parent listed; one more per level under one. */
  readonly depth: number;
  /** A done sprint shown only because an open sprint sits under it. */
  readonly dim: boolean;
}

/**
 * The *Sprints* card's rows (sprint 5.15, P5, as P1's spike settled it): each sprint right after the sprint it
 * extends, its **nearest listed ancestor** (`2.4.1.1` under `2.4.1`, or under `2.4` when `2.4.1` isn't listed), and a
 * sprint with none listed at the top. Top-level sprints keep the queue's order, and each parent's children follow in
 * theirs. `folded` is every done sprint with no open sprint under it, which the done fold hides. A done sprint with an
 * open one under it stays in place, dimmed, so its children sit under it. With `showDone`, the done top-level sprints
 * come first, as `splitDone` puts them, and a done child shows under its parent. A plan with no deeper ids gives
 * `splitDone`'s rows.
 */
export function sprintTree(
  sprints: readonly Overlaid<PlanSprint>[],
  showDone: boolean,
): { readonly rows: SprintTreeRow[]; readonly folded: Overlaid<PlanSprint>[] } {
  // Rows by id, in first-seen order: a row two branches changed differently is listed twice.
  const byId = new Map<string, Overlaid<PlanSprint>[]>();
  for (const sprint of sprints)
    byId.set(sprint.row.id, [...(byId.get(sprint.row.id) ?? []), sprint]);
  const parentOf = (id: string): string | undefined => {
    const levels = id.split('.');
    for (let n = levels.length - 1; n >= 2; n--) {
      const up = levels.slice(0, n).join('.');
      if (byId.has(up)) return up;
    }
    return undefined;
  };
  const tops: string[] = [];
  const children = new Map<string, string[]>();
  for (const id of byId.keys()) {
    const parent = parentOf(id);
    if (parent === undefined) tops.push(id);
    else children.set(parent, [...(children.get(parent) ?? []), id]);
  }
  const doneAlone = (s: Overlaid<PlanSprint>) =>
    s.row.status.mark === 'done' && s.change === undefined;
  // Whether every row of `id` and of each sprint under it would fold.
  const folds = new Map<string, boolean>();
  const allFold = (id: string): boolean => {
    const known = folds.get(id);
    if (known !== undefined) return known;
    const result = (byId.get(id) ?? []).every(doneAlone) && (children.get(id) ?? []).every(allFold);
    folds.set(id, result);
    return result;
  };
  const underFolds = (id: string) => (children.get(id) ?? []).every(allFold);

  const rows: SprintTreeRow[] = [];
  const walk = (id: string, depth: number) => {
    if (!showDone && allFold(id)) return;
    for (const sprint of byId.get(id) ?? [])
      if (showDone || !doneAlone(sprint) || !underFolds(id))
        rows.push({ sprint, depth, dim: doneAlone(sprint) && !underFolds(id) });
    for (const child of children.get(id) ?? []) walk(child, depth + 1);
  };
  const order = showDone
    ? [...tops.filter((id) => allFold(id)), ...tops.filter((id) => !allFold(id))]
    : tops;
  for (const id of order) walk(id, 0);
  const folded = sprints.filter((s) => doneAlone(s) && underFolds(s.row.id));
  return { rows, folded };
}

// A busy *Start* (T5-5).

/** A row's item as *Start* names it to main: its kind, its bare id and its plan's key (sprint 5.13). */
export function itemRef(
  kind: PlanItemRef['kind'],
  id: string,
  key: string | undefined,
): PlanItemRef {
  return key === undefined ? { kind, id } : { kind, id, key };
}

/** An item of one repo's plan: the row a *Start* is working on, or the row its failure shows on. */
export interface RowItem {
  readonly repoPath: string;
  readonly item: PlanItemRef;
}

/** Whether `row` is the repo's item: the same kind, id and plan (sprint 5.13), in the same repo. */
export function isRow(row: RowItem | undefined, repoPath: string, item: PlanItemRef): boolean {
  return (
    row !== undefined &&
    row.repoPath === repoPath &&
    row.item.kind === item.kind &&
    row.item.id === item.id &&
    row.item.key === item.key
  );
}

/**
 * A call to main that resolves a refusal rather than rejecting: an error the call threw becomes the refusal's reason,
 * so a *Start* never stays busy, and its row says why.
 */
export async function refusedOnError<T>(
  call: Promise<T>,
): Promise<T | { readonly kind: 'refused'; readonly reason: string }> {
  try {
    return await call;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: 'refused', reason: `Couldn’t start: ${message}` };
  }
}

// A tab per repo, and *Start a plan* (sprint 5.9).

/** The repos *Plans* has a tab for (P3): every listed repo whose folder is there, in the sidebar's order. */
export function planTabs(repos: readonly Repo[]): Repo[] {
  return repos.filter((r) => r.missing !== true);
}

/** What a repo's tab shows (P3, P4, P5). */
export type TabBody =
  | { readonly kind: 'loading' }
  | { readonly kind: 'plan'; readonly plan: Extract<RepoPlan, { kind: 'plan' }> }
  /** The source is on and its file can't be read; *Start a plan* when nothing is at its path. */
  | {
      readonly kind: 'missing';
      readonly plan: Extract<RepoPlan, { kind: 'missing' }>;
      readonly start: boolean;
    }
  /** No source: what its default path holds, once main said. */
  | { readonly kind: 'no-plan'; readonly state: NoPlanState | undefined };

/**
 * What `repo`'s tab shows, from its plan as main last sent it (undefined until it's read) and what main last said its
 * plan path holds.
 */
export function tabBody(
  repo: Repo,
  plan: RepoPlan | undefined,
  state: NoPlanState | undefined,
): TabBody {
  if (repo.plan.kind === 'none') return { kind: 'no-plan', state };
  if (plan === undefined) return { kind: 'loading' };
  if (plan.kind === 'plan') return { kind: 'plan', plan };
  // A keyed plan's file missing (sprint 5.13) offers no *Start a plan*: that drafts a repo's first plan.
  return { kind: 'missing', plan, start: plan.key === undefined && state === 'none' };
}

/**
 * Whether a tab asks main what its plan path holds, every second while it shows (P5): one with no plan to show. Not a
 * keyed plan's (sprint 5.13): main's answer is about the first plan's path.
 */
export function watchesPlanPath(body: TabBody): boolean {
  return body.kind === 'no-plan' || (body.kind === 'missing' && body.plan.key === undefined);
}

// Several plans (sprint 5.13, P3): a second row of tabs under the repo, one plan at a time (the spike's choice B).

/** A repo's plans as main sent them, its first first. */
export function plansOf(plans: readonly RepoPlan[] | undefined, repo: string): RepoPlan[] {
  return (plans ?? []).filter((p) => p.repo === repo);
}

/** The plan a repo shows: the one chosen by its path, else its first. */
export function chosenPlan(
  plans: readonly RepoPlan[],
  chosen: string | undefined,
): RepoPlan | undefined {
  return plans.find((p) => p.path === chosen) ?? plans[0];
}

/** How often a tab with no plan asks again (P5: a roadmap the skill wrote shows its offer within 2 s). */
export const NO_PLAN_CHECK_MS = 1000;
