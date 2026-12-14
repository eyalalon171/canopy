/**
 * Spend and session time over time (sprint 2.8, ADR 0017): what `usage.json` holds and how it grows. Pure, with the
 * time passed in, so it's tested without a clock or a disk; `usage-store.ts` loads, saves and times it.
 *
 * **Spend** is the agent's own cost estimate (Claude Code's `cost.total_cost_usd`, ADR 0011), counted as each
 * report's increase. Claude Code keeps that total per conversation, and a switch moves it (sprint 2.8 trial): `/clear`
 * starts at 0, `/resume <id>` and `--resume` take the conversation's own saved total, up or down, and `/compact` keeps
 * counting. So the last cost seen is kept per conversation, saved:
 *
 * - within a conversation, an increase is added and a drop adds nothing;
 * - a conversation Canopy has seen before (a reopen, a `/resume`) adds only what it gained since, a last report lost
 *   when it exited included;
 * - one Canopy never saw starts from its first report, so spend from before Canopy isn't counted. A new
 *   conversation's first reports are 0 (sprint 2.1 trial), so nothing of its own is lost.
 *
 * **Canopy's own session** (sprint 7.5, P7; T7-1) belongs to no repo: its record is marked `canopy`, and the summary
 * shows it as a total of its own, in the days' totals but in no repo's and in no spend figure's sum.
 *
 * **A spend figure** (sprint 7.5, P6) is compared with a repo's spend today, its sessions' since local midnight; the
 * day a repo passed which figure is kept, so it's told once a day, and again only once a raised figure is passed.
 *
 * **Time** is the time a running session spends in each light, from the agent's states, on the local day it falls in
 * (split at midnight). Main can't tell *finished* from *idle*, so both count as *idle*. An exited session adds
 * nothing, nor does a machine asleep (`pause`).
 */
import {
  USAGE_LIGHTS,
  type LightTime,
  type SessionState,
  type UsageDay,
  type UsageLight,
  type UsageRange,
  type UsageRepoTotal,
  type UsageSessionTotal,
  type UsageSummary,
} from '../shared/api';

export const USAGE_VERSION = 1;

/** One session's spend and time on one day. */
export type DayUsage = { costUsd: number } & Record<UsageLight, number>;

export interface SessionRecord {
  repoPath: string;
  /** Canopy's own session (sprint 7.5, P7): `repoPath` is its folder, and it counts toward no repo. */
  canopy?: true;
  label?: string;
  /** By local day, `YYYY-MM-DD`. */
  days: Record<string, DayUsage>;
}

export interface ConversationRecord {
  /** The last cost the agent reported for it. */
  costUsd: number;
  /** When, in ms since 1970; old ones are dropped (`CONVERSATION_KEEP_MS`). */
  at: number;
}

/** `usage.json`, version 1. */
export interface UsageFile {
  version: number;
  sessions: Record<string, SessionRecord>;
  conversations: Record<string, ConversationRecord>;
  /** Sprint 7.5 (P6): the last day each repo passed its spend figure, and that figure. Absent: none yet. */
  spendPassed?: Record<string, { day: string; figureUsd: number }>;
}

/** A conversation not reported for this long is forgotten; resumed after that, it starts from its first report. */
export const CONVERSATION_KEEP_MS = 180 * 24 * 60 * 60 * 1000;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isDayUsage(value: unknown): value is DayUsage {
  return (
    isObject(value) && isAmount(value['costUsd']) && USAGE_LIGHTS.every((l) => isAmount(value[l]))
  );
}

function isSessionRecord(value: unknown): value is SessionRecord {
  return (
    isObject(value) &&
    typeof value['repoPath'] === 'string' &&
    (value['label'] === undefined || typeof value['label'] === 'string') &&
    (value['canopy'] === undefined || value['canopy'] === true) &&
    isObject(value['days']) &&
    Object.entries(value['days']).every(([day, usage]) => DAY_KEY.test(day) && isDayUsage(usage))
  );
}

function isConversationRecord(value: unknown): value is ConversationRecord {
  return isObject(value) && isAmount(value['costUsd']) && isAmount(value['at']);
}

/** Whether `value` is a `usage.json` this Canopy can read. */
export function isUsageFile(value: unknown): value is UsageFile {
  return (
    isObject(value) &&
    typeof value['version'] === 'number' &&
    Number.isInteger(value['version']) &&
    value['version'] >= 1 &&
    isObject(value['sessions']) &&
    Object.values(value['sessions']).every(isSessionRecord) &&
    isObject(value['conversations']) &&
    Object.values(value['conversations']).every(isConversationRecord) &&
    (value['spendPassed'] === undefined ||
      (isObject(value['spendPassed']) &&
        Object.values(value['spendPassed']).every(
          (p) => isObject(p) && typeof p['day'] === 'string' && isAmount(p['figureUsd']),
        )))
  );
}

export function emptyUsage(): UsageFile {
  return { version: USAGE_VERSION, sessions: {}, conversations: {} };
}

/** The local day `at` falls in, `YYYY-MM-DD`. */
export function dayOf(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The local midnight after `at`. */
function nextMidnight(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/** The local day `days` after `day` (negative: before). */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayOf(new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days, 12).getTime());
}

/** The light a state counts in; undefined for one that counts no time. */
function lightOf(state: SessionState): UsageLight | undefined {
  switch (state) {
    case 'working':
    case 'background':
    case 'needs_you':
      return state;
    case 'turn_ended':
    case 'idle':
      return 'idle';
    case 'exited':
      return undefined;
  }
}

/** What the ledger follows of a running session. */
interface Live {
  light: UsageLight | undefined;
  /** Since when its time is not yet counted. */
  since: number;
  /** The conversation its last cost report was for, and that cost. */
  conversation?: string;
  lastCost?: number;
}

export class UsageLedger {
  readonly #live = new Map<string, Live>();
  #paused = false;
  /** Something changed since the last `taken`. */
  #dirty = false;

  constructor(private readonly data: UsageFile = emptyUsage()) {}

  get dirty(): boolean {
    return this.#dirty;
  }

  /**
   * A session started or was reopened, in `repoPath`. Its time counts from now, as *idle* until a state comes. Canopy's
   * own session (sprint 7.5, P7) is started with `canopy`, its folder as `repoPath`.
   */
  started(sessionId: string, repoPath: string, now: number, canopy?: true): void {
    const record = this.data.sessions[sessionId];
    if (record === undefined)
      this.data.sessions[sessionId] = { repoPath, ...(canopy ? { canopy } : {}), days: {} };
    else record.repoPath = repoPath;
    this.#live.set(sessionId, { light: 'idle', since: now });
    this.#dirty = true;
  }

  /** The session's label, from its first prompt. A label it already has is kept, as `sessions.json` keeps it. */
  labelled(sessionId: string, label: string): void {
    const record = this.data.sessions[sessionId];
    if (record === undefined || record.label !== undefined) return;
    record.label = label;
    this.#dirty = true;
  }

  /** The session's state changed: the time so far counts in the light it was in. */
  state(sessionId: string, state: SessionState, now: number): void {
    const live = this.#live.get(sessionId);
    if (live === undefined) return;
    this.#count(sessionId, live, now);
    live.light = lightOf(state);
  }

  /** A cost report: `costUsd` is the agent's running total for `conversationId`. */
  cost(sessionId: string, conversationId: string, costUsd: number, now: number): void {
    const live = this.#live.get(sessionId);
    if (live === undefined || !isAmount(costUsd)) return;
    const baseline =
      live.conversation === conversationId
        ? (live.lastCost ?? costUsd)
        : (this.data.conversations[conversationId]?.costUsd ?? costUsd);
    const gained = costUsd - baseline;
    if (gained > 0) this.#day(sessionId, now).costUsd += gained;
    live.conversation = conversationId;
    live.lastCost = costUsd;
    this.data.conversations[conversationId] = { costUsd, at: now };
    this.#dirty = true;
  }

  /** A repo's spend today (sprint 7.5, P6): its sessions' since local midnight, never Canopy's own. */
  spentToday(repoPath: string, now: number): number {
    const day = dayOf(now);
    let spent = 0;
    for (const record of Object.values(this.data.sessions))
      if (record.repoPath === repoPath && record.canopy !== true)
        spent += record.days[day]?.costUsd ?? 0;
    return spent;
  }

  /**
   * `repoPath`'s spend today when it is past `figureUsd`, else undefined (T7-4): the check `passedFigure` logs once,
   * and the repo's mark shows for as long as it holds.
   */
  overFigure(repoPath: string, figureUsd: number, now: number): number | undefined {
    const spent = this.spentToday(repoPath, now);
    return spent > figureUsd ? spent : undefined;
  }

  /**
   * Whether `repoPath`'s spend today just passed `figureUsd` (sprint 7.5, P6): its spend, once a day, the first time
   * it's more than the figure; again that day only when the figure was raised since and is passed again. Undefined
   * otherwise.
   */
  passedFigure(repoPath: string, figureUsd: number, now: number): number | undefined {
    const spent = this.overFigure(repoPath, figureUsd, now);
    if (spent === undefined) return undefined;
    const day = dayOf(now);
    const last = this.data.spendPassed?.[repoPath];
    if (last !== undefined && last.day === day && last.figureUsd >= figureUsd) return undefined;
    this.data.spendPassed = { ...this.data.spendPassed, [repoPath]: { day, figureUsd } };
    this.#dirty = true;
    return spent;
  }

  /** The session ended: its time is counted up to now, and nothing more. */
  ended(sessionId: string, now: number): void {
    const live = this.#live.get(sessionId);
    if (live === undefined) return;
    this.#count(sessionId, live, now);
    this.#live.delete(sessionId);
  }

  /** Counts every running session's time up to now, so a save or a summary includes it. */
  settle(now: number): void {
    for (const [id, live] of this.#live) this.#count(id, live, now);
  }

  /** The machine is going to sleep: time stops counting until `resume`. */
  pause(now: number): void {
    this.settle(now);
    this.#paused = true;
  }

  resume(now: number): void {
    this.#paused = false;
    for (const live of this.#live.values()) live.since = now;
  }

  /** The data to save, as of now; old conversations dropped. Clears `dirty`. */
  taken(now: number): UsageFile {
    this.settle(now);
    this.data.conversations = Object.fromEntries(
      Object.entries(this.data.conversations).filter(([, c]) => now - c.at <= CONVERSATION_KEEP_MS),
    );
    this.#dirty = false;
    return { ...this.data, version: USAGE_VERSION };
  }

  /** What the Usage view shows for `range`, as of now. */
  summary(range: UsageRange, now: number): UsageSummary {
    this.settle(now);
    return summarize(this.data, range, dayOf(now));
  }

  #count(sessionId: string, live: Live, now: number): void {
    const light = live.light;
    const from = live.since;
    live.since = now;
    if (this.#paused || light === undefined || now <= from) return;
    let at = from;
    while (at < now) {
      const until = Math.min(now, nextMidnight(at));
      this.#day(sessionId, at)[light] += until - at;
      at = until;
    }
    this.#dirty = true;
  }

  #day(sessionId: string, at: number): DayUsage {
    const record = this.data.sessions[sessionId];
    if (record === undefined) throw new Error(`no usage record for ${sessionId}`);
    const day = dayOf(at);
    let usage = record.days[day];
    if (usage === undefined) {
      usage = { costUsd: 0, working: 0, background: 0, needs_you: 0, idle: 0 };
      record.days[day] = usage;
    }
    return usage;
  }
}

const noTime = (): Record<UsageLight, number> => ({
  working: 0,
  background: 0,
  needs_you: 0,
  idle: 0,
});

const totalTime = (time: LightTime): number => USAGE_LIGHTS.reduce((sum, l) => sum + time[l], 0);

/** Costliest first, then the longest. */
function byWeight(
  a: { costUsd: number; time: LightTime },
  b: { costUsd: number; time: LightTime },
) {
  return b.costUsd - a.costUsd || totalTime(b.time) - totalTime(a.time);
}

/** The totals for `range`, up to and including `today`. */
export function summarize(data: UsageFile, range: UsageRange, today: string): UsageSummary {
  const recorded = Object.values(data.sessions).flatMap((s) => Object.keys(s.days));
  const earliest = recorded.reduce((min, day) => (day < min ? day : min), today);
  const first = range === 'all' ? earliest : addDays(today, -(range - 1));

  const days = new Map<string, { costUsd: number; time: Record<UsageLight, number> }>();
  for (let day = first; day <= today; day = addDays(day, 1))
    days.set(day, { costUsd: 0, time: noTime() });

  const repos = new Map<string, { costUsd: number; time: Record<UsageLight, number> }>();
  const sessions: UsageSessionTotal[] = [];
  // Sprint 7.5 (P7): Canopy's own session, a total of its own.
  let canopy: { costUsd: number; time: Record<UsageLight, number> } | undefined;
  for (const [sessionId, record] of Object.entries(data.sessions)) {
    const time = noTime();
    let costUsd = 0;
    let firstDay: string | undefined;
    let lastDay: string | undefined;
    for (const [day, usage] of Object.entries(record.days)) {
      const total = days.get(day);
      if (total === undefined) continue;
      if (usage.costUsd === 0 && totalTime(usage) === 0) continue;
      total.costUsd += usage.costUsd;
      costUsd += usage.costUsd;
      for (const l of USAGE_LIGHTS) {
        total.time[l] += usage[l];
        time[l] += usage[l];
      }
      if (firstDay === undefined || day < firstDay) firstDay = day;
      if (lastDay === undefined || day > lastDay) lastDay = day;
    }
    if (firstDay === undefined || lastDay === undefined) continue;
    if (record.canopy === true) {
      canopy ??= { costUsd: 0, time: noTime() };
      canopy.costUsd += costUsd;
      for (const l of USAGE_LIGHTS) canopy.time[l] += time[l];
      continue;
    }
    sessions.push({
      sessionId,
      repoPath: record.repoPath,
      ...(record.label === undefined ? {} : { label: record.label }),
      firstDay,
      lastDay,
      costUsd,
      time,
    });
    const repo = repos.get(record.repoPath) ?? { costUsd: 0, time: noTime() };
    repo.costUsd += costUsd;
    for (const l of USAGE_LIGHTS) repo.time[l] += time[l];
    repos.set(record.repoPath, repo);
  }

  return {
    days: [...days].map(([day, total]): UsageDay => ({ day, ...total })),
    repos: [...repos]
      .map(([repoPath, total]): UsageRepoTotal => ({ repoPath, ...total }))
      .sort(byWeight),
    sessions: sessions.sort(byWeight),
    ...(canopy === undefined ? {} : { canopy }),
  };
}
