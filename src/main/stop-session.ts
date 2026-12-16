/**
 * The sidebar's *Stop* (sprint 2.1) in the order *Activity* needs (T5-119): the reason the session ends is set once
 * the dialog's *End Session* is picked, before the stop, since its exit is logged the moment the process ends, which
 * may come before the stop's promise settles. A stop that fails takes the reason back, so a later end isn't read as
 * the user's.
 */
export interface StopSteps {
  /** Whether the session still runs. */
  readonly running: () => boolean;
  /** Asks the user; true for *End Session*. */
  readonly ask: () => Promise<boolean>;
  /** Sets the reason its exit will log. */
  readonly mark: () => void;
  /** Takes the reason back. */
  readonly unmark: () => void;
  /** Ends the session and its shells. */
  readonly stop: () => Promise<void>;
}

/** True when the user picked *End Session* and the stop went through. */
export async function stopAsked(steps: StopSteps): Promise<boolean> {
  if (!steps.running()) return false;
  if (!(await steps.ask())) return false;
  // It ended on its own while the dialog showed: its exit logged why.
  if (!steps.running()) return false;
  steps.mark();
  try {
    await steps.stop();
  } catch {
    steps.unmark();
    return false;
  }
  return true;
}
