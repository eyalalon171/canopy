/**
 * Messages between sessions (sprint 5.6, ADR 0022): what the session API's `message` tool does with one, and what
 * becomes of it after. Main tells it what happens to sessions (an inbox reported, a session ended) and the user's
 * answers from the window; it keeps the log and hands each message to the receiver's adapter when it may go.
 *
 * The trust rule (sessions brief, decision 6):
 * - between sessions of one repo, a message goes at once;
 * - from another repo, it's held until the user delivers or declines it in the window;
 * - for a session that isn't running, it's queued, and the user chooses on reopening it (decision 11);
 * - to and from Canopy's own session, it goes at once (sprint 7.3, P3): the user is talking to it, and it asks nothing
 *   without a *Confirm*;
 * - between two sessions that woke each other `LOOP_LIMIT` times with no turn from the user in either, it's held for
 *   *Deliver* by the loop guard (sprint 7.3, P5), whatever the rules above say; between a repo's lead and a worker of
 *   its own batch, either way, only after `BATCH_LOOP_LIMIT` (T5-131).
 *
 * A message never answers a prompt: Claude Code holds one that arrives while a permission prompt or a question waits,
 * and hands it over after the user answers (P1); `inbox-post` checks that after every upgrade. Canopy keeps no hold
 * of its own (maintainer, 2026-12-09).
 */
import {
  CANOPY_SENDER,
  USER_RECEIVER,
  type MessageEntry,
  type MessageLink,
  type MessageParty,
} from '../../shared/api';
import { shownName } from '../../shared/label';
import { messageSender } from '../../shared/message-sender';
import type { AgentMessage } from '../agents';
import type { DirectoryEntry } from '../api/directory';
import { BATCH_LOOP_LIMIT, LoopGuard, LOOP_LIMIT, loopNote } from './loop-guard';

/** The most a message may carry, in UTF-8 bytes. */
export const MESSAGE_MAX_BYTES = 8 * 1024;

/** A session as the rules need it: running, or saved and closed. */
export interface MessageSession {
  readonly id: string;
  /** The name Canopy gave it, if any. */
  readonly name?: string;
  readonly label?: string;
  /** Its *Session N* in the sidebar (sprint 5.10; saved too since T5-23). */
  readonly number?: number;
  readonly repoPath: string;
  readonly branch?: string;
  /** Canopy's own session (sprint 7.3): it belongs to no repo; its messages go at once, both ways. */
  readonly canopy?: true;
}

/**
 * The running sessions as the rules read them, from the session API's directory: every session it lists but one whose
 * light is *exited* (T4-59). Its agent reported its end (`SessionEnd`), and the window showed the card exited at once,
 * while its process, and so the directory's entry, lasts until the PTY's exit comes later. A message or notice in that
 * gap, such as the *No lead* the user picks on that card, is queued for its reopening, as it is once the exit came:
 * posted, it reached an inbox about to close, and stayed *pending* for a session that no longer ran.
 */
export function runningSessions(entries: readonly DirectoryEntry[]): MessageSession[] {
  return entries
    .filter((s) => s.state !== 'exited')
    .map((s) => ({
      id: s.id,
      repoPath: s.repoPath,
      ...(s.name === undefined ? {} : { name: s.name }),
      ...(s.label === undefined ? {} : { label: s.label }),
      ...(s.number === undefined ? {} : { number: s.number }), // 5.10
      ...(s.branch === undefined ? {} : { branch: s.branch }),
      ...(s.canopy === true ? { canopy: true as const } : {}), // 7.3, P3
    }));
}

/** What the rules read and do, from main. */
export interface MessageWorld {
  /** The running sessions. */
  running(): readonly MessageSession[];
  /** The saved sessions, running or not. */
  saved(): readonly MessageSession[];
  /** A repo's name, for the receiver to read. */
  repoName(repoPath: string): Promise<string>;
  /** A running session's inbox, once its agent reported it. */
  inboxOf(sessionId: string): string | undefined;
  /** Hands a message to the receiver's agent; rejects when its inbox didn't take it. */
  deliver(sessionId: string, inbox: string, message: AgentMessage): Promise<void>;
  now(): number;
  newId(): string;
  /** An entry was added or changed: the window follows the log. */
  changed(entry: MessageEntry): void;
  /** Saves the whole log. */
  save(entries: readonly MessageEntry[]): Promise<void>;
  /**
   * T5-131: a repo's lead and the sessions on its batch's branches, as the batch service last read them; undefined when
   * the repo has no lead. The loop guard holds a lead and its worker later than any other pair.
   */
  leadsBatch(repoPath: string): LeadsBatch | undefined;
}

/** T5-131: a repo's lead and the sessions of its batch, running or saved, the lead left out. */
export interface LeadsBatch {
  readonly lead: string;
  readonly workers: readonly string[];
}

/** What `message` answers the sending session. */
export type SendAnswer =
  | {
      readonly kind: 'ok';
      readonly value: {
        readonly id: string;
        readonly to: string;
        readonly status: MessageEntry['status'];
        readonly detail: string;
      };
    }
  | { readonly kind: 'error'; readonly message: string };

/** How a session is named in the log and to other sessions: as the sidebar names it (sprint 5.10, P1). */
export function displayName(session: MessageSession): string {
  return shownName(session);
}

/**
 * The sessions a shared name could mean, by id and branch, for the sender to pick one (T5-19): those in its own repo
 * when several there share it, else all.
 */
function ids(sessions: readonly MessageSession[], callerRepo: string): string {
  const own = sessions.filter((s) => s.repoPath === callerRepo);
  return (own.length > 1 ? own : sessions)
    .map((s) => (s.branch === undefined ? s.id : `${s.id} (on ${s.branch})`))
    .join(', ');
}

function party(session: MessageSession): MessageParty {
  return {
    sessionId: session.id,
    name: displayName(session),
    repoPath: session.repoPath,
    ...(session.branch === undefined ? {} : { branch: session.branch }),
  };
}

/** What the app's own notices are signed with (sprint 7.3, P6), apart from Canopy's session's *Canopy*. */
export const APP_NAME = 'the Canopy app';

/**
 * The app itself, as a notice's sender (sprint 5.7, P4): in the receiver's repo, with no session to answer. Signed *the
 * Canopy app* since sprint 7.3 (P6).
 */
function canopy(repoPath: string): MessageParty {
  return { sessionId: CANOPY_SENDER, name: APP_NAME, repoPath };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export class MessageCenter {
  /** Oldest first. */
  #entries: Mutable<MessageEntry>[];
  /** Messages being handed over now, so none goes twice. */
  readonly #posting = new Set<string>();
  /** Sprint 7.3 (P5): two sessions waking each other with no turn from the user. */
  readonly #guard = new LoopGuard();

  constructor(
    private readonly world: MessageWorld,
    entries: readonly MessageEntry[] = [],
  ) {
    this.#entries = entries.map((e) => ({ ...e }));
  }

  /** Every entry, newest first. */
  log(): MessageEntry[] {
    return [...this.#entries].reverse().map((e) => ({ ...e }));
  }

  /**
   * Who sent the message `receiverId` was delivered under `handle`, its wrapper's plain form (T7-27): the name this
   * log has for its sender, as the sidebar shows it, or undefined when it has none.
   */
  senderOf(receiverId: string, handle: string): string | undefined {
    return messageSender(this.#entries, receiverId, handle);
  }

  /** The `message` tool: `callerId` sends `text` to the session `to` names. */
  async send(callerId: string, to: unknown, text: unknown): Promise<SendAnswer> {
    const caller = this.world.running().find((s) => s.id === callerId);
    if (caller === undefined)
      return { kind: 'error', message: "Canopy doesn't know this session." };
    if (typeof to !== 'string' || to.trim() === '') {
      return {
        kind: 'error',
        message: 'Name the receiver: `to`, a session name or id from the sessions tool.',
      };
    }
    if (typeof text !== 'string' || text.trim() === '') {
      return { kind: 'error', message: 'The message is empty: `text`.' };
    }
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes > MESSAGE_MAX_BYTES) {
      return {
        kind: 'error',
        message: `The message is ${String(bytes)} bytes; Canopy takes at most ${String(MESSAGE_MAX_BYTES)}.`,
      };
    }
    const found = this.find(to.trim(), caller.repoPath);
    if (typeof found === 'string') return { kind: 'error', message: found };
    if (found.id === callerId) {
      return { kind: 'error', message: "That's this session: a message goes to another one." };
    }
    const receiverRunning = this.world.running().some((s) => s.id === found.id);
    // Sprint 7.3: to or from Canopy's own session, no repo's rule applies (P3); the loop guard does (P5).
    const otherRepo =
      found.repoPath !== caller.repoPath && caller.canopy !== true && found.canopy !== true;
    const looping = this.#guard.holds(caller.id, found.id, this.loopLimit(caller, found));
    const entry: Mutable<MessageEntry> = {
      id: this.world.newId(),
      at: this.world.now(),
      from: party(caller),
      to: party(found),
      text,
      status: otherRepo || looping ? 'held' : receiverRunning ? 'pending' : 'queued',
      ...(looping
        ? {
            note: loopNote(
              displayName(caller),
              displayName(found),
              this.#guard.wakes(caller.id, found.id),
            ),
          }
        : {}),
    };
    this.#entries.push(entry);
    this.changed(entry);
    if (entry.status === 'pending') await this.attempt(entry);
    return { kind: 'ok', value: this.answer(entry) };
  }

  /**
   * A notice from Canopy itself (sprint 5.7, P4: the batch's *clear*, *merged* and *ended*) to a session, running or
   * saved. It goes as a message from the same repo does: at once to a running session, queued for a closed one. Answers
   * false when Canopy has no such session.
   */
  async notify(sessionId: string, text: string): Promise<boolean> {
    const running = this.world.running().find((s) => s.id === sessionId);
    const session = running ?? this.world.saved().find((s) => s.id === sessionId);
    if (session === undefined) return false;
    const entry: Mutable<MessageEntry> = {
      id: this.world.newId(),
      at: this.world.now(),
      from: canopy(session.repoPath),
      to: party(session),
      text,
      status: running === undefined ? 'queued' : 'pending',
    };
    this.#entries.push(entry);
    this.changed(entry);
    if (entry.status === 'pending') await this.attempt(entry);
    return true;
  }

  /**
   * A line from Canopy to the user on a repo's log (sprint 5.12, P3), such as where its notices go now. Posted to no
   * session.
   */
  tellUser(repoPath: string, text: string): void {
    const at = this.world.now();
    const entry: Mutable<MessageEntry> = {
      id: this.world.newId(),
      at,
      from: canopy(repoPath),
      to: { sessionId: USER_RECEIVER, name: 'You', repoPath },
      text,
      status: 'delivered',
      settledAt: at,
    };
    this.#entries.push(entry);
    this.changed(entry);
  }

  /**
   * `show` (sprint 5.11, P5): a link a running session offers the user, as an entry from it to the user in its
   * *Messages* tab. Nothing is posted to any session. False when the session isn't running.
   */
  show(sessionId: string, text: string, link: MessageLink): boolean {
    const session = this.world.running().find((s) => s.id === sessionId);
    if (session === undefined) return false;
    const at = this.world.now();
    const entry: Mutable<MessageEntry> = {
      id: this.world.newId(),
      at,
      from: party(session),
      to: { sessionId: USER_RECEIVER, name: 'You', repoPath: session.repoPath },
      text,
      status: 'delivered',
      settledAt: at,
      link,
    };
    this.#entries.push(entry);
    this.changed(entry);
    return true;
  }

  /**
   * The session `to` names: a running one first, then a saved one. By id, by the name it's shown by (its name, else
   * *Session N*, the name a message from it is signed with) or by its label (T5-23). A name that sessions of several
   * repos share goes to the sender's repo when exactly one of its sessions has it (sprint 5.10, P3).
   */
  private find(to: string, callerRepo: string): MessageSession | string {
    const matches = (s: MessageSession) => s.id === to || displayName(s) === to || s.label === to;
    const one = (found: readonly MessageSession[]): MessageSession | undefined => {
      if (found.length === 1) return found[0];
      const own = found.filter((s) => s.repoPath === callerRepo);
      return own.length === 1 ? own[0] : undefined;
    };
    const running = this.world.running().filter(matches);
    const live = one(running);
    if (live !== undefined) return live;
    if (running.length > 1) {
      return `More than one session is named ${to}: give one of their ids, ${ids(running, callerRepo)}.`; // T5-19
    }
    const runningIds = new Set(this.world.running().map((s) => s.id));
    const saved = this.world.saved().filter((s) => !runningIds.has(s.id) && matches(s));
    const closed = one(saved);
    if (closed !== undefined) return closed;
    if (saved.length > 1) {
      return `More than one closed session is named ${to}: give one of their ids, ${ids(saved, callerRepo)}.`; // T5-19
    }
    return `Canopy has no session named ${to}. The sessions tool lists them, with their names and ids.`;
  }

  private answer(entry: MessageEntry): {
    id: string;
    to: string;
    status: MessageEntry['status'];
    detail: string;
  } {
    const to = entry.to.name;
    const detail = {
      delivered: `Delivered to ${to}.`,
      pending: `${to} can't take it yet (${entry.note ?? "its inbox isn't known yet"}): Canopy delivers it as soon as it can.`,
      held:
        entry.note === undefined
          ? `${to} is in another repo: the message waits for the user's OK in Canopy's window.`
          : `It is ${entry.note}: the message waits for the user's OK in Canopy's window.`, // 7.3, P5
      queued: `${to} isn't running: the message is queued, and the user chooses whether to deliver it when they reopen ${to}.`,
      declined: `The user declined it.`,
    }[entry.status];
    return { id: entry.id, to, status: entry.status, detail };
  }

  /** Hands a pending message to the receiver's inbox, once. */
  private async attempt(entry: Mutable<MessageEntry>): Promise<void> {
    if (entry.status !== 'pending' || this.#posting.has(entry.id)) return;
    const inbox = this.world.inboxOf(entry.to.sessionId);
    if (inbox === undefined) {
      this.note(entry, "its inbox isn't known yet");
      return;
    }
    this.#posting.add(entry.id);
    try {
      await this.world.deliver(entry.to.sessionId, inbox, {
        id: entry.id,
        from: {
          id: entry.from.sessionId,
          name: entry.from.name,
          repo: await this.world.repoName(entry.from.repoPath),
          ...(entry.from.branch === undefined ? {} : { branch: entry.from.branch }),
        },
        text: entry.text,
        ...(entry.from.sessionId === CANOPY_SENDER ? { canopy: true } : {}),
        ...(this.isCanopySession(entry.from.sessionId) ? { fromCanopySession: true } : {}), // 7.3, P6
      });
      // Nothing else moves an entry while it's being handed over (`#posting`).
      entry.status = 'delivered';
      entry.settledAt = this.world.now();
      delete entry.note;
      // Sprint 7.3 (P5): a session's message woke its receiver; the app's notices count for no pair.
      if (entry.from.sessionId !== CANOPY_SENDER)
        this.#guard.delivered(entry.from.sessionId, entry.to.sessionId);
      this.changed(entry);
    } catch (error) {
      // T4-59: the receiver ended while it was handed over (`ended` passes over an entry in `#posting`): it waits for
      // the reopening as every other entry `ended` queued, rather than staying pending for a session that's gone.
      if (!this.world.running().some((s) => s.id === entry.to.sessionId)) {
        entry.status = 'queued';
        delete entry.note;
        this.changed(entry);
        return;
      }
      this.note(
        entry,
        `its inbox didn't take it: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.#posting.delete(entry.id);
    }
  }

  private note(entry: Mutable<MessageEntry>, note: string): void {
    if (entry.note === note) return;
    entry.note = note;
    this.changed(entry);
  }

  /** A session's inbox is known: what's cleared for it goes now. */
  async inboxKnown(sessionId: string): Promise<void> {
    const waiting = this.#entries.filter(
      (e) => e.status === 'pending' && e.to.sessionId === sessionId,
    );
    for (const entry of waiting) await this.attempt(entry);
  }

  /**
   * A turn from the user in `sessionId` (sprint 7.3, P5): a prompt they sent, not one Claude Code submitted for a
   * message, a subagent or a background task. Every pair with it starts its loop guard's count again.
   */
  userTurn(sessionId: string): void {
    this.#guard.userTurn(sessionId);
  }

  /**
   * T5-131: the loop guard's count for two sessions: `BATCH_LOOP_LIMIT` for a repo's lead and a worker of its own batch,
   * either way, and `LOOP_LIMIT` for every other pair, two workers of one batch included.
   */
  private loopLimit(a: MessageSession, b: MessageSession): number {
    if (a.repoPath !== b.repoPath) return LOOP_LIMIT;
    const batch = this.world.leadsBatch(a.repoPath);
    if (batch === undefined) return LOOP_LIMIT;
    const worker = a.id === batch.lead ? b.id : b.id === batch.lead ? a.id : undefined;
    return worker !== undefined && batch.workers.includes(worker) ? BATCH_LOOP_LIMIT : LOOP_LIMIT;
  }

  /** Whether `sessionId` is Canopy's own session, running now (sprint 7.3). */
  private isCanopySession(sessionId: string): boolean {
    return this.world.running().some((s) => s.id === sessionId && s.canopy === true);
  }

  /** A session ended: what was cleared for it and hasn't gone waits for its reopening, and the user's choice. */
  ended(sessionId: string): void {
    for (const entry of this.#entries) {
      if (entry.status !== 'pending' || entry.to.sessionId !== sessionId) continue;
      if (this.#posting.has(entry.id)) continue;
      entry.status = 'queued';
      delete entry.note;
      this.changed(entry);
    }
  }

  /** The user's *Deliver* on a held message. */
  async deliverHeld(id: string): Promise<boolean> {
    const entry = this.#entries.find((e) => e.id === id);
    if (entry?.status !== 'held') return false;
    const running = this.world.running().some((s) => s.id === entry.to.sessionId);
    // Sprint 7.3 (P5): the user's *Deliver* starts the pair's count again.
    this.#guard.released(entry.from.sessionId, entry.to.sessionId);
    delete entry.note;
    entry.status = running ? 'pending' : 'queued';
    this.changed(entry);
    if (running) await this.attempt(entry);
    return true;
  }

  /** The user's *Decline* on a held message: nothing is posted. */
  declineHeld(id: string): boolean {
    const entry = this.#entries.find((e) => e.id === id);
    if (entry?.status !== 'held') return false;
    this.settle(entry, 'declined');
    return true;
  }

  /** The user's choice among the messages queued for a session they reopened. */
  async answerQueued(sessionId: string, deliver: readonly string[]): Promise<boolean> {
    const queued = this.#entries.filter(
      (e) => e.status === 'queued' && e.to.sessionId === sessionId,
    );
    if (queued.length === 0) return false;
    const chosen = new Set(deliver);
    for (const entry of queued) {
      if (chosen.has(entry.id)) {
        entry.status = 'pending';
        this.changed(entry);
      } else {
        this.settle(entry, 'declined');
      }
    }
    await this.inboxKnown(sessionId);
    return true;
  }

  private settle(entry: Mutable<MessageEntry>, status: 'delivered' | 'declined'): void {
    entry.status = status;
    entry.settledAt = this.world.now();
    delete entry.note;
    this.changed(entry);
  }

  private changed(entry: MessageEntry): void {
    this.world.changed({ ...entry });
    void this.world.save(this.#entries.map((e) => ({ ...e }))).catch(() => undefined);
  }
}
