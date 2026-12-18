/**
 * How Canopy types a prompt into Claude's input (sprint 5.17, P1), unsent: a prompt the user sends themselves; and,
 * since sprint 7.2, the prompt the user sends from a Fly card, submitted and confirmed (`sendPrompt`). No imports. T5-55 removed its send and T5-41's Enter check, and e1's `prompt-sent` that measured them: since sprint 5.21
 * an ask's first command is Claude's launch prompt, and nothing typed is sent.
 *
 * Measured on Claude Code 2.1.345 (sprint 5.17 Log): a read of more than about 800 characters is taken as a paste. An
 * 8 KiB prompt written at once reached Claude as eight `<pasted_content>` blocks of about 1 KiB each, the size the
 * terminal hands over, and a plain 16-character tail. Claude treats pasted text as material, not as the user's own
 * words. Written in 128-character pieces 10 ms apart it stayed plain text, and still would if up to six pieces arrived
 * in one read. T5-143: e1's `prompt-typed` re-measures it with no send and no tokens, typing an 8 KiB prompt this way
 * into a real `claude` and reading its input box, as a failed or skipped setup types an ask's first command.
 */

/** Characters per piece (code points, so a piece never splits one). */
export const TYPE_PIECE_CHARS = 128;

/** The pause between pieces, and before Enter. */
export const TYPE_GAP_MS = 10;

/** `text` in the pieces it's typed in. */
export function typingPieces(text: string): string[] {
  const chars = Array.from(text);
  const pieces: string[] = [];
  for (let i = 0; i < chars.length; i += TYPE_PIECE_CHARS) {
    pieces.push(chars.slice(i, i + TYPE_PIECE_CHARS).join(''));
  }
  return pieces;
}

/**
 * Types `text` a piece at a time, unsent. `write` is the terminal's; it returns false once the session is gone, which
 * stops the typing. Nothing presses Enter for the user (T5-55): since sprint 5.21 an ask's first command is Claude's
 * launch prompt, and a prompt typed here is left for the user to send.
 */
export async function typePrompt(
  write: (data: string) => boolean,
  text: string,
  options: { readonly wait?: (ms: number) => Promise<void> } = {},
): Promise<boolean> {
  const wait =
    options.wait ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const pieces = typingPieces(text);
  for (const [n, piece] of pieces.entries()) {
    if (n > 0) await wait(TYPE_GAP_MS);
    if (!write(piece)) return false;
  }
  return true;
}

/** How long a prompt sent from Fly waits for its `UserPromptSubmit` before one more Enter (sprint 7.2, P1 (a)). */
export const SEND_CONFIRM_MS = 2000;

/**
 * Sprint 7.2 (P7): a prompt the user sent from a *turn ended* card in Fly, typed as `typePrompt` types it, then Enter,
 * confirmed by the session's next prompt of the user's (`submitted`). With none within `SEND_CONFIRM_MS`, Enter once
 * more; with none again, it stays typed and unsent, and the card says so. The maintainer's pick from P1 (a)'s counts on
 * 2.1.347 (sprint 7.2 Log): typed in pieces and Enter 10 ms after, 20 of 20 reached the session on the first Enter,
 * each exact and once, after at least 5 s idle. A paste is never used: a long one reaches Claude as
 * `<pasted_content>`, material rather than the user's request.
 */
export async function sendPrompt(
  write: (data: string) => boolean,
  text: string,
  submitted: (ms: number) => Promise<boolean>,
  options: { readonly wait?: (ms: number) => Promise<void> } = {},
): Promise<'sent' | 'typed' | 'gone'> {
  const wait =
    options.wait ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  if (!(await typePrompt(write, text, { wait }))) return 'gone';
  await wait(TYPE_GAP_MS);
  if (!write('\r')) return 'gone';
  if (await submitted(SEND_CONFIRM_MS)) return 'sent';
  if (!write('\r')) return 'gone';
  return (await submitted(SEND_CONFIRM_MS)) ? 'sent' : 'typed';
}
