/**
 * What waits on the user's answer, as one list (sprint 5.25, P1): a session's ask, a message held from another repo,
 * and the messages queued for a reopened session. Each waits on one session, and docks under that session's Claude
 * tab (P5); the card's pill, the tab's dot and the sidebar's pointer count them (P7, P8). Fly's cards will read the same
 * list (7.1), so nothing here knows about tabs or the sidebar.
 */
import type { MessageEntry } from '../../shared/api';
import type { Ask } from '../../shared/asks';
import { heldMessages, queuedFor, type MessageMap } from './messages-view';

export type Waiting =
  | { readonly kind: 'ask'; readonly ask: Ask }
  | { readonly kind: 'held'; readonly message: MessageEntry }
  | {
      readonly kind: 'queued';
      readonly sessionId: string;
      /** Oldest first. */
      readonly messages: readonly MessageEntry[];
    };

/** A session as this list needs it: its id once it has one, and whether it runs. */
export interface WaitingSession {
  readonly id: string | undefined;
  readonly running: boolean;
}

/** The session an item waits on: an ask's caller, a held message's receiver, a queued list's session. */
export function waitingSession(item: Waiting): string {
  switch (item.kind) {
    case 'ask':
      return item.ask.caller.sessionId;
    case 'held':
      return item.message.to.sessionId;
    case 'queued':
      return item.sessionId;
  }
}

/** An item's key, apart from every other's: what a component is keyed by, so its ticks start as the item sets them. */
export function waitingKey(item: Waiting): string {
  switch (item.kind) {
    case 'ask':
      return `ask:${item.ask.id}`;
    case 'held':
      return `held:${item.message.id}`;
    case 'queued':
      return `queued:${item.sessionId}`;
  }
}

/** When an item began to wait: an ask's time, a message's, a queued list's oldest. */
export function waitingAt(item: Waiting): number {
  switch (item.kind) {
    case 'ask':
      return item.ask.at;
    case 'held':
      return item.message.at;
    case 'queued':
      return item.messages[0]?.at ?? 0;
  }
}

/**
 * Everything waiting, oldest first:
 * - an ask while its caller runs (main drops it once its caller ends, ADR 0021; the window may hear that later);
 * - a held message for a session in the list, running or closed (*Deliver* on a closed one queues it, ADR 0022);
 * - the messages queued for a session while it runs, as the dialog they replace asked only then.
 */
export function waitingItems(
  asks: readonly Ask[],
  log: MessageMap,
  sessions: readonly WaitingSession[],
): Waiting[] {
  const running = new Set(sessions.filter((s) => s.running).map((s) => s.id));
  const known = new Set(sessions.map((s) => s.id));
  const items: Waiting[] = [
    ...asks
      .filter((a) => running.has(a.caller.sessionId))
      .map((ask) => ({ kind: 'ask' as const, ask })),
    ...heldMessages(log)
      .filter((m) => known.has(m.to.sessionId))
      .map((message) => ({ kind: 'held' as const, message })),
    ...[...running].flatMap((id) => {
      if (id === undefined) return [];
      const messages = queuedFor(log, id);
      return messages.length === 0 ? [] : [{ kind: 'queued' as const, sessionId: id, messages }];
    }),
  ];
  return items
    .map((item, n) => ({ item, n }))
    .sort((a, b) => waitingAt(a.item) - waitingAt(b.item) || a.n - b.n)
    .map(({ item }) => item);
}

/** One session's items, oldest first. */
export function waitingFor(items: readonly Waiting[], sessionId: string | undefined): Waiting[] {
  return sessionId === undefined ? [] : items.filter((item) => waitingSession(item) === sessionId);
}
