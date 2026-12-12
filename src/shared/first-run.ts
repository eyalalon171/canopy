/**
 * First-run checks (sprint 4.3, P3): whether the agent is installed and signed in, and whether git and `gh` are there,
 * as main found them, each with what to do when it isn't. Shown in the empty pane while no repo is listed (P4).
 */

/** The checks, in the order the window lists them. */
export const FIRST_RUN_CHECK_IDS = ['agent', 'signIn', 'git', 'gh'] as const;

export type FirstRunCheckId = (typeof FIRST_RUN_CHECK_IDS)[number];

/** What to do when a check fails: words, and a command to copy or a page to open. */
export interface FirstRunFix {
  readonly text: string;
  /** A command the user runs in a terminal; *Copy* puts it on the clipboard. Canopy never runs it. */
  readonly command?: string;
  /** An `https` page that says more, opened in the browser on a click. */
  readonly url?: string;
}

export interface FirstRunCheck {
  readonly id: FirstRunCheckId;
  /** What it checks, e.g. *Claude Code installed*. */
  readonly label: string;
  /** Passed, failed, or not run (it needs another check to pass first, or its answer couldn't be read). */
  readonly state: 'ok' | 'failed' | 'unknown';
  /** What was found (a version, a folder) or why it failed. */
  readonly detail: string;
  /** Not needed for sessions: without it only some features don't work, which `detail` names. */
  readonly optional?: true;
  readonly fix?: FirstRunFix;
}

export interface FirstRunChecks {
  readonly checks: readonly FirstRunCheck[];
}

export function isFirstRunCheckId(value: unknown): value is FirstRunCheckId {
  return typeof value === 'string' && (FIRST_RUN_CHECK_IDS as readonly string[]).includes(value);
}
