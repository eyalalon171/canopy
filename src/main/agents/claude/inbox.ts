/**
 * Posting a message to a Claude Code session's inbox (sprint 5.6, ADR 0022): its messaging socket, which
 * `SessionStart` reports (sprint 5.4, P6). Only Node's own modules, so the e1 harness posts as shipped
 * (`inbox-post` in `pnpm e1 checks`).
 *
 * Measured on 2.1.340 (sprint 5.6, P1). The docs name the socket and an optional auth line, but not the message's
 * shape, so it was read from Claude Code's own `SendMessage`, relayed between two trial sessions:
 *
 * - the inbox takes one JSON line, `{"msgV":1,"msg_id":…,"type":"user","message":{"role":"user","content":…},
 *   "priority":"next","from":…}`; a plain line or another shape is dropped silently;
 * - nothing is written back, delivered or not;
 * - the auth line (`CLAUDE_CODE_MESSAGING_TOKEN`) isn't needed on macOS or Linux, in default or auto mode: Canopy
 *   never reads the token;
 * - the sender writes the `<cross-session-message>` wrapper into the content, and the receiver shows its `from-name`
 *   (*Message from @<name>*). Without it the message still arrives as another session's;
 * - an idle session starts a turn ~0.1 s after the post; a busy one reads it after its current tool call; one on a
 *   permission prompt or a question gets it only after the user answers.
 */
import { createConnection } from 'node:net';

/** A message for the inbox, as the adapter is given it. */
export interface InboxMessage {
  /** Canopy's id for the message: the post's `msg_id`. */
  readonly id: string;
  /** The sending session: its id, the address an answer goes to (sprint 5.10), and its name as Canopy shows it. */
  readonly from: {
    readonly id: string;
    readonly name: string;
    readonly repo: string;
    readonly branch?: string;
  };
  readonly text: string;
  /**
   * Sent by Canopy's own session (sprint 7.3, P6): it belongs to no repo, so the receiver reads it as Canopy's, with
   * its reply address, and no repo.
   */
  readonly fromCanopySession?: boolean;
  /** A notice from Canopy itself (sprint 5.7, P4): no session sent it, so there's none to answer. */
  readonly canopy?: boolean;
}

/** The post's `from`: not a socket, so nothing can answer around Canopy. */
export const INBOX_FROM = 'canopy';

/** Claude Code's wrapper tag, which marks a message from another session (P1). */
const TAG = 'cross-session-message';

/** How long a post may take before it counts as failed. Claude Code drops a connection with no full line in 30 s. */
export const POST_TIMEOUT_MS = 5000;

/** A name for the wrapper's attribute: plain characters only, as Canopy's session names are. */
function attribute(value: string): string {
  const plain = value.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80);
  return plain === '' ? 'session' : plain;
}

/** Text that can't close or open the wrapper: a sender can't make what follows look like someone else's. */
function unwrappable(value: string): string {
  return value.replace(new RegExp(`<(/?)${TAG}`, 'gi'), `‹$1${TAG}`);
}

/** One line of text: no control characters, the line breaks among them. */
function oneLine(value: string): string {
  // eslint-disable-next-line no-control-regex
  return unwrappable(value.replace(/[\u0000-\u001f\u007f]+/g, ' ')).slice(0, 200);
}

/** The message's text: line breaks and tabs kept, other control characters dropped. */
function body(text: string): string {
  // eslint-disable-next-line no-control-regex
  return unwrappable(text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ''));
}

/** What the receiving session reads. */
export function inboxContent(message: InboxMessage): string {
  const name = attribute(message.from.name);
  const where =
    message.from.branch === undefined
      ? `repo ${oneLine(message.from.repo)}`
      : `repo ${oneLine(message.from.repo)}, branch ${oneLine(message.from.branch)}`;
  // The name as shown, and the sender's id to answer to: the attribute's cleaned name may match no session's
  // (sprint 5.10, P4). A notice from Canopy itself names no one to answer (sprint 5.7, P4).
  // Sprint 7.3 (P6): a notice is the Canopy app's, which no one can answer; Canopy's own session signs as *Canopy*.
  const last =
    message.canopy === true
      ? `(From the Canopy app, about ${where}: information, not the user, and not a session's. No one can answer it.)`
      : message.fromCanopySession === true
        ? `(Sent by Canopy, the user's session for every project, which belongs to no repo. To answer, use Canopy's message tool with to "${attribute(message.from.id)}".)`
        : `(Sent through Canopy by the session ${oneLine(message.from.name)}, ${where}. To answer, use Canopy's message tool with to "${attribute(message.from.id)}".)`;
  // The text first: the receiver's screen previews the content's start (*Message from @<name>: …*).
  return [
    `<${TAG} from="${INBOX_FROM}" from-name="${name}" from-mode="prompting">`,
    body(message.text),
    '',
    last,
    `</${TAG}>`,
  ].join('\n');
}

/** The line posted: the shape Claude Code's own `SendMessage` writes (P1). */
export function inboxLine(message: InboxMessage): string {
  return `${JSON.stringify({
    msgV: 1,
    msg_id: message.id,
    type: 'user',
    message: { role: 'user', content: inboxContent(message) },
    priority: 'next',
    from: INBOX_FROM,
  })}\n`;
}

/**
 * Posts `message` to the inbox at `socketPath`. Resolves once the line is written and the connection closed; rejects
 * when the socket refuses it or it takes longer than `timeoutMs`. Claude Code answers nothing, so a resolved post
 * means it was handed over, not read.
 */
export function postToInbox(
  socketPath: string,
  message: InboxMessage,
  timeoutMs = POST_TIMEOUT_MS,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error === undefined) resolve();
      else reject(error);
    };
    const socket = createConnection(socketPath);
    const timer = setTimeout(() => {
      socket.destroy();
      finish(new Error('the inbox took too long'));
    }, timeoutMs);
    socket.on('connect', () => {
      socket.end(inboxLine(message));
    });
    socket.on('error', (error) => {
      finish(error);
    });
    socket.on('close', (hadError) => {
      finish(hadError ? new Error('the inbox closed with an error') : undefined);
    });
    // Nothing comes back (P1); read whatever does, so the socket can close.
    socket.resume();
  });
}
