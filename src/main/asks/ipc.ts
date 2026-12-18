/**
 * The asks and the window (sprint 5.11, P1): the window reads the list and follows it, and answers each ask by its id
 * with *Confirm* (and the choices it left on) or *Decline*. It names an ask, never what the ask does: that stays in
 * main.
 */
import { randomUUID } from 'node:crypto';

import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import { ASK_CHANNELS, MODE_CHANNELS } from '../../shared/api';
import type { Ask } from '../../shared/asks';
import { MODE_LABELS, type BatchMode, type DoneAsk } from '../../shared/modes';
import { AskList } from './list';

export interface AskDeps {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  readonly send: (channel: string, ...args: unknown[]) => void;
  /** A notice from Canopy to a session, through the message log. */
  readonly notify: (sessionId: string, text: string) => Promise<void>;
  /** Sprint 7.6 (P4): a line from Canopy to the user on a repo's log, posted to no session. */
  readonly log?: (repoPath: string, text: string) => void;
  /** Sprint 5.19 (P4): an ask confirmed, declined, or run with no *Confirm*, for *Activity*. */
  readonly answered?: (answer: AskAnswer) => void;
}

/** An ask's answer, for *Activity* (sprint 5.19, P4). */
export interface AskAnswer {
  readonly action: 'confirm' | 'decline' | 'ran';
  readonly sessionId: string;
  readonly repoPath: string;
  readonly text: string;
}

/** Sprint 5.19 (P4): *Activity*'s line for a confirmed or declined ask: its title, who asked, the rows left on. */
export function answerText(ask: Ask, action: 'confirm' | 'decline', on: readonly string[]): string {
  const rows =
    action === 'confirm' && ask.rows.length > 0
      ? ` (${String(ask.rows.filter((r) => on.includes(r.id)).length)} of ${String(ask.rows.length)} rows on)`
      : '';
  return `${action === 'confirm' ? 'Confirm' : 'Decline'}: ${ask.title}${rows}, asked by ${ask.caller.name}`;
}

/**
 * Sprint 7.6 (P4): the log's line for an ask that ran with no *Confirm*: marked with the mode of the batch that covered
 * it (T5-154: a full-auto batch's said semi-auto), with who asked.
 */
export function doneLine(done: DoneAsk, mode: BatchMode): string {
  return `${MODE_LABELS[mode]}, no Confirm: ${done.name} asked "${done.title}". ${done.outcome}`;
}

function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/** Makes the list and answers the window. Call it before any session starts. */
export function registerAsks(deps: AskDeps): AskList {
  const asks = new AskList({
    now: Date.now,
    newId: randomUUID,
    changed: (list: readonly Ask[]) => {
      deps.send(ASK_CHANNELS.changed, list);
    },
    notify: deps.notify,
    // Sprint 7.6 (P4): an ask that ran with no *Confirm* is logged, and the window's *done* lines follow.
    ran: (done: DoneAsk, all: readonly DoneAsk[], mode: BatchMode) => {
      deps.log?.(done.repoPath, doneLine(done, mode));
      deps.answered?.({
        action: 'ran',
        sessionId: done.sessionId,
        repoPath: done.repoPath,
        text: doneLine(done, mode),
      }); // 5.19
      deps.send(MODE_CHANNELS.doneChanged, all);
    },
  });

  const answered = (ask: Ask, action: 'confirm' | 'decline', on: readonly string[]): void => {
    deps.answered?.({
      action,
      sessionId: ask.caller.sessionId,
      repoPath: ask.caller.repoPath,
      text: answerText(ask, action, on),
    });
  };

  deps.handle(ASK_CHANNELS.list, (event): Ask[] => (deps.fromOurWindow(event) ? asks.list() : []));
  deps.handle(ASK_CHANNELS.confirm, async (event, id: unknown, on: unknown) => {
    if (!deps.fromOurWindow(event) || typeof id !== 'string' || !isStringList(on)) return false;
    // 5.19: logged before it runs, so the sessions it starts come after it in *Activity*.
    const ask = asks.list().find((a) => a.id === id);
    if (ask !== undefined) answered(ask, 'confirm', on);
    return asks.confirm(id, on);
  });
  deps.handle(ASK_CHANNELS.decline, async (event, id: unknown) => {
    if (!deps.fromOurWindow(event) || typeof id !== 'string') return false;
    const ask = asks.list().find((a) => a.id === id); // 5.19
    if (ask !== undefined) answered(ask, 'decline', []);
    return asks.decline(id);
  });

  // Sprint 7.6 (P4): the *done* lines of the last minute.
  deps.handle(MODE_CHANNELS.done, (event): DoneAsk[] =>
    deps.fromOurWindow(event) ? asks.done() : [],
  );

  return asks;
}
