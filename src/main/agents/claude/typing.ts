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
 * How long a sent prompt waits for the session to report it submitted before Enter is pressed again (T5-41). A prompt
 * sent on its own reported in 75–400 ms in `prompt-sent`, three at once included.
 */
export const SUBMIT_WAIT_MS = 2000;

/**
 * What the session tells a sent prompt (T5-41), the shape of the adapter's `SendCheck`. In T5-40's check one of three
 * first commands sent together stayed typed in Claude's input with its Enter lost, and the cause wasn't reproduced:
 * so a sent prompt is checked, and Enter pressed once more when it wasn't taken.
 */
export interface SubmitCheck {
  /** Starts listening for the session's next submitted prompt: the answer waits up to `ms` for one. */
  listen(): (ms: number) => Promise<boolean>;
  /** Whether the session still waits at its input with no turn running, or undefined when it can't tell. */
  waitsForInput(): Promise<boolean | undefined>;
}

/**
 * Types `text` a piece at a time and, with `send`, presses Enter after it. `write` is the terminal's; it returns false
 * once the session is gone, which stops the typing. With `check`, a sent prompt the session doesn't report submitted
 * within `SUBMIT_WAIT_MS` gets Enter once more, only when the session still waits at its input: a spare Enter then
 * never answers a dialog or reaches a running turn.
 */
export async function typePrompt(
  write: (data: string) => boolean,
  text: string,
  send: boolean,
  options: {
    readonly check?: SubmitCheck;
    readonly wait?: (ms: number) => Promise<void>;
  } = {},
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
  if (!send) return true;
  await wait(TYPE_GAP_MS);
  const { check } = options;
  if (check === undefined) return write('\r');
  const submitted = check.listen();
  if (!write('\r')) return false;
  if (await submitted(SUBMIT_WAIT_MS)) return true;
  if ((await check.waitsForInput()) !== true) return true;
  return write('\r');
}
