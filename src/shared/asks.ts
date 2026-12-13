/**
 * A session's ask (sprint 5.11, P1; plans brief, decision 12): an action a session asked Canopy for, which waits in the
 * window until the user confirms or declines it. Main keeps the list; the window shows it, as Fly will later (Fly
 * brief, decision 9), so its shape is the session, what will happen and the choices, not a one-off dialog.
 */

export type AskKind =
  | 'start_session'
  | 'remove_worktree'
  | 'end_session'
  // Sprint 5.17, P2 and P7a: a batch in one ask, one row each.
  | 'start_sessions'
  | 'remove_worktrees'
  | 'end_sessions'
  // Sprint 5.24, P1: the lead's `train` `adopt`.
  | 'adopt';

/** A choice the user sets before confirming, e.g. *Also delete the branch*: off unless `on`. */
export interface AskChoice {
  readonly id: string;
  readonly label: string;
  readonly on: boolean;
}

/**
 * One entry of a batch's ask (sprint 5.17, P3): what it does, ticked unless the user unticks it. Its tick is its `id`
 * among the ids *Confirm* sends; its own choices' ids are the row's too.
 */
export interface AskRow {
  readonly id: string;
  /** What this row does, in one line: "A new worktree of app on sprint-5.2-x". */
  readonly title: string;
  readonly details: readonly string[];
  /** A start's first command, shown in full (folded when long). */
  readonly prompt?: string;
  /** This row's own choices, e.g. *Delete the branch*: off unless `on`. */
  readonly choices: readonly AskChoice[];
}

export interface Ask {
  readonly id: string;
  readonly kind: AskKind;
  /** The asking session, as it's shown by when the ask was made. */
  readonly caller: {
    readonly sessionId: string;
    readonly name: string;
    readonly repoPath: string;
  };
  /** What will happen, in one line: "Start a session in a new worktree". */
  readonly title: string;
  /** The rest of what will happen, each line as the user reads it: the repo, the place, the prompt's full text. */
  readonly details: readonly string[];
  readonly choices: readonly AskChoice[];
  /** A batch's entries, each with its tick (sprint 5.17, P3); none for an ask of one. */
  readonly rows: readonly AskRow[];
  /** Sprint 5.24, P2: a long text shown in full under its label, folded as a first command is (an adopt's boundary). */
  readonly text?: { readonly label: string; readonly body: string };
  /** When it was asked, in ms since the epoch. */
  readonly at: number;
}
