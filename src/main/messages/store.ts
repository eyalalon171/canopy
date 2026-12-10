/**
 * `messages.json` (sprint 5.6, ADR 0022): the log of messages between sessions, and the queue for sessions that
 * aren't running, under ADR 0008's rules through `VersionedFile`. Entries delivered or declined more than 30 days ago
 * are dropped when it's read (maintainer, 2026-12-09); held, pending and queued ones stay until the user settles them.
 */
import type { MessageEntry, MessageLink, MessageParty, MessageStatus } from '../../shared/api';
import { VersionedFile } from '../json-file';

export const MESSAGES_VERSION = 1;

/** How long a settled entry is kept. */
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

interface MessageFile {
  readonly version: number;
  readonly messages: readonly MessageEntry[];
}

const STATUSES: readonly MessageStatus[] = ['delivered', 'held', 'pending', 'queued', 'declined'];

function isParty(value: unknown): value is MessageParty {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p['sessionId'] === 'string' &&
    typeof p['name'] === 'string' &&
    typeof p['repoPath'] === 'string' &&
    (p['branch'] === undefined || typeof p['branch'] === 'string')
  );
}

/** A `show` link (sprint 5.11, P5). An older Canopy reads an entry with one as a plain message. */
function isLink(value: unknown): value is MessageLink {
  if (typeof value !== 'object' || value === null) return false;
  const l = value as Record<string, unknown>;
  switch (l['kind']) {
    case 'file':
      return (
        typeof l['path'] === 'string' && (l['line'] === undefined || typeof l['line'] === 'number')
      );
    case 'diff':
      return typeof l['path'] === 'string';
    case 'plan':
      return typeof l['item'] === 'string';
    default:
      return false;
  }
}

export function isMessageEntry(value: unknown): value is MessageEntry {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m['id'] === 'string' &&
    typeof m['at'] === 'number' &&
    isParty(m['from']) &&
    isParty(m['to']) &&
    typeof m['text'] === 'string' &&
    STATUSES.includes(m['status'] as MessageStatus) &&
    (m['settledAt'] === undefined || typeof m['settledAt'] === 'number') &&
    (m['note'] === undefined || typeof m['note'] === 'string') &&
    (m['link'] === undefined || isLink(m['link']))
  );
}

function isMessageFile(value: unknown): value is MessageFile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['version'] === 'number' &&
    Number.isInteger(v['version']) &&
    v['version'] >= 1 &&
    Array.isArray(v['messages']) &&
    v['messages'].every(isMessageEntry)
  );
}

/** Whether an entry is kept at `now`: unsettled ones always, settled ones for 30 days. */
export function kept(entry: MessageEntry, now: number): boolean {
  if (entry.status !== 'delivered' && entry.status !== 'declined') return true;
  return now - (entry.settledAt ?? entry.at) <= KEEP_MS;
}

export class MessageStore {
  readonly #file: VersionedFile<MessageFile>;
  #warning: string | undefined;

  constructor(
    file: string,
    private readonly clock: () => number = Date.now,
  ) {
    this.#file = new VersionedFile(file, MESSAGES_VERSION, isMessageFile);
  }

  get warning(): string | undefined {
    return this.#warning;
  }

  /** Reads the file, without the entries past keeping. Call it once, before any message is sent. */
  async load(): Promise<MessageEntry[]> {
    const loaded = await this.#file.read();
    const name = this.#file.name;
    switch (loaded.kind) {
      case 'missing':
        return [];
      case 'ok': {
        const now = this.clock();
        return loaded.data.messages.filter((m) => kept(m, now));
      }
      case 'unreadable':
        this.#warning = `Couldn't read ${name}; messages won't be kept.`;
        return [];
      case 'newer':
        this.#warning = `${name} is from a newer version of Canopy; messages won't be kept.`;
        return [];
      case 'set-aside':
        this.#warning = `${name} couldn't be read, so it was set aside as ${loaded.aside}.`;
        return [];
    }
  }

  /** Saves the whole log (a no-op for a file that mustn't be written). Writes run in order. */
  save(entries: readonly MessageEntry[]): Promise<void> {
    return this.#file.write({ version: MESSAGES_VERSION, messages: entries });
  }

  flush(): Promise<void> {
    return this.#file.flush();
  }
}
