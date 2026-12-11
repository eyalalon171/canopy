/**
 * Starting a session from an item of a repo's plan (sprint 5.2): the item, named by its id, and where it starts.
 * Shared by main, which finds the item and derives its branch and prompt, and the window, which only names it.
 */
import { withOptional } from './optional';
import { isSprintId, planKeyProblem } from './plan';

/**
 * A sprint (`5.2`) or a task (`T1-10`) of a repo's plan, its id bare as its plan's file writes it; `key` names a plan
 * beyond the repo's first (sprint 5.13), absent for the first.
 */
export interface PlanItemRef {
  readonly kind: 'sprint' | 'task';
  readonly id: string;
  readonly key?: string;
}

/** Where *Start* puts an item's session: a new worktree on its branch, the repo's folder, or ask each time. */
export type StartIn = 'worktree' | 'folder' | 'ask';

export const START_IN: readonly StartIn[] = ['worktree', 'folder', 'ask'];

export function isStartIn(value: unknown): value is StartIn {
  return (START_IN as readonly unknown[]).includes(value);
}

export function isPlanItemRef(value: unknown): value is PlanItemRef {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    ((v['kind'] === 'sprint' && typeof v['id'] === 'string' && isSprintId(v['id'])) ||
      (v['kind'] === 'task' && typeof v['id'] === 'string' && /^T\d+-\d+$/.test(v['id']))) &&
    (v['key'] === undefined ||
      (typeof v['key'] === 'string' && planKeyProblem(v['key']) === undefined))
  );
}

/** A repo's own *start in* choices with one kind's set, or dropped with undefined; undefined when none is left. */
export function withStartIn(
  startIn: { readonly sprints?: StartIn; readonly tasks?: StartIn } | undefined,
  kind: PlanItemRef['kind'],
  value: StartIn | undefined,
): { readonly sprints?: StartIn; readonly tasks?: StartIn } | undefined {
  const next = withOptional(startIn ?? {}, kind === 'sprint' ? 'sprints' : 'tasks', value);
  return Object.keys(next).length === 0 ? undefined : next;
}
