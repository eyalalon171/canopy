/**
 * Fly's page as data (sprint 7.1, P4 to P8), apart from React: the queue of main's cards and Canopy's own items, the
 * count on Fly's button, the feed's filter, each session's plan progress, and a permission's suggestions as words.
 */
import { FLY_FEED_MAX, type FlyCard, type FlyLine, type FlySnapshot } from '../../shared/fly';
import type { PlanProgress, PlanStatus, RepoPlan } from '../../shared/plan';
import type { PlanItemRef } from '../../shared/start';
import { folderName, type SessionEntry } from './model';
import { inlinePieces } from './plans-view';
import { waitingAt, waitingKey, waitingSession, type Waiting } from './waiting';

/** One card of the queue: one of Claude's (main's), or one of Canopy's items, drawn as 5.25's dock draws it. */
export type FlyItem =
  | { readonly kind: 'claude'; readonly id: string; readonly card: FlyCard }
  | { readonly kind: 'canopy'; readonly id: string; readonly item: Waiting };

export function flyItemSession(item: FlyItem): string {
  return item.kind === 'claude' ? item.card.sessionId : waitingSession(item.item);
}

function flyItemAt(item: FlyItem): number {
  return item.kind === 'claude' ? item.card.at : waitingAt(item.item);
}

/** The queue and the *Later* fold (P5), each oldest first. */
export function flyQueue(
  cards: readonly FlyCard[],
  waiting: readonly Waiting[],
  later: readonly string[],
): { readonly queue: FlyItem[]; readonly later: FlyItem[] } {
  const all: FlyItem[] = [
    ...cards.map((card) => ({ kind: 'claude' as const, id: card.id, card })),
    ...waiting.map((item) => ({ kind: 'canopy' as const, id: waitingKey(item), item })),
  ]
    .map((item, n) => ({ item, n }))
    .sort((a, b) => flyItemAt(a.item) - flyItemAt(b.item) || a.n - b.n)
    .map(({ item }) => item);
  const folded = new Set(later);
  return {
    queue: all.filter((i) => !folded.has(i.id)),
    later: all.filter((i) => folded.has(i.id)),
  };
}

/** The snapshot once main's queue changed, the feed kept. */
export function withQueue(fly: FlySnapshot, queue: Omit<FlySnapshot, 'feed'>): FlySnapshot {
  return { ...queue, feed: fly.feed };
}

/** The snapshot with a new feed line, newest first, at most `FLY_FEED_MAX`; a line already there isn't added twice. */
export function withLine(fly: FlySnapshot, line: FlyLine): FlySnapshot {
  if (fly.feed.some((l) => l.id === line.id)) return fly;
  return { ...fly, feed: [line, ...fly.feed].slice(0, FLY_FEED_MAX) };
}

export const EMPTY_FLY: FlySnapshot = { cards: [], later: [], feed: [], replies: {} };

/** The feed for one repo, or every repo's. A line of Canopy's own session has no repo, and shows under every repo. */
export function feedFor(
  lines: readonly FlyLine[],
  repoPath: string | undefined,
): readonly FlyLine[] {
  if (repoPath === undefined) return lines;
  return lines.filter((l) => l.repoPath === undefined || l.repoPath === repoPath);
}

/** A plan item's progress as Fly shows it beside a session (P7). */
export interface FlyProgress {
  /** `5.2 setup-scripts`, `T5-40`. */
  readonly label: string;
  readonly status: PlanStatus;
  /** A sprint's ticked and total *Plan* items, when its file was read. */
  readonly progress?: PlanProgress;
  /** A task's text. */
  readonly text?: string;
}

/** What a session needs for its progress: its repo, its branch, the plan item it was started for. */
export interface ProgressSession {
  readonly repoPath: string;
  readonly branch: string | undefined;
  readonly item?: PlanItemRef;
}

/**
 * The session's plan item, as *Plans* reads it (P7): the sprint whose branch it is on, else the item it was started
 * for; the row as the session's branch has it, else as the default branch does. Undefined for a session on no plan
 * item, which shows its branch only.
 */
export function progressOf(
  session: ProgressSession,
  plans: readonly RepoPlan[],
): FlyProgress | undefined {
  const { branch, item } = session;
  for (const plan of plans) {
    if (plan.kind !== 'plan' || plan.repo !== session.repoPath) continue;
    if (item !== undefined && (item.key ?? undefined) !== (plan.key ?? undefined)) continue;
    const pick = <R extends { readonly branches: readonly string[] }>(rows: readonly R[]) =>
      rows.find((r) => branch !== undefined && r.branches.includes(branch)) ??
      rows.find((r) => r.branches.length === 0) ??
      rows[0];
    const sprintRows = plan.sprints.filter(
      (s) =>
        (branch !== undefined && s.row.branch === branch) ||
        (item?.kind === 'sprint' && s.row.id === item.id),
    );
    const sprint = pick(sprintRows)?.row;
    if (sprint !== undefined) {
      return {
        label: `${sprint.id} ${sprint.slug}`,
        status: sprint.status,
        ...(sprint.progress === undefined ? {} : { progress: sprint.progress }),
      };
    }
    const taskId = item?.kind === 'task' ? item.id : taskOfBranch(branch);
    if (taskId === undefined) continue;
    const task = pick(plan.tasks.filter((t) => t.row.id === taskId))?.row;
    if (task !== undefined) return { label: task.id, status: task.status, text: task.text };
  }
  return undefined;
}

/** A task branch's id (`task-t5-40-<slug>` → `T5-40`), as `/canopy:worktree` names them; a keyed one's too. */
function taskOfBranch(branch: string | undefined): string | undefined {
  const m = branch === undefined ? null : /^task-(?:[a-z0-9]+-)?t(\d+)-(\d+)(?:-|$)/.exec(branch);
  return m === null ? undefined : `T${m[1] ?? ''}-${m[2] ?? ''}`;
}

/**
 * A permission prompt's suggestions (`permission_suggestions`) as words, one line each: what *don't ask again*
 * would add, and a change of the session's mode said as one (P2's verdict b, for 7.2). An entry Fly can't read is
 * left out; nothing here is applied.
 */
export function suggestionLines(json: string | undefined): string[] {
  if (json === undefined) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const lines: string[] = [];
  for (const raw of parsed as unknown[]) {
    if (typeof raw !== 'object' || raw === null) continue;
    const s = raw as Record<string, unknown>;
    const where = typeof s['destination'] === 'string' ? ` (${s['destination']})` : '';
    if (s['type'] === 'setMode' && typeof s['mode'] === 'string') {
      lines.push(`Switch this session to ${s['mode']}${where}`);
    } else if (s['type'] === 'addDirectories' && Array.isArray(s['directories'])) {
      const dirs = (s['directories'] as unknown[]).filter((d) => typeof d === 'string');
      if (dirs.length > 0) lines.push(`Allow the folder ${dirs.join(', ')}${where}`);
    } else if (
      (s['type'] === 'addRules' || s['type'] === 'replaceRules') &&
      Array.isArray(s['rules'])
    ) {
      const rules = (s['rules'] as unknown[]).flatMap((r) => {
        if (typeof r !== 'object' || r === null) return [];
        const rule = r as Record<string, unknown>;
        const tool = typeof rule['toolName'] === 'string' ? rule['toolName'] : undefined;
        if (tool === undefined) return [];
        return typeof rule['ruleContent'] === 'string'
          ? [`${tool}(${rule['ruleContent']})`]
          : [tool];
      });
      const how = s['behavior'] === 'deny' ? 'Deny' : 'Allow';
      if (rules.length > 0) lines.push(`${how} ${rules.join(', ')}${where}`);
    }
  }
  return lines;
}

/** How long ago, for a card's line: *now*, *40 s*, *3 min*, *2 h*. */
export function age(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) return 'now';
  if (s < 60) return `${String(s)} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${String(m)} min`;
  return `${String(Math.round(m / 60))} h`;
}

/** What a Claude card is, for its kind label. */
export function cardKind(card: FlyCard): string {
  if (card.kind === 'turn-ended') return 'turn ended';
  if (card.kind === 'setup-failed') return 'setup failed';
  switch (card.dialog?.kind) {
    case 'permission':
      return 'permission';
    case 'question':
      return 'question';
    case 'plan':
      return 'plan approval';
    case undefined:
      return 'needs you';
  }
}

/**
 * Where a session runs, as the sidebar titles its worktree (T7-7): its branch, *detached*, else its folder's name.
 * Canopy's own session runs in no repo, and has none.
 */
export function sessionWhere(entry: SessionEntry): string | undefined {
  if (entry.canopy === true) return undefined;
  return entry.branch ?? (entry.detached ? 'detached' : folderName(entry.folder));
}

/** A card's or a feed line's place (T7-7): `repo › worktree`, as the sidebar groups its sessions. */
export function placeText(repo: string | undefined, where: string | undefined): string {
  return [repo, where].filter((p) => p !== undefined && p !== '').join(' › ');
}

/**
 * A reply's Markdown as plain text (T7-8), for the *Sessions* column's few lines: inline marks (`code`, **bold**,
 * *em*, links) keep their text, headings and quotes lose their marks, a list item gets a bullet, a table's row its
 * cells, and fences, rules and blank lines go, so the lines shown are the reply's words.
 */
export function plainText(markdown: string): string {
  const lines: string[] = [];
  for (const raw of markdown.split('\n')) {
    let line = raw.trimEnd();
    if (/^\s*(```|~~~)/.test(line)) continue;
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) continue;
    if (/^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*\|?\s*$/.test(line)) continue;
    line = line
      .replace(/^\s*#{1,6}\s+/, '')
      .replace(/^\s*(>\s?)+/, '')
      .replace(/^(\s*)[-*+]\s+(\[[ xX]\]\s+)?/, '$1• ');
    if (/^\s*\|.*\|\s*$/.test(line)) {
      line = line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim())
        .join(' · ');
    }
    if (line.trim() === '') continue;
    lines.push(
      inlinePieces(line)
        .map((p) => p.text)
        .join(''),
    );
  }
  return lines.join('\n');
}
