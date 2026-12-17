/**
 * Fly's page as data (sprint 7.1, P4 to P8), apart from React: the queue of main's cards and Canopy's own items, the
 * count on Fly's button, the feed's filter, each session's plan progress, and a permission's suggestions as words.
 */
import {
  FLY_FEED_MAX,
  type FlyCard,
  type FlyLine,
  type FlySnapshot,
  type FlyTurnStart,
} from '../../shared/fly';
import type { BatchBranch, RepoBatch } from '../../shared/batch';
import type {
  PlanProgress,
  PlanSprint,
  PlanStatus,
  PlanStep,
  PlanTask,
  RepoPlan,
} from '../../shared/plan';
import type { PlanItemRef } from '../../shared/start';
import { batchBranch, chipClass, chipText, waitingMark } from './batch-view'; // T7-41
import { LIGHT_NAMES } from './Light';
import {
  ageText,
  folderName,
  setupMark, // T7-41
  type Light,
  type SessionEntry,
  type SetupMark, // T7-41
} from './model';
import { inlinePieces } from './plans-view';
import { waitingAt, waitingFor, waitingKey, waitingSession, type Waiting } from './waiting';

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

export const EMPTY_FLY: FlySnapshot = { cards: [], later: [], feed: [], replies: {}, starts: {} };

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
  const found = planRowOf(session, plans);
  if (found === undefined) return undefined;
  if (found.kind === 'task') {
    const task = found.row;
    return { label: task.id, status: task.status, text: task.text };
  }
  const sprint = found.row;
  return {
    label: `${sprint.id} ${sprint.slug}`,
    status: sprint.status,
    ...(sprint.progress === undefined ? {} : { progress: sprint.progress }),
  };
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

/**
 * A session's status in words, with how long it has had it (T7-23): its light's name as the legend says it, and the
 * time since the light changed, *Working · 2 min*; the name alone until the light was stamped.
 */
export function statusText(light: Light, since: number, now: number): string {
  const name = LIGHT_NAMES[light];
  return since === 0 ? name : `${name} · ${ageText(now - since)}`;
}

/**
 * The session leads its repo's batch (T7-23): the train's lead, else the repo's lead as Canopy names it, as *Fly*'s
 * rail reads it (`railBatch`).
 */
export function isLead(
  session: { readonly id?: string; readonly repoPath: string },
  batches: ReadonlyMap<string, RepoBatch>,
): boolean {
  if (session.id === undefined) return false;
  const batch = batches.get(session.repoPath);
  return (batch?.train?.lead ?? batch?.coordinator) === session.id;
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

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.7 (the Fly inbox brief): the inbox, its selection, the ticker, the context rail and the overview, as data.

/** What a repo is to the inbox: its folder and name, as the sidebar lists it. */
export interface InboxRepo {
  readonly path: string;
  readonly name: string;
}

/** A row's kind pill (P1). */
export type FlyPill =
  | 'Permission'
  | 'Question'
  | 'Plan'
  | 'Needs you'
  | 'Setup failed'
  | 'Turn ended'
  | 'Canopy asks'
  | 'Message';

export function pillOf(item: FlyItem): FlyPill {
  if (item.kind === 'canopy') return item.item.kind === 'ask' ? 'Canopy asks' : 'Message';
  const card = item.card;
  if (card.kind === 'turn-ended') return 'Turn ended';
  if (card.kind === 'setup-failed') return 'Setup failed';
  switch (card.dialog?.kind) {
    case 'permission':
      return 'Permission';
    case 'question':
      return 'Question';
    case 'plan':
      return 'Plan';
    case undefined:
      return 'Needs you';
  }
}

/** An item that holds a session up until it's answered (decision 3): everything but a turn that ended. */
export function blocks(item: FlyItem): boolean {
  return !(item.kind === 'claude' && item.card.kind === 'turn-ended');
}

export function flyItemAtOf(item: FlyItem): number {
  return flyItemAt(item);
}

/** One line of a text: its first one with words, its Markdown's marks dropped. */
function oneLine(text: string | undefined): string {
  if (text === undefined) return '';
  return (
    plainText(text)
      .split('\n')
      .find((l) => l.trim() !== '')
      ?.trim() ?? ''
  );
}

/** A row's one-line summary (P1): what the item asks, or the reply's first words. */
export function summaryOf(item: FlyItem): string {
  if (item.kind === 'canopy') {
    const w = item.item;
    if (w.kind === 'ask') return w.ask.title;
    if (w.kind === 'held')
      return `A message from ${w.message.from.name}: ${oneLine(w.message.text)}`;
    const n = w.messages.length;
    return `${String(n)} ${n === 1 ? 'message waits' : 'messages wait'} for its reopening`;
  }
  const card = item.card;
  if (card.kind === 'turn-ended') return oneLine(card.reply) || 'Its turn ended with no reply.';
  if (card.kind === 'setup-failed') return 'Its setup script failed; its first command waits.';
  const d = card.dialog;
  switch (d?.kind) {
    case 'permission':
      return `${d.tool}: ${inputLine(d.input)}`;
    case 'question':
      return d.questions[0]?.question ?? 'A question';
    case 'plan':
      return oneLine(d.plan) || 'A plan to approve';
    case undefined:
      return 'It waits on you in its terminal.';
  }
}

/** The input fields that say what a tool call does, in the order a row's one line prefers them. */
const INPUT_KEYS = ['command', 'file_path', 'path', 'url', 'pattern', 'description'] as const;

/**
 * A permission's input in one line: its command, file or URL when it names one, else its JSON on one line. A cut
 * input (over 64 KiB) is no JSON, and shows as its text.
 */
export function inputLine(input: string): string {
  let named: string | undefined;
  try {
    const value: unknown = JSON.parse(input);
    if (value !== null && typeof value === 'object') {
      const fields = value as Record<string, unknown>;
      for (const key of INPUT_KEYS) {
        const field = fields[key];
        if (typeof field === 'string' && field.trim() !== '') {
          named = field;
          break;
        }
      }
    }
  } catch {
    // Not JSON: shown as its text.
  }
  return (named ?? input).replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** One repo's group in the inbox (P1); Canopy's own session's items are a group with no repo. */
export interface InboxGroup {
  readonly repoPath: string | undefined;
  readonly name: string;
  readonly items: readonly FlyItem[];
}

/** What the inbox needs of a session: its repo, and whether it is Canopy's own. */
export interface InboxSession {
  readonly repoPath: string;
  readonly canopy?: boolean;
}

/**
 * The inbox (P1; decision 3): each item under its session's repo, in the sidebar's order of repos, Canopy's own
 * session's first; within a repo, what blocks a session before a turn that ended, and within each, the oldest first.
 * An item whose session isn't known goes under *Other*, last.
 */
export function inboxGroups(
  items: readonly FlyItem[],
  sessionOf: (sessionId: string) => InboxSession | undefined,
  repos: readonly InboxRepo[],
): InboxGroup[] {
  const OTHER = '\u0000other';
  const CANOPY = '\u0000canopy';
  const byKey = new Map<string, FlyItem[]>();
  for (const item of items) {
    const s = sessionOf(flyItemSession(item));
    const key =
      s === undefined
        ? OTHER
        : s.canopy === true
          ? CANOPY
          : repos.some((r) => r.path === s.repoPath)
            ? s.repoPath
            : OTHER;
    byKey.set(key, [...(byKey.get(key) ?? []), item]);
  }
  const order = (list: readonly FlyItem[]) =>
    list
      .map((item, n) => ({ item, n }))
      .sort(
        (a, b) =>
          Number(blocks(b.item)) - Number(blocks(a.item)) ||
          flyItemAt(a.item) - flyItemAt(b.item) ||
          a.n - b.n,
      )
      .map(({ item }) => item);
  const groups: InboxGroup[] = [];
  const canopy = byKey.get(CANOPY);
  if (canopy !== undefined)
    groups.push({ repoPath: undefined, name: 'Canopy’s session', items: order(canopy) });
  for (const repo of repos) {
    const list = byKey.get(repo.path);
    if (list !== undefined)
      groups.push({ repoPath: repo.path, name: repo.name, items: order(list) });
  }
  const other = byKey.get(OTHER);
  if (other !== undefined) groups.push({ repoPath: undefined, name: 'Other', items: order(other) });
  return groups;
}

/**
 * The row selected once the list changed (P2): the same item while it's there; when it left, the next row of the old
 * order that's still there, else the one before it; else the first row. Undefined for an empty list.
 */
export function nextSelection(
  before: readonly string[],
  selected: string | undefined,
  after: readonly string[],
): string | undefined {
  if (after.length === 0) return undefined;
  if (selected !== undefined && after.includes(selected)) return selected;
  const at = selected === undefined ? -1 : before.indexOf(selected);
  if (at >= 0) {
    const still = new Set(after);
    const next = before.slice(at + 1).find((id) => still.has(id));
    if (next !== undefined) return next;
    const back = before
      .slice(0, at)
      .reverse()
      .find((id) => still.has(id));
    if (back !== undefined) return back;
  }
  return after[0];
}

/**
 * The row selected as Fly shows again (T7-15): the one selected when it closed, while it still waits and shows; else
 * the first row. Undefined for an empty list.
 */
export function reopenSelection(
  kept: string | undefined,
  order: readonly string[],
): string | undefined {
  return kept !== undefined && order.includes(kept) ? kept : order[0];
}

/**
 * Fly's two views (P5; T7-35): the inbox of what waits, or the overview of every session. Only the user's keys and
 * buttons change it (`i`, `v`, leaving the HUD); something starting to wait, or the inbox emptying, never does.
 */
export type FlyMode = 'inbox' | 'overview';

/**
 * The view Fly opens on (T7-35): the one the user last picked, kept while Fly is closed; before any pick, the inbox
 * when something waits and the overview when nothing does.
 */
export function openingView(picked: FlyMode | undefined, queued: number): FlyMode {
  return picked ?? (queued > 0 ? 'inbox' : 'overview');
}

/** The row `by` steps from the selected one (P8's `j`/`k`), held at the list's ends. */
export function stepSelection(
  order: readonly string[],
  selected: string | undefined,
  by: 1 | -1,
): string | undefined {
  if (order.length === 0) return undefined;
  const at = selected === undefined ? -1 : order.indexOf(selected);
  if (at < 0) return order[0];
  return order[Math.min(order.length - 1, Math.max(0, at + by))];
}

/**
 * Whether a feed line goes in the ticker (P6), by its sender and kind, never its text (maintainer, 2026-12-14): a turn
 * that ended, a message between sessions, Canopy's note to the user (the train's events), the user's own answer and a
 * semi-auto lead's in their place. Canopy's notices to a session (a lead set or moved, a mode note, a plan branch
 * named), task lines and the window's other actions are left out.
 */
export function inTicker(line: FlyLine): boolean {
  switch (line.kind) {
    case 'turn':
      return true;
    case 'task':
      return false;
    case 'message':
      return line.to === 'user' || (line.from === 'session' && line.to === 'session');
    case 'window':
      // A semi-auto lead's run is an answer given in the user's place: T7-3's *✓ N* on Fly's button points here.
      return line.action === 'confirm' || line.action === 'decline' || line.action === 'ran';
  }
}

/** The ticker's lines (P6): the newest few that pass, for the repo filter, newest first. */
export function tickerLines(
  feed: readonly FlyLine[],
  repoPath: string | undefined,
  max = 3,
): FlyLine[] {
  return feedFor(feed, repoPath).filter(inTicker).slice(0, max);
}

/** A branch of the rail's batch (P4), in a word: *ready*, *asks you*, *working*, *rides last*, or its state's. */
export interface RailBranch {
  readonly branch: string;
  readonly item?: string;
  readonly state: string;
  /** For its colour: the chip's class (`batch-view.ts`), or `asks` / `last`. */
  readonly tone: string;
  /** The selected item's own session is on it. */
  readonly own: boolean;
}

export interface RailBatch {
  readonly branches: readonly RailBranch[];
  /** The lead's name, when the batch has one. */
  readonly lead?: string;
  readonly mode: 'manual' | 'semi-auto' | 'full-auto'; // sprint 7.4: full-auto too
  /** The train's state and why, when the repo has a lead's batch. */
  readonly train?: { readonly state: string; readonly reason: string };
}

const STATE_WORD: Readonly<Record<BatchBranch['state'], string>> = {
  working: 'working',
  gating: 'gating',
  waiting: 'waits',
  'needs-main': 'needs main',
  ready: 'ready',
  clear: 'clear',
  held: 'held',
  merged: 'merged',
};

/**
 * The selected session's batch as the rail shows it (P4): each branch with its state, a branch whose session has an
 * item that blocks in the queue as *asks you*, and the lead's own `plan-*` branch last, *rides last*; the lead, the
 * mode and the train's state. Undefined when the session's repo has no batch with it in it.
 */
export function railBatch(
  session: { readonly id?: string; readonly repoPath: string; readonly branch: string | undefined },
  batch: RepoBatch | undefined,
  asking: ReadonlySet<string>,
  nameOf: (sessionId: string) => string | undefined,
): RailBatch | undefined {
  if (batch === undefined) return undefined;
  const train = batch.train;
  const inIt =
    batch.branches.some((b) => b.branch === session.branch) ||
    (session.id !== undefined &&
      (train?.lead === session.id ||
        batch.branches.some((b) => b.sessionIds.includes(session.id ?? ''))));
  if (!inIt) return undefined;
  const branches: RailBranch[] = batch.branches.map((b) => {
    const asks = b.sessionIds.some((id) => asking.has(id));
    return {
      branch: b.branch,
      ...(b.item === undefined ? {} : { item: b.item }),
      state: asks ? 'asks you' : STATE_WORD[b.state],
      tone: asks ? 'asks' : b.state,
      own: b.branch === session.branch,
    };
  });
  if (train?.plan !== undefined)
    branches.push({
      branch: train.plan,
      state: 'rides last',
      tone: 'last',
      own: train.plan === session.branch,
    });
  const lead = train?.lead ?? batch.coordinator;
  const leadName = lead === undefined ? undefined : nameOf(lead);
  return {
    branches,
    ...(leadName === undefined ? {} : { lead: leadName }),
    mode: train?.mode ?? 'manual', // sprint 7.4
    ...(train === undefined ? {} : { train: { state: train.state, reason: train.reason } }),
  };
}

/** The selected session's plan item as the rail shows it (P4). */
export type RailItem =
  | {
      readonly kind: 'sprint';
      readonly label: string;
      readonly title?: string;
      readonly status: PlanStatus;
      readonly done: number;
      readonly total: number;
      readonly steps: readonly PlanStep[];
    }
  | {
      readonly kind: 'task';
      readonly label: string;
      readonly status: PlanStatus;
      readonly text: string;
      readonly next: string;
    };

/**
 * The rail's plan item (P4): a sprint's id, focus, done of total and its *Plan* steps as its file has them; a task's
 * row text and *Next step* (it has no file). Undefined for a session on no plan item.
 */
export function railItem(
  session: ProgressSession,
  plans: readonly RepoPlan[],
): RailItem | undefined {
  const found = planRowOf(session, plans);
  if (found === undefined) return undefined;
  if (found.kind === 'sprint') {
    const s = found.row;
    return {
      kind: 'sprint',
      label: `${s.id} ${s.slug}`,
      ...(s.notes === '' ? {} : { title: s.notes }),
      status: s.status,
      done: s.progress?.done ?? 0,
      total: s.progress?.total ?? 0,
      steps: s.progress?.steps ?? [],
    };
  }
  const t = found.row;
  return { kind: 'task', label: t.id, status: t.status, text: t.text, next: t.next };
}

/** A session's plan row, as `progressOf` picks it. */
function planRowOf(
  session: ProgressSession,
  plans: readonly RepoPlan[],
): { kind: 'sprint'; row: PlanSprint } | { kind: 'task'; row: PlanTask } | undefined {
  const { branch, item } = session;
  for (const plan of plans) {
    if (plan.kind !== 'plan' || plan.repo !== session.repoPath) continue;
    if (item !== undefined && (item.key ?? undefined) !== (plan.key ?? undefined)) continue;
    const pick = <R extends { readonly branches: readonly string[] }>(rows: readonly R[]) =>
      rows.find((r) => branch !== undefined && r.branches.includes(branch)) ??
      rows.find((r) => r.branches.length === 0) ??
      rows[0];
    const sprint = pick(
      plan.sprints.filter(
        (s) =>
          (branch !== undefined && s.row.branch === branch) ||
          (item?.kind === 'sprint' && s.row.id === item.id),
      ),
    )?.row;
    if (sprint !== undefined) return { kind: 'sprint', row: sprint };
    const taskId = item?.kind === 'task' ? item.id : taskOfBranch(branch);
    if (taskId === undefined) continue;
    const task = pick(plan.tasks.filter((t) => t.row.id === taskId))?.row;
    if (task !== undefined) return { kind: 'task', row: task };
  }
  return undefined;
}

/** A reply's last line with words, its Markdown's marks dropped: an overview tile's *last line* (P5). */
export function lastLine(reply: string | undefined): string {
  if (reply === undefined) return '';
  const lines = plainText(reply)
    .split('\n')
    .filter((l) => l.trim() !== '');
  return lines.at(-1)?.trim() ?? '';
}

/** One repo of the overview (P5): its running sessions, and its batch's branches as small bars. */
export interface OverviewRepo<S> {
  readonly repo: InboxRepo;
  readonly sessions: readonly S[];
  readonly bars: readonly {
    readonly branch: string;
    readonly tone: string;
    readonly label: string;
  }[];
  readonly train?: { readonly state: string; readonly reason: string };
}

/** The overview's repos (P5): each with a running session, in the sidebar's order, Canopy's own session left out. */
export function overviewRepos<S extends { readonly repoPath: string }>(
  repos: readonly InboxRepo[],
  running: readonly S[],
  batches: ReadonlyMap<string, RepoBatch>,
): OverviewRepo<S>[] {
  return repos.flatMap((repo) => {
    const sessions = running.filter((s) => s.repoPath === repo.path);
    if (sessions.length === 0) return [];
    const batch = batches.get(repo.path);
    const bars = (batch?.branches ?? []).map((b) => ({
      branch: b.branch,
      tone: b.state,
      label: `${b.item ?? b.branch}: ${STATE_WORD[b.state]}`,
    }));
    const train = batch?.train;
    return [
      {
        repo,
        sessions,
        bars,
        ...(train === undefined ? {} : { train: { state: train.state, reason: train.reason } }),
      },
    ];
  });
}

/** One block of a reply's Markdown (P3), its text left as inline Markdown for `Inline`. */
export type MdBlock =
  | { readonly kind: 'heading'; readonly level: number; readonly text: string }
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'list'; readonly ordered: boolean; readonly items: readonly string[] }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'quote'; readonly text: string }
  | { readonly kind: 'table'; readonly rows: readonly (readonly string[])[] }
  | { readonly kind: 'rule' };

/**
 * A reply's Markdown as blocks (P3, T7-11): headings, paragraphs (a paragraph's lines kept as its lines), lists, fenced
 * code, quotes, tables and rules. Nothing is HTML: the renderer builds elements from these, and inline marks are
 * `inlinePieces`'. A list item's following indented lines join it; a nested item is an item of its own.
 */
export function markdownBlocks(markdown: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | undefined;
  let quote: string[] = [];
  let table: string[][] = [];
  const flush = () => {
    if (para.length > 0) blocks.push({ kind: 'paragraph', text: para.join('\n') });
    if (list !== undefined) blocks.push({ kind: 'list', ...list });
    if (quote.length > 0) blocks.push({ kind: 'quote', text: quote.join('\n') });
    if (table.length > 0) blocks.push({ kind: 'table', rows: table });
    para = [];
    list = undefined;
    quote = [];
    table = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? '';
    const fence = /^\s*(`{3,}|~{3,})/.exec(raw);
    if (fence) {
      flush();
      const close = fence[1] ?? '```';
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trimStart().startsWith(close)) {
        body.push(lines[i] ?? '');
        i += 1;
      }
      blocks.push({ kind: 'code', text: body.join('\n') });
      continue;
    }
    const line = raw.trimEnd();
    if (line.trim() === '') {
      flush();
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', level: heading[1]?.length ?? 1, text: heading[2] ?? '' });
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ kind: 'rule' });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (table.length === 0) flush();
      if (/^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*\|?\s*$/.test(line)) continue;
      table.push(
        line
          .trim()
          .slice(1, -1)
          .split(/(?<!\\)\|/)
          .map((c) => c.trim().replace(/\\\|/g, '|')),
      );
      continue;
    }
    const quoted = /^\s*>\s?(.*)$/.exec(line);
    if (quoted) {
      if (quote.length === 0) flush();
      quote.push(quoted[1] ?? '');
      continue;
    }
    const item = /^\s*(?:([-*+])|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(line);
    if (item) {
      const ordered = item[2] !== undefined;
      if (list === undefined || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      const box = item[3] === undefined ? '' : item[3] === ' ' ? '☐ ' : '☑ ';
      list.items.push(box + (item[4] ?? ''));
      continue;
    }
    if (list !== undefined && /^\s+\S/.test(raw)) {
      const items = list.items;
      items[items.length - 1] = `${items[items.length - 1] ?? ''} ${line.trim()}`;
      continue;
    }
    if (list !== undefined || quote.length > 0 || table.length > 0) flush();
    para.push(line.trim());
  }
  flush();
  return blocks;
}

/**
 * What started an item's turn (P12): a *turn ended* item's own turn, by the id its card ends with; any other item's
 * session's latest turn, the one it waits in. Undefined where Canopy didn't see the turn open: nothing is guessed.
 */
export function startOf(
  item: FlyItem,
  starts: Readonly<Record<string, readonly FlyTurnStart[]>>,
): FlyTurnStart | undefined {
  const list = starts[flyItemSession(item)];
  if (list === undefined) return undefined;
  if (item.kind === 'claude' && item.card.kind === 'turn-ended') {
    const prefix = `ended:${item.card.sessionId}:`;
    const turnId = item.card.id.startsWith(prefix) ? item.card.id.slice(prefix.length) : undefined;
    return list.find((s) => s.turnId === turnId);
  }
  return list.at(-1);
}

/** Who started a turn the user didn't (P12): *From <sender>*'s words. */
export function startedBy(start: FlyTurnStart): string | undefined {
  switch (start.from) {
    case 'user':
      return undefined;
    case 'message':
      return start.sender === undefined ? 'a message' : start.sender;
    case 'task':
      return 'a background task';
    case 'subagent':
      return 'a subagent’s report';
  }
}

/**
 * The session the rail marks (T7-24, T7-33): the HUD's centre while the HUD shows, else the overview's focused tile;
 * none in the inbox or while Fly is closed.
 */
export function railMark(
  hidden: boolean,
  view: FlyMode,
  hudCentre: string | undefined,
  focused: string | undefined,
): string | undefined {
  if (hidden) return undefined;
  if (hudCentre !== undefined) return hudCentre;
  return view === 'overview' ? focused : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-41 (#240, spike variant B): every mark a session's sidebar card shows, as outlined pills at a Fly tile's foot.

/** One of a session's marks in *Fly* (T7-41): its words, the class that colours it, and its tooltip. */
export interface SessionMark {
  readonly kind: 'chip' | 'asks' | 'gone' | 'waits' | 'setup' | 'messages';
  readonly text: string;
  /** The pill's own classes: the sidebar's (`batch-chip gating`, `setup-mark failed`), so it reads the same. */
  readonly className: string;
  readonly title: string;
}

/** What the sidebar's card knows of a session beyond its entry: what waits on the user, and messages unseen. */
export interface MarkSources {
  readonly batches: ReadonlyMap<string, RepoBatch>;
  readonly waiting: readonly Waiting[];
  /** The card's *✉ N new* (`useMessages`' `unseen`). */
  readonly unseen: (sessionId: string) => number;
}

const SETUP_WORDS: Readonly<Record<SetupMark['kind'], string>> = {
  running: 'setting up',
  asks: 'setup changed', // T5-63
  failed: 'setup failed',
};

/**
 * A session's marks as its sidebar card has them (T7-41), in the spike's order: the merge chip (its train's label
 * where it rides one), *asks you*, *folder gone*, what its branch waits on, the setup mark and new messages. The wait
 * is left out while the chip already says `needs main`. None for a session that has none.
 */
export function sessionMarks(session: SessionEntry, from: MarkSources): SessionMark[] {
  const marks: SessionMark[] = [];
  const inBatch = batchBranch(from.batches, session.repoPath, session.branch);
  const chip =
    inBatch === undefined
      ? undefined
      : chipText(inBatch.branch, inBatch.batch.base, inBatch.batch.train);
  if (inBatch !== undefined && chip !== undefined) {
    marks.push({
      kind: 'chip',
      text: chip,
      className: `batch-chip ${chipClass(inBatch.branch, inBatch.batch.train)}`,
      title: inBatch.branch.reason,
    });
  }
  if (waitingFor(from.waiting, session.id).length > 0) {
    marks.push({
      kind: 'asks',
      text: 'asks you',
      className: 'fly-mark-asks',
      title: 'Asks you: something waits for your answer',
    });
  }
  if (session.gone) {
    marks.push({
      kind: 'gone',
      text: 'folder gone',
      className: 'session-gone',
      title: 'Its folder is gone from the disk',
    });
  }
  const wait = inBatch === undefined ? undefined : waitingMark(inBatch.branch, inBatch.batch.base);
  if (
    inBatch !== undefined &&
    wait !== undefined &&
    !(chip !== undefined && inBatch.branch.state === 'needs-main')
  ) {
    marks.push({
      kind: 'waits',
      text: wait,
      className: `batch-mark ${inBatch.branch.state}`,
      title: inBatch.branch.reason,
    });
  }
  const setup = setupMark(session);
  if (setup !== undefined) {
    marks.push({
      kind: 'setup',
      text: SETUP_WORDS[setup.kind],
      className: `setup-mark ${setup.kind}`,
      title: 'Its setup script: click to see its Setup tab',
    });
  }
  const fresh = session.id === undefined ? 0 : from.unseen(session.id);
  if (fresh > 0) {
    marks.push({
      kind: 'messages',
      text: `✉ ${String(fresh)} new`,
      className: 'messages-new',
      title: 'Messages delivered since you last looked at it',
    });
  }
  return marks;
}
