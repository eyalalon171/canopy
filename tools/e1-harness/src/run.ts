/**
 * E1 harness entry point: `pnpm e1 <command>`.
 *
 *   smoke   One short turn per transport: start, accept folder trust, one prompt, wait for the turn to end, /exit.
 *           Proves the plumbing (P1) before the scenarios (P2) spend tokens.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { now } from './clock.ts';
import { buildHookSettings, shellQuote, type Transport } from './hooks-config.ts';
import { Listener, type ReceivedEvent } from './listener.ts';
import { delay, PtySession } from './session.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL = 'haiku';

/** The environment for a test session: the harness's, minus anything that marks it as running inside Claude Code. */
function sessionEnv(socketPath: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (key === 'CLAUDECODE' || key.startsWith('CLAUDE_CODE_')) continue;
    env[key] = value;
  }
  env['CANOPY_HOOK_SOCKET'] = socketPath;
  return env;
}

/** A stable folder per slot, so Claude Code asks to trust each one only once across runs. */
function workspaceFor(slot: string): string {
  const dir = join(tmpdir(), 'canopy-e1', slot);
  mkdirSync(dir, { recursive: true });
  return dir;
}

const TRUST_PROMPT = /Yes, I trust this folder/;

/** The input box is drawn and no dialog covers it. */
const READY = (screen: string): boolean =>
  /^❯[ \u00a0]/m.test(screen) && !TRUST_PROMPT.test(screen);

/**
 * Waits until the session is ready for input, accepting the folder-trust prompt if it appears. Readiness is read
 * from the screen, not from SessionStart: whether SessionStart reaches us is one of the things being measured.
 */
async function startSession(session: PtySession): Promise<void> {
  await session.waitForScreen((s) => TRUST_PROMPT.test(s) || READY(s), 30_000);
  if (TRUST_PROMPT.test(session.screen())) {
    // The prompt defaults to "No, exit": move to "Yes, I trust this folder" and confirm it's selected first.
    console.log(`[${session.label}] folder-trust prompt shown; accepting`);
    await delay(500);
    session.press('\x1b[B');
    await session.waitForScreen((s) => /❯ Yes, I trust/.test(s), 5_000);
    session.press('\r');
    await session.waitForScreen(READY, 30_000);
  }
  await delay(1000); // let the input box settle
}

async function smoke(): Promise<void> {
  const runDir = join(HERE, '..', 'runs', new Date().toISOString().replaceAll(':', '-'));
  mkdirSync(runDir, { recursive: true });
  const socketPath = join(tmpdir(), `canopy-e1-${String(process.pid)}.sock`);
  rmSync(socketPath, { force: true });

  const listener = new Listener(join(runDir, 'events.jsonl'), socketPath);
  const url = await listener.start();
  const t0 = now();
  console.log(`run dir: ${runDir}\nhttp hook: ${url}\nsocket: ${socketPath}`);

  const transports: Transport[] = [
    { kind: 'http', url, timeoutSeconds: 2 },
    {
      kind: 'command',
      command: `${shellQuote(process.execPath)} ${shellQuote(join(HERE, 'emit.ts'))}`,
    },
  ];

  await Promise.all(
    transports.map(async (transport) => {
      const label = transport.kind;
      const settingsPath = join(runDir, `hooks-${label}.json`);
      writeFileSync(settingsPath, JSON.stringify(buildHookSettings(transport), null, 2));
      const sessionId = randomUUID();
      const session = new PtySession({
        label,
        cwd: workspaceFor(`smoke-${label}`),
        args: ['--settings', settingsPath, '--session-id', sessionId, '--model', MODEL],
        env: sessionEnv(socketPath),
      });
      const mine = (name: string) => (e: ReceivedEvent) =>
        e.payload.session_id === sessionId && e.payload.hook_event_name === name;

      try {
        await startSession(session);
        const typedAt = now();
        await session.type('Reply with just the word hi.');
        const submit = await listener.waitFor(mine('UserPromptSubmit'), 10_000, typedAt);
        const stop = await listener.waitFor(mine('Stop'), 90_000, typedAt);
        console.log(
          `[${label}] prompt→UserPromptSubmit ${(submit.at - typedAt).toFixed(0)} ms; turn took ${(stop.at - submit.at).toFixed(0)} ms`,
        );
        const exitTypedAt = now();
        await session.type('/exit');
        const exitedAt = await session.waitForExit(15_000);
        const end = await listener
          .waitFor(mine('SessionEnd'), 3_000, exitTypedAt)
          .catch(() => undefined);
        console.log(
          `[${label}] /exit→process exit ${(exitedAt - exitTypedAt).toFixed(0)} ms; SessionEnd ${end === undefined ? 'not received' : `${(end.at - exitTypedAt).toFixed(0)} ms`}`,
        );
      } catch (error) {
        console.error(
          `[${label}] FAILED: ${error instanceof Error ? error.message : String(error)}\n--- screen ---\n${session.screen()}\n--------------`,
        );
        process.exitCode = 1;
        session.kill();
      }
    }),
  );

  await listener.stop();
  rmSync(socketPath, { force: true });
  console.log('\ntimeline (ms since start):');
  for (const e of listener.events) {
    const detail =
      e.payload.tool_name ??
      e.payload.notification_type ??
      e.payload.reason ??
      e.payload.source ??
      '';
    console.log(
      `${(e.at - t0).toFixed(0).padStart(7)}  ${e.transport.padEnd(7)}  ${e.payload.hook_event_name} ${detail}`,
    );
  }
}

const command = process.argv[2] ?? 'smoke';
if (command === 'smoke') {
  await smoke();
} else {
  console.error(`unknown command: ${command} (try: smoke)`);
  process.exitCode = 2;
}
