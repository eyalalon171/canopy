/**
 * What a `SessionStart` says of the conversation the session now holds (T2-29): `new`, with no turn yet, or
 * `resumed`, one with turns. The window's light reads it (*idle* or *seen*); main's state doesn't.
 *
 * Measured in the saved e1 runs of 2026-12-09 (`resume` and `switch` scenarios): a new session sends `source:
 * startup`, a `--resume` launch and an in-session `/resume <id>` send `resume` with the resumed id, `/clear` sends
 * `clear` with a new id, right after a `/resume` with no prompt between too, and `/compact` sends `compact` under the
 * same id. T2-29's trial on 2.1.341 added `/clear` in a `--resume`d session before any prompt: `clear` with a new id
 * (`pnpm e1 checks`' `resume-clear-before-prompt`). A resumed conversation has turns: `/resume` lists only
 * conversations with messages, and Canopy reopens one only once it had a prompt (ADR 0010).
 *
 * No imports, so `pnpm e1 checks` runs it as shipped.
 */

/** The conversation a session holds from a `SessionStart`: `new`, with no turn yet, or `resumed`, with turns. */
export type ConversationStart = 'new' | 'resumed';

/**
 * What a `SessionStart`'s `source` says: `startup` and `clear` start a new conversation, `resume` a resumed one.
 * `compact` keeps the conversation it had, and an unknown source says nothing: both undefined.
 */
export function conversationStart(source: unknown): ConversationStart | undefined {
  switch (source) {
    case 'startup':
    case 'clear':
      return 'new';
    case 'resume':
      return 'resumed';
    default:
      return undefined;
  }
}
