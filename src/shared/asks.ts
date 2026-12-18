/**
 * A session's ask (sprint 5.11, P1; plans brief, decision 12): an action a session asked Canopy for, which waits in the
 * window until the user confirms or declines it. Main keeps the list; the window shows it, as Fly will later (Fly
 * brief, decision 9), so its shape is the session, what will happen and the choices, not a one-off dialog.
 */
import type { Mode } from './modes'; // sprint 7.4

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
  /** What this row does, in one line: "A new worktree app-5.2 on sprint-5.2-x, from origin/main". */
  readonly title: string;
  /**
   * The rest of what it does, behind the row's closed *Details* (sprint 5.25, P3): no absolute path, a folder named by
   * its name and where it sits from the home folder (`~/…`).
   */
  readonly details: readonly string[];
  /** A start's first command, shown whole in a scroll box with its length (sprint 5.25, P4; T5-64). */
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
  /**
   * The rest of what will happen, each line as the user reads it, in view: the branch, its base, the folder's name, the
   * sessions (plans brief, decision 12). No absolute path (sprint 5.25, P3).
   */
  readonly details: readonly string[];
  /** The ask's own notes, behind its closed *Details* (sprint 5.25, P3): how it's done, what stays. */
  readonly notes: readonly string[];
  /** `start_session`'s first command, shown whole as a `start_sessions` row's is (sprint 5.25, P4; T5-64). */
  readonly prompt?: string;
  readonly choices: readonly AskChoice[];
  /** A batch's entries, each with its tick (sprint 5.17, P3); none for an ask of one. */
  readonly rows: readonly AskRow[];
  /** Sprint 5.24, P2: a long text shown in full under its label, folded as a first command is (an adopt's boundary). */
  readonly text?: { readonly label: string; readonly body: string };
  /**
   * Sprint 7.6, P3: a batch's mode, shown in a band above *Confirm* with what it lets the asker do and what it never
   * covers. Sprint 7.4 (P3; P2's look D): a menu of the three modes, sent as two of `choices`, `semi` for semi-auto and
   * both for full-auto (`modeOfChoices`), and a table of what each mode lets the lead do with no *Confirm*.
   */
  readonly band?: {
    readonly semi: string;
    readonly full: string;
    readonly rows: readonly { readonly text: string; readonly modes: readonly Mode[] }[];
    readonly still: string;
    /** T5-155: the plain line shown under the menu in full-auto while the repo's *Issues*, which its merge needs, is off. */
    readonly issuesOff?: string;
  };
  /** When it was asked, in ms since the epoch. */
  readonly at: number;
}
