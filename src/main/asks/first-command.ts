/**
 * An ask's first command (sprint 5.17, P4; sprint 5.21): a session started from `start_session` or `start_sessions`
 * with a prompt gets it as its agent's own launch prompt, never typed (5.21, P1): at once with no setup script, and with
 * one, the session is held and its agent launched once the script ended with 0 (P2). When the script fails, the agent
 * launches with no prompt and the prompt is typed into it, not sent (P3); when the session ends first, nothing is
 * launched or typed (P4). A setup the user skipped at its ask (T5-63) is no pass: the prompt is typed, as on a failure.
 * What happened is answered, so the asker can be told when the command wasn't sent (P4a).
 */

/** What became of a first command. */
export type FirstCommandOutcome =
  | { readonly kind: 'sent' }
  /** The setup script ended with `exitCode`, or couldn't start (undefined): the prompt was typed, not sent. */
  | { readonly kind: 'setup-failed'; readonly exitCode: number | undefined }
  /** The user skipped the setup script at its ask (T5-63): the prompt was typed, not sent. */
  | { readonly kind: 'setup-skipped' }
  /** The session ended before its prompt was sent. */
  | { readonly kind: 'ended' };

/** What sending needs from the sessions. */
export interface FirstCommandWorld {
  /** Launches the held session's agent, with `prompt` as its first prompt when given: false when it ended first. */
  launch(sessionId: string, prompt?: string): boolean;
  /** True once the session takes input, false when it ends first. */
  whenReady(sessionId: string): Promise<boolean>;
  /** Types `text`, and with `send` submits it: false when the session ended first. */
  typeInto(sessionId: string, text: string, send: boolean): Promise<boolean>;
}

/**
 * How a setup script ended: its exit code, undefined when it couldn't start, `skipped` by the user (T5-63), or `ended`
 * with its session.
 */
type SetupEnd = number | undefined | 'skipped' | 'ended';

export class FirstCommands {
  readonly #setups = new Map<
    string,
    { readonly ended: Promise<SetupEnd>; readonly end: (how: SetupEnd) => void }
  >();

  constructor(private readonly world: FirstCommandWorld) {}

  /** The session's setup script will run: its held session waits for it to launch with its first command. */
  setupRuns(sessionId: string): void {
    if (this.#setups.has(sessionId)) return;
    let end: (how: SetupEnd) => void = () => undefined;
    const ended = new Promise<SetupEnd>((resolve) => {
      end = resolve;
    });
    this.#setups.set(sessionId, { ended, end });
  }

  /** Whether the session's setup script is still to end. */
  waitsOnSetup(sessionId: string): boolean {
    return this.#setups.has(sessionId);
  }

  /** The session's setup script ended with `exitCode`, or couldn't start (undefined). */
  setupEnded(sessionId: string, exitCode: number | undefined): void {
    this.#settle(sessionId, exitCode);
  }

  /** The user skipped the session's setup script at its ask (T5-63). */
  setupSkipped(sessionId: string): void {
    this.#settle(sessionId, 'skipped');
  }

  /** The session ended: whatever waits on its setup gives up. */
  sessionEnded(sessionId: string): void {
    this.#settle(sessionId, 'ended');
  }

  /**
   * Launches the held session with `prompt` once its setup passed (5.21, P2), or with none and `prompt` typed into it
   * when the setup failed (P3); answers what happened.
   */
  async send(sessionId: string, prompt: string): Promise<FirstCommandOutcome> {
    const end = await (this.#setups.get(sessionId)?.ended ?? Promise.resolve<SetupEnd>(0));
    if (end === 'ended') return { kind: 'ended' };
    if (end === 0)
      return this.world.launch(sessionId, prompt) ? { kind: 'sent' } : { kind: 'ended' };
    if (!this.world.launch(sessionId) || !(await this.world.whenReady(sessionId)))
      return { kind: 'ended' };
    const typed = await this.world.typeInto(sessionId, prompt, false);
    if (!typed) return { kind: 'ended' };
    return end === 'skipped' ? { kind: 'setup-skipped' } : { kind: 'setup-failed', exitCode: end };
  }

  #settle(sessionId: string, how: SetupEnd): void {
    const setup = this.#setups.get(sessionId);
    if (setup === undefined) return;
    this.#setups.delete(sessionId);
    setup.end(how);
  }
}

/**
 * The notice for a first command that wasn't sent (P4a), or undefined when it was. `asker` names the session that
 * asked when the notice goes to the repo's lead instead.
 */
export function firstCommandNotice(
  outcome: FirstCommandOutcome,
  session: { readonly name: string; readonly folder: string },
  asker?: string,
): string | undefined {
  if (outcome.kind === 'sent') return undefined;
  const what =
    outcome.kind === 'ended'
      ? 'ended before its first command was sent'
      : outcome.kind === 'setup-skipped'
        ? `had its setup script skipped by the user in \`${session.folder}\`; its first command was typed, not sent`
        : `${
            outcome.exitCode === undefined
              ? 'couldn’t start its setup script'
              : `had its setup script fail with exit code ${String(outcome.exitCode)}`
          } in \`${session.folder}\`; its first command was typed, not sent`;
  const about = `${session.name} (\`${session.folder}\`)`;
  const head = outcome.kind === 'ended' ? `${about} ${what}.` : `${session.name} ${what}.`;
  return asker === undefined ? head : `For ${asker}'s ask: ${head}`;
}

/**
 * Who hears that a first command wasn't sent, and what (P4a): the repo's lead when one is set (5.12), naming the
 * session that asked, and otherwise the asker. Undefined when it was sent.
 */
export function firstCommandMessage(
  outcome: FirstCommandOutcome,
  session: { readonly name: string; readonly folder: string },
  route: {
    readonly askedBy: string;
    readonly lead: string | undefined;
    readonly nameOf: (sessionId: string) => string;
  },
): { readonly to: string; readonly text: string } | undefined {
  const to = route.lead ?? route.askedBy;
  const text = firstCommandNotice(
    outcome,
    session,
    to === route.askedBy ? undefined : route.nameOf(route.askedBy),
  );
  return text === undefined ? undefined : { to, text };
}
