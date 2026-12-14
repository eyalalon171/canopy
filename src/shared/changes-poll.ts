/**
 * How often the window reads a shown session's changes, history and file tree (T4-31): every 3 s, or what the
 * end-to-end test asks for. Main checks the test's `CANOPY_E2E_CHANGES_MS` and passes it to the window as one extra
 * argument, which the preload reads back here: a value, never a path, and the default for anything else.
 */

/** The window's own interval, as it has been since sprint 2.2. */
export const CHANGES_POLL_MS = 3000;

/** The argument main adds to the window's `process.argv` (`webPreferences.additionalArguments`). */
export const CHANGES_POLL_ARG = '--canopy-changes-poll-ms=';

/** A test interval: whole milliseconds, at least 100 and no more than the window's own. */
export function checkedPollMs(value: unknown): number | undefined {
  const ms = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(ms) && ms >= 100 && ms <= CHANGES_POLL_MS ? ms : undefined;
}

/** The interval an argument list names, or the window's own. */
export function changesPollFromArgv(argv: readonly string[]): number {
  const arg = argv.find((a) => a.startsWith(CHANGES_POLL_ARG));
  return (
    (arg === undefined ? undefined : checkedPollMs(arg.slice(CHANGES_POLL_ARG.length))) ??
    CHANGES_POLL_MS
  );
}
