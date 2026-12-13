/**
 * The window's view of messages between sessions (sprint 5.6, ADR 0022): main keeps the log and sends each entry as
 * it changes; this keeps the window's copy and answers what the sidebar, a repo's log and the cards show.
 */
import type { MessageEntry, MessageLink } from '../../shared/api';

/** The log as the window holds it: by id, newest first when listed. */
export type MessageMap = ReadonlyMap<string, MessageEntry>;

/** The log with `entry` added or changed. */
export function withEntry(log: MessageMap, entry: MessageEntry): MessageMap {
  const next = new Map(log);
  next.set(entry.id, entry);
  return next;
}

/** Every entry, newest first. */
export function newestFirst(log: MessageMap): MessageEntry[] {
  return [...log.values()].sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
}

/** A repo's log: every message sent from or to one of its sessions, newest first. */
export function repoLog(log: MessageMap, repoPath: string): MessageEntry[] {
  return newestFirst(log).filter((e) => e.from.repoPath === repoPath || e.to.repoPath === repoPath);
}

/**
 * A session's own messages: those it sent and those sent to it, newest first (sprint 5.10, P5). Its *Messages* tab
 * shows them; the repo row's ✉ shows the repo's.
 */
export function sessionLog(log: MessageMap, sessionId: string): MessageEntry[] {
  return newestFirst(log).filter(
    (e) => e.from.sessionId === sessionId || e.to.sessionId === sessionId,
  );
}

/** The messages that wait for the user's OK (from another repo), oldest first: the order they're asked in. */
export function heldMessages(log: MessageMap): MessageEntry[] {
  return newestFirst(log)
    .filter((e) => e.status === 'held')
    .reverse();
}

/** How many of a repo's messages wait for the user: the count on its row's button. */
export function heldCount(log: MessageMap, repoPath: string): number {
  return repoLog(log, repoPath).filter((e) => e.status === 'held').length;
}

/** The messages queued for a closed session, oldest first: what its reopening asks about. */
export function queuedFor(log: MessageMap, sessionId: string): MessageEntry[] {
  return newestFirst(log)
    .filter((e) => e.status === 'queued' && e.to.sessionId === sessionId)
    .reverse();
}

/** What the log says of an entry. */
export function statusText(entry: MessageEntry): string {
  switch (entry.status) {
    case 'delivered':
      return 'delivered';
    case 'held':
      // Sprint 7.3, P5: a loop guard's hold says why.
      return entry.note?.startsWith('held by the loop guard') === true
        ? entry.note
        : 'waits for you';
    case 'pending':
      return 'waiting to deliver';
    case 'queued':
      return 'waits for a reopen';
    case 'declined':
      return 'declined';
  }
}

/**
 * The deliveries the user has seen (the card's *✉ N new*, P8), by message id: those already delivered when the
 * window loaded the log, and those to a session while it was selected.
 */
export type Seen = ReadonlySet<string>;

/**
 * The messages delivered to a session that the user hasn't seen yet, and the links it showed them (sprint 5.11, P5):
 * the card's *✉ N new* counts both.
 */
export function unseenIds(log: MessageMap, seen: Seen, sessionId: string): string[] {
  return [...log.values()]
    .filter(
      (e) =>
        e.status === 'delivered' &&
        (e.to.sessionId === sessionId ||
          (e.link !== undefined && e.from.sessionId === sessionId)) &&
        !seen.has(e.id),
    )
    .map((e) => e.id);
}

/** `seen` with `ids` added; the same set when there's nothing new. */
export function withSeen(seen: Seen, ids: readonly string[]): Seen {
  if (ids.every((id) => seen.has(id))) return seen;
  return new Set([...seen, ...ids]);
}

/** What a `show` link's button says (sprint 5.11, P5). */
export function linkLabel(link: MessageLink): string {
  switch (link.kind) {
    case 'file':
      return `Open ${link.path}${link.line === undefined ? '' : `:${String(link.line)}`} in Files`;
    case 'diff':
      return `Open the diff of ${link.path} in Changes`;
    case 'plan':
      return `Open ${link.item} in Plans`;
  }
}

/** A run of a message's text: plain, or a code span. */
export interface TextRun {
  readonly text: string;
  readonly code: boolean;
}

/**
 * A message's text cut into runs (T5-17): text between a pair of backticks on one line is a code span, as Markdown
 * writes it (Canopy's own notices name a branch or a commit that way); a backtick with no pair stays as typed.
 */
export function codeSpans(text: string): TextRun[] {
  const runs: TextRun[] = [];
  let last = 0;
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index), code: false });
    runs.push({ text: m[1] ?? '', code: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), code: false });
  return runs;
}
