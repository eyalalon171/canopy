/**
 * An ask's first command (sprint 5.17, P4): a session started from `start_session` or `start_sessions` with a prompt
 * gets it typed and sent once its agent takes input and its setup script, if it runs one, has ended with 0. When the
 * script fails, the prompt is typed and not sent; when the session ends first, nothing is typed. What happened is
 * answered, so the asker can be told when the command wasn't sent (P4a).
 */

/** What became of a first command. */
export type FirstCommandOutcome =
  | { readonly kind: 'sent' }
  /** The setup script ended with `exitCode`, or couldn't start (undefined): the prompt was typed, not sent. */
  | { readonly kind: 'setup-failed'; readonly exitCode: number | undefined }
  /** The session ended before its prompt was sent. */
  | { readonly kind: 'ended' };

/** What sending needs from the sessions. */
export interface FirstCommandWorld {
  /** True once the session takes input, false when it ends first. */
  whenReady(sessionId: string): Promise<boolean>;
  /** Types `text`, and with `send` submits it: false when the session ended first. */
  typeInto(sessionId: string, text: string, send: boolean): Promise<boolean>;
}

/** How a setup script ended: its exit code, undefined when it couldn't start, or `ended` with its session. */
type SetupEnd = number | undefined | 'ended';

export class FirstCommands {
  readonly #setups = new Map<
    string,
    { readonly ended: Promise<SetupEnd>; readonly end: (how: SetupEnd) => void }
  >();

  constructor(private readonly world: FirstCommandWorld) {}

  /** The session's setup script will run: its first command waits for it. */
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

  /** The session ended: whatever waits on its setup gives up. */
  sessionEnded(sessionId: string): void {
    this.#settle(sessionId, 'ended');
  }

  /** Types and sends `prompt` when the session is ready and its setup passed; answers what happened. */
  async send(sessionId: string, prompt: string): Promise<FirstCommandOutcome> {
    const setup = this.#setups.get(sessionId)?.ended ?? Promise.resolve<SetupEnd>(0);
    const [ready, end] = await Promise.all([this.world.whenReady(sessionId), setup]);
    if (!ready || end === 'ended') return { kind: 'ended' };
    if (end !== 0) {
      const typed = await this.world.typeInto(sessionId, prompt, false);
      return typed ? { kind: 'setup-failed', exitCode: end } : { kind: 'ended' };
    }
    const sent = await this.world.typeInto(sessionId, prompt, true);
    return sent ? { kind: 'sent' } : { kind: 'ended' };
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
