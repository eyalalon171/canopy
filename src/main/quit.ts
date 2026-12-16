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

/**
 * The quit question with unsaved files in the *Files* tab added (sprint 2.3, P6): asked even when nothing runs,
 * since quitting loses the edits.
 */
export function withUnsaved(
  question: { message: string; detail?: string } | undefined,
  unsaved: readonly string[],
): { message: string; detail?: string } | undefined {
  if (unsaved.length === 0) return question;
  const lost =
    unsaved.length === 1
      ? `Unsaved changes to “${unsaved[0] ?? ''}” are lost.`
      : `Unsaved changes to ${String(unsaved.length)} files are lost: ${unsaved.join(', ')}.`;
  if (question === undefined) {
    return {
      message:
        unsaved.length === 1
          ? `“${unsaved[0] ?? ''}” has unsaved changes. Quit and lose them?`
          : `${String(unsaved.length)} files have unsaved changes. Quit and lose them?`,
      ...(unsaved.length === 1 ? {} : { detail: unsaved.join(', ') }),
    };
  }
  return {
    message: question.message,
    detail: question.detail === undefined ? lost : `${lost} ${question.detail}`,
  };
}

/** T5-127: what a session's *Session ended* line in *Activity* says when nothing else marked its end. */
export const OWN_EXIT = 'its process ended';
/** T5-127: what it says for a session the quit ended, as T5-119 made a *Stop* "the user's Stop". */
export const QUIT_CAUSE = 'Canopy quit';

/**
 * Marks each running session's end as the quit's (T5-127), before the quit stops them: a session whose end is already
 * marked (a *Stop* or an ask under way) keeps its own cause.
 */
export function markQuit(causes: Map<string, string>, running: Iterable<string>): void {
  for (const id of running) if (!causes.has(id)) causes.set(id, QUIT_CAUSE);
}

/** The cause of a session's end, taken from `causes` once its process exits: its own exit when none was marked. */
export function takeCause(causes: Map<string, string>, sessionId: string): string {
  const cause = causes.get(sessionId) ?? OWN_EXIT;
  causes.delete(sessionId);
  return cause;
}
