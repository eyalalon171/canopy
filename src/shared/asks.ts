/**
 * A session's ask (sprint 5.11, P1; plans brief, decision 12): an action a session asked Canopy for, which waits in the
 * window until the user confirms or declines it. Main keeps the list; the window shows it, as Fly will later (Fly
 * brief, decision 9), so its shape is the session, what will happen and the choices, not a one-off dialog.
 */

export type AskKind = 'start_session' | 'remove_worktree' | 'end_session';

/** A choice the user sets before confirming, e.g. *Also delete the branch*: off unless `on`. */
export interface AskChoice {
  readonly id: string;
  readonly label: string;
  readonly on: boolean;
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
  /** When it was asked, in ms since the epoch. */
  readonly at: number;
}
