/**
 * How Canopy types a prompt into Claude's input (sprint 5.17, P1). No imports, so the e1 harness types as shipped
 * (`prompt-sent` in `pnpm e1 checks`).
 *
 * Measured on Claude Code 2.1.345 (sprint 5.17 Log): a read of more than about 800 characters is taken as a paste. An
 * 8 KiB prompt written at once reached Claude as eight `<pasted_content>` blocks of about 1 KiB each, the size the
 * terminal hands over, and a plain 16-character tail. Claude treats pasted text as material, not as the user's own
 * words. Written in 128-character pieces 10 ms apart it stayed plain text, and still would if up to six pieces arrived
 * in one read.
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
 * Types `text` a piece at a time and, with `send`, presses Enter after it. `write` is the terminal's; it returns false
 * once the session is gone, which stops the typing.
 */
export async function typePrompt(
  write: (data: string) => boolean,
  text: string,
  send: boolean,
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
): Promise<boolean> {
  const pieces = typingPieces(text);
  for (const [n, piece] of pieces.entries()) {
    if (n > 0) await wait(TYPE_GAP_MS);
    if (!write(piece)) return false;
  }
  if (!send) return true;
  await wait(TYPE_GAP_MS);
  return write('\r');
}
