/**
 * Claude Code's folder-trust prompt, read from the session's output (T1-18; ADR 0003, amended 2026-12-13). Until it is
 * answered nothing else says it shows: measured on 2.1.346 (T1-18's trial), a session in a folder Claude Code doesn't
 * trust draws the prompt about 0.2 s after its start, then sends no hook and writes no registry entry until the user
 * answers, so its light stayed *idle* while Claude waited on them.
 *
 * Only the prompt's own option is matched, with the terminal's controls and every space taken out: the real output
 * places each word with a cursor move (`Yes,\x1b[9GI\x1b[11Gtrust…`), and a narrow terminal wraps it. Should Claude
 * Code reword it, nothing matches and the light stays *idle*, as before T1-18, never a *needs you* that isn't there;
 * `pnpm e1 checks`' `trust-needs-you` fails then.
 *
 * This file has no imports: the e1 harness runs it directly with Node's type stripping, on the real output.
 */

/** The prompt's option to trust the folder, as `normalize` leaves it ("Yes, I trust this folder" on 2.1.346). */
const TRUST_OPTION = 'Yes,Itrustthisfolder';

/**
 * How much of the latest output `showsTrustPrompt` needs: the prompt's whole drawing was 1.1 KB on 2.1.346, split
 * over seven writes, one of them in the middle of a control sequence.
 */
export const TRUST_TAIL = 4096;

/** Terminal controls (CSI, OSC, character set and two-byte escapes), other control characters and whitespace, all taken out. */
const CONTROLS =
  // eslint-disable-next-line no-control-regex -- the point is to match the terminal's control sequences
  /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[()*+][0-9A-Za-z]|\x1b[@-Z\\-_0-9=>]|[\x00-\x20\x7f]/g;

/** The text the output draws, with no controls and no whitespace. */
export function normalize(output: string): string {
  return output.replace(CONTROLS, '');
}

/** Whether `output`, the latest part of what a session printed, draws the folder-trust prompt. */
export function showsTrustPrompt(output: string): boolean {
  return normalize(output).includes(TRUST_OPTION);
}
