/**
 * Fly and the window (sprint 7.1, P9; ADR 0007): the window reads the queue, the feed and the last replies, follows
 * their changes, and sends *Not yet*, *pick* and a turn-ended card's *Open* or *Mark seen* (T7-13) by a card's id,
 * checked here; and its word on each card action, for *Activity* (T7-20). It names no path and runs nothing.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import {
  CHANNELS,
  FLY_ANSWER_CHANNELS,
  FLY_CHANNELS,
  FLY_SEEN_CHANNELS,
  type SessionState,
} from '../../shared/api';
import {
  choiceAction,
  FLY_SEND_MAX_BYTES,
  isFlyCardAction,
  isFlyCardId,
  isFlyChoice,
  isFlyRequest,
  isFlyVia,
  isPlainText,
  type FlyAnswerResult,
  type FlySendResult,
  type FlySnapshot,
} from '../../shared/fly';
import type { SendOutcome } from '../agents';
import { FlyActions } from './actions';
import { FlyAnswers } from './answers';
import { FlyFeed, type FeedSession } from './feed';
import { FlyQueue } from './queue';
import { FlyShadow, type FlyShadowDeps } from './shadow'; // sprint 7.4

export interface FlyIpcDeps {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  readonly send: (channel: string, ...args: unknown[]) => void;
  readonly session: (sessionId: string) => FeedSession | undefined;
  /** T7-27: a message's sender as Canopy's message log names it, from the handle its wrapper carried. */
  readonly sender?: (receiverId: string, handle: string) => string | undefined;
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
  /** T7-20: a card action's row in *Activity*, about its session. */
  readonly logAction: (sessionId: string, text: string) => void;
  /** Sprint 7.4 (P5, P6): the shadow's own deps; none, and no dialog goes to a lead. */
  readonly shadow?: Omit<FlyShadowDeps, 'changed' | 'state' | 'cardRequest'>;
}

export interface Fly {
  readonly queue: FlyQueue;
  readonly feed: FlyFeed;
  /** Sprint 7.2: the answering hooks that wait, and the answers and prompts sent from cards. */
  readonly answers: FlyAnswers;
  /** Sends the queue again: a last reply changed, which no card did. */
  readonly changed: () => void;
  /** Sprint 7.4 (P5, P6): full-auto workers' dialogs sent to their lead, its proposals, and the count. */
  readonly shadow?: FlyShadow;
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
      ...(shadow === undefined ? {} : { shadow: shadow.views() }), // 7.4, P6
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
    ...(deps.sender === undefined ? {} : { sender: deps.sender }),
  });
  // 7.4 (P5, P6): the shadow, before the answers that tell it of each hook.
  const shadow =
    deps.shadow === undefined
      ? undefined
      : new FlyShadow({
          ...deps.shadow,
          changed,
          state: deps.state,
          cardRequest: (sessionId) =>
            queue.cards().find((c) => c.kind === 'needs-you' && c.sessionId === sessionId)?.request,
        });
  // 7.2: the answers, after the queue and the feed they read.
  const answers = new FlyAnswers({
    ...(shadow === undefined ? {} : { shadow }), // 7.4
    changed,
    state: deps.state,
    card: (id) => queue.card(id),
    sendInput: deps.sendInput,
    line: (sessionId, text) => {
      feed.window(text, { sessionId }, 'you');
    },
  });
  // T7-20: what each call on a card did, for the row the window's word on it writes.
  const actions = new FlyActions({
    about: (id) => {
      const card = queue.card(id);
      if (card !== undefined) return { sessionId: card.sessionId, kind: card.kind };
      const sessionId = deps.canopyItem(id);
      return sessionId === undefined
        ? undefined
        : { sessionId, kind: id.slice(0, id.indexOf(':')) };
    },
    log: deps.logAction,
  });
  deps.handle(FLY_CHANNELS.read, (event): FlySnapshot | undefined =>
    deps.fromOurWindow(event) ? { ...queueNow(), feed: feed.lines() } : undefined,
  );
  deps.handle(FLY_CHANNELS.notYet, (event, id: unknown) => {
    if (!deps.fromOurWindow(event) || !isFlyCardId(id)) return false;
    const about = actions.about(id);
    const put = queue.notYet(id);
    actions.did(
      id,
      about,
      ['not-yet'],
      put ? 'the card put in Later' : 'nothing put off: it was in Later',
    );
    return put;
  });
  deps.handle(FLY_CHANNELS.pick, (event, id: unknown) =>
    deps.fromOurWindow(event) && isFlyCardId(id) ? queue.pick(id) : false,
  );
  // T7-13: a turn-ended card's *Open* and *Mark seen*, by the card's id; the queue refuses any other kind.
  deps.handle(FLY_SEEN_CHANNELS.seen, (event, id: unknown) => {
    if (!deps.fromOurWindow(event) || !isFlyCardId(id)) return false;
    const about = actions.about(id);
    const dropped = queue.seen(id);
    actions.did(
      id,
      about,
      ['open', 'seen'],
      dropped ? 'the card dropped, its turn seen' : 'nothing dropped: it isn’t a turn’s card',
    );
    return dropped;
  });
  // 7.2 (P9): a card, the request it showed and a choice; a card and its prompt. Each checked here and in `answers`.
  deps.handle(
    FLY_ANSWER_CHANNELS.answer,
    (event, cardId: unknown, request: unknown, choice: unknown): FlyAnswerResult => {
      if (!deps.fromOurWindow(event)) return { ok: false, reason: 'Not from Canopy’s window.' };
      if (!isFlyCardId(cardId) || !isFlyRequest(request) || !isFlyChoice(choice)) {
        return { ok: false, reason: 'That isn’t an answer Fly takes.' };
      }
      const about = actions.about(cardId);
      const result = answers.answer(cardId, request, choice);
      actions.did(
        cardId,
        about,
        [choiceAction(choice)],
        result.ok ? 'the hook answered' : `refused: ${result.reason}`,
      );
      return result;
    },
  );
  deps.handle(
    FLY_ANSWER_CHANNELS.send,
    async (event, cardId: unknown, text: unknown): Promise<FlySendResult> => {
      if (!deps.fromOurWindow(event)) return { ok: false, reason: 'Not from Canopy’s window.' };
      if (!isFlyCardId(cardId) || typeof text !== 'string') {
        return { ok: false, reason: 'That isn’t a prompt Fly sends.' };
      }
      const about = actions.about(cardId);
      const result: FlySendResult = !isPlainText(text.replace(/\r\n?/g, '\n'), FLY_SEND_MAX_BYTES)
        ? { ok: false, reason: 'The prompt is over 8 KiB, or holds a control character.' }
        : await answers.send(cardId, text);
      actions.did(
        cardId,
        about,
        ['reply'],
        !result.ok
          ? `refused: ${result.reason}`
          : result.sent
            ? 'the prompt sent'
            : 'the prompt typed, not sent',
      );
      return result;
    },
  );
  // T7-20: the window's word on a card action, once its own call answered: a row in *Activity*.
  deps.handle(CHANNELS.flyLogAction, (event, cardId: unknown, action: unknown, via: unknown) =>
    deps.fromOurWindow(event) && isFlyCardId(cardId) && isFlyCardAction(action) && isFlyVia(via)
      ? actions.logged(cardId, action, via)
      : false,
  );
  return { queue, feed, answers, changed, ...(shadow === undefined ? {} : { shadow }) };
}
