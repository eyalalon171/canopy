/**
 * *Add to plan* on an issue (sprint 5.8, P7; issues brief, decision 3): the prompt typed, never sent, into a session
 * in the repo's folder, picked as 5.5's *Start* picks one: the plugin's `task add`, the repo's own `task add`, or the
 * issue's title and link for a repo with neither. The row it adds is then started as any row is.
 */
import type { Issue } from '../../shared/issues';

export interface AddPromptOptions {
  /** The repo's *Workflow plugin* is on: its prefixed step always reaches the skill (sprint 5.3). */
  readonly plugin: boolean;
  /** The folder has its own `task` command or skill (sprint 5.5). */
  readonly taskCommand: boolean;
  /** The issue as main read it, for the fallback's title and link. */
  readonly issue?: Issue;
}

/** Text a stranger wrote, made safe to type: no control character (a newline would send it), one line, capped. */
function oneLine(text: string, cap: number): string {
  const flat = text
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > cap ? `${flat.slice(0, cap - 1)}…` : flat;
}

export function addPrompt(number: number, options: AddPromptOptions): string {
  if (options.plugin) return `/canopy:task add #${String(number)}`;
  if (options.taskCommand) return `/task add #${String(number)}`;
  const issue = options.issue;
  if (issue === undefined) return `Add issue #${String(number)} to the plan`;
  return `Add issue #${String(number)} to the plan: ${oneLine(issue.title, 200)} (${oneLine(issue.url, 300)})`;
}
