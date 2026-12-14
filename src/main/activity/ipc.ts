/**
 * *Activity* and the window (sprint 5.19, P7; ADR 0007): the window reads the days kept and a day's rows, follows new
 * rows, and reads a turn's whole reply. It names a day and a turn, checked here, never a file or a path.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import type { ActivityRow } from '../../shared/activity';
import { ACTIVITY_CHANNELS } from '../../shared/api';
import { ActivityLog, type ActivitySession } from './log';
import { ActivityStore, oldestDay } from './store';

export interface ActivityIpcDeps {
  /** The `activity` folder in Canopy's data. */
  readonly dir: string;
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  readonly send: (channel: string, ...args: unknown[]) => void;
  readonly session: (sessionId: string) => ActivitySession | undefined;
}

export interface Activity {
  readonly log: ActivityLog;
  readonly store: ActivityStore;
}

/** A day the window may ask for: `YYYY-MM-DD`, within the days kept. */
export function isActivityDay(value: unknown, now: number = Date.now()): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= oldestDay(now);
}

/** Loads the store and answers the window. Call it before any session starts. */
export async function registerActivity(deps: ActivityIpcDeps): Promise<Activity> {
  const store = new ActivityStore(deps.dir);
  await store.load();
  if (store.warning !== undefined) console.error(`Canopy: ${store.warning}`);
  const log = new ActivityLog({
    add: (row) => {
      store.add(row);
    },
    send: (row: ActivityRow) => {
      deps.send(ACTIVITY_CHANNELS.row, row);
    },
    session: deps.session,
  });
  deps.handle(ACTIVITY_CHANNELS.days, (event) => (deps.fromOurWindow(event) ? store.days() : []));
  deps.handle(ACTIVITY_CHANNELS.rows, (event, day: unknown) =>
    deps.fromOurWindow(event) && isActivityDay(day) ? store.rows(day) : [],
  );
  deps.handle(ACTIVITY_CHANNELS.reply, (event, sessionId: unknown, turnId: unknown) =>
    deps.fromOurWindow(event) && typeof sessionId === 'string' && typeof turnId === 'string'
      ? log.reply(sessionId, turnId)
      : undefined,
  );
  return { log, store };
}
