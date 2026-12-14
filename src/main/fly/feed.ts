/**
 * Fly's feed and last replies (sprint 7.1, P6), in memory only: what lasts is 5.19's *Activity* (ADR 0025). One feed
 * across every session, the last `FLY_FEED_MAX` lines, of turns ended (one a message started marked with its sender),
 * tasks made and done, messages, and the window's own actions as *Activity* words them, an answer marked with who gave
 * it. Each running session's last reply is kept whole until the session is gone.
 */
import { randomUUID } from 'node:crypto';

import type { TurnRecord } from '../../shared/activity';
import { CANOPY_SENDER, USER_RECEIVER, type MessageEntry } from '../../shared/api';
import { FLY_FEED_MAX, type FlyBy, type FlyLine } from '../../shared/fly';

/** What main knows of a session when a line is made. */
export interface FeedSession {
  readonly name?: string;
  readonly repoPath?: string;
  /** Canopy's own session (sprint 7.3): it belongs to no repo. */
  readonly canopy?: boolean;
}

export interface FlyFeedDeps {
  /** A new line, for the window. */
  readonly added: (line: FlyLine) => void;
  readonly session: (sessionId: string) => FeedSession | undefined;
  readonly now?: () => number;
  readonly newId?: () => string;
  readonly max?: number;
}

/** A turn's line: how it ended, what it used and cost; started by a message, its sender. */
export function turnText(record: TurnRecord): string {
  const ending: Record<TurnRecord['ending'], string> = {
    done: 'Turn ended',
    background: 'Turn ended, work still running',
    failed: 'Turn failed',
    stopped: 'Turn stopped',
    exited: 'Turn ended with the session',
  };
  const tools = record.tools.reduce((n, t) => n + t.count, 0);
  const parts = [ending[record.ending]];
  if (tools > 0) parts.push(`${String(tools)} ${tools === 1 ? 'tool' : 'tools'}`);
  if (record.spendUsd !== undefined && record.spendUsd > 0)
    parts.push(`$${record.spendUsd.toFixed(2)}`);
  const started =
    record.from === 'task'
      ? ' (woken by a background task)'
      : record.from === 'subagent'
        ? " (a subagent's report)"
        : '';
  return parts.join(' · ') + started;
}

export class FlyFeed {
  /** Newest first. */
  #lines: FlyLine[] = [];
  readonly #replies = new Map<string, string>();
  /** Turns already given a line: a record updated later (its spend) makes none again. */
  readonly #turns = new Set<string>();
  readonly #now: () => number;
  readonly #newId: () => string;
  readonly #max: number;

  constructor(private readonly deps: FlyFeedDeps) {
    this.#now = deps.now ?? Date.now;
    this.#newId = deps.newId ?? randomUUID;
    this.#max = deps.max ?? FLY_FEED_MAX;
  }

  #about(sessionId: string | undefined): Pick<FlyLine, 'sessionId' | 'sessionName' | 'repoPath'> {
    if (sessionId === undefined) return {};
    const s = this.deps.session(sessionId);
    return {
      sessionId,
      ...(s?.name === undefined ? {} : { sessionName: s.name }),
      ...(s?.repoPath === undefined || s.canopy === true ? {} : { repoPath: s.repoPath }),
    };
  }

  #add(line: FlyLine): void {
    this.#lines.unshift(line);
    if (this.#lines.length > this.#max) this.#lines.length = this.#max;
    this.deps.added(line);
  }

  /** A turn's record (5.19): a line once, when it ends; its whole reply kept as the session's last. */
  turn(sessionId: string, record: TurnRecord): void {
    if (record.reply !== undefined) this.#replies.set(sessionId, record.reply);
    if (this.#turns.has(record.id)) return;
    this.#turns.add(record.id);
    if (this.#turns.size > this.#max * 2) {
      const oldest = this.#turns.values().next().value;
      if (oldest !== undefined) this.#turns.delete(oldest);
    }
    this.#add({
      id: this.#newId(),
      at: record.endedAt,
      kind: 'turn',
      ...this.#about(sessionId),
      text: turnText(record),
      ...(record.from === 'message' && record.sender !== undefined
        ? { sender: record.sender }
        : {}),
    });
  }

  /** A task the agent made or finished. */
  task(sessionId: string, done: boolean, subject: string): void {
    this.#add({
      id: this.#newId(),
      at: this.#now(),
      kind: 'task',
      ...this.#about(sessionId),
      text: `${done ? 'Task done' : 'Task'}: ${subject}`,
    });
  }

  /**
   * A message between sessions, or Canopy's notice, as the log first has it: one line per message. A note to the user
   * (the train's events, 5.18) is its own text. Main leaves out the notices of an ask's answer, whose window line the
   * feed has.
   */
  message(entry: MessageEntry): void {
    const first = entry.text.split('\n', 1)[0] ?? '';
    const toUser = entry.to.sessionId === USER_RECEIVER;
    const text = toUser ? first : `→ ${entry.to.name}: ${first}`;
    // The sender as the log names it: a notice from the Canopy app has no session of its own.
    this.#add({
      id: this.#newId(),
      at: entry.at,
      kind: 'message',
      ...(entry.from.sessionId === CANOPY_SENDER ? {} : { sessionId: entry.from.sessionId }),
      sessionName: entry.from.name,
      ...(entry.from.repoPath === '' ? {} : { repoPath: entry.from.repoPath }),
      text,
    });
  }

  /** One of the window's own actions, as *Activity* words it (5.19; T5-104), an answer marked with who gave it. */
  window(
    text: string,
    about: { readonly sessionId?: string; readonly repoPath?: string },
    by?: FlyBy,
  ): void {
    const session = this.#about(about.sessionId);
    this.#add({
      id: this.#newId(),
      at: this.#now(),
      kind: 'window',
      ...session,
      ...(about.repoPath === undefined || session.repoPath !== undefined
        ? {}
        : { repoPath: about.repoPath }),
      text,
      ...(by === undefined ? {} : { by }),
    });
  }

  lines(): readonly FlyLine[] {
    return this.#lines;
  }

  replies(): Readonly<Record<string, string>> {
    return Object.fromEntries(this.#replies);
  }

  /** The session is gone: its whole reply with it. */
  forget(sessionId: string): void {
    this.#replies.delete(sessionId);
  }
}
