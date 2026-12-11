/**
 * Starting a session from an item of a repo's plan (sprint 5.2, P4 and P6): finding the item again in the plan main
 * read, the branch it runs on, where it starts by default, and the prompt typed into its session. Pure, so each rule
 * can be tested; the window only ever names an item by its id.
 */
import type { PlanPlace } from '../../shared/api';
import type { Overlaid, PlanMark, PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import { branchItem, keyedId, taskBranchPrefix } from '../../shared/plan';
import type { PlanItemRef, StartIn } from '../../shared/start';

type Loaded = Extract<RepoPlan, { kind: 'plan' }>;

/** An item found in a plan; `key` is its plan's, absent for the repo's first (sprint 5.13). */
export type FoundItem = (
  | { readonly kind: 'sprint'; readonly sprint: PlanSprint }
  | { readonly kind: 'task'; readonly task: PlanTask }
) & { readonly key?: string };

/** The item's id as named outside its plan's files: keyed for a keyed plan (`ops-1.2`), else bare. */
export function itemId(item: FoundItem): string {
  return keyedId(item.kind === 'sprint' ? item.sprint.id : item.task.id, item.key);
}

/** The marks an item can start from: anything not done or dropped (P1). */
const STARTABLE: ReadonlySet<PlanMark> = new Set(['planned', 'in-progress', 'on-hold']);

/** The row the view shows first: the default branch's, else the first branch's that didn't delete it. */
function pick<T>(rows: readonly Overlaid<T>[], matches: (row: T) => boolean): T | undefined {
  const mine = rows.filter((r) => matches(r.row) && r.change !== 'deleted');
  return (mine.find((r) => r.change === undefined) ?? mine[0])?.row;
}

/** The item in the repo's plan, when it's there and can start (not done or dropped). */
export function findItem(plan: Loaded, ref: PlanItemRef): FoundItem | undefined {
  // Sprint 5.13: an item is looked for only in the plan its key names.
  if (plan.key !== ref.key) return undefined;
  const keyed = plan.key === undefined ? {} : { key: plan.key };
  if (ref.kind === 'sprint') {
    const sprint = pick(plan.sprints, (s) => s.id === ref.id);
    return sprint !== undefined && STARTABLE.has(sprint.status.mark)
      ? { kind: 'sprint', sprint, ...keyed }
      : undefined;
  }
  const task = pick(plan.tasks, (t) => t.id === ref.id);
  return task !== undefined && STARTABLE.has(task.status.mark)
    ? { kind: 'task', task, ...keyed }
    : undefined;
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

/** Words a slug doesn't end on (sprint 5.5, P6): cut after them, a name reads as cut mid-phrase. */
const FILLER: ReadonlySet<string> = new Set([
  'a',
  'an',
  'the',
  'of',
  'to',
  'and',
  'for',
  'in',
  'on',
  'with',
]);

/**
 * A branch-name slug from a title: lowercase ASCII words joined by `-`, accents dropped, at most five words and 40
 * characters, without the filler words it would otherwise end on (unless it is nothing else). Empty when nothing
 * usable is left (a title in another script).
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
  const kept: string[] = [];
  for (const word of words.slice(0, SLUG_WORDS)) {
    if ([...kept, word].join('-').length > SLUG_LENGTH) break;
    kept.push(word);
  }
  if (kept.length === 0) return words[0]?.slice(0, SLUG_LENGTH) ?? '';
  let end = kept.length;
  while (end > 1 && FILLER.has(kept[end - 1] ?? '')) end--;
  return kept.slice(0, end).join('-');
}

/**
 * A task's branch by the format's name (`docs/plan-format.md`): `task-t<phase>-<n>-<slug>`, or a keyed plan's
 * `task-<key>-t<phase>-<n>-<slug>` (sprint 5.13).
 */
export function taskBranchName(task: PlanTask, key?: string): string {
  const slug = slugFrom(task.text);
  return `${taskBranchPrefix(task.id, key)}${slug === '' ? 'task' : slug}`;
}

/**
 * The branch an item runs on: a sprint's own (its file's `branch:`, else the format's name), or for a task one already
 * open for it (`task-t<phase>-<n>-…`), else the format's name from its text.
 */
export function itemBranch(item: FoundItem, localBranches: readonly string[]): string {
  if (item.kind === 'sprint') return item.sprint.branch;
  const prefix = taskBranchPrefix(item.task.id, item.key);
  return (
    localBranches.find((b) => b.toLowerCase().startsWith(prefix)) ??
    taskBranchName(item.task, item.key)
  );
}

/**
 * The name of the folder a new worktree for the item gets beside the repo, after `<repo>-` (sprint 5.5, P5): its id,
 * lowercase, as `/worktree` names them (`t1-11`, `5.5`).
 */
export function itemFolderName(item: FoundItem): string {
  return itemId(item).toLowerCase(); // keyed: `ops-1.2` (sprint 5.13)
}

/**
 * The name of the folder a new worktree on `branch` gets after `<repo>-` (sprint 5.17, P7; ADR 0009): for a plan
 * item's branch by the format's names, its id as *Start* names it (`sprint-5.12-x` → `5.12`, `task-t5-19-x` →
 * `t5-19`, `sprint-2.4.1-x` → `2.4.1`, keyed `sprint-ops-1.2-x` → `ops-1.2`); any other branch keeps its own name.
 */
export function branchFolderName(branch: string): string {
  const item = branchItem(branch);
  return item === undefined ? branch : keyedId(item.id, item.key).toLowerCase();
}

/** The item's id and title, for the menu. */
export function itemLabel(item: FoundItem): string {
  return item.kind === 'sprint'
    ? `${itemId(item)} ${item.sprint.slug}`
    : `${itemId(item)}: ${plainText(item.task.text)}`;
}

export interface PromptOptions {
  /**
   * Put before the command's name: empty for the repo's own commands, or a plugin's namespace (`canopy:`), which 5.3
   * sets when the repo's *Workflow plugin* is on. The prefixed name always reaches the plugin's skill; a bare one runs
   * the repo's own command of that name when it has one (5.3's trial, 2026-12-08).
   */
  readonly commandPrefix?: string;
  /**
   * The session's folder has a `task` command or skill of its own (sprint 5.5, P4), so a bare `/task start <id>`
   * reaches it. Whether it has a `start` step can't be seen; nothing runs until the user presses Enter.
   */
  readonly taskCommand?: boolean;
  /** The plan's path inside the repo, which the prompt for a repo without the workflow names. */
  readonly planFile?: string;
}

/**
 * The prompt typed into an item's session, never sent (brief decision 9, noted in sprint 5.5): `/sprint-start <id>`
 * for a sprint; for a task `/task start <id>`, the workflow's step that reads its whole row, when the plugin or the
 * repo's own command has it, else `Work on <id> (its row in <plan file>)`. Never cut. One line with no control
 * characters, so typing it can't submit it.
 */
export function startPrompt(item: FoundItem, options: PromptOptions = {}): string {
  const prefix = (options.commandPrefix ?? '').replace(/[^\w:-]/g, '');
  // Sprint 5.13: a keyed plan's item is named by its keyed id, which the workflow's steps read.
  if (item.kind === 'sprint') return `/${prefix}sprint-start ${itemId(item)}`;
  const id = itemId(item);
  if (prefix !== '' || options.taskCommand === true) return `/${prefix}task start ${id}`;
  const file = (options.planFile ?? '').replace(/\p{Cc}+/gu, ' ').trim();
  return file === '' ? `Work on ${id} (its row in the plan)` : `Work on ${id} (its row in ${file})`;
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
