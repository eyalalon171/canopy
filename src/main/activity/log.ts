/**
 * *Activity*'s rows (sprint 5.19; ADR 0025), built in main from what it already hears: each turn an adapter reports
 * (P2), each session-API call Canopy's server answers (P3), and each of the window's own actions (P4). Each row goes
 * to the store and to the window. On disk and to the window a turn's prompt and reply are clipped to
 * `ACTIVITY_CLIP`; each session's last turn keeps its whole reply here, in memory, until the session is forgotten.
 */
import { randomUUID } from 'node:crypto';
import { isAbsolute, relative } from 'node:path';

import {
  clip,
  type ActivityRow,
  type CallRow,
  type TurnRecord,
  type TurnRow,
  type WindowAction,
} from '../../shared/activity';

/** What main knows of a session when a row is made. */
export interface ActivitySession {
  /** Its name as the sidebar shows it. */
  readonly name?: string;
  readonly repoPath?: string;
  readonly folder?: string;
  /** Canopy's own session (sprint 7.3): it belongs to no repo. */
  readonly canopy?: boolean;
}

export interface ActivityDeps {
  readonly add: (row: ActivityRow) => void;
  readonly send: (row: ActivityRow) => void;
  readonly session: (sessionId: string) => ActivitySession | undefined;
  readonly now?: () => number;
  readonly newId?: () => string;
}

/** A session-API call as the server answered it. */
export interface CallEntry {
  /** The caller; undefined for a refused one, which no running session's secret named. */
  readonly sessionId?: string;
  readonly tool: string;
  readonly args: unknown;
  readonly result?: unknown;
  readonly outcome: CallRow['outcome'];
  readonly error?: string;
  readonly at: number;
  readonly ms: number;
}

/** A file a turn edited, relative to the session's folder; undefined when it's outside it. */
export function insideFolder(path: string, folder: string | undefined): string | undefined {
  if (folder === undefined) return undefined;
  const rel = relative(folder, path);
  return rel === '' || rel.startsWith('..') || isAbsolute(rel) ? undefined : rel;
}

export class ActivityLog {
  /** Each session's last turn, with its whole reply. */
  readonly #replies = new Map<string, { readonly turnId: string; readonly reply: string }>();
  readonly #now: () => number;
  readonly #newId: () => string;

  constructor(private readonly deps: ActivityDeps) {
    this.#now = deps.now ?? Date.now;
    this.#newId = deps.newId ?? randomUUID;
  }

  /** The session-level fields every row about `sessionId` carries. */
  #about(sessionId: string | undefined): Pick<TurnRow, 'sessionId' | 'sessionName' | 'repoPath'> {
    if (sessionId === undefined) return {};
    const session = this.deps.session(sessionId);
    return {
      sessionId,
      ...(session?.name === undefined ? {} : { sessionName: session.name }),
      ...(session?.repoPath === undefined || session.canopy === true
        ? {}
        : { repoPath: session.repoPath }),
    };
  }

  #emit(row: ActivityRow): void {
    this.deps.add(row);
    this.deps.send(row);
  }

  /** A turn's record (P2), again under its id when it changes. */
  turn(sessionId: string, record: TurnRecord): void {
    const folder = this.deps.session(sessionId)?.folder;
    const files: string[] = [];
    let outside = 0;
    for (const path of record.files) {
      const rel = insideFolder(path, folder);
      if (rel === undefined) outside += 1;
      else files.push(rel);
    }
    const reply = record.reply === undefined ? undefined : clip(record.reply);
    if (record.reply !== undefined) {
      this.#replies.set(sessionId, { turnId: record.id, reply: record.reply });
    }
    const row: TurnRow = {
      startedAt: record.startedAt,
      endedAt: record.endedAt,
      tools: record.tools,
      calls: record.calls,
      ...(record.spendUsd === undefined ? {} : { spendUsd: record.spendUsd }),
      ending: record.ending,
      // T5-110: who started it, so a message's or a task's turn reads apart from the user's.
      ...(record.from === undefined ? {} : { from: record.from }),
      ...(record.sender === undefined ? {} : { sender: record.sender }),
      kind: 'turn',
      id: record.id,
      at: record.startedAt,
      ...this.#about(sessionId),
      prompt: clip(record.prompt),
      ...(reply === undefined ? {} : { reply }),
      files,
      ...(outside > 0 ? { filesOutside: outside } : {}),
      ...(reply !== undefined && reply !== record.reply ? { replyClipped: true } : {}),
    };
    this.#emit(row);
  }

  /** A session-API call (P3). */
  call(entry: CallEntry): void {
    this.#emit({
      kind: 'call',
      id: this.#newId(),
      at: entry.at,
      ...this.#about(entry.sessionId),
      tool: entry.tool,
      args: entry.args,
      ...(entry.result === undefined ? {} : { result: entry.result }),
      outcome: entry.outcome,
      ...(entry.error === undefined ? {} : { error: entry.error }),
      ms: entry.ms,
    });
  }

  /** One of the window's own actions (P4), about a session or a repo. */
  window(
    action: WindowAction,
    text: string,
    about: { readonly sessionId?: string; readonly repoPath?: string } = {},
  ): void {
    const session = this.#about(about.sessionId);
    this.#emit({
      kind: 'window',
      id: this.#newId(),
      at: this.#now(),
      ...session,
      ...(about.repoPath === undefined || session.repoPath !== undefined
        ? {}
        : { repoPath: about.repoPath }),
      action,
      text,
    });
  }

  /** The whole reply of `turnId`, while it is its session's last turn. */
  reply(sessionId: string, turnId: string): string | undefined {
    const last = this.#replies.get(sessionId);
    return last?.turnId === turnId ? last.reply : undefined;
  }

  /** The session is gone: its whole reply with it. */
  forget(sessionId: string): void {
    this.#replies.delete(sessionId);
  }
}
