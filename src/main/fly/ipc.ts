/**
 * Fly and the window (sprint 7.1, P9; ADR 0007): the window reads the queue, the feed and the last replies, follows
 * their changes, and sends *Not yet*, *pick* and a turn-ended card's *Open* or *Mark seen* (T7-13) by a card's id,
 * checked here. It names no path and runs nothing.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import {
  FLY_ANSWER_CHANNELS,
  FLY_CHANNELS,
  FLY_SEEN_CHANNELS,
  type SessionState,
} from '../../shared/api';
import {
  FLY_SEND_MAX_BYTES,
  isFlyCardId,
  isFlyChoice,
  isFlyRequest,
  isPlainText,
  type FlyAnswerResult,
  type FlySendResult,
  type FlySnapshot,
} from '../../shared/fly';
import type { SendOutcome } from '../agents';
import { FlyAnswers } from './answers';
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
  /** Sprint 7.2 (P8): a running session's state now. */
  readonly state: (sessionId: string) => SessionState | undefined;
  /** Sprint 7.2 (P7): types, submits and confirms the user's prompt (`Sessions.sendInput`). */
  readonly sendInput: (
    sessionId: string,
    text: string,
    submitted: (ms: number) => Promise<boolean>,
  ) => Promise<SendOutcome>;
}

export interface Fly {
  readonly queue: FlyQueue;
  readonly feed: FlyFeed;
  /** Sprint 7.2: the answering hooks that wait, and the answers and prompts sent from cards. */
  readonly answers: FlyAnswers;
  /** Sends the queue again: a last reply changed, which no card did. */
  readonly changed: () => void;
}

/** How long the window's copy of the queue may lag a burst of changes: one send for them all. */
const QUEUE_SEND_MS = 50;

export function registerFly(deps: FlyIpcDeps): Fly {
  let timer: NodeJS.Timeout | undefined;
  const queueNow = (): Omit<FlySnapshot, 'feed'> => {
    // 7.2 (P2, P12): what each card can be answered with while its hook waits, and the hooks waiting.
    const hooks = answers.hooks();
    return {
      cards: queue.cards().map((card) => {
        const offer =
          card.kind === 'needs-you' ? answers.offer(card.sessionId, card.request) : undefined;
        return offer === undefined ? card : { ...card, offer };
      }),
      later: queue.later(),
      replies: feed.replies(),
      starts: feed.starts(), // 7.7, P12
      ...(hooks === undefined ? {} : { hooks }),
    };
  };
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
  // 7.2: the answers, after the queue and the feed they read.
  const answers = new FlyAnswers({
    changed,
    state: deps.state,
    card: (id) => queue.card(id),
    sendInput: deps.sendInput,
    line: (sessionId, text) => {
      feed.window(text, { sessionId }, 'you');
    },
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
  // 7.2 (P9): a card, the request it showed and a choice; a card and its prompt. Each checked here and in `answers`.
  deps.handle(
    FLY_ANSWER_CHANNELS.answer,
    (event, cardId: unknown, request: unknown, choice: unknown): FlyAnswerResult => {
      if (!deps.fromOurWindow(event)) return { ok: false, reason: 'Not from Canopy’s window.' };
      if (!isFlyCardId(cardId) || !isFlyRequest(request) || !isFlyChoice(choice)) {
        return { ok: false, reason: 'That isn’t an answer Fly takes.' };
      }
      return answers.answer(cardId, request, choice);
    },
  );
  deps.handle(
    FLY_ANSWER_CHANNELS.send,
    async (event, cardId: unknown, text: unknown): Promise<FlySendResult> => {
      if (!deps.fromOurWindow(event)) return { ok: false, reason: 'Not from Canopy’s window.' };
      if (!isFlyCardId(cardId) || typeof text !== 'string') {
        return { ok: false, reason: 'That isn’t a prompt Fly sends.' };
      }
      if (!isPlainText(text.replace(/\r\n?/g, '\n'), FLY_SEND_MAX_BYTES)) {
        return { ok: false, reason: 'The prompt is over 8 KiB, or holds a control character.' };
      }
      return answers.send(cardId, text);
    },
  );
  return { queue, feed, answers, changed };
}
