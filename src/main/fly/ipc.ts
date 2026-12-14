/**
 * Fly and the window (sprint 7.1, P9; ADR 0007): the window reads the queue, the feed and the last replies, follows
 * their changes, and sends *Not yet*, *pick* and a turn-ended card's *Open* or *Mark seen* (T7-13) by a card's id,
 * checked here. It names no path and runs nothing.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import { FLY_CHANNELS, FLY_SEEN_CHANNELS } from '../../shared/api';
import { isFlyCardId, type FlySnapshot } from '../../shared/fly';
import { FlyFeed, type FeedSession } from './feed';
import { FlyQueue } from './queue';

export interface FlyIpcDeps {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  readonly send: (channel: string, ...args: unknown[]) => void;
  readonly session: (sessionId: string) => FeedSession | undefined;
  /** The session a Canopy item waits on, by its key, or undefined when none waits (`FlyQueueDeps.canopyItem`). */
  readonly canopyItem: (key: string) => string | undefined;
}

export interface Fly {
  readonly queue: FlyQueue;
  readonly feed: FlyFeed;
  /** Sends the queue again: a last reply changed, which no card did. */
  readonly changed: () => void;
}

/** How long the window's copy of the queue may lag a burst of changes: one send for them all. */
const QUEUE_SEND_MS = 50;

export function registerFly(deps: FlyIpcDeps): Fly {
  let timer: NodeJS.Timeout | undefined;
  const queueNow = (): Omit<FlySnapshot, 'feed'> => ({
    cards: queue.cards(),
    later: queue.later(),
    replies: feed.replies(),
    starts: feed.starts(), // 7.7, P12
  });
  const changed = () => {
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      deps.send(FLY_CHANNELS.queue, queueNow());
    }, QUEUE_SEND_MS);
  };
  const queue = new FlyQueue({ changed, canopyItem: deps.canopyItem });
  const feed = new FlyFeed({
    added: (line) => {
      deps.send(FLY_CHANNELS.line, line);
    },
    session: deps.session,
  });
  deps.handle(FLY_CHANNELS.read, (event): FlySnapshot | undefined =>
    deps.fromOurWindow(event) ? { ...queueNow(), feed: feed.lines() } : undefined,
  );
  deps.handle(FLY_CHANNELS.notYet, (event, id: unknown) =>
    deps.fromOurWindow(event) && isFlyCardId(id) ? queue.notYet(id) : false,
  );
  deps.handle(FLY_CHANNELS.pick, (event, id: unknown) =>
    deps.fromOurWindow(event) && isFlyCardId(id) ? queue.pick(id) : false,
  );
  // T7-13: a turn-ended card's *Open* and *Mark seen*, by the card's id; the queue refuses any other kind.
  deps.handle(FLY_SEEN_CHANNELS.seen, (event, id: unknown) =>
    deps.fromOurWindow(event) && isFlyCardId(id) ? queue.seen(id) : false,
  );
  return { queue, feed, changed };
}
