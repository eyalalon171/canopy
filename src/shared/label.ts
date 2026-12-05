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
