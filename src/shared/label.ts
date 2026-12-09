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
 * The name a session is shown by to other sessions and in the message log (sprint 5.10, P1): the name Canopy gave it,
 * else its label, else *Session N*, as the sidebar calls it. Main and the window both name sessions by this.
 */
export function shownName(session: SessionNaming): string {
  if (session.name !== undefined) return session.name;
  if (session.label !== undefined) return session.label;
  return session.number === undefined ? 'Session' : unlabelled(session.number);
}
