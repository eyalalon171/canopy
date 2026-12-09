/**
 * The window's view of messages between sessions (sprint 5.6, ADR 0022): main keeps the log and sends each entry as
 * it changes; this keeps the window's copy and answers what the sidebar, a repo's log and the cards show.
 */
import type { MessageEntry } from '../../shared/api';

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
      return 'waits for you';
    case 'pending':
      return 'waiting to deliver';
    case 'queued':
      return 'waits for a reopen';
    case 'declined':
      return 'declined';
  }
}

/**
 * The messages delivered to each session since it was last selected (the card's *✉ N new*), by id so an entry
 * reported twice counts once.
 */
export type Unseen = ReadonlyMap<string, ReadonlySet<string>>;

/** `entry` changed: a delivery to a session not selected now is one more it hasn't seen. */
export function noteDelivered(
  unseen: Unseen,
  entry: MessageEntry,
  selected: string | undefined,
): Unseen {
  if (entry.status !== 'delivered' || entry.to.sessionId === selected) return unseen;
  const ids = unseen.get(entry.to.sessionId);
  if (ids?.has(entry.id) === true) return unseen;
  const next = new Map(unseen);
  next.set(entry.to.sessionId, new Set([...(ids ?? []), entry.id]));
  return next;
}

/** The session was selected: what it got has been seen. */
export function seen(unseen: Unseen, sessionId: string | undefined): Unseen {
  if (sessionId === undefined || !unseen.has(sessionId)) return unseen;
  const next = new Map(unseen);
  next.delete(sessionId);
  return next;
}

/** How many a session hasn't seen. */
export function unseenCount(unseen: Unseen, sessionId: string): number {
  return unseen.get(sessionId)?.size ?? 0;
}
