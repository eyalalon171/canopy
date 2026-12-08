/**
 * Starting a session from an item of a repo's plan (sprint 5.2, P4 and P6): finding the item again in the plan main
 * read, the branch it runs on, where it starts by default, and the prompt typed into its session. Pure, so each rule
 * can be tested; the window only ever names an item by its id.
 */
import type { PlanPlace } from '../../shared/api';
import type { Overlaid, PlanMark, PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import { taskBranchPrefix } from '../../shared/plan';
import type { PlanItemRef, StartIn } from '../../shared/start';

type Loaded = Extract<RepoPlan, { kind: 'plan' }>;

export type FoundItem =
  | { readonly kind: 'sprint'; readonly sprint: PlanSprint }
  | { readonly kind: 'task'; readonly task: PlanTask };

/** The marks an item can start from: anything not done or dropped (P1). */
const STARTABLE: ReadonlySet<PlanMark> = new Set(['planned', 'in-progress', 'on-hold']);

/** The row the view shows first: the default branch's, else the first branch's that didn't delete it. */
function pick<T>(rows: readonly Overlaid<T>[], matches: (row: T) => boolean): T | undefined {
  const mine = rows.filter((r) => matches(r.row) && r.change !== 'deleted');
  return (mine.find((r) => r.change === undefined) ?? mine[0])?.row;
}

/** The item in the repo's plan, when it's there and can start (not done or dropped). */
export function findItem(plan: Loaded, ref: PlanItemRef): FoundItem | undefined {
  if (ref.kind === 'sprint') {
    const sprint = pick(plan.sprints, (s) => s.id === ref.id);
    return sprint !== undefined && STARTABLE.has(sprint.status.mark)
      ? { kind: 'sprint', sprint }
      : undefined;
  }
  const task = pick(plan.tasks, (t) => t.id === ref.id);
  return task !== undefined && STARTABLE.has(task.status.mark) ? { kind: 'task', task } : undefined;
}

/** A cell's inline Markdown as plain text: code, emphasis and links keep only their text. */
export function plainText(cell: string): string {
  return cell
    .replace(/\[([^\]]+)\]\([^)\s]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<![\w])[*_]([^*_\s][^*_]*?)[*_](?![\w])/g, '$1')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const SLUG_WORDS = 5;
export const SLUG_LENGTH = 40;

/**
 * A branch-name slug from a title: lowercase ASCII words joined by `-`, accents dropped, at most five words and 40
 * characters. Empty when nothing usable is left (a title in another script).
 */
export function slugFrom(title: string): string {
  const words = plainText(title)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w !== '');
  let slug = '';
  for (const word of words.slice(0, SLUG_WORDS)) {
    const next = slug === '' ? word : `${slug}-${word}`;
    if (next.length > SLUG_LENGTH) break;
    slug = next;
  }
  return slug === '' ? (words[0]?.slice(0, SLUG_LENGTH) ?? '') : slug;
}

/** A task's branch by the format's name (`docs/plan-format.md`): `task-t<phase>-<n>-<slug>`. */
export function taskBranchName(task: PlanTask): string {
  const slug = slugFrom(task.text);
  return `${taskBranchPrefix(task.id)}${slug === '' ? 'task' : slug}`;
}

/**
 * The branch an item runs on: a sprint's own (its file's `branch:`, else the format's name), or for a task one already
 * open for it (`task-t<phase>-<n>-…`), else the format's name from its text.
 */
export function itemBranch(item: FoundItem, localBranches: readonly string[]): string {
  if (item.kind === 'sprint') return item.sprint.branch;
  const prefix = taskBranchPrefix(item.task.id);
  return localBranches.find((b) => b.toLowerCase().startsWith(prefix)) ?? taskBranchName(item.task);
}

/** The item's id and title, for the menu. */
export function itemLabel(item: FoundItem): string {
  return item.kind === 'sprint'
    ? `${item.sprint.id} ${item.sprint.slug}`
    : `${item.task.id}: ${plainText(item.task.text)}`;
}

/** How long a task's typed line may be; a longer task is cut with `…`. */
export const TASK_PROMPT_LENGTH = 200;

export interface PromptOptions {
  /**
   * Put before the command's name: empty for the repo's own commands, or a plugin's namespace (`canopy:`), which 5.3
   * sets when the repo's *Workflow plugin* is on. The prefixed name always reaches the plugin's skill; a bare one runs
   * the repo's own command of that name when it has one (5.3's trial, 2026-12-08).
   */
  readonly commandPrefix?: string;
}

/**
 * The prompt typed into an item's session, never sent (brief decision 9): `/sprint-start <id>` for a sprint, and
 * `Work on T<phase>-<n>: <task>` for a task. One line with no control characters, so typing it can't submit it.
 */
export function startPrompt(item: FoundItem, options: PromptOptions = {}): string {
  if (item.kind === 'sprint') {
    const prefix = (options.commandPrefix ?? '').replace(/[^\w:-]/g, '');
    return `/${prefix}sprint-start ${item.sprint.id}`;
  }
  const text = plainText(item.task.text);
  const line = `Work on ${item.task.id}: ${text}`;
  return line.length <= TASK_PROMPT_LENGTH
    ? line
    : `${line.slice(0, TASK_PROMPT_LENGTH - 1).trimEnd()}…`;
}

/**
 * Where *Start* puts an item without asking (P2, P3): the worktree already on its branch when there is one, else the
 * repo's choice for its kind, else the app-wide one.
 */
export function defaultPlace(
  existing: boolean,
  appWide: StartIn,
  repo: StartIn | undefined,
): PlanPlace | 'ask' {
  if (existing) return 'existing';
  return repo ?? appWide;
}
