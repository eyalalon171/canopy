/**
 * A session's label from its first prompt, shared by the window (which shows it) and main (which saves it with the
 * session, sprint 1.5), so the label is the same before and after a restart.
 */
const LABEL_MAX = 40;

/** One line, cut at a word near `LABEL_MAX` characters; undefined for a prompt that's only spaces. */
export function labelFromPrompt(text: string): string | undefined {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line === '') return undefined;
  if (line.length <= LABEL_MAX) return line;
  const cut = line.slice(0, LABEL_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > LABEL_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * A session with no label yet, as the sidebar names it (sprint 5.10): *Session N*, numbered per repo by the window,
 * which sends the number to main with the session's start.
 */
export function unlabelled(number: number): string {
  return `Session ${String(number)}`;
}

/** A session's number as the window may send it: a whole number from 1. */
export function isSessionNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value < 1e6;
}

/** What names a session: the name Canopy gave it with the agent, its label, and its number. */
export interface SessionNaming {
  readonly name?: string | undefined;
  readonly label?: string | undefined;
  readonly number?: number | undefined;
}

/**
 * The name a session is shown by in the sidebar, to other sessions, in the message log and in Canopy's notices
 * (sprint 5.10, P1): the name Canopy gave it, else *Session N*. Main and the window both name sessions by this.
 *
 * *Session N* stays once the first prompt gives the session a label (maintainer, 2026-12-11, T5-23): a lead named
 * *Session 4* when it took the repo's notices was its label in the notices after, so one session went by two names.
 * The label is the fallback only for a session with no number, which nothing Canopy saves now lacks.
 */
export function shownName(session: SessionNaming): string {
  if (session.name !== undefined) return session.name;
  if (session.number !== undefined) return unlabelled(session.number);
  return session.label ?? 'Session';
}
