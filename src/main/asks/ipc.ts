/**
 * The asks and the window (sprint 5.11, P1): the window reads the list and follows it, and answers each ask by its id
 * with *Confirm* (and the choices it left on) or *Decline*. It names an ask, never what the ask does: that stays in
 * main.
 */
import { randomUUID } from 'node:crypto';

import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import { ASK_CHANNELS } from '../../shared/api';
import type { Ask } from '../../shared/asks';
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
  });

  deps.handle(ASK_CHANNELS.list, (event): Ask[] => (deps.fromOurWindow(event) ? asks.list() : []));
  deps.handle(ASK_CHANNELS.confirm, async (event, id: unknown, on: unknown) => {
    if (!deps.fromOurWindow(event) || typeof id !== 'string' || !isStringList(on)) return false;
    return asks.confirm(id, on);
  });
  deps.handle(ASK_CHANNELS.decline, async (event, id: unknown) => {
    if (!deps.fromOurWindow(event) || typeof id !== 'string') return false;
    return asks.decline(id);
  });

  return asks;
}
