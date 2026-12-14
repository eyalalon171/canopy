/**
 * The E1 scenarios (sprint 0.2, P2). Each round starts a fresh session and drives one of each transition, recording
 * when the harness acted and when the screen showed the result: the ground truth the hooks are scored against.
 */
import { randomUUID } from 'node:crypto';

import type { Expectation, Truth, TruthKind } from './analyze.ts';
import { now } from './clock.ts';
import { watchRegistry, type RegistryRecord } from './registry.ts';
import { delay, PtySession } from './session.ts';

/** What the screen shows in each state (Claude Code 2.1.336, read in sprint 0.2). */
export const SCREEN = {
  trust: /Yes, I trust this folder/,
  ready: /^❯[ \u00a0]/m, // the input box draws ❯ and a non-breaking space
  busy: /esc to interrupt/,
  permission: /Do you want to proceed\?/,
  // 2.1.336 drew "Enter to select · ↑/↓ to navigate"; 2.1.339 swapped them and added "· Esc to cancel" (T1-12);
  // 2.1.346 writes it in lower case, "↑/↓ to navigate · enter to select · esc to cancel" (sprint 7.1, P2).
  question: /[Ee]nter to select · ↑\/↓ to navigate|↑\/↓ to navigate · [Ee]nter to select/,
} as const;

export type ExitMethod = 'slash-exit' | 'ctrl-c' | 'kill';
export const EXIT_METHODS: readonly ExitMethod[] = ['slash-exit', 'ctrl-c', 'kill'];

export interface RoundOptions {
  readonly label: string;
  readonly round: number;
  readonly cwd: string;
  readonly settingsPath: string;
  readonly model: string;
  readonly env: Readonly<Record<string, string>>;
  readonly exitMethod: ExitMethod;
  readonly record: (truth: Truth) => void;
  readonly recordRegistry: (record: RegistryRecord) => void;
  readonly log: (message: string) => void;
}

const TURN_TIMEOUT = 90_000;
const DIALOG_TIMEOUT = 45_000;

/** Waits for a turn to end on screen: busy appears, then goes. Returns when it went. */
async function turnEnd(session: PtySession): Promise<number> {
  await session.waitForScreen((s) => SCREEN.busy.test(s), TURN_TIMEOUT).catch(() => undefined);
  return session.waitForScreen((s) => !SCREEN.busy.test(s) && SCREEN.ready.test(s), TURN_TIMEOUT);
}

/** Waits until the session is ready for input, accepting the folder-trust prompt if it appears. */
export async function waitReady(session: PtySession, log: (m: string) => void): Promise<void> {
  await session.waitForScreen((s) => SCREEN.trust.test(s) || SCREEN.ready.test(s), 30_000);
  if (SCREEN.trust.test(session.screen())) {
    // The prompt defaults to "No, exit": select "Yes, I trust this folder" and check before confirming.
    log('folder-trust prompt shown; accepting');
    await delay(500);
    session.press('\x1b[B');
    await session.waitForScreen((s) => /❯ Yes, I trust/.test(s), 5_000);
    session.press('\r');
    await session.waitForScreen((s) => SCREEN.ready.test(s) && !SCREEN.trust.test(s), 30_000);
  }
  await delay(1000);
}

/** One round: plain turn, permission, question, interrupt, exit. */
export async function runRound(options: RoundOptions): Promise<void> {
  const { label, round, record, log } = options;
  const sessionId = randomUUID();
  const session = new PtySession({
    label: `${label}#${String(round)}`,
    cwd: options.cwd,
    args: [
      '--settings',
      options.settingsPath,
      '--session-id',
      sessionId,
      '--model',
      options.model,
      '--permission-mode',
      'default',
    ],
    env: options.env,
  });

  const stopRegistry = watchRegistry(session.pid, sessionId, label, options.recordRegistry);

  /** Records truths whose window ends at the next action on this session. */
  let pending: Omit<Truth, 'windowEnd'>[] = [];
  const add = (
    kind: TruthKind,
    expect: Expectation,
    actionAt: number,
    truthAt: number,
    extra: { detail?: string; ptyExitAt?: number } = {},
  ): void => {
    pending.push({ label, sessionId, round, kind, expect, actionAt, truthAt, ...extra });
  };
  const flush = (windowEnd: number): void => {
    for (const t of pending) record({ ...t, windowEnd });
    pending = [];
  };

  try {
    await waitReady(session, log);

    // 1. Plain turn: working, then turn ended.
    let actionAt = now();
    await session.type('Reply with just the word ok.');
    flush(actionAt);
    add('working', 'working', actionAt, actionAt);
    add('turn_ended', 'turn_ended', actionAt, await turnEnd(session));
    await delay(1000);

    // 2. Permission prompt: needs you; answer Yes; it clears; the turn ends.
    actionAt = now();
    await session.type(`Use the Bash tool to run: touch e1-${String(round)}.txt`);
    flush(actionAt);
    add('working', 'working', actionAt, actionAt);
    add(
      'needs_you_permission',
      'needs_you',
      actionAt,
      await session.waitForScreen((s) => SCREEN.permission.test(s), DIALOG_TIMEOUT),
    );
    await delay(1000);
    let answerAt = now();
    session.press('\r'); // "1. Yes"
    flush(answerAt);
    add(
      'clear_permission',
      '!needs_you',
      answerAt,
      await session.waitForScreen((s) => !SCREEN.permission.test(s), 10_000),
    );
    add('turn_ended', 'turn_ended', answerAt, await turnEnd(session));
    await delay(1000);

    // 3. Question: needs you; answer the first option; it clears; the turn ends.
    actionAt = now();
    await session.type(
      'Use the AskUserQuestion tool to ask me: tea or coffee? Options: Tea, Coffee. Then reply with my answer in one word.',
    );
    flush(actionAt);
    add('working', 'working', actionAt, actionAt);
    add(
      'needs_you_question',
      'needs_you',
      actionAt,
      await session.waitForScreen((s) => SCREEN.question.test(s), DIALOG_TIMEOUT),
    );
    await delay(1000);
    answerAt = now();
    session.press('\r'); // "1. Tea"
    flush(answerAt);
    add(
      'clear_question',
      '!needs_you',
      answerAt,
      await session.waitForScreen((s) => !SCREEN.question.test(s), 10_000),
    );
    add('turn_ended', 'turn_ended', answerAt, await turnEnd(session));
    await delay(1000);

    // 4. Interrupt: Esc mid-turn. The light must leave "working".
    actionAt = now();
    await session.type('Count from 1 to 300, one number per line, with no other text.');
    flush(actionAt);
    add('working', 'working', actionAt, actionAt);
    await session.waitForScreen((s) => SCREEN.busy.test(s), TURN_TIMEOUT);
    await delay(1500);
    const escAt = now();
    session.press('\x1b');
    flush(escAt);
    // Ground truth is the working indicator going away: Esc before any output puts the prompt back in the input box
    // and shows no "Interrupted" line (seen in the first full run, 2026-12-04).
    add(
      'interrupt',
      '!working',
      escAt,
      await session.waitForScreen((s) => !SCREEN.busy.test(s), 10_000),
    );
    await delay(2500);

    // 5. Exit, by the round's method.
    const exitAt = now();
    flush(exitAt);
    if (options.exitMethod === 'slash-exit') {
      await session.type('/exit');
    } else if (options.exitMethod === 'ctrl-c') {
      session.press('\x03');
      await delay(300);
      session.press('\x03');
    } else {
      session.kill('SIGKILL');
    }
    const ptyExitAt = await session.waitForExit(15_000);
    add('exit', 'exited', exitAt, ptyExitAt, { detail: options.exitMethod, ptyExitAt });
    await delay(2000); // late SessionEnd events still count
    flush(now());
    log(`round ${String(round)} done (${options.exitMethod})`);
  } catch (error) {
    flush(now());
    session.kill('SIGKILL');
    throw error;
  } finally {
    stopRegistry();
  }
}
