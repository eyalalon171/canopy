/**
 * A message's sender as Canopy names it (T7-27, T7-12). A turn a message started carries its sender only as the
 * message's wrapper named it, in plain characters (*Session 2* arrives as *Session-2*); Canopy's own log of what it
 * delivered names the sender as the sidebar does. Main and the window both read the sender back from that log here.
 */
import type { MessageEntry } from './api';

/**
 * A name as the message's wrapper carries it: plain characters only (the Claude adapter's `inbox.ts`, whose own copy
 * a test holds to this one).
 */
export function wrapperName(name: string): string {
  const plain = name.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80);
  return plain === '' ? 'session' : plain;
}

/**
 * The name Canopy logged for the sender of a message delivered to `receiverId` under `handle`, the newest such
 * message's when several match; undefined when the log has none, and nothing is guessed.
 */
export function messageSender(
  log: Iterable<MessageEntry>,
  receiverId: string,
  handle: string,
): string | undefined {
  let found: MessageEntry | undefined;
  for (const entry of log) {
    if (entry.status !== 'delivered' || entry.to.sessionId !== receiverId) continue;
    if (wrapperName(entry.from.name) !== handle) continue;
    if (found === undefined || (entry.settledAt ?? entry.at) >= (found.settledAt ?? found.at))
      found = entry;
  }
  return found?.from.name;
}
