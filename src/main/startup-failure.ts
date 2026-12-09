/**
 * What Canopy says when its startup fails (T1-13). `main()` used to run as `void main()`, so a rejection left the app
 * running with no window and nothing logged: sprint 5.2's was the hook socket's path past 103 bytes, from an app data
 * folder with a long path. Now main names the step it was on and the error, then quits.
 */

export interface StartupFailure {
  /** The error box's title, and the start of the line logged to stderr. */
  readonly title: string;
  /** The step that failed and why, for the error box and the log. */
  readonly detail: string;
}

export function startupFailure(step: string, error: unknown): StartupFailure {
  const reason = error instanceof Error ? error.message : String(error);
  return {
    title: "Canopy couldn't start",
    detail: `While ${step}: ${reason}\n\nCanopy will quit.`,
  };
}
