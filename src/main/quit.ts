/** Quitting Canopy ends every session and shell; this is what it asks first. */

/**
 * What the quit question says (sprint 1.2; shells, sprint 2.1, P5): sessions mid-turn or waiting on the user, and
 * shells with a command running. Undefined when there's nothing to ask about.
 */
export function quitQuestion(
  busySessions: number,
  busyShells: number,
): { message: string; detail?: string } | undefined {
  if (busySessions === 0 && busyShells === 0) return undefined;
  const shellsText =
    busyShells === 1 ? 'a command in 1 shell' : `commands in ${String(busyShells)} shells`;
  if (busySessions === 0) {
    return {
      message:
        busyShells === 1
          ? 'A command is still running in a shell. Quit and end it?'
          : `Commands are still running in ${String(busyShells)} shells. Quit and end them?`,
    };
  }
  const sessionsText =
    busySessions === 1
      ? '1 session is still running'
      : `${String(busySessions)} sessions are still running`;
  const both = busyShells === 0 ? sessionsText : `${sessionsText}, and ${shellsText}`;
  return {
    message: `${both}. Quit and end ${busySessions + busyShells === 1 ? 'it' : 'them'}?`,
    // Sprint 1.5: sessions running at quit are offered for reopening at the next start; shells aren't.
    detail:
      busySessions === 1
        ? 'You can reopen the session the next time you open Canopy.'
        : 'You can reopen the sessions the next time you open Canopy.',
  };
}
