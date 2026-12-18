/**
 * Messages in main (sprint 5.6, ADR 0022): the log loaded from `messages.json`, the rules (`MessageCenter`), and the
 * window's calls. The window reads the log and follows it, and answers what only the user may: a message held from
 * another repo, and the messages waiting for a session they reopened. It names a message by its id, never an inbox.
 */
import { randomUUID } from 'node:crypto';

import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import { clip, firstLine } from '../../shared/activity';
import { MESSAGE_CHANNELS, type MessageEntry, type MessageLog } from '../../shared/api';
import type { AgentMessage } from '../agents';
import { MessageCenter, type MessageSession, type MessageWorld } from './center';
import { MessageStore } from './store';

export interface MessageDeps {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  readonly send: (channel: string, ...args: unknown[]) => void;
  /** `messages.json`, in Canopy's data folder. */
  readonly file: string;
  readonly running: () => readonly MessageSession[];
  readonly saved: () => readonly MessageSession[];
  readonly repoName: (repoPath: string) => Promise<string>;
  readonly inboxOf: (sessionId: string) => string | undefined;
  readonly deliver: (sessionId: string, inbox: string, message: AgentMessage) => Promise<void>;
  /** T5-131: a repo's lead and its batch's sessions, for the loop guard. */
  readonly leadsBatch: MessageWorld['leadsBatch'];
  /**
   * T7-44: the user's *Deliver* or *Decline* on a held message, for *Activity*'s Window rows; T7-46: and their choice
   * among the messages queued for a session they reopened.
   */
  readonly answered?: (answer: HeldAnswer) => void;
}

/**
 * T7-44: the user's answer on a held message, for *Activity*: as an ask's, about its sender. T7-46: on the messages
 * queued for a reopened session, about that session.
 */
export interface HeldAnswer {
  readonly action: 'confirm' | 'decline';
  readonly sessionId: string;
  readonly repoPath: string;
  readonly text: string;
}

/** How much of a held message's first line *Activity*'s row keeps. */
const HELD_SNIPPET = 80;

/**
 * T7-44: *Activity*'s line for the user's *Deliver* or *Decline* on a held message: the pair, why it was held (the
 * loop guard's note, or another repo), and the message's first line.
 */
export function heldAnswerText(entry: MessageEntry, action: 'confirm' | 'decline'): string {
  const why = entry.note ?? 'held from another repo';
  const words = clip(firstLine(entry.text), HELD_SNIPPET);
  return `${action === 'confirm' ? 'Deliver' : 'Decline'}: ${entry.from.name}'s message to ${entry.to.name} (${why}): "${words}"`;
}

/**
 * T7-46: *Activity*'s line for the user's choice among the messages queued for a session they reopened: the session,
 * and how many were delivered and declined.
 */
export function queuedAnswerText(name: string, delivered: number, declined: number): string {
  const count = (n: number) => (n === 1 ? '1 message' : `${String(n)} messages`);
  const parts = [
    ...(delivered > 0 ? [`${count(delivered)} delivered`] : []),
    ...(declined > 0 ? [`${count(declined)} declined`] : []),
  ];
  return `Messages that waited for ${name}, on reopening it: ${parts.join(', ')}`;
}

export interface Messages {
  readonly center: MessageCenter;
  /** Saves what's still being written, when Canopy quits. */
  flush(): Promise<void>;
}

function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/** Loads the log, then answers the window. Call it before any session starts, and before the window opens. */
export async function registerMessages(deps: MessageDeps): Promise<Messages> {
  const store = new MessageStore(deps.file);
  const loaded = await store.load().catch((error: unknown) => {
    console.error('Canopy: could not load messages.json:', error);
    return [] as MessageEntry[];
  });
  const center = new MessageCenter(
    {
      running: deps.running,
      saved: deps.saved,
      repoName: deps.repoName,
      inboxOf: deps.inboxOf,
      deliver: deps.deliver,
      leadsBatch: deps.leadsBatch, // T5-131
      now: Date.now,
      newId: randomUUID,
      changed: (entry) => {
        deps.send(MESSAGE_CHANNELS.changed, entry);
      },
      save: (entries) =>
        store.save(entries).catch((error: unknown) => {
          console.error('Canopy: could not save messages.json:', error);
        }),
    },
    loaded,
  );

  deps.handle(MESSAGE_CHANNELS.log, (event): MessageLog => {
    if (!deps.fromOurWindow(event)) return { entries: [] };
    const warning = store.warning;
    return { entries: center.log(), ...(warning === undefined ? {} : { warning }) };
  });
  // T7-44: each answer that took is a Window row, written from the entry as it was held (its note goes with it).
  const held = (id: string) => center.log().find((e) => e.id === id && e.status === 'held');
  const answered = (entry: MessageEntry | undefined, action: 'confirm' | 'decline'): void => {
    if (entry === undefined) return;
    deps.answered?.({
      action,
      sessionId: entry.from.sessionId,
      repoPath: entry.from.repoPath,
      text: heldAnswerText(entry, action),
    });
  };
  deps.handle(MESSAGE_CHANNELS.deliver, async (event, id: unknown) => {
    if (!deps.fromOurWindow(event) || typeof id !== 'string') return false;
    const entry = held(id);
    // Logged at the click: a held entry's *Deliver* takes before its delivery is tried.
    const done = center.deliverHeld(id);
    answered(entry, 'confirm');
    return done;
  });
  deps.handle(MESSAGE_CHANNELS.decline, (event, id: unknown) => {
    if (!deps.fromOurWindow(event) || typeof id !== 'string') return false;
    const entry = held(id);
    const done = center.declineHeld(id);
    if (done) answered(entry, 'decline');
    return done;
  });
  deps.handle(
    MESSAGE_CHANNELS.answerQueued,
    async (event, sessionId: unknown, deliver: unknown) => {
      if (!deps.fromOurWindow(event) || typeof sessionId !== 'string' || !isStringList(deliver)) {
        return false;
      }
      // T7-46: a Window row about the reopened session, from the entries as they waited; logged at the click, as a
      // held message's *Deliver* is, before their delivery is tried.
      const queued = center
        .log()
        .filter((e) => e.status === 'queued' && e.to.sessionId === sessionId);
      const done = center.answerQueued(sessionId, deliver);
      const first = queued[0];
      if (first !== undefined) {
        const chosen = new Set(deliver);
        const delivered = queued.filter((e) => chosen.has(e.id)).length;
        deps.answered?.({
          action: delivered > 0 ? 'confirm' : 'decline',
          sessionId,
          repoPath: first.to.repoPath,
          text: queuedAnswerText(first.to.name, delivered, queued.length - delivered),
        });
      }
      return done;
    },
  );

  return { center, flush: () => store.flush() };
}
