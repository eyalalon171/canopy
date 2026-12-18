/**
 * A message's sender as Canopy names it (T7-27, T7-12; one function since T7-53). A turn a message started carries its
 * sender only as the message's wrapper named it, in plain characters (*Session 2* arrives as *Session-2*); Canopy's
 * own log of what it delivered names the sender as the sidebar does. Main and the window name a sender only through
 * `senderName` here, so *Fly*'s cards, detail, pop-out and HUD and *Activity*'s rows name one sender alike;
 * main's `messages/sender-name.test.ts` holds every other file to it.
 */
import type { MessageEntry } from './api';

/** What the app's own notices are signed with (sprint 7.3, P6), apart from Canopy's session's *Canopy*. */
export const APP_NAME = 'the Canopy app';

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
function loggedSender(
  log: Iterable<MessageEntry>,
  receiverId: string,
  handle: string,
): string | undefined {
  return newestDelivered(log, receiverId, (name) => wrapperName(name) === handle)?.from.name;
}

/** The newest message of the log delivered to `receiverId` whose sender's name `matches`. */
function newestDelivered(
  log: Iterable<MessageEntry>,
  receiverId: string,
  matches: (name: string) => boolean,
): MessageEntry | undefined {
  let found: MessageEntry | undefined;
  for (const entry of log) {
    if (entry.status !== 'delivered' || entry.to.sessionId !== receiverId) continue;
    if (!matches(entry.from.name)) continue;
    if (found === undefined || (entry.settledAt ?? entry.at) >= (found.settledAt ?? found.at))
      found = entry;
  }
  return found;
}

/**
 * The message that started a turn still open in `receiverId` (T7-57: the HUD's head shows its text, which an open
 * turn doesn't carry): the newest delivered to it from `sender`, as `senderName` named it or as its wrapper's handle.
 */
export function deliveredMessage(
  log: Iterable<MessageEntry>,
  receiverId: string,
  sender: string,
): MessageEntry | undefined {
  return newestDelivered(
    log,
    receiverId,
    (name) => name === sender || wrapperName(name) === sender,
  );
}

/** Where a sender's name is read from, each optional, in the order `senderName` tries them. */
export interface SenderSources {
  /** Canopy's message log (main's, or the window's copy), read for what was delivered to `receiverId`. */
  readonly log?: Iterable<MessageEntry>;
  /** The session the message's turn ran in. */
  readonly receiverId?: string;
  /** Sessions' names by their wrapper's plain form (*Activity*'s rows, `knownSenders`), after the log's. */
  readonly known?: ReadonlyMap<string, string>;
}

/**
 * A message's sender, from the handle its wrapper carried (a turn's `sender`): the name the message log gave the
 * sender of a message delivered to that session under that handle; else *the Canopy app* for the app's notices; else
 * a session's name the caller knows by that handle; else the handle as it came. A name already given (*Session 2*)
 * has no plain form of its own, so it comes back as it was: a sender main named reads the same once the window
 * names it again.
 */
export function senderName(handle: string, from: SenderSources = {}): string {
  const logged =
    from.log === undefined || from.receiverId === undefined
      ? undefined
      : loggedSender(from.log, from.receiverId, handle);
  if (logged !== undefined) return logged;
  if (handle === wrapperName(APP_NAME)) return APP_NAME;
  return from.known?.get(handle) ?? handle;
}

/**
 * The sessions' names some rows know, by the plain name a message's wrapper gives each, for `senderName`'s `known`:
 * the newest row's for each, in whatever order the rows come (a day is read newest first; T5-130).
 */
export function knownSenders(
  rows: Iterable<{ readonly sessionName?: string; readonly at: number }>,
): Map<string, string> {
  const names = new Map<string, { name: string; at: number }>();
  for (const row of rows) {
    if (row.sessionName === undefined) continue;
    const plain = wrapperName(row.sessionName);
    const known = names.get(plain);
    if (known === undefined || row.at >= known.at)
      names.set(plain, { name: row.sessionName, at: row.at });
  }
  return new Map([...names].map(([plain, { name }]) => [plain, name]));
}
