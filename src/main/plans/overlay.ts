/**
 * Overlays (sprint 5.1, P6): the default branch's plan, with each row an open branch changed, added or deleted shown
 * as that branch has it, tagged with the branch. What a branch changed is measured against the plan where the branch
 * left the default branch (their merge base), so a branch cut before a later change on the default branch doesn't
 * seem to undo it. A row two branches changed the same way is one row with both; changed differently, two rows.
 */
import type {
  BranchProblem,
  Overlaid,
  OverlayChange,
  Plan,
  PlanBranch,
  RepoPlan,
} from '../../shared/plan';

/** An open branch's plan, and the plan at its merge base with the default branch (undefined: no plan there). */
export interface BranchPlan {
  readonly branch: PlanBranch;
  readonly plan: Plan;
  readonly ancestor: Plan | undefined;
}

/** A row's content for comparison: without where it sits in the file or the queue. */
function content(row: object): string {
  return JSON.stringify(row, (key, value: unknown) =>
    key === 'line' || key === 'queue' ? undefined : value,
  );
}

interface Change<T> {
  readonly row: T;
  readonly change: OverlayChange;
  readonly branch: string;
}

/** Whether a row's cells name `key`: a task id, a phase number, a Deferred item, or a sprint cell `[<id> …`. */
function names(cells: readonly string[], key: string): boolean {
  return cells.some(
    (cell) => cell === key || cell.startsWith(`${key} `) || cell.startsWith(`[${key} `),
  );
}

/** One kind of row overlaid: `rows` picks it from a plan, `key` identifies it across versions. */
export function overlayRows<T extends object>(
  base: readonly T[],
  branches: readonly BranchPlan[],
  rows: (plan: Plan) => readonly T[],
  key: (row: T) => string,
): Overlaid<T>[] {
  const baseByKey = new Map(base.map((row) => [key(row), row]));
  const changes = new Map<string, Change<T>[]>();
  /** Where an added row goes: after the row before it in the branch's own order. */
  const after = new Map<string, string | undefined>();
  const note = (k: string, change: Change<T>) => {
    const list = changes.get(k) ?? [];
    list.push(change);
    changes.set(k, list);
  };
  for (const { branch, plan, ancestor } of branches) {
    const unreadable = plan.problems.flatMap((p) => (p.cells === undefined ? [] : [p.cells]));
    const ancestorByKey = new Map(
      (ancestor === undefined ? [] : rows(ancestor)).map((row) => [key(row), row]),
    );
    const own = rows(plan);
    const ownKeys = new Set<string>();
    let previous: string | undefined;
    for (const row of own) {
      const k = key(row);
      ownKeys.add(k);
      const was = ancestorByKey.get(k);
      const now = baseByKey.get(k);
      const unchanged = was !== undefined && content(was) === content(row);
      const sameAsBase = now !== undefined && content(now) === content(row);
      if (!unchanged && !sameAsBase) {
        note(k, { row, change: now === undefined ? 'added' : 'changed', branch: branch.name });
        if (now === undefined && !after.has(k)) after.set(k, previous);
      }
      previous = k;
    }
    for (const k of ancestorByKey.keys()) {
      const now = baseByKey.get(k);
      // Deleted on the branch; shown only if the default branch still has it, and not when the branch's copy of the
      // row is only unreadable (that shows as a problem).
      if (ownKeys.has(k) || now === undefined || unreadable.some((cells) => names(cells, k)))
        continue;
      note(k, { row: now, change: 'deleted', branch: branch.name });
    }
  }

  /** The changes to one row, merged where branches agree. */
  const merged = (k: string): Overlaid<T>[] => {
    const out: { row: T; change: OverlayChange; branches: string[] }[] = [];
    for (const change of changes.get(k) ?? []) {
      const same = out.find(
        (o) => o.change === change.change && content(o.row) === content(change.row),
      );
      if (same === undefined)
        out.push({ row: change.row, change: change.change, branches: [change.branch] });
      else if (!same.branches.includes(change.branch)) same.branches.push(change.branch);
    }
    return out;
  };

  const result: { key: string; rows: Overlaid<T>[] }[] = base.map((row) => {
    const k = key(row);
    const overlaid = merged(k);
    return { key: k, rows: overlaid.length > 0 ? overlaid : [{ row, branches: [] }] };
  });
  for (const [k, previous] of after) {
    const rowsOf = merged(k);
    if (rowsOf.length === 0) continue;
    const at = previous === undefined ? -1 : result.findIndex((entry) => entry.key === previous);
    if (previous !== undefined && at === -1) result.push({ key: k, rows: rowsOf });
    else result.splice(at + 1, 0, { key: k, rows: rowsOf });
  }
  return result.flatMap((entry) => entry.rows);
}

const problemKey = (p: { file: string; message: string; cells?: readonly string[] }) =>
  `${p.file}\0${p.message}\0${p.cells?.join('|') ?? ''}`;

/** The repo's plan with every open branch over the default branch's. */
export function overlay(
  repo: string,
  baseName: string,
  base: Plan,
  branches: readonly BranchPlan[],
): Omit<Extract<RepoPlan, { kind: 'plan' }>, 'path' | 'key'> {
  const problems: BranchProblem[] = [...base.problems];
  const known = new Set(base.problems.map(problemKey));
  for (const { branch, plan, ancestor } of branches) {
    const inherited = new Set((ancestor?.problems ?? []).map(problemKey));
    for (const problem of plan.problems) {
      const k = problemKey(problem);
      if (known.has(k) || inherited.has(k)) continue;
      problems.push({ ...problem, branch: branch.name });
    }
  }
  return {
    kind: 'plan',
    repo,
    base: baseName,
    branches: branches.map((b) => b.branch),
    phases: overlayRows(
      base.phases,
      branches,
      (p) => p.phases,
      (r) => r.number,
    ),
    sprints: overlayRows(
      base.sprints,
      branches,
      (p) => p.sprints,
      (r) => r.id,
    ),
    tasks: overlayRows(
      base.tasks,
      branches,
      (p) => p.tasks,
      (r) => r.id,
    ),
    deferred: overlayRows(
      base.deferred,
      branches,
      (p) => p.deferred,
      (r) => r.item,
    ),
    changelog: overlayRows(
      base.changelog,
      branches,
      (p) => p.changelog,
      (r) => `${r.date}\0${r.title}`,
    ),
    problems,
  };
}
