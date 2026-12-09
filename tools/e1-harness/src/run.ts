/**
 * E1 harness entry point: `pnpm e1 <command>`.
 *
 *   smoke                         One short turn per transport: proves the plumbing (P1).
 *   run [--rounds N] [--sessions M]
 *                                 The scenarios (P2): M sessions in parallel, N rounds each; every round is a fresh
 *                                 session driving a plain turn, a permission prompt, a question, an interrupt and an
 *                                 exit. Writes events.jsonl, truths.jsonl and verdict.md to the run folder (P3).
 *   merge                         P4: do hooks passed with --settings add to a project's own hooks, or replace them?
 *                                 Uses a throwaway project with its own .claude/settings.json — never the user's.
 *   checks [--only <names>]       Sprint 2.7: re-checks every other Claude Code behaviour Canopy depends on (resume,
 *                                 /resume, /clear, /compact, the status line, ADR 0003's amendments); some scenarios,
 *                                 or checks' scenarios, with --only and commas between them (sprint 5.3). Writes
 *                                 checks.md (checks.ts, checks-run.ts).
 *   analyze <run dir>             Re-scores a finished run, E1 or checks.
 *   watch                         The light, live, for sessions you start yourself (manual verification).
 */
import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

import { evaluate, exitHookCoverage, renderVerdict, type Truth } from './analyze.ts';
import {
  CHECKS,
  LIVE_ONLY,
  recordings,
  renderChecks,
  SCENARIOS,
  scoreChecks,
  type MarkRecord,
  type Scenario,
} from './checks.ts';
import { appendJsonl, runScenarios } from './checks-run.ts';
import type { RegistryRecord } from './registry.ts';
import { now } from './clock.ts';
import { buildHookSettings, shellQuote, type Transport } from './hooks-config.ts';
import { Listener, type ReceivedEvent, type ReceivedStatus } from './listener.ts';
import { EXIT_METHODS, runRound, waitReady } from './scenarios.ts';
import { delay, PtySession } from './session.ts';
import { watch } from './watch.ts';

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

interface Run {
  readonly dir: string;
  readonly listener: Listener;
  readonly socketPath: string;
  readonly transports: readonly Transport[];
  readonly t0: number;
}

async function startRun(suffix = ''): Promise<Run> {
  const dir = join(HERE, '..', 'runs', `${new Date().toISOString().replaceAll(':', '-')}${suffix}`);
  mkdirSync(dir, { recursive: true });
  const socketPath = join(tmpdir(), `canopy-e1-${String(process.pid)}.sock`);
  rmSync(socketPath, { force: true });
  const listener = new Listener(
    join(dir, 'events.jsonl'),
    socketPath,
    join(dir, 'statusline.jsonl'),
  );
  const url = await listener.start();
  console.log(`run dir: ${dir}`);
  const transports: Transport[] = [
    { kind: 'http', url, timeoutSeconds: 2 },
    {
      kind: 'command',
      command: `${shellQuote(process.execPath)} ${shellQuote(join(HERE, 'emit.ts'))}`,
    },
  ];
  return { dir, listener, socketPath, transports, t0: now() };
}

async function endRun(run: Run): Promise<void> {
  await run.listener.stop();
  rmSync(run.socketPath, { force: true });
}

async function smoke(): Promise<void> {
  const run = await startRun();
  await Promise.all(
    run.transports.map(async (transport) => {
      const label = transport.kind;
      const settingsPath = join(run.dir, `hooks-${label}.json`);
      writeFileSync(settingsPath, JSON.stringify(buildHookSettings(transport), null, 2));
      const sessionId = randomUUID();
      const session = new PtySession({
        label,
        cwd: workspaceFor(`smoke-${label}`),
        args: ['--settings', settingsPath, '--session-id', sessionId, '--model', MODEL],
        env: sessionEnv(run.socketPath),
      });
      const mine = (name: string) => (e: ReceivedEvent) =>
        e.payload.session_id === sessionId && e.payload.hook_event_name === name;
      try {
        await waitReady(session, (m) => {
          console.log(`[${label}] ${m}`);
        });
        const typedAt = now();
        await session.type('Reply with just the word hi.');
        const submit = await run.listener.waitFor(mine('UserPromptSubmit'), 10_000, typedAt);
        const stop = await run.listener.waitFor(mine('Stop'), 90_000, typedAt);
        console.log(
          `[${label}] prompt→UserPromptSubmit ${(submit.at - typedAt).toFixed(0)} ms; turn took ${(stop.at - submit.at).toFixed(0)} ms`,
        );
        const exitTypedAt = now();
        await session.type('/exit');
        const exitedAt = await session.waitForExit(15_000);
        const end = await run.listener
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
  await endRun(run);
  console.log('\ntimeline (ms since start):');
  for (const e of run.listener.events) {
    const p = e.payload;
    const detail = p.tool_name ?? p.notification_type ?? p.reason ?? p.source ?? '';
    console.log(
      `${(e.at - run.t0).toFixed(0).padStart(7)}  ${e.transport.padEnd(7)}  ${p.hook_event_name} ${detail}`,
    );
  }
}

/**
 * P4: a throwaway project whose own `.claude/settings.json` has hooks that append to a marker file, run with
 * Canopy's hooks passed by `--settings`. Both sets must fire.
 */
async function merge(): Promise<void> {
  const run = await startRun();
  const commandTransport = run.transports.find((t) => t.kind === 'command');
  if (commandTransport === undefined) throw new Error('no command transport');
  const settingsPath = join(run.dir, 'hooks.json');
  writeFileSync(settingsPath, JSON.stringify(buildHookSettings(commandTransport), null, 2));

  const project = workspaceFor('merge');
  const marker = join(project, 'project-hook-fired.log');
  rmSync(marker, { force: true });
  const projectHook = (name: string) => ({
    hooks: [{ type: 'command', command: `echo ${name} >> ${shellQuote(marker)}` }],
  });
  mkdirSync(join(project, '.claude'), { recursive: true });
  writeFileSync(
    join(project, '.claude', 'settings.json'),
    JSON.stringify(
      {
        hooks: { UserPromptSubmit: [projectHook('UserPromptSubmit')], Stop: [projectHook('Stop')] },
      },
      null,
      2,
    ),
  );

  const sessionId = randomUUID();
  const session = new PtySession({
    label: 'merge',
    cwd: project,
    args: ['--settings', settingsPath, '--session-id', sessionId, '--model', MODEL],
    env: sessionEnv(run.socketPath),
  });
  const mine = (name: string) => (e: ReceivedEvent) =>
    e.payload.session_id === sessionId && e.payload.hook_event_name === name;
  try {
    await waitReady(session, (m) => {
      console.log(`[merge] ${m}`);
    });
    const typedAt = now();
    await session.type('Reply with just the word ok.');
    const canopySubmit = await run.listener.waitFor(mine('UserPromptSubmit'), 10_000, typedAt);
    const canopyStop = await run.listener.waitFor(mine('Stop'), 90_000, typedAt);
    await delay(1000);
    const projectFired = existsSync(marker)
      ? readFileSync(marker, 'utf8')
          .split('\n')
          .filter((l) => l !== '')
      : [];
    const lines = [
      "# P4 — `--settings` hooks and a project's own hooks",
      '',
      `- Canopy's hooks (--settings): UserPromptSubmit ${canopySubmit.payload.hook_event_name === 'UserPromptSubmit' ? 'fired' : 'missing'}, Stop ${canopyStop.payload.hook_event_name === 'Stop' ? 'fired' : 'missing'}`,
      `- The project's own hooks (.claude/settings.json): ${projectFired.length > 0 ? projectFired.join(', ') : 'none fired'}`,
      `- Verdict: ${projectFired.includes('UserPromptSubmit') && projectFired.includes('Stop') ? 'PASS — both sets fire; --settings adds hooks' : 'FAIL — the project hooks did not both fire'}`,
      '',
    ];
    writeFileSync(join(run.dir, 'merge.md'), lines.join('\n'));
    console.log(lines.join('\n'));
    await session.type('/exit');
    await session.waitForExit(15_000);
  } catch (error) {
    console.error(
      `[merge] FAILED: ${error instanceof Error ? error.message : String(error)}\n${session.screen()}`,
    );
    process.exitCode = 1;
    session.kill();
  }
  await endRun(run);
}

function readJsonl<T>(path: string): T[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as T);
}

function readJsonlIfAny<T>(path: string): T[] {
  return existsSync(path) ? readJsonl<T>(path) : [];
}

/** Scores a checks run from its files and writes `checks.md`. Returns whether every check passed (WARN counts). */
function reportChecks(dir: string): boolean {
  const recs = recordings(
    readJsonl<MarkRecord>(join(dir, 'marks.jsonl')),
    readJsonlIfAny<ReceivedEvent>(join(dir, 'events.jsonl')),
    readJsonlIfAny<RegistryRecord>(join(dir, 'registry.jsonl')),
    readJsonlIfAny<ReceivedStatus>(join(dir, 'statusline.jsonl')),
  );
  const results = scoreChecks(recs);
  const failed = results.filter((r) => r.verdict === 'FAIL').length;
  const text = renderChecks(
    results,
    `# Checks — ${String(results.length - failed)}/${String(results.length)} passed`,
  );
  writeFileSync(join(dir, 'checks.md'), text);
  console.log(`\n${text}`);
  return failed === 0;
}

/**
 * The scenarios `--only` names: each a scenario, or the scenario a check belongs to, separated by commas (sprint
 * 5.3: `--only plugin-loads,plugin-survives`).
 */
function scenariosFor(only: string | undefined, live = false): Scenario[] | undefined {
  if (only === undefined) return SCENARIOS.filter((s) => live || !LIVE_ONLY.has(s));
  const found = only
    .split(',')
    .map(
      (name) => SCENARIOS.find((s) => s === name) ?? CHECKS.find((c) => c.name === name)?.scenario,
    );
  if (found.some((s) => s === undefined)) return undefined;
  return [...new Set(found as Scenario[])];
}

async function checks(only: string | undefined, live: boolean): Promise<void> {
  const scenarios = scenariosFor(only, live);
  if (scenarios === undefined) {
    console.error(
      `unknown --only ${String(only)}: a scenario (${SCENARIOS.join(', ')}) or a check (${CHECKS.map((c) => c.name).join(', ')})`,
    );
    process.exitCode = 2;
    return;
  }
  const run = await startRun('-checks');
  const marksPath = join(run.dir, 'marks.jsonl');
  const registryPath = join(run.dir, 'registry.jsonl');
  writeFileSync(marksPath, '');
  writeFileSync(registryPath, '');
  const failures = await runScenarios(scenarios, {
    runDir: run.dir,
    listener: run.listener,
    env: sessionEnv(run.socketPath),
    emitPath: join(HERE, 'emit.ts'),
    model: MODEL,
    workspaceFor,
    recordMark: (mark) => {
      appendJsonl(marksPath, mark);
    },
    recordRegistry: (record) => {
      appendJsonl(registryPath, record);
    },
  });
  await endRun(run);
  if (failures.length > 0) writeFileSync(join(run.dir, 'failures.txt'), failures.join('\n\n'));
  if (!reportChecks(run.dir)) process.exitCode = 1;
}

function report(dir: string): void {
  const events = readJsonl<ReceivedEvent>(join(dir, 'events.jsonl'));
  const truths = readJsonl<Truth>(join(dir, 'truths.jsonl'));
  const registryPath = join(dir, 'registry.jsonl');
  const registry = existsSync(registryPath) ? readJsonl<RegistryRecord>(registryPath) : [];
  const statuses = [...new Set(registry.map((r) => r.status))].sort();
  const results = evaluate(
    events,
    truths,
    registry.length > 0 ? ['command', 'http', 'registry', 'command+registry'] : ['command', 'http'],
    registry,
  );
  const coverage = (['command', 'http'] as const).map(
    (transport) =>
      `- ${transport}: ${Object.entries(exitHookCoverage(events, truths, transport))
        .map(([method, c]) => `${method} ${String(c.hooked)}/${String(c.n)}`)
        .join(', ')}`,
  );
  const sessions = new Set(truths.map((t) => t.sessionId)).size;
  const verdict = [
    `# E1 verdict — ${String(truths.length)} transitions, ${String(sessions)} sessions`,
    '',
    renderVerdict(results),
    '',
    'Exits signalled by a hook (SessionEnd), by exit method — C4 counts the PTY exit, which Canopy sees directly:',
    ...coverage,
    '',
    `Registry \`status\` values seen: ${statuses.length > 0 ? statuses.join(', ') : 'none'} (C4 exits count the PTY exit for the registry too).`,
    '',
  ].join('\n');
  writeFileSync(join(dir, 'verdict.md'), verdict);
  console.log(`\n${verdict}`);
}

async function scenarios(rounds: number, sessions: number): Promise<void> {
  const run = await startRun();
  const settingsPath = join(run.dir, 'hooks.json');
  writeFileSync(settingsPath, JSON.stringify(buildHookSettings(run.transports), null, 2));
  const truthsPath = join(run.dir, 'truths.jsonl');
  writeFileSync(truthsPath, '');
  const registryPath = join(run.dir, 'registry.jsonl');
  writeFileSync(registryPath, '');
  const env = sessionEnv(run.socketPath);
  const failures: string[] = [];

  await Promise.all(
    Array.from({ length: sessions }, async (_, index) => {
      const label = `s${String(index + 1)}`;
      for (let round = 1; round <= rounds; round++) {
        try {
          await runRound({
            label,
            round,
            cwd: workspaceFor(label),
            settingsPath,
            model: MODEL,
            env,
            exitMethod: EXIT_METHODS[(index + round) % EXIT_METHODS.length] ?? 'slash-exit',
            record: (truth) => {
              appendFileSync(truthsPath, `${JSON.stringify(truth)}\n`);
            },
            recordRegistry: (record) => {
              appendFileSync(registryPath, `${JSON.stringify(record)}\n`);
            },
            log: (message) => {
              console.log(`[${label}] ${message}`);
            },
          });
        } catch (error) {
          const message = `${label}#${String(round)}: ${error instanceof Error ? error.message : String(error)}`;
          failures.push(message);
          console.error(`[${label}] round ${String(round)} FAILED\n${message}`);
        }
      }
    }),
  );

  await endRun(run);
  if (failures.length > 0) {
    writeFileSync(join(run.dir, 'failures.txt'), failures.join('\n\n'));
    console.error(`\n${String(failures.length)} round(s) failed; see failures.txt`);
    process.exitCode = 1;
  }
  report(run.dir);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    rounds: { type: 'string', default: '1' },
    sessions: { type: 'string', default: '1' },
    only: { type: 'string' },
    // Sprint 2.12: also run the scenarios that publish (`LIVE_ONLY`).
    'live-artifacts': { type: 'boolean', default: false },
  },
});
const command = positionals[0] ?? 'smoke';
if (command === 'smoke') {
  await smoke();
} else if (command === 'run') {
  await scenarios(Number(values.rounds), Number(values.sessions));
} else if (command === 'watch') {
  const run = await startRun();
  const commandTransport = run.transports.find((t) => t.kind === 'command');
  if (commandTransport === undefined) throw new Error('no command transport');
  const settingsPath = join(run.dir, 'hooks.json');
  writeFileSync(settingsPath, JSON.stringify(buildHookSettings(commandTransport), null, 2));
  watch(run.listener, settingsPath, run.socketPath);
  process.on('SIGINT', () => {
    void endRun(run).then(() => process.exit(0));
  });
} else if (command === 'merge') {
  await merge();
} else if (command === 'checks') {
  await checks(values.only, values['live-artifacts']);
} else if (command === 'analyze' && positionals[1] !== undefined) {
  if (existsSync(join(positionals[1], 'marks.jsonl'))) {
    if (!reportChecks(positionals[1])) process.exitCode = 1;
  } else {
    report(positionals[1]);
  }
} else {
  console.error(
    'usage: pnpm e1 smoke | run [--rounds N] [--sessions M] | merge | checks [--only <name>] [--live-artifacts] | analyze <run dir> | watch',
  );
  process.exitCode = 2;
}
