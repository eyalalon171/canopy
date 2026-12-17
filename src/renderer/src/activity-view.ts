/**
 * What the *Activity* view shows (sprint 5.19, P6; P1's look B): each turn a block with the session-API calls it made
 * under it, and the window's own actions as lines between the blocks, newest first. A call belongs to the turn of its
 * session whose start and end hold its time; one outside any turn is a line of its own.
 */
import type { ActivityRow, CallRow, TurnEnding, TurnRow, WindowRow } from '../../shared/activity';
import type { MessageEntry } from '../../shared/api';
import { messageSender } from '../../shared/message-sender';

export type ActivityKind = ActivityRow['kind'];

export interface ActivityFilter {
  /** A repo's folder, `canopy` for Canopy's own session's rows, or undefined for all. */
  readonly repo?: string;
  readonly sessionId?: string;
  readonly kinds: ReadonlySet<ActivityKind>;
}

/** The repo filter's value for rows of no repo: Canopy's own session's. */
export const CANOPY_REPO = 'canopy';

export type ActivityItem =
  | { readonly kind: 'turn'; readonly row: TurnRow; readonly calls: readonly CallRow[] }
  | { readonly kind: 'call'; readonly row: CallRow }
  | { readonly kind: 'window'; readonly row: WindowRow };

function passes(row: ActivityRow, filter: ActivityFilter): boolean {
  if (filter.sessionId !== undefined && row.sessionId !== filter.sessionId) return false;
  if (filter.repo === undefined) return true;
  if (filter.repo === CANOPY_REPO) return row.repoPath === undefined && row.sessionId !== undefined;
  return row.repoPath === filter.repo;
}

/** The rows as the view's items, newest first: calls nested under their turns while turns show. */
export function activityItems(rows: Iterable<ActivityRow>, filter: ActivityFilter): ActivityItem[] {
  const shown = [...rows].filter((r) => passes(r, filter));
  const turns = shown.filter((r): r is TurnRow => r.kind === 'turn');
  const showTurns = filter.kinds.has('turn');
  const nested = new Map<string, CallRow[]>();
  const items: ActivityItem[] = [];
  for (const row of shown) {
    if (row.kind === 'call') {
      if (!filter.kinds.has('call')) continue;
      const turn = showTurns
        ? turns.find(
            (t) => t.sessionId === row.sessionId && t.startedAt <= row.at && row.at <= t.endedAt,
          )
        : undefined;
      if (turn === undefined) items.push({ kind: 'call', row });
      else nested.set(turn.id, [...(nested.get(turn.id) ?? []), row]);
    } else if (row.kind === 'window') {
      if (filter.kinds.has('window')) items.push({ kind: 'window', row });
    }
  }
  if (showTurns) {
    for (const row of turns) {
      const calls = (nested.get(row.id) ?? []).sort((a, b) => a.at - b.at);
      items.push({ kind: 'turn', row, calls });
    }
  }
  return items.sort((a, b) => b.row.at - a.row.at);
}

/** The sessions the rows name, by id, with the latest name each was shown by. */
export function activitySessions(rows: Iterable<ActivityRow>): { id: string; name: string }[] {
  const names = new Map<string, { name: string; at: number }>();
  for (const row of rows) {
    if (row.sessionId === undefined) continue;
    const known = names.get(row.sessionId);
    if (known === undefined || row.at >= known.at) {
      names.set(row.sessionId, { name: row.sessionName ?? row.sessionId.slice(0, 8), at: row.at });
    }
  }
  return [...names]
    .map(([id, { name }]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A name in the plain characters a message's wrapper carries (main's `fly/feed.ts`): *Session 2* as *Session-2*. */
function plainName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80);
}

/** The Canopy app's notices, as their wrapper names the sender (main's `messages/center.ts`, `APP_NAME`). */
const APP_NAME = 'the Canopy app';

/** A turn the user didn't start (T5-111): a short label for its head, a longer one for its title, and its prompt. */
export interface TurnStarter {
  readonly label: string;
  readonly title: string;
  readonly prompt: string;
}

/**
 * Who started a turn, from its `from` and `sender` (T5-110), when it wasn't the user: a message (with its sender as
 * Canopy names it: the name the message log gave the sender of a message delivered to this session under that handle,
 * as *Fly* reads it (T5-130), else the session's name the rows know, or *the Canopy app*), a background task's end,
 * or a subagent's report. A message's prompt drops the `Message from @<sender>: ` the log keeps, as the label names
 * it. Undefined for the user's turn, and for a row from before sprint 7.1, which has no `from`.
 */
export function turnStarter(
  row: TurnRow,
  known: ReadonlyMap<string, string> = new Map(),
  messages: Iterable<MessageEntry> = [],
): TurnStarter | undefined {
  switch (row.from) {
    case undefined:
    case 'user':
      return undefined;
    case 'message': {
      const sender =
        row.sender === undefined
          ? undefined
          : row.sender === plainName(APP_NAME)
            ? APP_NAME
            : ((row.sessionId === undefined
                ? undefined
                : messageSender(messages, row.sessionId, row.sender)) ??
              known.get(row.sender) ??
              row.sender);
      const prefix = /^Message from @[^:]*: /.exec(row.prompt);
      return {
        label: sender === undefined ? 'a message' : `from ${sender}`,
        title:
          sender === undefined ? 'Started by a message' : `Started by a message from ${sender}`,
        prompt: prefix === null ? row.prompt : row.prompt.slice(prefix[0].length),
      };
    }
    case 'task':
      return {
        label: 'background task',
        title: 'Started by a background task’s end',
        prompt: row.prompt,
      };
    case 'subagent':
      return { label: 'subagent', title: 'Started by a subagent’s report', prompt: row.prompt };
  }
}

/**
 * The sessions' names the rows know, by the plain name a message's wrapper gives each, for `turnStarter`: the newest
 * row's for each, in whatever order the rows come (a day is read newest first; T5-130).
 */
export function senderNames(rows: Iterable<ActivityRow>): Map<string, string> {
  const names = new Map<string, { name: string; at: number }>();
  for (const row of rows) {
    if (row.sessionName === undefined) continue;
    const plain = plainName(row.sessionName);
    const known = names.get(plain);
    if (known === undefined || row.at >= known.at)
      names.set(plain, { name: row.sessionName, at: row.at });
  }
  return new Map([...names].map(([plain, { name }]) => [plain, name]));
}

/** `14:32`, local time. */
export function clockTime(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** `3m 12s`, `22s`, `1h 4m`, `12 ms` under a second. */
export function tookText(ms: number): string {
  if (ms < 1000) return `${String(Math.max(0, Math.round(ms)))} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${String(s)}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${String(m)}m ${String(s % 60)}s`;
  return `${String(Math.floor(m / 60))}h ${String(m % 60)}m`;
}

/** `$0.41`; `<$0.01` for a little more than nothing. */
export function spendText(usd: number): string {
  if (usd > 0 && usd < 0.005) return '<$0.01';
  return `$${usd.toFixed(2)}`;
}

/** A reply's first sentence, or its first line when that ends sooner. */
export function firstSentence(text: string): string {
  const line = text.trimStart().split('\n')[0] ?? '';
  const end = /[.!?](\s|$)/.exec(line);
  return end === null ? line : line.slice(0, end.index + 1);
}

/** How a turn ended, in words. */
export const ENDING_TEXT: Readonly<Record<TurnEnding, string>> = {
  done: 'done',
  background: 'background',
  failed: 'failed',
  stopped: 'stopped',
  exited: 'exited',
};

/** A call's outcome, in a few words: `ok`, `error`, `refused`. */
export function outcomeText(row: CallRow): string {
  return row.outcome;
}

/** A value as the view shows it: compact JSON on one line, cut at `max`. */
export function inline(value: unknown, max = 120): string {
  let text: string;
  try {
    // `undefined` and a function give no JSON.
    const json = JSON.stringify(value) as string | undefined;
    text = json ?? String(value);
  } catch {
    text = String(value);
  }
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** A value as the view shows it opened: indented JSON, or the text itself. */
export function pretty(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    const json = JSON.stringify(value, null, 2) as string | undefined;
    return json ?? String(value);
  } catch {
    return String(value);
  }
}
