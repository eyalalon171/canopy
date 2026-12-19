/**
 * T5-165: how Canopy's texts name a repo's *Issues* setting (sprint 5.8, ADR 0020). T5-155's texts called it *the
 * repo's Issues setting*, and a full-auto lead read that as its host's: it checked GitHub's own issues, found them on,
 * and told the user Canopy's warning looked wrong. Each text names it as Canopy's own, and where it is turned on.
 */

/** The setting, for a session's text: Canopy's, where it lives, and not the host's. */
export const ISSUES_SETTING =
  "Canopy's own Issues setting for this repo (in Canopy's window: Settings → the repo → Issues; not GitHub's or GitLab's issues)";

/** The setting, for the window's own texts, where the user needs only where it lives. */
export const ISSUES_SETTING_SHOWN = 'Canopy’s Issues setting for this repo (Settings → the repo)';

/**
 * T5-155: what a full-auto lead is told of its `merge` and the repo's *Issues*, which the merge needs: at its batch's
 * start and in `batch`.
 */
export function mergeIssuesLine(issues: boolean): string {
  return issues
    ? `A full-auto merge runs through the user's gh or glab, which needs ${ISSUES_SETTING} on: it is on.`
    : `${ISSUES_SETTING} is off, so a full-auto \`merge\` would stop at its first pull request: ask the user to turn it on there before the merge.`;
}

/**
 * T5-163: a full-auto lead's notice, sent just before its train's *passed* when the repo's *Issues* is off, since the
 * `merge` it is told to call would stop at once. Short, as a notice is at most `NOTICE_MAX` characters.
 */
export const ISSUES_OFF_NOTICE =
  "Canopy's own Issues setting for this repo is off (Settings → the repo, in Canopy; not GitHub's or GitLab's): `merge` would stop at its first pull request. Ask the user to turn it on first.";

/** The reason a full-auto merge stops at its first car when the repo's *Issues* is off (sprint 7.4, P7). */
export const MERGE_ISSUES_OFF = `${ISSUES_SETTING} is off, so Canopy runs no \`gh\` or \`glab\` for it`;
