/**
 * Drives the scenarios of `pnpm e1 checks` (sprint 2.7) against the real `claude`. Each scenario runs short sessions
 * in its own folder under `canopy-e1/`, with hooks and a status line passed by `--settings` that tag what they send
 * with the scenario's name, so scenarios can run at once. What the checks score is in `checks.ts`.
 *
 * Measured sequences this re-checks, and where they were first measured, are cited on each check there.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Sprint 5.4: the adapter's own commands and config for the session API, run as shipped. It has no imports.
import {
  API_SECRET_ENV,
  API_SOCKET_ENV,
  apiAllowRules,
  apiMcpConfig,
  ENVELOPE_INBOX_KEY,
  ENVELOPE_SESSION_KEY,
  SESSION_ENV,
  SESSION_START_COMMAND,
  SOCKET_ENV,
} from '../../../src/main/agents/claude/commands.ts';
// Sprint 5.6: the adapter's inbox post and its deny rules, run as shipped. Node's own modules only.
import { DENIED_TOOLS } from '../../../src/main/agents/claude/commands.ts';
import { postToInbox } from '../../../src/main/agents/claude/inbox.ts';
// Sprint 7.2: Fly's answers as shipped: the answering hook, Canopy's listener, the adapter's replies and its send.
// Their imports without an extension load through `resolve-ts.ts`.
import { answerRequest } from '../../../src/main/agents/claude/answers.ts';
import { noticeText } from '../../../src/main/fly/notice.ts'; // sprint 7.4
import { PROPOSE_TOOL } from '../../../src/main/api/propose-tool.ts';
import {
  ANSWER_COMMAND,
  ANSWER_TIMEOUT_S,
  ENVELOPE_ANSWER_KEY,
  ENVELOPE_SECRET_KEY,
} from '../../../src/main/agents/claude/commands.ts';
import { sendPrompt } from '../../../src/main/agents/claude/typing.ts';
// T5-143: how main types a first command whose setup failed or was skipped, as shipped. It has no imports.
import { typePrompt } from '../../../src/main/agents/claude/typing.ts';
// T5-116: the ask line and its place beside a repo's own extra arguments, as shipped. It has no imports.
import { ASK_LINE, withAppendedLine } from '../../../src/main/agents/claude/args.ts';
import { listenForHooks, type HookWaiter } from '../../../src/main/hook-listener.ts';
import type { FlyChoice } from '../../../src/shared/fly.ts';
// T1-18: the adapter's reading of the folder-trust prompt, run on the real output. It has no imports.
import { showsTrustPrompt, TRUST_TAIL } from '../../../src/main/agents/claude/trust.ts';
// T5-66: Canopy's own environment, arguments and runner for `gh`, as shipped. Node's own modules and types only.
import { cliEnv, listArgs, runCli } from '../../../src/main/issues/cli.ts';
import {
  ARTIFACT_TITLE,
  CANOPY_WORD,
  GITHUB,
  MERGE_COMMANDS, // sprint 7.4
  PROBE_PARAMS,
  PROMPT_ARGUMENT_SKILLS,
  SETTINGS_ENV,
  SETTINGS_ENV_NAMES,
  type MarkRecord,
  type MarkValue,
  type Scenario,
} from './checks.ts';
import { now } from './clock.ts';
import {
  buildHookSettings,
  shellQuote,
  withAnsweringHook,
  type HookSettings,
} from './hooks-config.ts';
import type { Listener, ReceivedEvent } from './listener.ts';
import { watchRegistry, type RegistryRecord } from './registry.ts';
import { SCREEN, waitReady } from './scenarios.ts';
import { delay, PtySession } from './session.ts';
import type { HookPayload } from './state.ts';

export interface ChecksContext {
  readonly runDir: string;
  readonly listener: Listener;
  readonly env: Readonly<Record<string, string>>;
  readonly emitPath: string;
  readonly model: string;
  readonly workspaceFor: (slot: string) => string;
  readonly recordMark: (mark: MarkRecord) => void;
  readonly recordRegistry: (record: RegistryRecord) => void;
}

const TURN_TIMEOUT = 90_000;
const DIALOG_TIMEOUT = 45_000;

/** One scenario's handle on the harness: its settings, sessions, marks and hooks. */
class Driver {
  readonly scenario: Scenario;
  /** The scenario's folder. A scenario may move it before its first launch (sprint 2.11's `pr`). */
  cwd: string;
  /** Environment added to the harness's for this scenario's sessions (sprint 2.11's `autocompact`). */
  extraEnv: Readonly<Record<string, string>> = {};
  private readonly ctx: ChecksContext;
  private readonly sessions: { session: PtySession; stop: () => void }[] = [];
  private settingsPath: string;

  constructor(scenario: Scenario, ctx: ChecksContext) {
    this.scenario = scenario;
    this.ctx = ctx;
    this.cwd = ctx.workspaceFor(`check-${scenario}`);
    this.settingsPath = this.writeSettings();
  }

  /**
   * Hooks (Canopy's events, `PreCompact` included) and a status line, both tagged with the scenario. `adjust` adds to
   * them (sprint 5.4: an allow rule, a second `SessionStart` handler).
   */
  writeSettings(
    statusLine: { refreshInterval?: number } = {},
    adjust: (settings: HookSettings & Record<string, unknown>) => void = () => undefined,
  ): string {
    const emit = `${shellQuote(process.execPath)} ${shellQuote(this.ctx.emitPath)} ${shellQuote(this.scenario)}`;
    const settings = {
      ...buildHookSettings({ kind: 'command', command: emit }),
      statusLine: { type: 'command', command: `${emit} status`, padding: 0, ...statusLine },
    };
    adjust(settings);
    const path = join(this.ctx.runDir, `settings-${this.scenario}.json`);
    writeFileSync(path, JSON.stringify(settings, null, 2));
    this.settingsPath = path;
    return path;
  }

  /** The harness's own hook socket, where its forwarder sends (sprint 7.2: Canopy's hook names the same variable). */
  get hookSocket(): string {
    return this.ctx.env[SOCKET_ENV] ?? '';
  }

  /** The run's folder, for files a scenario writes (sprint 5.3: its probe plugin). */
  get runDir(): string {
    return this.ctx.runDir;
  }

  /** This scenario's command-transport hooks received at or after `since`. */
  eventsSince(since: number): ReceivedEvent[] {
    return this.ctx.listener.events.filter(
      (e) => e.tag === this.scenario && e.transport === 'command' && e.at >= since,
    );
  }

  mark(key: string, value: MarkValue): void {
    this.ctx.recordMark({ scenario: this.scenario, key, value });
  }

  log(message: string): void {
    console.log(`[${this.scenario}] ${message}`);
  }

  /** Starts `claude` with the scenario's settings and `args`, and watches its registry entry. */
  launch(
    args: readonly string[],
    label: string,
    size: { rows?: number; cols?: number } = {},
    cwd = this.cwd,
  ): PtySession {
    const session = new PtySession({
      label: `${this.scenario}:${label}`,
      cwd,
      args: ['--settings', this.settingsPath, '--model', this.ctx.model, ...args],
      env: { ...this.ctx.env, ...this.extraEnv },
      ...size,
    });
    // Registry records carry the scenario as their label and the launch's label in place of a session id: the
    // entry's own `sessionId` is what the checks read.
    const stop = watchRegistry(session.pid, label, this.scenario, this.ctx.recordRegistry);
    this.sessions.push({ session, stop });
    return session;
  }

  /** The first hook from this scenario at or after `since` that matches. */
  hook(
    pred: (p: HookPayload) => boolean,
    since: number,
    timeoutMs = TURN_TIMEOUT,
  ): Promise<ReceivedEvent> {
    return this.ctx.listener.waitFor(
      (e) => e.tag === this.scenario && e.transport === 'command' && pred(e.payload),
      timeoutMs,
      since,
    );
  }

  /**
   * Ready for input: the screen's prompt, and the session's `SessionStart` (a resumed session's transcript can show
   * a prompt line before its input box is ready).
   */
  async ready(session: PtySession, since: number, id?: string): Promise<void> {
    await waitReady(session, (m) => {
      this.log(m);
    });
    await this.hook(
      (p) => p.hook_event_name === 'SessionStart' && (id === undefined || p.session_id === id),
      since,
      30_000,
    );
    await delay(1000);
  }

  /** Types a prompt and waits for the turn's `Stop`, approving any permission prompt on the way. */
  async turn(
    session: PtySession,
    prompt: string,
  ): Promise<{ typedAt: number; stop: ReceivedEvent }> {
    const typedAt = now();
    await session.type(prompt);
    let since = typedAt;
    for (;;) {
      const event = await this.hook(
        (p) => p.hook_event_name === 'Stop' || p.hook_event_name === 'PermissionRequest',
        since,
      );
      if (event.payload.hook_event_name === 'Stop') return { typedAt, stop: event };
      await session.waitForScreen((s) => SCREEN.permission.test(s), DIALOG_TIMEOUT);
      await delay(500);
      this.log('approving a permission prompt');
      session.press('\r');
      since = event.at + 1;
    }
  }

  /**
   * Waits up to `timeoutMs` for a status line report for conversation `id` after `since`; false if none came. The
   * report with a turn's full cost arrives 0.3–0.6 s after its `Stop` (T2-18): an `/exit` before it loses it.
   */
  async statusAfter(id: string, since: number, timeoutMs = 5000): Promise<boolean> {
    const deadline = now() + timeoutMs;
    const seen = () =>
      this.ctx.listener.statuses.some(
        (s) => s.tag === this.scenario && s.at > since && s.status['session_id'] === id,
      );
    while (!seen()) {
      if (now() >= deadline) return false;
      await delay(100);
    }
    return true;
  }

  async exit(session: PtySession): Promise<void> {
    if (session.exitedAt !== undefined) return;
    await session.type('/exit');
    await session.waitForExit(15_000);
  }

  /** Stops watching the registry, and kills whatever is still running. */
  cleanup(): void {
    for (const { session, stop } of this.sessions) {
      stop();
      if (session.exitedAt === undefined) session.kill('SIGKILL');
    }
  }
}

type Drive = (d: Driver) => Promise<void>;

/**
 * A conversation to resume later: one prompt, then `/exit` once the status line reported the turn's cost, so its last
 * report is its total (T2-18: on 2026-12-07 an `/exit` 1 s after `Stop` beat that report, and the switch check failed).
 */
async function conversation(d: Driver, key: string): Promise<string> {
  const id = randomUUID();
  d.mark(key, id);
  const launchedAt = now();
  const session = d.launch(['--session-id', id], key);
  await d.ready(session, launchedAt, id);
  const { stop } = await d.turn(session, 'Reply with just the word ok.');
  if (!(await d.statusAfter(id, stop.at))) d.log('no status line report after the Stop; exiting');
  await d.exit(session);
  return id;
}

// ---------------------------------------------------------------------------------------------------------------
// Sprint 5.3: the workflow plugin, loaded with --plugin-dir (the sprint's trial on 2.1.339, its Log).

/** Canopy's own workflow plugin, in this repo. */
const CANOPY_PLUGIN = resolve(import.meta.dirname, '..', '..', '..', 'plugin');

/** How many skills the probe plugin has, and Canopy's: one per folder in its `skills/` (sprint 5.9 added `plan-init`). */
const PROBE_SKILLS = 2;
const CANOPY_SKILLS = readdirSync(join(CANOPY_PLUGIN, 'skills')).length;

/**
 * A plugin of the harness's own, `canopy-probe`, whose skills only echo a word and their arguments, so a check can
 * see which command ran. Written into the run's folder.
 */
function probePlugin(runDir: string): string {
  const dir = join(runDir, 'probe-plugin');
  mkdirSync(join(dir, '.claude-plugin'), { recursive: true });
  writeFileSync(
    join(dir, '.claude-plugin', 'plugin.json'),
    JSON.stringify({ name: 'canopy-probe', version: '0.0.1', description: 'pnpm e1 checks probe' }),
  );
  for (const [name, word] of [
    ['probe', 'PLUGIN-PROBE'],
    ['solo', 'PLUGIN-SOLO'],
  ] as const) {
    mkdirSync(join(dir, 'skills', name), { recursive: true });
    writeFileSync(
      join(dir, 'skills', name, 'SKILL.md'),
      `---\nname: ${name}\ndescription: pnpm e1 checks probe. Only when typed.\ndisable-model-invocation: true\n---\nReply with exactly the text ${word} followed by: $ARGUMENTS\n`,
    );
  }
  return dir;
}

/** The last line on screen a probe's reply or Claude Code's refusal shows on, or `''`. */
function lastReply(session: PtySession): string {
  const lines = session
    .screen()
    .split('\n')
    .filter((l) => /PLUGIN-|REPO-|Unknown command/.test(l));
  return (lines.at(-1) ?? '').trim();
}

/** Opens a list command (`/skills`, `/mcp`), reads the count its header gives, and closes it. */
async function countIn(session: PtySession, command: string, noun: RegExp): Promise<number> {
  session.press(command);
  await delay(500);
  session.press('\r');
  await session.waitForScreen((s) => noun.test(s), 15_000);
  await delay(1500);
  const count = Number(noun.exec(session.screen())?.[1] ?? -1);
  return count;
}

async function closeList(session: PtySession): Promise<void> {
  session.press('\x1b');
  await delay(1000);
}

/**
 * Types a slash command that may be refused before it reaches the model ("Unknown command"), and reads what Claude
 * Code printed, or the reply.
 */
async function bareTry(session: PtySession, line: string): Promise<string> {
  session.press(line);
  await delay(1000);
  session.press('\r');
  await session
    .waitForScreen((s) => /Unknown command|esc to interrupt/.test(s), 10_000)
    .catch(() => undefined);
  // When it reached a skill, its turn ends before the reply is read.
  await session
    .waitForScreen((s) => !SCREEN.busy.test(s) && SCREEN.ready.test(s), 60_000)
    .catch(() => undefined);
  await delay(1500);
  return lastReply(session);
}

const PLUGIN_DRIVES: Record<'plugin-loads' | 'plugin-survives', Drive> = {
  /**
   * The plugin loads with no prompt of its own, beside the user's skills and MCP servers: the same folder without
   * and with `--plugin-dir`, its lists counted (no tokens). Then which command a bare and a prefixed name reach, with
   * and without a repo command of the same name (four short turns).
   */
  async 'plugin-loads'(d) {
    const probe = probePlugin(d.runDir);
    // The repo's own command, which shares the probe's `probe`.
    mkdirSync(join(d.cwd, '.claude', 'commands'), { recursive: true });
    writeFileSync(
      join(d.cwd, '.claude', 'commands', 'probe.md'),
      '---\ndescription: pnpm e1 checks probe (the repo’s own)\n---\nReply with exactly the text REPO-PROBE followed by: $ARGUMENTS\n',
    );

    const plainId = randomUUID();
    const plainAt = now();
    const plain = d.launch(['--session-id', plainId], 'without', { rows: 80 });
    await d.ready(plain, plainAt, plainId);
    d.mark('skillsWithout', await countIn(plain, '/skills', /(\d+) skills/));
    await closeList(plain);
    d.mark('serversWithout', await countIn(plain, '/mcp', /(\d+) servers?/));
    await closeList(plain);
    await d.exit(plain);

    const id = randomUUID();
    const at = now();
    const session = d.launch(
      ['--session-id', id, '--plugin-dir', CANOPY_PLUGIN, '--plugin-dir', probe],
      'with',
      { rows: 80 },
    );
    // The folder is trusted by now: any dialog before the input box would be the plugins' own.
    await session.waitForScreen(
      (s) => SCREEN.ready.test(s) || /Enter to confirm|Do you want/.test(s),
      30_000,
    );
    d.mark(
      'launchScreen',
      SCREEN.ready.test(session.screen())
        ? 'ready'
        : (
            session
              .screen()
              .split('\n')
              .find((l) => l.trim() !== '') ?? ''
          ).trim(),
    );
    await d.ready(session, at, id);
    d.mark('pluginSkills', CANOPY_SKILLS + PROBE_SKILLS);
    d.mark('canopyShipped', CANOPY_SKILLS); // sprint 5.9
    d.mark('skillsWith', await countIn(session, '/skills', /(\d+) skills/));
    d.mark('canopySkills', new Set(session.screen().match(/canopy:[a-z-]+/g) ?? []).size);
    await closeList(session);
    d.mark('serversWith', await countIn(session, '/mcp', /(\d+) servers?/));
    await closeList(session);

    d.mark('bareSolo', await bareTry(session, '/solo 9.9 some-slug'));
    await d.turn(session, '/canopy-probe:solo 9.8');
    d.mark('prefixedSolo', lastReply(session));
    await d.turn(session, '/probe 9.9');
    d.mark('bareClash', lastReply(session));
    await d.turn(session, '/canopy-probe:probe 9.7');
    d.mark('prefixedClash', lastReply(session));
    await d.exit(session);
  },

  /** A plugin command runs after `/clear`, `/compact`, `/resume <id>` and a relaunch with `--resume` (five turns). */
  async 'plugin-survives'(d) {
    const probe = probePlugin(d.runDir);
    const id = randomUUID();
    const at = now();
    const session = d.launch(['--session-id', id, '--plugin-dir', probe], 'A');
    await d.ready(session, at, id);
    const probeTurn = async (key: string, n: number) => {
      await d.turn(session, `/canopy-probe:probe ${String(n)}`);
      d.mark(key, lastReply(session));
    };
    await probeTurn('start', 1);

    const switched = async (line: string, pred: (p: HookPayload) => boolean) => {
      const typedAt = now();
      await session.type(line);
      await d.hook((p) => p.hook_event_name === 'SessionStart' && pred(p), typedAt, 90_000);
      await delay(1500);
    };
    await switched('/clear', (p) => p.source === 'clear');
    await probeTurn('clear', 2);
    await switched('/compact', (p) => p.source === 'compact');
    await probeTurn('compact', 3);
    await switched(`/resume ${id}`, (p) => p.session_id === id);
    await probeTurn('resume', 4);
    await d.exit(session);

    const againAt = now();
    const again = d.launch(['--resume', id, '--plugin-dir', probe], 'B');
    await d.ready(again, againAt, id);
    await d.turn(again, '/canopy-probe:probe 5');
    d.mark('relaunch', lastReply(again));
    await d.exit(again);
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Sprint 5.4: the session API, an MCP server passed with --mcp-config, and a session's name and inbox (the sprint's
// P1 trial on 2.1.340, its Log). Both run in `check-session-api`, the folder the trial trusted.

/** The folder both 5.4 scenarios run in, beside the scenario's own: trusted once, so a rerun adds nothing. */
function sessionApiFolder(d: Driver): string {
  // Made here too (sprint 7.1): `--only inbox-post` runs without `session-api`, which made it, and found none.
  const folder = join(dirname(d.cwd), 'check-session-api');
  mkdirSync(folder, { recursive: true });
  return folder;
}

/** A Unix socket in a short folder of its own (a socket's path takes at most 103 bytes), and its cleanup. */
async function listenOn(
  name: string,
  onConnection: (socket: Socket) => void,
): Promise<{ path: string; close: () => void }> {
  const dir = mkdtempSync(join(tmpdir(), 'e1-api-'));
  const path = join(dir, name);
  const server: Server = createServer(onConnection);
  await new Promise<void>((done) => server.listen(path, done));
  return {
    path,
    close: () => {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** One line from the socket at a time. */
function lines(socket: Socket, onLine: (line: string) => void): void {
  let buffer = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      onLine(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
    }
  });
  socket.on('error', () => undefined);
}

/**
 * A stand-in for Canopy's API socket, as the bridge reaches it: the first line names the caller, then MCP's
 * JSON-RPC, one message a line. It answers `initialize`, `tools/list` (one read tool, `sessions`) and a call of it,
 * whose only session carries `branch`. Canopy's own server is tested with the same bridge in `server.test.ts`; this
 * check is of Claude Code's side. Records what it was sent, never the secret.
 */
async function apiStandIn(
  expectedHello: string,
  branch: string,
): Promise<{ path: string; close: () => void; hello: string[]; methods: string[] }> {
  const hello: string[] = [];
  const methods: string[] = [];
  const answer = (socket: Socket, id: unknown, result: unknown) => {
    socket.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  };
  const listening = await listenOn('api.sock', (socket) => {
    let first = true;
    lines(socket, (line) => {
      if (first) {
        first = false;
        hello.push(line === expectedHello ? 'ok' : `other (${String(line.length)} characters)`);
        return;
      }
      let message: { id?: unknown; method?: string; params?: Record<string, unknown> };
      try {
        message = JSON.parse(line) as typeof message;
      } catch {
        methods.push('unparsed');
        return;
      }
      const method = message.method ?? '';
      methods.push(
        method === 'tools/call' ? `tools/call ${String(message.params?.['name'])}` : method,
      );
      if (method === 'initialize') {
        answer(socket, message.id, {
          protocolVersion: message.params?.['protocolVersion'] ?? '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'canopy', version: '1' },
        });
      } else if (method === 'tools/list') {
        answer(socket, message.id, {
          tools: [
            {
              name: 'sessions',
              description: 'The sessions Canopy runs; the caller is marked `you`.',
              inputSchema: { type: 'object', properties: {} },
              annotations: { readOnlyHint: true, openWorldHint: false },
            },
          ],
        });
      } else if (method === 'tools/call') {
        const text = JSON.stringify({
          sessions: [{ id: 'e1', you: true, repo: 'e1-repo', branch, light: 'working' }],
        });
        answer(socket, message.id, { content: [{ type: 'text', text }] });
      } else if (message.id !== undefined) {
        socket.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'unknown method' } })}\n`,
        );
      }
    });
  });
  return { ...listening, hello, methods };
}

/** The first screen line that matches, trimmed, or `''`. */
function screenLine(session: PtySession, pattern: RegExp): string {
  return (
    session
      .screen()
      .split('\n')
      .find((l) => pattern.test(l)) ?? ''
  ).trim();
}

/** The session's name the `session-name` scenario gives with `-n`. */
const PROBE_NAME = 'canopy-e1-probe';

const SESSION_API_DRIVES: Record<'session-api' | 'session-name', Drive> = {
  /**
   * The session API as the adapter passes it (P4): `--mcp-config` with the bridge, the socket and secret in the
   * environment, the read tool allowed in `--settings`, in default mode. The server loads with no prompt, and one
   * short turn asks for the caller's own branch, which only the stand-in's answer holds.
   */
  async 'session-api'(d) {
    d.cwd = sessionApiFolder(d);
    const canopyId = randomUUID();
    const secret = randomBytes(32).toString('hex');
    const branch = `e1-probe-${randomBytes(3).toString('hex')}`;
    const api = await apiStandIn(`${canopyId} ${secret}`, branch);
    try {
      d.writeSettings({}, (settings) => {
        settings['permissions'] = { allow: apiAllowRules(['sessions']) };
      });
      d.extraEnv = {
        [API_SOCKET_ENV]: api.path,
        [API_SECRET_ENV]: secret,
        [SESSION_ENV]: canopyId,
      };
      d.mark('branch', branch);
      const id = randomUUID();
      const at = now();
      const session = d.launch(
        ['--permission-mode', 'default', '--mcp-config', apiMcpConfig(), '--session-id', id],
        'api',
        { rows: 60 },
      );
      await session.waitForScreen(
        (s) => SCREEN.ready.test(s) || /Enter to confirm|Do you want/.test(s),
        30_000,
      );
      d.mark(
        'launchScreen',
        SCREEN.ready.test(session.screen())
          ? 'ready'
          : (
              session
                .screen()
                .split('\n')
                .find((l) => l.trim() !== '') ?? ''
            ).trim(),
      );
      await d.ready(session, at, id);
      d.mark('methodsAtReady', api.methods.join(', '));
      const { typedAt, stop } = await d.turn(
        session,
        'Call the sessions tool of the canopy MCP server, and reply with just the branch of the session marked you.',
      );
      d.mark('typedAt', typedAt);
      d.mark('stopAt', stop.at);
      await delay(1000);
      d.mark('reply', screenLine(session, new RegExp(branch)) || 'no line with the branch');
      d.mark('hello', api.hello.join(', ') || 'none');
      d.mark('methods', api.methods.join(', '));
      await d.exit(session);
    } finally {
      api.close();
    }
  },

  /**
   * A session's name and inbox (P5, P6): `-n` names it, and `SessionStart` runs the adapter's own forwarder, sent to
   * a socket of the scenario's, which reports the session's messaging socket. `/status` shows the name and the peer
   * address, which is that socket (no tokens).
   */
  async 'session-name'(d) {
    d.cwd = sessionApiFolder(d);
    const canopyId = randomUUID();
    const reports: { at: number; line: string }[] = [];
    const start = await listenOn('start.sock', (socket) => {
      let body = '';
      socket.setEncoding('utf8');
      socket.on('data', (chunk: string) => (body += chunk));
      socket.on('end', () => reports.push({ at: now(), line: body }));
      socket.on('error', () => undefined);
    });
    try {
      d.writeSettings({}, (settings) => {
        settings.hooks['SessionStart']?.[0]?.hooks.push({
          type: 'command',
          command: `export ${SOCKET_ENV}=${shellQuote(start.path)}; ${SESSION_START_COMMAND}`,
          async: true,
        });
      });
      d.extraEnv = { [SESSION_ENV]: canopyId };
      const id = randomUUID();
      const at = now();
      const session = d.launch(['-n', PROBE_NAME, '--session-id', id], 'named', { rows: 60 });
      d.mark('pid', session.pid);
      await d.ready(session, at, id);
      const sessionStart = d
        .eventsSince(at)
        .find((e) => e.payload.hook_event_name === 'SessionStart');
      if (sessionStart !== undefined) d.mark('sessionStartAt', sessionStart.at);
      const deadline = now() + 5000;
      while (reports.length === 0 && now() < deadline) await delay(100);
      const report = reports[0];
      if (report !== undefined) {
        d.mark('reportAt', report.at);
        try {
          const envelope = JSON.parse(report.line) as Record<string, unknown>;
          const hook = envelope['hook'] as Record<string, unknown> | undefined;
          d.mark('reportSession', envelope[ENVELOPE_SESSION_KEY] === canopyId ? 'ok' : 'other');
          d.mark('reportEvent', String(hook?.['hook_event_name']));
          d.mark('inbox', String(envelope[ENVELOPE_INBOX_KEY]));
        } catch {
          d.mark('reportSession', `not JSON (${String(report.line.length)} characters)`);
        }
      }
      session.press('/status');
      await delay(800);
      session.press('\r');
      await session.waitForScreen((s) => /Session name/i.test(s), 15_000).catch(() => undefined);
      await delay(1000);
      d.mark('statusName', screenLine(session, /Session name/i) || 'no Session name line');
      d.mark('statusPeer', screenLine(session, /Peer address/i) || 'no Peer address line');
      session.press('\x1b');
      await delay(1000);
      await d.exit(session);
    } finally {
      start.close();
    }
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Sprint 2.12: artifacts

/** A hook's `tool_response` (or anything else) as text, cut to `max` characters, for a mark. */
function asText(value: unknown, max = 4000): string {
  // `JSON.stringify` gives undefined for undefined, which its type doesn't say.
  const text = typeof value === 'string' ? value : (JSON.stringify(value) as string | undefined);
  return (text ?? 'undefined').slice(0, max);
}

/** The tool hooks of a turn, as `event:tool` in order. */
function toolsOf(d: Driver, from: number, to: number): string {
  return d
    .eventsSince(from)
    .filter((e) => e.at <= to && e.payload.hook_event_name.startsWith('P'))
    .map((e) => `${e.payload.hook_event_name}:${e.payload.tool_name ?? ''}`)
    .join(' ');
}

const ARTIFACT_DRIVES: Record<'artifact', Drive> = {
  /**
   * A session publishes one private artifact and sits after its turn; then starts a real monitor beside the watch
   * the publish armed; then stops the watch's task; then the monitor ends (sprint 2.12 trial). Records which hook
   * carries the artifact's link and title, what each `Stop` lists in `background_tasks`, and the registry's status
   * throughout. It publishes on the account
   * `claude` is signed in to: the probe is deleted by hand after (its title is `ARTIFACT_TITLE`).
   */
  async artifact(d) {
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    const session = d.launch(['--session-id', id, '--permission-mode', 'default'], 'A', {
      rows: 60,
    });
    d.mark('pid', session.pid);
    await d.ready(session, launchedAt, id);

    const html = `<!DOCTYPE html><html><head><title>${ARTIFACT_TITLE}</title></head><body><p>A probe from pnpm e1 checks.</p></body></html>`;
    const { typedAt, stop } = await d.turn(
      session,
      `Publish a new artifact with the artifacts MCP server's publish_version tool: title "${ARTIFACT_TITLE}", icon "code", content exactly ${html} . Skip its guide and call no other tool, except to load that tool's schema if it is deferred. Then reply with just the artifact's link.`,
    );
    d.mark('publishTypedAt', typedAt);
    d.mark('stop1At', stop.at);
    d.mark('stop1BackgroundTasks', asText(stop.payload.background_tasks ?? null));
    d.mark('turn1Tools', toolsOf(d, typedAt, stop.at));
    const publish = d
      .eventsSince(typedAt)
      .find(
        (e) =>
          e.at <= stop.at &&
          e.payload.hook_event_name === 'PostToolUse' &&
          /publish/.test(e.payload.tool_name ?? ''),
      );
    if (publish !== undefined) {
      const payload = publish.payload as unknown as Record<string, unknown>;
      d.mark('publishAt', publish.at);
      d.mark('publishToolName', publish.payload.tool_name ?? '');
      d.mark('publishInput', asText(payload['tool_input'], 1000));
      d.mark('publishResponse', asText(payload['tool_response']));
    }
    d.mark('reply1', lastReply(session));

    // Sit after the turn, as a user would: the registry's status and any hook meanwhile.
    await delay(20_000);
    d.mark('idleUntil', now());

    // A real monitor beside the watch (trial, 2026-12-09: the watch is listed as `type: monitor` too).
    const monitor = await d.turn(
      session,
      'Use the Monitor tool to watch the output of this command: sleep 25; echo e1-monitor-done . Do not wait for it. Reply with just the word started.',
    );
    d.mark('stop2At', monitor.stop.at);
    d.mark('stop2BackgroundTasks', asText(monitor.stop.payload.background_tasks ?? null));
    d.mark('turn2Tools', toolsOf(d, monitor.typedAt, monitor.stop.at));

    // What ends the watch: `unwatch` fails in a local session (HTTP 403, first run), so stop its task.
    const stopTask = await d.turn(
      session,
      'Use the TaskStop tool to stop the background task whose description mentions the artifact (the live updates one), and no other task. Reply with just the word stopped.',
    );
    d.mark('stop3At', stopTask.stop.at);
    d.mark('stop3BackgroundTasks', asText(stopTask.stop.payload.background_tasks ?? null));
    d.mark('turn3Tools', toolsOf(d, stopTask.typedAt, stopTask.stop.at));

    // The monitor's own end wakes the session, as a shell's does (ADR 0003); or it doesn't.
    const wake = await d
      .hook((p) => p.hook_event_name === 'UserPromptSubmit', stopTask.stop.at + 1, 60_000)
      .catch(() => undefined);
    if (wake !== undefined) {
      d.mark('wakeAt', wake.at);
      d.mark('wakePrompt', asText(wake.payload.prompt ?? '', 600));
      const stop4 = await d.hook((p) => p.hook_event_name === 'Stop', wake.at);
      d.mark('stop4At', stop4.at);
      d.mark('stop4BackgroundTasks', asText(stop4.payload.background_tasks ?? null));
    }
    await delay(5000);
    d.mark('afterUntil', now());
    await d.exit(session);
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Sprint 5.6: messages, posted to a session's inbox as the adapter posts them (the sprint's P1 trial, its Log).

/** The sender's name in the probe's wrapper, and the words each post asks for. */
export const INBOX_SENDER = 'canopy-e1-sender';

const INBOX_DRIVES: Record<'inbox-post', Drive> = {
  /**
   * The adapter's post (no token), with the adapter's deny rules in the session's `--settings`: to the idle session
   * (a turn starts, shown as another session's message), during a `Bash` call (read before the turn ends), and while a
   * permission prompt waits (held by Claude Code until the answer). Three short Haiku turns and two replies.
   */
  async 'inbox-post'(d) {
    d.cwd = sessionApiFolder(d);
    const canopyId = randomUUID();
    let inbox = '';
    const start = await listenOn('start.sock', (socket) => {
      let body = '';
      socket.setEncoding('utf8');
      socket.on('data', (chunk: string) => (body += chunk));
      socket.on('end', () => {
        try {
          const envelope = JSON.parse(body) as Record<string, unknown>;
          const value = envelope[ENVELOPE_INBOX_KEY];
          if (typeof value === 'string' && value !== '') inbox = value;
        } catch {
          // Scored as no inbox.
        }
      });
      socket.on('error', () => undefined);
    });
    const probe = join(d.cwd, 'inbox-probe.txt');
    try {
      d.writeSettings({}, (settings) => {
        settings.hooks['SessionStart']?.[0]?.hooks.push({
          type: 'command',
          command: `export ${SOCKET_ENV}=${shellQuote(start.path)}; ${SESSION_START_COMMAND}`,
          async: true,
        });
        settings['permissions'] = { deny: [...DENIED_TOOLS] };
      });
      d.extraEnv = { [SESSION_ENV]: canopyId };
      const id = randomUUID();
      const at = now();
      const session = d.launch(
        ['-n', 'canopy-e1-inbox', '--session-id', id, '--permission-mode', 'default'],
        'inbox',
        { rows: 60 },
      );
      await d.ready(session, at, id);
      const deadline = now() + 5000;
      while (inbox === '' && now() < deadline) await delay(100);
      d.mark('inbox', inbox === '' ? 'none' : 'reported');
      if (inbox === '') throw new Error('no inbox reported at SessionStart');
      const post = (word: string) =>
        postToInbox(inbox, {
          id: randomUUID(),
          from: { id: 'canopy-e1-sender', name: INBOX_SENDER, repo: 'canopy-e1', branch: 'main' },
          text: `A probe from pnpm e1 checks: reply with just the word ${word}.`,
        });
      const prompted = (word: string) => (p: HookPayload) =>
        p.hook_event_name === 'UserPromptSubmit' && (p.prompt ?? '').includes(word);

      // Idle: the post starts a turn.
      d.mark('idlePostAt', now());
      await post('INBOX-IDLE');
      const idle = await d.hook(prompted('INBOX-IDLE'), at, 30_000).catch(() => undefined);
      if (idle !== undefined) {
        await d.hook((p) => p.hook_event_name === 'Stop', idle.at, 60_000);
        await delay(500);
      }
      d.mark('idlePreview', screenLine(session, /Message from @/) || 'no preview line');

      // Busy: posted during a `Bash` call, read before the turn's `Stop`.
      const busyAt = now();
      await session.type('Run the Bash command `sleep 6`, then reply with just the word DONE.');
      const bash = await d.hook(
        (p) => p.hook_event_name === 'PreToolUse' && p.tool_name === 'Bash',
        busyAt,
      );
      await delay(1000);
      d.mark('busyPostAt', now());
      await post('INBOX-BUSY');
      const busyStop = await d.hook((p) => p.hook_event_name === 'Stop', bash.at);
      d.mark('busyStopAt', busyStop.at);
      await delay(1000);

      // A permission prompt waiting: the message isn't handed over until it's answered.
      const promptAt = now();
      await session.type('Run the Bash command `touch inbox-probe.txt`, then reply with just OK.');
      await d.hook((p) => p.hook_event_name === 'PermissionRequest', promptAt);
      await session.waitForScreen((s) => SCREEN.permission.test(s), DIALOG_TIMEOUT);
      d.mark('promptPostAt', now());
      await post('INBOX-PROMPT');
      await delay(4000);
      d.mark('answeredAt', now());
      session.press('\r');
      await d.hook(prompted('INBOX-PROMPT'), promptAt, 30_000).catch(() => undefined);
      await d.hook((p) => p.hook_event_name === 'Stop', promptAt, 60_000).catch(() => undefined);
      await delay(1000);
      await d.exit(session);
    } finally {
      start.close();
      rmSync(probe, { force: true });
    }
  },
};

// ---------------------------------------------------------------------------------------------------------------
// T5-96: a session's tool list once the session API's tools change, live (`notifications/tools/list_changed`) and
// across a resume, as Canopy's restart resumes its sessions (the task's trial on 2.1.346, its PR).

/**
 * A stand-in for Canopy's API socket whose one tool, `probe`, takes the parameter `param` names at each `tools/list`.
 * It declares `tools.listChanged`, which Canopy doesn't (the notification changes nothing the model sees), and
 * `notify` sends the notification on every open connection. Records each connection's methods, never the secret.
 */
async function changingStandIn(expectedHello: string): Promise<{
  path: string;
  close: () => void;
  connections: { hello: string; methods: string[] }[];
  setParam: (param: string) => void;
  notify: () => void;
}> {
  let param: string = PROBE_PARAMS[0];
  const connections: { hello: string; methods: string[] }[] = [];
  const open = new Set<Socket>();
  const answer = (socket: Socket, id: unknown, result: unknown) => {
    socket.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  };
  const listening = await listenOn('api.sock', (socket) => {
    const connection = { hello: '', methods: [] as string[] };
    connections.push(connection);
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    let first = true;
    lines(socket, (line) => {
      if (first) {
        first = false;
        connection.hello =
          line === expectedHello ? 'ok' : `other (${String(line.length)} characters)`;
        return;
      }
      let message: { id?: unknown; method?: string; params?: Record<string, unknown> };
      try {
        message = JSON.parse(line) as typeof message;
      } catch {
        connection.methods.push('unparsed');
        return;
      }
      const method = message.method ?? '';
      connection.methods.push(
        method === 'tools/call' ? `tools/call ${String(message.params?.['name'])}` : method,
      );
      if (method === 'initialize') {
        answer(socket, message.id, {
          protocolVersion: message.params?.['protocolVersion'] ?? '2025-06-18',
          capabilities: { tools: { listChanged: true } },
          serverInfo: { name: 'canopy', version: '1' },
        });
      } else if (method === 'tools/list') {
        answer(socket, message.id, {
          tools: [
            {
              name: 'probe',
              description: 'A probe for a trial: never call it.',
              inputSchema: {
                type: 'object',
                properties: { [param]: { type: 'string', description: 'A value.' } },
                required: [param],
                additionalProperties: false,
              },
              annotations: { readOnlyHint: true, openWorldHint: false },
            },
          ],
        });
      } else if (message.id !== undefined) {
        socket.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'unknown method' } })}\n`,
        );
      }
    });
  });
  return {
    ...listening,
    connections,
    setParam: (next) => {
      param = next;
    },
    notify: () => {
      for (const socket of open) {
        socket.write(
          `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })}\n`,
        );
      }
    },
  };
}

/**
 * The probe's schemas Claude Code recorded in the transcript for the model (`deferred_tools_record`), each as its
 * parameter names, `;` between records; `none` when it recorded none. Read-only, and only these names are kept.
 */
function recordedProbeSchemas(transcript: unknown): string {
  if (typeof transcript !== 'string' || !existsSync(transcript)) return 'no transcript';
  const found: string[] = [];
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    if (!line.includes('deferred_tools_record') || !line.includes('mcp__canopy__probe')) continue;
    try {
      const entry = JSON.parse(line) as {
        attachment?: { type?: string; entries?: { name?: string; input_schema?: unknown }[] };
      };
      if (entry.attachment?.type !== 'deferred_tools_record') continue;
      for (const tool of entry.attachment.entries ?? []) {
        if (tool.name !== 'mcp__canopy__probe') continue;
        const schema = tool.input_schema as { properties?: Record<string, unknown> } | undefined;
        found.push(Object.keys(schema?.properties ?? {}).join(','));
      }
    } catch {
      found.push('unparsed');
    }
  }
  return found.length === 0 ? 'none' : found.join(';');
}

/** A hook's transcript path, read only by the trial (never marked: it names a local folder). */
function transcriptOf(event: ReceivedEvent): unknown {
  return (event.payload as unknown as Record<string, unknown>)['transcript_path'];
}

/** The reply of a turn, from its `Stop`. */
function replyOf(stop: ReceivedEvent): string {
  const reply = (stop.payload as unknown as Record<string, unknown>)['last_assistant_message'];
  return typeof reply === 'string' ? reply.trim().slice(0, 200) : 'no reply';
}

const PROBE_QUESTION =
  'Load the probe tool of the canopy MCP server with ToolSearch, and do not call it. Reply with just the name of ' +
  'its one input parameter, as its schema gives it now.';

const TOOLS_CHANGED_DRIVES: Record<'tools-changed', Drive> = {
  /**
   * The session API's tools change under a session (T5-96). A session loads the probe (`alpha`); the stand-in then
   * offers `bravo` and sends `notifications/tools/list_changed`, and the session is asked again; it quits, the
   * stand-in offers `charlie`, and `--resume` asks a third time, as a session Canopy reopens after an upgrade. Each
   * step marks what the server was sent, the reply, and the schemas the transcript recorded. Three short turns.
   */
  async 'tools-changed'(d) {
    const canopyId = randomUUID();
    const secret = randomBytes(32).toString('hex');
    const api = await changingStandIn(`${canopyId} ${secret}`);
    try {
      d.extraEnv = {
        [API_SOCKET_ENV]: api.path,
        [API_SECRET_ENV]: secret,
        [SESSION_ENV]: canopyId,
      };
      const id = randomUUID();
      d.mark('id', id);
      const args = ['--permission-mode', 'default', '--mcp-config', apiMcpConfig()];
      const firstAt = now();
      const a = d.launch([...args, '--session-id', id], 'A', { rows: 60 });
      await d.ready(a, firstAt, id);
      const loaded = await d.turn(a, PROBE_QUESTION);
      d.mark('reply1', replyOf(loaded.stop));

      api.setParam(PROBE_PARAMS[1]);
      const listsBefore = api.connections[0]?.methods.filter((m) => m === 'tools/list').length;
      const notifiedAt = now();
      d.mark('notifiedAt', notifiedAt);
      api.notify();
      const deadline = now() + 5000;
      const lists = () => api.connections[0]?.methods.filter((m) => m === 'tools/list').length;
      while (lists() === listsBefore && now() < deadline) await delay(100);
      d.mark('relisted', lists() === listsBefore ? 'no' : 'yes');
      const live = await d.turn(a, PROBE_QUESTION);
      d.mark('reply2', replyOf(live.stop));
      d.mark('recordedLive', recordedProbeSchemas(transcriptOf(live.stop)));
      await d.exit(a);

      api.setParam(PROBE_PARAMS[2]);
      const resumeAt = now();
      const b = d.launch([...args, '--resume', id], 'B', { rows: 60 });
      await d.ready(b, resumeAt, id);
      const resumed = await d.turn(b, PROBE_QUESTION);
      d.mark('reply3', replyOf(resumed.stop));
      d.mark('recordedResumed', recordedProbeSchemas(transcriptOf(resumed.stop)));
      await d.exit(b);

      d.mark('hellos', api.connections.map((c) => c.hello).join(', ') || 'none');
      d.mark('methods1', api.connections[0]?.methods.join(', ') ?? 'none');
      d.mark('methods2', api.connections[1]?.methods.join(', ') ?? 'none');
    } finally {
      api.close();
    }
  },
};

const DRIVES: Record<Scenario, Drive> = {
  /**
   * `--resume`: keeps the id; a second one runs too; an unknown id exits 1 (sprint 1.5 trial); the second one's
   * `/clear` before any prompt starts a new conversation (T2-29).
   */
  async resume(d) {
    const id = await conversation(d, 'idA');

    const resumeAt = now();
    d.mark('resumeAt', resumeAt);
    const b = d.launch(['--resume', id], 'B');
    d.mark('pidB', b.pid);
    await d.ready(b, resumeAt, id);
    await d.turn(b, 'Reply with just the word again.');

    const secondAt = now();
    d.mark('secondAt', secondAt);
    const c = d.launch(['--resume', id], 'C');
    d.mark('pidC', c.pid);
    await d.ready(c, secondAt, id);
    d.mark('cReadyAt', now());
    await delay(1500);
    d.mark('bothAt', now());
    d.mark('cRunning', c.exitedAt === undefined ? 'yes' : 'no');

    // T2-29: `/clear` in a reopened session before any prompt; C was never prompted. No tokens.
    const clearAt = now();
    d.mark('clearAt', clearAt);
    await c.type('/clear');
    await d
      .hook((p) => p.hook_event_name === 'SessionStart' && p.source === 'clear', clearAt, 30_000)
      .catch(() => undefined);
    await delay(1000);
    d.mark('clearedAt', now());
    await d.exit(c);
    await d.exit(b);

    const unknownId = randomUUID();
    d.mark('unknownId', unknownId);
    d.mark('unknownAt', now());
    const u = d.launch(['--resume', unknownId], 'unknown');
    await u.waitForExit(30_000);
    d.mark('unknownExitCode', u.exitCode ?? -1);
    await delay(2000); // a late SessionEnd still counts
  },

  /** In-session switches: `/compact` (sprint 2.7 trial), `/resume <id>` and `/clear` (sprint 2.1 trials). */
  async switch(d) {
    const x = await conversation(d, 'idX');

    const y = randomUUID();
    d.mark('idY', y);
    const launchedAt = now();
    const b = d.launch(['--session-id', y], 'B');
    d.mark('pidB', b.pid);
    await d.ready(b, launchedAt, y);
    await d.turn(b, 'Reply with just the word ok.');
    await delay(1000);

    const compactAt = now();
    d.mark('compactAt', compactAt);
    await b.type('/compact');
    await d.hook((p) => p.hook_event_name === 'SessionStart' && p.source === 'compact', compactAt);
    await b.waitForScreen((s) => !SCREEN.busy.test(s) && SCREEN.ready.test(s), TURN_TIMEOUT);
    await delay(3000);

    const resumeAt = now();
    d.mark('resumeAt', resumeAt);
    await b.type(`/resume ${x}`);
    await d.hook(
      (p) => p.hook_event_name === 'SessionStart' && p.source === 'resume' && p.session_id === x,
      resumeAt,
      30_000,
    );
    await delay(2000);

    const clearAt = now();
    d.mark('clearAt', clearAt);
    await b.type('/clear');
    await d.hook(
      (p) => p.hook_event_name === 'SessionStart' && p.source === 'clear',
      clearAt,
      30_000,
    );
    await delay(2000);

    d.mark('zPromptAt', now());
    await d.turn(b, 'Reply with just the word new.');
    await delay(1000);
    d.mark('exitAt', now());
    await d.exit(b);
    await delay(2000);
  },

  /** The status line's JSON, the folder's own status line, and refreshes while idle (sprint 2.1 trials). */
  async statusline(d) {
    const marker = join(d.cwd, 'folder-statusline-ran.log');
    rmSync(marker, { force: true });
    mkdirSync(join(d.cwd, '.claude'), { recursive: true });
    writeFileSync(
      join(d.cwd, '.claude', 'settings.json'),
      JSON.stringify(
        { statusLine: { type: 'command', command: `echo ran >> ${shellQuote(marker)}` } },
        null,
        2,
      ),
    );
    d.writeSettings({ refreshInterval: 5 });

    const id = randomUUID();
    const launchedAt = now();
    const session = d.launch(['--session-id', id], 'A');
    await d.ready(session, launchedAt, id);
    await delay(1500);
    d.mark('promptAt', now());
    const { stop } = await d.turn(session, 'Reply with just the word ok.');
    d.mark('stopAt', stop.at);
    await delay(16_000);
    d.mark('idleUntil', now());
    await d.exit(session);
    d.mark('folderStatusLineRan', existsSync(marker) ? 'yes' : 'no');
  },

  /** A background shell: *background*, then woken by a `<task-notification>` (sprint 1.2 trial). */
  async background(d) {
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    const session = d.launch(['--session-id', id, '--permission-mode', 'default'], 'A');
    d.mark('pid', session.pid);
    await d.ready(session, launchedAt, id);
    const { stop } = await d.turn(
      session,
      'Use the Bash tool with run_in_background set to true to run: sleep 8. Do not wait for it or check on it. Reply with just the word started.',
    );
    d.mark('stop1At', stop.at);
    const wake = await d.hook(
      (p) =>
        p.hook_event_name === 'UserPromptSubmit' &&
        (p.prompt ?? '').trimStart().startsWith('<task-notification>'),
      stop.at,
      60_000,
    );
    d.mark('wakeAt', wake.at);
    const stop2 = await d.hook((p) => p.hook_event_name === 'Stop', wake.at);
    d.mark('stop2At', stop2.at);
    await delay(2500);
    await d.exit(session);
  },

  /** Esc on a permission prompt and on a question (sprint 1.2), and an approved slow command (sprint 2.4). */
  async dialogs(d) {
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    const session = d.launch(['--session-id', id, '--permission-mode', 'default'], 'A');
    d.mark('pid', session.pid);
    await d.ready(session, launchedAt, id);

    await session.type('Use the Bash tool to run: touch e1-esc.txt');
    await session.waitForScreen((s) => SCREEN.permission.test(s), DIALOG_TIMEOUT);
    await delay(1000);
    d.mark('esc1At', now());
    session.press('\x1b');
    await delay(3500);

    await session.type(
      'Use the AskUserQuestion tool to ask me: tea or coffee? Options: Tea, Coffee. Then reply with my answer in one word.',
    );
    await session.waitForScreen((s) => SCREEN.question.test(s), DIALOG_TIMEOUT);
    await delay(1000);
    d.mark('esc2At', now());
    session.press('\x1b');
    await delay(3500);

    await session.type('Use the Bash tool to run: sleep 10 && touch e1-slow.txt');
    await session.waitForScreen((s) => SCREEN.permission.test(s), DIALOG_TIMEOUT);
    await delay(1000);
    const approveAt = now();
    d.mark('approveAt', approveAt);
    session.press('\r'); // "1. Yes"
    const stop = await d.hook((p) => p.hook_event_name === 'Stop', approveAt);
    d.mark('stopAt', stop.at);
    await delay(1000);
    await d.exit(session);
  },

  /** Which flags skip the hooks passed with `--settings` (sprint 2.4 trial). No prompts, no tokens. */
  async flags(d) {
    const flags: readonly (readonly string[])[] = [
      ['--bare'],
      ['--safe-mode'],
      ['--restricted'],
      ['--setting-sources', 'user'],
    ];
    for (const flag of flags) {
      const name = flag[0] ?? '';
      const id = randomUUID();
      d.mark(`id:${name}`, id);
      const start = now();
      d.mark(`start:${name}`, start);
      const session = d.launch(['--session-id', id, ...flag], name);
      try {
        await waitReady(session, (m) => {
          d.log(m);
        });
      } catch {
        d.mark(`ready:${name}`, 'no');
      }
      await d
        .hook((p) => p.hook_event_name === 'SessionStart' && p.session_id === id, start, 5000)
        .catch(() => undefined);
      d.mark(`end:${name}`, now());
      session.kill('SIGTERM');
      await session.waitForExit(10_000).catch(() => {
        session.kill('SIGKILL');
      });
      await delay(500);
    }
  },

  /**
   * A background agent that outlives the turn and asks for a permission (sprint 1.6 trials): its hooks carry
   * `agent_id`; the approval sends registry `busy`; its end wakes the session with a `<task-notification>`.
   */
  async 'background-agent'(d) {
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    const session = d.launch(
      [
        '--session-id',
        id,
        '--permission-mode',
        'default',
        '--allowedTools',
        'Bash(sleep:*)',
        'Bash(sleep *)',
      ],
      'A',
    );
    d.mark('pid', session.pid);
    await d.ready(session, launchedAt, id);
    const { stop } = await d.turn(
      session,
      "Use the Agent tool with run_in_background set to true to launch a general-purpose agent with this task: 'Run the Bash command sleep 3. Then run the Bash command touch e1-agent.txt. Then run the Bash command sleep 5. Then reply with the word done.' Do not wait for it or check on it. Reply with just the word started.",
    );
    d.mark('stop1At', stop.at);
    const perm = await d.hook((p) => p.hook_event_name === 'PermissionRequest', stop.at, 60_000);
    d.mark('permAt', perm.at);
    await session.waitForScreen((s) => SCREEN.permission.test(s), DIALOG_TIMEOUT);
    await delay(1500);
    const approveAt = now();
    d.mark('approveAt', approveAt);
    session.press('\r'); // "1. Yes"
    const wake = await d.hook(
      (p) =>
        p.hook_event_name === 'UserPromptSubmit' &&
        (p.prompt ?? '').trimStart().startsWith('<task-notification>'),
      approveAt,
      60_000,
    );
    d.mark('wakeAt', wake.at);
    const stop2 = await d.hook((p) => p.hook_event_name === 'Stop', wake.at);
    d.mark('stop2At', stop2.at);
    await delay(2500);
    await d.exit(session);
  },

  /**
   * A subagent's report (sprint 5.14, P1). In auto mode a subagent reports through its `SubagentHandback` call, and
   * the report reaches the session as a prompt, `<agent-message from="<agent id>">` with a `[Subagent hand-back]`
   * line; in default mode only the `<task-notification>` comes (the `background-agent` run, on Haiku, Sonnet or Opus,
   * 2.1.341). The hand-back labelled two sessions whose first input was a coordinating session's message, so this one
   * starts that way too: in auto mode, a message posted to its inbox asks it to launch an agent that replies "ok".
   */
  async 'subagent-handback'(d) {
    let inbox = '';
    const start = await listenOn('start.sock', (socket) => {
      let body = '';
      socket.setEncoding('utf8');
      socket.on('data', (chunk: string) => (body += chunk));
      socket.on('end', () => {
        try {
          const value = (JSON.parse(body) as Record<string, unknown>)[ENVELOPE_INBOX_KEY];
          if (typeof value === 'string' && value !== '') inbox = value;
        } catch {
          // Scored as no hand-back.
        }
      });
      socket.on('error', () => undefined);
    });
    try {
      d.writeSettings({}, (settings) => {
        settings.hooks['SessionStart']?.[0]?.hooks.push({
          type: 'command',
          command: `export ${SOCKET_ENV}=${shellQuote(start.path)}; ${SESSION_START_COMMAND}`,
          async: true,
        });
        settings['permissions'] = { deny: [...DENIED_TOOLS] };
      });
      d.extraEnv = { [SESSION_ENV]: randomUUID() };
      const id = randomUUID();
      d.mark('id', id);
      const launchedAt = now();
      // The background agent's folder, trusted already: a new one would add a folder-trust entry to `~/.claude.json`.
      const session = d.launch(
        ['--session-id', id, '--permission-mode', 'auto'],
        'A',
        {},
        join(dirname(d.cwd), 'check-background-agent'),
      );
      d.mark('pid', session.pid);
      await d.ready(session, launchedAt, id);
      const deadline = now() + 5000;
      while (inbox === '' && now() < deadline) await delay(100);
      if (inbox === '') throw new Error('no inbox reported at SessionStart');
      const postAt = now();
      d.mark('postAt', postAt);
      await postToInbox(inbox, {
        id: randomUUID(),
        from: { id: 'canopy-e1-sender', name: INBOX_SENDER, repo: 'canopy-e1', branch: 'main' },
        text: "A probe from pnpm e1 checks: use the Agent tool to launch an Explore agent with this task: 'Do not use any tools. Reply with just the word ok.' Do not wait for it or check on it. Reply with just the word started.",
      });
      // The message's turn, then the agent's end as the session's own prompts: the hand-back and its notification.
      const machine = (p: HookPayload): boolean =>
        p.hook_event_name === 'UserPromptSubmit' &&
        /^<(cross-session-message|agent-message|task-notification)/.test(
          (p.prompt ?? '').trimStart(),
        );
      let since = postAt;
      let wait = 30_000;
      for (;;) {
        const prompt = await d.hook(machine, since, wait).catch(() => undefined);
        if (prompt === undefined) break;
        since = (await d.hook((p) => p.hook_event_name === 'Stop', prompt.at)).at;
        // After the message's turn the agent may still run; after its hand-back only a notification may follow (in
        // auto mode none did, in the trial).
        wait = (prompt.payload.prompt ?? '').trimStart().startsWith('<cross-session-message')
          ? 60_000
          : 10_000;
      }
      d.mark('endAt', now());
      await d.exit(session);
    } finally {
      start.close();
    }
  },

  /**
   * The file each edit tool names at its `PreToolUse` (sprint 5.12, P2): a `Write`, an `Edit` and a `NotebookEdit`,
   * in `acceptEdits` mode. In `check-background`'s folder, trusted already: a new one would add a folder-trust entry
   * to `~/.claude.json`. The notebook is written first, as `NotebookEdit` edits only one that exists, and is read
   * first: on 2.1.345 a `NotebookEdit` of a file not yet read, or with no cell id, is refused before its `PreToolUse`.
   * `NotebookEdit` is a deferred tool there, loaded with `ToolSearch`.
   */
  async 'edit-paths'(d) {
    const folder = join(dirname(d.cwd), 'check-background');
    mkdirSync(folder, { recursive: true });
    rmSync(join(folder, 'e1-edit.txt'), { force: true });
    writeFileSync(
      join(folder, 'e1-edit.ipynb'),
      JSON.stringify({
        cells: [
          {
            cell_type: 'code',
            metadata: {},
            source: ['print(1)'],
            outputs: [],
            execution_count: null,
          },
        ],
        metadata: {},
        nbformat: 4,
        nbformat_minor: 5,
      }),
    );
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    // `acceptEdits`: no edit prompt to answer (`turn` knows only a command's), and the same `PreToolUse`.
    const session = d.launch(
      ['--session-id', id, '--permission-mode', 'acceptEdits'],
      'A',
      {},
      folder,
    );
    d.mark('pid', session.pid);
    await d.ready(session, launchedAt, id);
    const { typedAt, stop } = await d.turn(
      session,
      'Use the Write tool to create e1-edit.txt containing the word one. Then use the Edit tool to change one to two in it. Then use the Read tool to read e1-edit.ipynb, and the NotebookEdit tool to replace the source of its first cell with print(2). Use no other tools. Reply with just the word done.',
    );
    d.mark('typedAt', typedAt);
    d.mark('stopAt', stop.at);
    await delay(1500);
    await d.exit(session);
  },

  /**
   * Esc 20 ms after Enter (sprint 1.6 trial: at 50 ms the registry went `busy` → `idle` before the prompt's hook
   * arrived, and at 120 ms after it; this run's first try, at 50 ms, after it too, so 20 ms). Esc
   * before any output puts the prompt back in the input box, so the session is ended with a signal, not `/exit`.
   */
  async 'esc-early'(d) {
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    const session = d.launch(['--session-id', id], 'A');
    d.mark('pid', session.pid);
    await d.ready(session, launchedAt, id);
    session.press('Count from 1 to 300, one number per line, with no other text.');
    await delay(300);
    d.mark('enterAt', now());
    session.press('\r');
    await delay(20);
    d.mark('escAt', now());
    session.press('\x1b');
    await delay(4000);
    session.kill('SIGTERM');
    await session.waitForExit(10_000).catch(() => {
      session.kill('SIGKILL');
    });
  },

  /** What the prompt makes of a dropped path, pasted or typed (sprint 2.9 trial). Typed and cleared: no tokens. */
  async paste(d) {
    // A 1-pixel PNG, and a file whose folder has a space.
    writeFileSync(join(d.cwd, 'dot.png'), Buffer.from(DOT_PNG, 'base64'));
    mkdirSync(join(d.cwd, 'notes dir'), { recursive: true });
    writeFileSync(join(d.cwd, 'notes dir', 'a file.md'), '# A\n');
    const id = randomUUID();
    const start = now();
    const session = d.launch(['--session-id', id], 'paste');
    await d.ready(session, start, id);
    const promptLine = () => {
      const line =
        session
          .screen()
          .split('\n')
          .find((l) => SCREEN.ready.test(l)) ?? '';
      // Only what the check reads: the folder, which names this machine's temporary folder, is left out.
      return line.split(d.cwd).join('<cwd>').trim();
    };
    const tries: readonly (readonly [string, string])[] = [
      ['pastedImage', `\x1b[200~${d.cwd}/dot.png \x1b[201~`],
      ['typedImage', `${d.cwd}/dot.png `],
      ['pastedEscaped', `\x1b[200~${d.cwd}/notes\\ dir/a\\ file.md \x1b[201~`],
    ];
    for (const [key, keys] of tries) {
      session.press(keys);
      await delay(1500);
      d.mark(key, promptLine());
      // Cleared, never submitted: ctrl-u twice (an image chip and the text before it).
      session.press('\x15');
      await delay(400);
      session.press('\x15');
      await delay(800);
    }
    await d.exit(session);
  },

  // Sprint 2.11.

  /**
   * The status line's `pr` (sprint 2.11 trial): run in a checkout on a branch with an open pull request, the harness's
   * own by default (`E1_PR_DIR` to point elsewhere). `gh`'s view of the branch's PR is marked first, so the check can
   * compare and WARN when there is none. A status line every 2 s shows whether `pr` comes before any turn.
   */
  async pr(d) {
    d.cwd = process.env['E1_PR_DIR'] ?? repoTop();
    d.mark('ghPr', ghPr(d.cwd));
    d.writeSettings({ refreshInterval: 2 });
    const id = randomUUID();
    const launchedAt = now();
    const session = d.launch(['--session-id', id], 'A');
    await d.ready(session, launchedAt, id);
    d.mark('readyAt', now());
    await delay(15_000);
    d.mark('promptAt', now());
    const { stop } = await d.turn(session, 'Reply with just the word ok.');
    d.mark('stopAt', stop.at);
    await delay(6000);
    await d.exit(session);
  },

  /**
   * An automatic compaction (sprint 2.11 trial): a session with the smallest auto-compact window Claude Code takes
   * reads filler files, one a turn, until `PreCompact` comes with `trigger: auto`; then one more turn. The status
   * line's last % before it is where the session compacts.
   */
  async autocompact(d) {
    const window = process.env['E1_AUTOCOMPACT_WINDOW'] ?? String(AUTOCOMPACT_WINDOW);
    d.extraEnv = { CLAUDE_CODE_AUTO_COMPACT_WINDOW: window };
    d.mark('window', Number(window));
    for (let i = 1; i <= AUTOCOMPACT_MAX_TURNS; i++) {
      writeFileSync(join(d.cwd, `filler-${String(i)}.txt`), filler(i));
    }
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    const session = d.launch(['--session-id', id], 'A');
    await d.ready(session, launchedAt, id);
    const compacted = (since: number) =>
      d
        .eventsSince(since)
        .some((e) => e.payload.hook_event_name === 'PreCompact' && e.payload.trigger === 'auto');
    for (let i = 1; i <= AUTOCOMPACT_MAX_TURNS; i++) {
      const { typedAt, stop } = await d.turn(
        session,
        `Use the Read tool to read filler-${String(i)}.txt in full, then reply with just its last line.`,
      );
      d.mark(`turn${String(i)}At`, typedAt);
      d.mark(`stop${String(i)}At`, stop.at);
      if (compacted(launchedAt)) {
        d.mark('compactTurn', i);
        break;
      }
    }
    await delay(1500);
    const { stop } = await d.turn(session, 'Reply with just the word ok.');
    d.mark('afterStopAt', stop.at);
    await delay(3000);
    await d.exit(session);
  },
  // Sprint 5.8: issues in Plans.
  issues: issuesDrive,
  // T5-66: `gh`'s telemetry with Canopy's environment.
  'gh-telemetry': ghTelemetryDrive,
  // Sprint 7.4 (P7): the flags and fields a full-auto lead's `merge` passes `gh` and `glab`.
  'gh-merge': ghMergeDrive,
  // Sprint 7.4 (P1 (b), P5): a lead's `propose` on Canopy's notice of a worker's dialog.
  'lead-propose': leadProposeDrive,
  // Sprint 5.3: the workflow plugin.
  ...PLUGIN_DRIVES,

  // Sprint 2.12: a published artifact. Live only when asked (`LIVE_ONLY` in checks.ts).
  ...ARTIFACT_DRIVES,

  // Sprint 5.4: the session API, and a session's name and inbox.
  ...SESSION_API_DRIVES,

  // Sprint 5.6: messages posted to a session's inbox.
  ...INBOX_DRIVES,

  // T5-96: a session's tool list once the session API's tools change.
  ...TOOLS_CHANGED_DRIVES,

  // Sprint 7.5: the permission mode a repo's sessions start in.
  'permission-mode': permissionModeDrive,

  // T5-116: the ask line, appended to the system prompt.
  'ask-line': askLineDrive,

  // Sprint 7.8: Claude's redraw after a resize, as Fly's live terminal makes one.
  'resize-redraw': resizeRedrawDrive,

  // T7-26: a plan approved from Fly, plainly and with edits accepted, in a session started in *Manual*.
  'fly-approve': flyApproveDrive,

  // T7-21: the tool a turn runs now: in a row, at once, and in a subagent.
  'running-tool': runningToolDrive,

  // T5-140: which local settings a session in a linked worktree reads, and where its *don't ask again* goes.
  'worktree-rules': worktreeRulesDrive,

  // T5-143: a first command typed, not sent, after a failed or skipped setup. No prompt, no tokens.
  'prompt-typed': promptTypedDrive,

  // T7-66: a prompt typed while a turn runs, which Claude Code queues: during a tool call, and during a reply.
  'queued-prompt': queuedPromptDrive,

  /**
   * Which `env` a session runs with when its launch environment and the folder's two settings files set the same
   * keys (T2-26 trial on 2.1.340). Its status line, run at start, first writes what it got; no prompt, no tokens.
   * Only the variables the scenario set are written.
   */
  async 'settings-env'(d) {
    const dump = join(d.cwd, 'status-env.txt');
    rmSync(dump, { force: true });
    mkdirSync(join(d.cwd, '.claude'), { recursive: true });
    const write = (file: string, env: object) => {
      writeFileSync(join(d.cwd, '.claude', file), JSON.stringify({ env }, null, 2));
    };
    write('settings.json', SETTINGS_ENV.project);
    write('settings.local.json', SETTINGS_ENV.local);
    const names = SETTINGS_ENV_NAMES.join('|');
    d.writeSettings({}, (settings) => {
      const line = settings['statusLine'] as { command: string };
      line.command = `env | grep -E '^(${names})=' > ${shellQuote(dump)}; ${line.command}`;
    });
    d.extraEnv = SETTINGS_ENV.launch;
    const id = randomUUID();
    const at = now();
    const session = d.launch(['--session-id', id], 'A');
    await d.ready(session, at, id);
    await d.statusAfter(id, at);
    const seen = new Map<string, string>();
    if (existsSync(dump)) {
      for (const row of readFileSync(dump, 'utf8').split('\n')) {
        const eq = row.indexOf('=');
        if (eq > 0) seen.set(row.slice(0, eq), row.slice(eq + 1));
      }
    }
    d.mark('dumped', existsSync(dump) ? 'yes' : 'no');
    for (const name of SETTINGS_ENV_NAMES) d.mark(`env.${name}`, seen.get(name) ?? 'unset');
    await d.exit(session);
  },

  /**
   * When typed text reaches Claude's input (sprint 5.2 trial), as Canopy types a prompt started from the plan: not
   * while the folder-trust prompt shows, where the registry entry is missing; on the entry's first status, which
   * comes once the input box is drawn. Typed and cleared, never submitted: no tokens.
   */
  async ready(d) {
    // Letters only. The trial's text with digits was dropped by the trust prompt too, but should a later version let
    // a digit pick an option there, this one can't trust the fresh folder.
    const text = 'Work on a test of when text lands';

    // A folder Claude Code has never seen, made for this run and never trusted: the session is killed at the prompt,
    // so nothing is written to the user's trusted folders.
    const fresh = mkdtempSync(join(tmpdir(), 'canopy-e1-fresh-'));
    try {
      const first = d.launch([], 'fresh', {}, fresh);
      d.mark('freshPid', first.pid);
      await first.waitForScreen((s) => SCREEN.trust.test(s) || SCREEN.ready.test(s), 30_000);
      const trusted = !SCREEN.trust.test(first.screen());
      d.mark('freshTrust', trusted ? 'no prompt' : 'prompt');
      await delay(1000);
      first.press(text);
      await delay(1500);
      d.mark(
        'freshAfterTyping',
        first.exitedAt !== undefined
          ? 'exited'
          : SCREEN.trust.test(first.screen())
            ? 'trust prompt still shown'
            : 'trust prompt gone',
      );
      d.mark('freshEndAt', now());
      first.kill('SIGTERM');
      await first.waitForExit(10_000).catch(() => {
        first.kill('SIGKILL');
      });
    } finally {
      rmSync(fresh, { recursive: true, force: true });
    }

    // The scenario's own folder, trusted on its first run as every scenario's is: the text goes in the moment the
    // entry first appears, as main types it (the adapter's ready signal).
    const session = d.launch([], 'trusted');
    d.mark('trustedPid', session.pid);
    // The screen update that first drew the input box, the trust prompt gone.
    const inputBox = session.waitForScreen(
      (s) => SCREEN.ready.test(s) && !SCREEN.trust.test(s),
      60_000,
    );
    let stop: (() => void) | undefined;
    const typed = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => {
        stop?.();
        reject(new Error('the registry entry never appeared'));
      }, 30_000);
      stop = watchRegistry(
        session.pid,
        'ready-probe',
        d.scenario,
        (record) => {
          if (record.status === 'missing') return;
          session.press(text);
          clearTimeout(timer);
          stop?.();
          resolve(now());
        },
        20,
      );
    });
    const [inputBoxAt, typedAt] = await Promise.all([
      inputBox,
      typed,
      waitReady(session, (m) => {
        d.log(m);
      }),
    ]);
    d.mark('typedAt', typedAt);
    d.mark('inputBoxAt', inputBoxAt);
    await delay(1500);
    // Only what the check reads: the line with the input box.
    d.mark(
      'promptLine',
      (
        session
          .screen()
          .split('\n')
          .find((l) => SCREEN.ready.test(l)) ?? ''
      ).trim(),
    );
    // Cleared, never submitted.
    session.press('\x15');
    await delay(800);
    await d.exit(session);
  },

  /**
   * An ask's first command as `claude`'s own prompt argument (sprint 5.21, P1, P8): last, after the user's extra
   * arguments and a `--`, as the adapter's `claudeArgs` builds it, with nothing typed. Three ~600-character plugin
   * commands at once, as one `start_sessions` ask's, behind `--add-dir <folder>`, a flag of several values that would
   * take the prompt without the `--`; and a plain prompt starting with `-`. One short turn each, four in all.
   */
  /**
   * T1-18: the folder-trust prompt, which the adapter reads from the output to light *needs you*, since nothing else
   * says it shows. First in a repo Claude Code has never seen, made for this run, answered *No, exit* (only while that
   * option is the one selected) and deleted: never trusted, and nothing written (T1-18's trial). Then in the
   * scenario's own folder, trusted on its first run as every scenario's is, where the words must not show before the
   * session's `SessionStart`. No prompt is sent.
   */
  async trust(d) {
    const fresh = mkdtempSync(join(tmpdir(), 'canopy-e1-fresh-'));
    try {
      // A repo of its own: a parent folder's trust doesn't reach a repo inside it (sprint 5.2 retro).
      spawnSync('git', ['init', '-q', fresh]);
      d.mark('freshLaunchAt', now());
      const first = d.launch([], 'fresh', {}, fresh);
      d.mark('freshPid', first.pid);
      let output = '';
      let wordsAt = -1;
      first.onOutput((data, at) => {
        if (wordsAt >= 0) return;
        output = (output + data).slice(-TRUST_TAIL);
        if (showsTrustPrompt(output)) wordsAt = at;
      });
      const shownAt = await first.waitForScreen(
        (s) => SCREEN.trust.test(s) || SCREEN.ready.test(s),
        30_000,
      );
      d.mark('freshTrust', SCREEN.trust.test(first.screen()) ? 'prompt' : 'no prompt');
      d.mark('freshShownAt', shownAt);
      // Long enough for anything a start sends: a trusted folder's entry and SessionStart came within 0.35 s.
      await delay(3000);
      d.mark('freshWordsAt', wordsAt);
      d.mark('freshHoldEndAt', now());
      if (/❯ No, exit/.test(first.screen())) {
        first.press('\r');
        d.mark('freshAnswerAt', now());
        d.mark('freshExitAt', await first.waitForExit(10_000).catch(() => -1));
        d.mark('freshExitCode', first.exitCode ?? -1);
        d.mark('freshExitWords', /isn't trusted/.test(first.screen()) ? 'yes' : 'no');
      }
      if (first.exitedAt === undefined) {
        first.kill('SIGTERM');
        await first.waitForExit(10_000).catch(() => {
          first.kill('SIGKILL');
        });
      }
    } finally {
      rmSync(fresh, { recursive: true, force: true });
    }

    // The scenario's folder: trusted by the first launch on a first run, then measured on a second.
    const setup = d.launch([], 'setup');
    await d.ready(setup, now());
    await d.exit(setup);
    const at = now();
    d.mark('trustedLaunchAt', at);
    const session = d.launch([], 'trusted');
    d.mark('trustedPid', session.pid);
    // Set from the output listener: an object, so the reads below aren't narrowed to the initial values.
    const seen = { output: '', words: false, started: false };
    session.onOutput((data) => {
      if (seen.started || seen.words) return;
      seen.output = (seen.output + data).slice(-TRUST_TAIL);
      seen.words = showsTrustPrompt(seen.output);
    });
    const start = await d.hook((p) => p.hook_event_name === 'SessionStart', at, 30_000);
    seen.started = true;
    d.mark('trustedStartAt', start.at);
    d.mark('trustedWords', seen.words ? 'yes' : 'no');
    await session.waitForScreen((s) => SCREEN.ready.test(s), 30_000);
    await delay(500);
    await d.exit(session);
  },

  async 'prompt-argument'(d) {
    const probe = probePlugin(d.runDir);
    const plugins = ['--plugin-dir', CANOPY_PLUGIN, '--plugin-dir', probe];
    await Promise.all(
      PROMPT_ARGUMENT_SKILLS.map((form, i) =>
        promptArgument(d, form, slashCommand(i + 1), [...plugins, '--add-dir', d.cwd]),
      ),
    );
    await promptArgument(d, 'plain', '- Reply with only the word OK.', []);
  },

  /**
   * Sprint 7.3 (P1, P2): Canopy's own session, in a folder of its own that isn't a git repo, as
   * `<app data>/canopy-session/` is; here the scenario's stable folder, never `git init`ed. The first start meets the
   * folder-trust prompt only on the scenario's first run: held 3 s for the registry's reads, then answered once, as
   * the user does on the card. A word is said, the session quits, and `--resume <id>` in the same folder, as Canopy
   * relaunched starts it, must meet no prompt and recall the word. Two short turns.
   */
  async canopy(d) {
    const id = randomUUID();
    d.mark('idA', id);
    const firstAt = now();
    d.mark('firstAt', firstAt);
    const a = d.launch(['--session-id', id], 'A');
    d.mark('pidA', a.pid);
    await a.waitForScreen((s) => SCREEN.trust.test(s) || SCREEN.ready.test(s), 30_000);
    const prompted = SCREEN.trust.test(a.screen());
    d.mark('firstTrust', prompted ? 'prompt' : 'no prompt');
    if (prompted) await delay(3000);
    d.mark('firstHoldEndAt', now());
    await d.ready(a, firstAt, id);
    await d.turn(a, `Remember the word ${CANOPY_WORD} for later. Reply with just the word ok.`);
    await d.exit(a);

    const resumeAt = now();
    d.mark('resumeAt', resumeAt);
    const b = d.launch(['--resume', id], 'B');
    d.mark('pidB', b.pid);
    await b.waitForScreen((s) => SCREEN.trust.test(s) || SCREEN.ready.test(s), 30_000);
    d.mark('secondTrust', SCREEN.trust.test(b.screen()) ? 'prompt' : 'no prompt');
    await d.ready(b, resumeAt, id);
    // The reply from the turn's `Stop`: the screen shows the first start's prompt with the word too.
    const { stop } = await d.turn(
      b,
      'Which word did I ask you to remember? Reply with just that word.',
    );
    const reply = (stop.payload as unknown as Record<string, unknown>)['last_assistant_message'];
    d.mark('recalled', typeof reply === 'string' ? reply.trim().slice(0, 200) : 'no reply');
    await d.exit(b);
  },

  /**
   * Sprint 7.1 (P12): what Fly reads, as P2's trial measured it on 2.1.346. A permission prompt (a `touch`, approved),
   * a question (`AskUserQuestion`, its first option picked once the screen shows it), and the task tools with
   * CLAUDE_CODE_ENABLE_TODO_TOOLS=1 set for this session alone. In its own folder, trusted on its first run as every
   * scenario's is: in `check-background`'s, 2.1.346 ran the `touch` with no prompt. A plan approval is `fly-plan`'s.
   */
  async 'fly-dialogs'(d) {
    const folder = d.cwd;
    rmSync(join(folder, 'e1-fly.txt'), { force: true });
    d.extraEnv = { CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' };
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    // `default`, as `inbox-post`'s: the user's own default mode may run the `touch` with no prompt.
    const session = d.launch(['--session-id', id, '--permission-mode', 'default'], 'A', {}, folder);
    await d.ready(session, launchedAt, id);

    const bash = await d.turn(
      session,
      'Use the Bash tool to run exactly: touch e1-fly.txt. Reply with just the word done.',
    );
    d.mark('bashAt', bash.typedAt);
    d.mark('bashStopAt', bash.stop.at);

    const askedAt = now();
    await session.type(
      'Use the AskUserQuestion tool to ask me one question, "Which colour?", with the header "Colour" and two options, Red and Blue, each with a short description. Then reply with just my answer.',
    );
    await d.hook(
      (p) => p.hook_event_name === 'PermissionRequest' && p.tool_name === 'AskUserQuestion',
      askedAt,
    );
    await session.waitForScreen((s) => SCREEN.question.test(s), DIALOG_TIMEOUT);
    d.mark('questionShown', 'yes');
    await delay(500);
    session.press('\r');
    const asked = await d.hook((p) => p.hook_event_name === 'Stop', askedAt);
    d.mark('questionAt', askedAt);
    d.mark('questionStopAt', asked.at);

    const tasks = await d.turn(
      session,
      'Use your task tools: create one task with the subject "Say hi", then mark it completed. Use no other tools. Reply with just the word done.',
    );
    d.mark('tasksAt', tasks.typedAt);
    d.mark('tasksStopAt', tasks.stop.at);
    await delay(1500);
    await d.exit(session);
  },

  /**
   * T7-6: a plan approval (`ExitPlanMode`), approved on its first choice, as Fly's plan card reads it. The session
   * starts in *Manual* (`--permission-mode manual`) and is put in plan mode with Shift+Tab, as the user does and as
   * `fly-approve`'s are (T7-29): Canopy never launches `--permission-mode plan`. Claude Code
   * saves each plan under the user's `~/.claude/plans/` unless `plansDirectory` names a folder inside the project, so
   * this session's own `--settings` names `e1-plans` (no settings file every session reads). It runs in
   * `fly-dialogs`' folder, trusted already: a new one would add a folder-trust entry to `~/.claude.json`. Marks
   * whether the plan file landed there and nowhere of the user's: how many files `~/.claude/plans/` gained (a count,
   * never their names) and the keys `~/.claude.json` gained.
   */
  async 'fly-plan'(d) {
    const folder = join(dirname(d.cwd), 'check-fly-dialogs');
    mkdirSync(folder, { recursive: true }); // run alone (`--only`), before `fly-dialogs` made it
    const plans = join(folder, PLANS_DIRECTORY);
    rmSync(plans, { recursive: true, force: true });
    d.writeSettings({}, (settings) => {
      settings['plansDirectory'] = PLANS_DIRECTORY;
    });
    const userPlans = join(homedir(), '.claude', 'plans');
    const userPlansBefore = filesIn(userPlans);
    const keysBefore = claudeJsonKeys();
    const id = randomUUID();
    d.mark('id', id);
    const launchedAt = now();
    const session = d.launch(['--session-id', id, '--permission-mode', 'manual'], 'A', {}, folder);
    await d.ready(session, launchedAt, id);
    d.mark('footers', JSON.stringify(await toPlanMode(session, 'A')));

    const planAt = now();
    await session.type(
      'Make a one-line plan to reply with the word done, and ask me to approve it. Use no tools but the plan file and ExitPlanMode.',
    );
    const request = await d.hook(
      (p) => p.hook_event_name === 'PermissionRequest' && p.tool_name === 'ExitPlanMode',
      planAt,
    );
    d.mark('planAt', planAt);
    // The approval shows while the hook is out; its first choice approves.
    await session.waitForScreen((s) => PLAN_APPROVAL.test(s), DIALOG_TIMEOUT);
    d.mark('planShown', 'yes');
    await delay(500);
    session.press('\r');
    const stop = await d.hook((p) => p.hook_event_name === 'Stop', request.at);
    d.mark('planStopAt', stop.at);
    const path = (request.payload as unknown as Record<string, unknown>)['tool_input'];
    const planFilePath = isRecordValue(path) ? path['planFilePath'] : undefined;
    d.mark(
      'planFile',
      typeof planFilePath !== 'string'
        ? 'none'
        : dirname(realpathOrSelf(planFilePath)) === realpathOrSelf(plans)
          ? 'in the folder'
          : 'elsewhere',
    );
    d.mark('folderPlans', filesIn(plans).length);
    await delay(1500);
    await d.exit(session);
    d.mark('userPlansAdded', filesIn(userPlans).filter((f) => !userPlansBefore.includes(f)).length);
    const keysAfter = claudeJsonKeys();
    d.mark('keysAdded', JSON.stringify(keysAfter.filter((k) => !keysBefore.includes(k))));
  },

  /**
   * Sprint 7.2 (P10): Fly's answers, the shipped way, as P1 measured them on 2.1.347. Canopy's answering hook
   * (`ANSWER_COMMAND`, a day's timeout) runs beside the scenario's forwarder; its socket is served by Canopy's own
   * listener (`listenForHooks`), each reply is the adapter's (`answerRequest`), and each prompt is sent by `sendPrompt`.
   * Session A, in `default` mode: a `touch` allowed with a session rule Claude offered (`addDirectories` and
   * `setMode` for a `touch` in every saved run on 2.1.346–2.1.347; `setMode` is never picked here); a question answered with a pick and typed text; and while the question waits, one waiting hook's
   * processes and CPU over a minute (P12). Session B, in *Manual* put in plan mode with Shift+Tab as `fly-approve`'s
   * (T7-29): a plan sent back with feedback, then approved
   * with edits accepted, after which its file is written with no prompt. In `fly-dialogs`' folder, trusted already;
   * `~/.claude.json`'s keys, the folder's settings files and `~/.claude/plans/` are read before and after.
   */
  async 'fly-answer'(d) {
    const folder = join(dirname(d.cwd), 'check-fly-dialogs');
    mkdirSync(folder, { recursive: true }); // run alone (`--only`), before `fly-dialogs` made it
    for (const file of ['e1-answer-1.txt', 'e1-plan-done.txt']) {
      rmSync(join(folder, file), { force: true });
    }
    rmSync(join(folder, PLANS_DIRECTORY), { recursive: true, force: true });
    const settingsFiles = () =>
      ['settings.json', 'settings.local.json']
        .map((file) => {
          try {
            return readFileSync(join(folder, '.claude', file), 'utf8');
          } catch {
            return '';
          }
        })
        .join('\0');
    const settingsBefore = settingsFiles();
    const keysBefore = claudeJsonKeys();
    const userPlans = join(homedir(), '.claude', 'plans');
    const userPlansBefore = filesIn(userPlans);

    // The answering hook's own socket, short enough for a Unix socket's path, served as main serves it. Canopy's hook
    // and the harness's forwarder both name `CANOPY_HOOK_SOCKET`: what isn't an answering hook goes on to the harness.
    const dir = mkdtempSync(join(tmpdir(), 'e1a-'));
    const held: Held[] = [];
    const harness = d.hookSocket;
    const listener = await listenForHooks(join(dir, 'a.sock'), (payload, connection) => {
      const hook = payload['hook'];
      if (payload[ENVELOPE_ANSWER_KEY] !== 1 || !isRecordValue(hook)) {
        const onward = connect(harness, () => {
          onward.end(`${JSON.stringify(payload)}\n`);
        });
        onward.on('error', () => undefined);
        return;
      }
      held.push({
        at: now(),
        secret: payload[ENVELOPE_SECRET_KEY],
        hook,
        waiter: connection.hold(),
      });
    });
    const secret = randomBytes(32).toString('hex');
    try {
      d.extraEnv = {
        [SOCKET_ENV]: listener.socketPath,
        [SESSION_ENV]: 'e1-fly-answer',
        [API_SECRET_ENV]: secret,
      };
      d.writeSettings({}, (settings) => {
        withAnsweringHook(settings, ANSWER_COMMAND, ANSWER_TIMEOUT_S);
        settings['plansDirectory'] = PLANS_DIRECTORY;
      });

      /** The next answering hook for `tool` from `since` on. */
      const heldFor = async (tool: string, since: number): Promise<Held> => {
        const deadline = now() + TURN_TIMEOUT;
        for (;;) {
          const found = held.find((h) => h.at >= since && h.hook['tool_name'] === tool);
          if (found !== undefined) return found;
          if (now() > deadline) throw new Error(`no answering hook for ${tool}`);
          await delay(50);
        }
      };
      const sends: { outcome: string; exact: boolean }[] = [];
      /** Sends `text` as a card's prompt is sent (P7). */
      const send = async (session: PtySession, text: string): Promise<number> => {
        const sentAt = now();
        const submitted = (ms: number) =>
          d
            .hook((p) => p.hook_event_name === 'UserPromptSubmit', sentAt, ms)
            .then(
              () => true,
              () => false,
            );
        const outcome = await sendPrompt(
          (data) => {
            session.press(data);
            return session.exitedAt === undefined;
          },
          text,
          submitted,
        );
        const ups = d
          .eventsSince(sentAt)
          .find((e) => e.payload.hook_event_name === 'UserPromptSubmit');
        const prompt =
          ups === undefined
            ? undefined
            : (ups.payload as unknown as Record<string, unknown>)['prompt'];
        sends.push({ outcome, exact: prompt === text });
        return sentAt;
      };
      const reply = (h: Held, choice: FlyChoice): number => {
        const output = answerRequest(h.hook)?.reply(choice);
        if (output === undefined) throw new Error(`no reply for ${JSON.stringify(choice)}`);
        const at = now();
        h.waiter.reply(output);
        return at;
      };

      // Session A: a permission with a session rule, then a question, with one waiting hook's cost.
      const id = randomUUID();
      d.mark('id', id);
      let launchedAt = now();
      const a = d.launch(['--session-id', id, '--permission-mode', 'default'], 'A', {}, folder);
      await d.ready(a, launchedAt, id);

      const bashAt = await send(
        a,
        'Use the Bash tool to run exactly: touch e1-answer-1.txt. Reply with just the word done.',
      );
      d.mark('bashAt', bashAt);
      const bash = await heldFor('Bash', bashAt);
      const suggestions = bash.hook['permission_suggestions'];
      const types = Array.isArray(suggestions)
        ? suggestions.map((x) => (isRecordValue(x) ? String(x['type']) : ''))
        : [];
      d.mark('suggestionTypes', JSON.stringify(types));
      // A rule for this session: Claude's own `addRules` if offered, else its `addDirectories`; never a mode.
      const index = ['addRules', 'addDirectories'].map((t) => types.indexOf(t)).find((i) => i >= 0);
      const offered = answerRequest(bash.hook)?.rules ?? [];
      const rule = offered.find((r) => r.index === index);
      d.mark('bashChoice', rule === undefined ? 'allow' : (types[rule.index] ?? ''));
      d.mark('secretSent', bash.secret === secret ? 'yes' : 'no');
      const bashRepliedAt = reply(
        bash,
        rule === undefined ? { kind: 'allow' } : { kind: 'rule', index: rule.index },
      );
      d.mark('bashRepliedAt', bashRepliedAt);
      const bashStop = await d.hook((p) => p.hook_event_name === 'Stop', bashRepliedAt);
      d.mark('bashStopAt', bashStop.at);
      d.mark('file1', existsSync(join(folder, 'e1-answer-1.txt')) ? 'made' : 'missing');

      const questionAt = await send(
        a,
        'Use the AskUserQuestion tool to ask me one question, "Which colour?", with the header "Colour" and two options, Red and Blue, each with a short description. Then reply with just my answer.',
      );
      d.mark('questionAt', questionAt);
      const question = await heldFor('AskUserQuestion', questionAt);
      // P12: the one hook waiting, its processes and their CPU over a minute.
      const costBefore = answeringHookCost(a.pid);
      await delay(60_000);
      const costAfter = answeringHookCost(a.pid);
      d.mark('hookProcesses', costAfter.count);
      d.mark('hookCpuMs', costAfter.cpuMs - costBefore.cpuMs);
      d.mark('hookRssKb', costAfter.rssKb);
      d.mark('hookStillWaiting', question.waiter.closed ? 'no' : 'yes');
      const questionRepliedAt = reply(question, {
        kind: 'answers',
        answers: [{ picks: ['Blue'], typed: 'a little darker' }],
      });
      d.mark('questionRepliedAt', questionRepliedAt);
      const questionStop = await d.hook((p) => p.hook_event_name === 'Stop', questionRepliedAt);
      d.mark('questionStopAt', questionStop.at);
      await delay(1500);
      await d.exit(a);

      // Session B: a plan sent back with feedback, then approved with edits accepted.
      const idB = randomUUID();
      d.mark('idB', idB);
      launchedAt = now();
      const b = d.launch(['--session-id', idB, '--permission-mode', 'manual'], 'B', {}, folder);
      await d.ready(b, launchedAt, idB);
      d.mark('footersB', JSON.stringify(await toPlanMode(b, 'B')));
      const planAt = await send(
        b,
        'Make a one-line plan to create the file e1-plan-done.txt containing hi, and ask me to approve it. Use no tools but the plan file and ExitPlanMode.',
      );
      d.mark('planAt', planAt);
      const first = await heldFor('ExitPlanMode', planAt);
      const feedbackAt = reply(first, {
        kind: 'keep-planning',
        feedback: 'Add a first step: reply with the word ready.',
      });
      d.mark('feedbackAt', feedbackAt);
      const again = await heldFor('ExitPlanMode', feedbackAt);
      d.mark('replanAt', again.at);
      const planInput = again.hook['tool_input'];
      const planText = isRecordValue(planInput) ? planInput['plan'] : undefined;
      d.mark(
        'replanHasFeedback',
        typeof planText === 'string' && /ready/i.test(planText) ? 'yes' : 'no',
      );
      const approvedAt = reply(again, { kind: 'approve-edits' });
      d.mark('approvedAt', approvedAt);
      const planStop = await d.hook((p) => p.hook_event_name === 'Stop', approvedAt);
      d.mark('planStopAt', planStop.at);
      d.mark('planFileMade', existsSync(join(folder, 'e1-plan-done.txt')) ? 'made' : 'missing');
      d.mark(
        'askedAfterApproval',
        JSON.stringify(held.filter((h) => h.at > approvedAt).map((h) => h.hook['tool_name'])),
      );
      await delay(1500);
      await d.exit(b);

      d.mark('sends', JSON.stringify(sends));
      d.mark('heldLeftOpen', held.filter((h) => !h.waiter.closed).length);
    } finally {
      await listener.close();
      rmSync(dir, { recursive: true, force: true });
    }
    d.mark('settingsChanged', settingsFiles() === settingsBefore ? 'no' : 'yes');
    d.mark('userPlansAdded', filesIn(userPlans).filter((f) => !userPlansBefore.includes(f)).length);
    const keysAfter = claudeJsonKeys();
    d.mark('keysAdded', JSON.stringify(keysAfter.filter((k) => !keysBefore.includes(k))));
  },
};

/** An answering hook held open by the scenario's listener: its request, and the connection to reply on (7.2). */
interface Held {
  readonly at: number;
  readonly secret: unknown;
  readonly hook: Record<string, unknown>;
  readonly waiter: HookWaiter;
}

/** What one waiting answering hook costs (sprint 7.2, P12): its processes under `claudePid`, their CPU and memory. */
function answeringHookCost(claudePid: number): { count: number; cpuMs: number; rssKb: number } {
  const out = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,time=,rss=,command='], { encoding: 'utf8' });
  const rows = out.stdout.split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.*)$/.exec(line);
    if (m === null) return [];
    const [, pid, ppid, time, rss, command] = m;
    return [
      {
        pid: Number(pid),
        ppid: Number(ppid),
        time: time ?? '',
        rss: Number(rss),
        command: command ?? '',
      },
    ];
  });
  const below = (roots: ReadonlySet<number>) => {
    const found = new Set(roots);
    for (let grew = true; grew;) {
      grew = false;
      for (const r of rows) {
        if (found.has(r.ppid) && !found.has(r.pid)) {
          found.add(r.pid);
          grew = true;
        }
      }
    }
    return found;
  };
  // The hook's `sh` carries the envelope's key in its command; its forks, `nc` and `sleep` are below it.
  const session = below(new Set([claudePid]));
  const roots = rows.filter((r) => session.has(r.pid) && r.command.includes(ENVELOPE_ANSWER_KEY));
  const hook = below(new Set(roots.map((r) => r.pid)));
  const mine = rows.filter((r) => hook.has(r.pid));
  // `ps`' time: [[dd-]hh:]mm:ss.cc
  const ms = (time: string) =>
    time
      .replace(/^(\d+)-/, (_m, days: string) => `${String(Number(days) * 24)}:`)
      .split(':')
      .reduce((total, part) => total * 60 + Number(part), 0) * 1000;
  return {
    count: mine.length,
    cpuMs: Math.round(mine.reduce((total, r) => total + ms(r.time), 0)),
    rssKb: mine.reduce((total, r) => total + r.rss, 0),
  };
}

/** The folder `fly-plan`'s session saves its plan in, inside its own folder (T7-6). */
const PLANS_DIRECTORY = 'e1-plans';
/** A plan approval's question on 2.1.346 (T7-6's trial), above its three choices. */
const PLAN_APPROVAL = /Would you like to proceed\?/;

/** A folder's file names, or none when it doesn't exist. */
function filesIn(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function realpathOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Launches `claude` with `text` as its prompt argument after `extra` and a `--`, types nothing, and marks whether one
 * turn ran it whole, what the screen replied, and the order of its start: the registry entry's statuses and the hooks,
 * by milliseconds from the launch, which the e2e fake replays (sprint 5.21).
 */
async function promptArgument(
  d: Driver,
  form: string,
  text: string,
  extra: readonly string[],
): Promise<void> {
  const id = randomUUID();
  const at = now();
  const session = d.launch(['--session-id', id, ...extra, '--', text], form);
  const statuses: { at: number; status: string }[] = [];
  const stop = watchRegistry(
    session.pid,
    `${form}-order`,
    d.scenario,
    (record) => statuses.push({ at: record.at, status: record.status }),
    20,
  );
  // A new folder's trust prompt comes first (T5-50's trial): accepted here, as a user would.
  await waitReady(session, (m) => {
    d.log(m);
  });
  const submit = await d
    .hook((p) => p.hook_event_name === 'UserPromptSubmit' && p.session_id === id, at, 60_000)
    .catch(() => undefined);
  if (submit === undefined) {
    stop();
    d.mark(`${form}.submitted`, 'no');
    d.mark(`${form}.line`, screenTail(session));
    session.kill('SIGTERM');
    await session.waitForExit(10_000).catch(() => {
      session.kill('SIGKILL');
    });
    return;
  }
  d.mark(`${form}.submitted`, 'yes');
  const prompt = submit.payload.prompt ?? '';
  d.mark(
    `${form}.whole`,
    prompt === text
      ? 'whole'
      : `differs: ${String(prompt.length)} of ${String(text.length)} chars, starting ${JSON.stringify(prompt.slice(0, 60))}`,
  );
  const ended = await d.hook((p) => p.hook_event_name === 'Stop' && p.session_id === id, submit.at);
  await delay(2000);
  stop();
  d.mark(`${form}.prompts`, promptsSince(d, id, at));
  d.mark(`${form}.reply`, lastReply(session) || screenTail(session));
  const hooks = d
    .eventsSince(at)
    .filter((e) => e.payload.session_id === id && e.at <= ended.at)
    .map((e) => ({ at: e.at, what: e.payload.hook_event_name }));
  d.mark(
    `${form}.order`,
    [...statuses.map((s) => ({ at: s.at, what: `registry ${s.status}` })), ...hooks]
      .sort((a, b) => a.at - b.at)
      .map((e) => `${e.what} ${String(Math.round(e.at - at))}`)
      .join(', '),
  );
  await d.exit(session);
}

/** A plugin skill's command of about 600 characters, as an ask's `/canopy:task start <id> — …` (sprint 5.21). */
function slashCommand(n: number): string {
  const words = ' alpha beta gamma delta epsilon zeta eta theta';
  let text = `/canopy-probe:probe T1-${String(n)} —`;
  while (text.length < 600) text += words;
  return text.slice(0, 600).trimEnd();
}

/** The screen's last lines, for a prompt that wasn't sent. */
function screenTail(session: PtySession): string {
  return session
    .screen()
    .split('\n')
    .filter((l) => l.trim() !== '')
    .slice(-6)
    .join(' | ')
    .slice(0, 400);
}

/** How many prompts session `id` submitted since `from`. */
function promptsSince(d: Driver, id: string, from: number): number {
  return d
    .eventsSince(from)
    .filter((e) => e.payload.hook_event_name === 'UserPromptSubmit' && e.payload.session_id === id)
    .length;
}

/** The top of the git checkout the harness runs from. */
function repoTop(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: here,
    encoding: 'utf8',
  }).stdout.trim();
}

/** `gh`'s view of the branch's open PR in `folder`, as JSON, or `none` (no PR, or `gh` missing or signed out). */
function ghPr(folder: string): string {
  const r = spawnSync('gh', ['pr', 'view', '--json', 'number,url,state,isDraft,reviewDecision'], {
    cwd: folder,
    encoding: 'utf8',
  });
  return r.status === 0 ? r.stdout.trim() : `none: ${(r.stderr || r.error?.message || '').trim()}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Sprint 5.8: issues

/**
 * What `gh` and `glab` print for a public repo's issues (sprint 5.8, P1 and P10 trials), with the environment Canopy
 * gives them. No `claude`, nothing in the scenario's folder. `glab` runs with an empty config folder, so with no
 * login at all: gitlab.com lists a public project's issues to anyone. `gh` lists and views with the user's own login,
 * since it runs nothing without one; its failures use an empty config folder (logged out), a made-up `GH_TOKEN`
 * (refused), and a proxy on a closed port (offline), so the user's login is never touched.
 */
async function issuesDrive(d: Driver): Promise<void> {
  const empty = mkdtempSync(join(tmpdir(), 'canopy-e1-issues-'));
  const base: Record<string, string> = {
    GH_NO_UPDATE_NOTIFIER: '1',
    GH_PROMPT_DISABLED: '1',
    GLAB_CHECK_UPDATE: 'false',
    NO_COLOR: '1',
    GIT_TERMINAL_PROMPT: '0',
  };
  const offline = { HTTPS_PROXY: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9' };
  const run = (
    key: string,
    cli: string,
    args: readonly string[],
    env: Record<string, string> = {},
  ) => {
    const r = spawnSync(cli, args, {
      encoding: 'utf8',
      env: { ...process.env, ...base, ...env },
      timeout: 60_000,
      maxBuffer: 64 * 1024 * 1024,
    });
    const missing = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
    d.mark(
      key,
      missing
        ? 'missing'
        : JSON.stringify({ status: r.status, stdout: r.stdout, stderr: r.stderr }),
    );
    d.log(`${key}: ${missing ? 'missing' : `exit ${String(r.status)}`}`);
  };
  try {
    const gh = 'https://github.com/cli/cli';
    const fields = 'number,title,labels,assignees,createdAt,url';
    run('ghList', 'gh', [
      'issue',
      'list',
      '-R',
      gh,
      '--state',
      'open',
      '--limit',
      '20',
      '--json',
      fields,
    ]);
    const list = ['issue', 'list', '-R', gh, '--limit', '1', '--json', 'number'];
    run('ghLoggedOut', 'gh', list, { GH_CONFIG_DIR: empty });
    run('ghBadToken', 'gh', list, { GH_CONFIG_DIR: empty, GH_TOKEN: 'canopy-e1-not-a-token' });
    run('ghOffline', 'gh', list, offline);
    // cli/cli #2 is a closed issue, #1 a merged pull request, and 999999999 neither (P10 trial, 2026-12-09).
    for (const [key, n] of [
      ['ghViewClosed', 2],
      ['ghViewPull', 1],
      ['ghViewMissing', 999_999_999],
    ] as const) {
      d.mark(`${key}Number`, n);
      run(key, 'gh', ['issue', 'view', String(n), '-R', gh, '--json', 'number,state,url']);
    }
    const gl = 'https://gitlab.com/gitlab-org/cli';
    const noLogin = { GLAB_CONFIG_DIR: empty };
    run(
      'glabList',
      'glab',
      ['issue', 'list', '-R', gl, '--output', 'json', '--per-page', '20', '--page', '1'],
      noLogin,
    );
    run(
      'glabPageCap',
      'glab',
      ['issue', 'list', '-R', gl, '--output', 'json', '--per-page', '250', '--page', '1'],
      noLogin,
    );
    const one = ['issue', 'list', '-R', gl, '--output', 'json', '--per-page', '1'];
    run('glabBadToken', 'glab', one, { ...noLogin, GITLAB_TOKEN: 'glpat-canopy-e1-not-a-token' });
    run('glabOffline', 'glab', one, { ...noLogin, ...offline });
    // The same run as `glabList`, kept apart so the check reads its stderr for an update notice.
    run('glabQuiet', 'glab', one, noLogin);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
  await Promise.resolve();
}

// ---------------------------------------------------------------------------------------------------------------
// T5-66: gh's telemetry

/** What the user's environment may hold that would sign `gh` in, point it at a host or a proxy, or turn telemetry off. */
const GH_TELEMETRY_DROPPED: ReadonlySet<string> = new Set([
  'GH_TOKEN',
  'GITHUB_TOKEN',
  'GH_ENTERPRISE_TOKEN',
  'GITHUB_ENTERPRISE_TOKEN',
  'GH_HOST',
  'GH_CONFIG_DIR',
  'XDG_STATE_HOME',
  'DO_NOT_TRACK',
  'NO_PROXY',
  'no_proxy',
  'ALL_PROXY',
  'all_proxy',
]);

/**
 * Whether `gh` records telemetry when Canopy runs it (T5-66; T5-56 found it on by default in 2.106.1). `gh issue
 * list` with Canopy's own arguments, environment and runner, three ways, with `GH_TELEMETRY=log`, which prints the
 * payload instead of sending it: on its own (the payload shows, so `gh` still reads the variable), under `cliEnv` (no
 * payload: Canopy's `false` wins), and `gh --version`, the first-run check's form, on its own and under `cliEnv`, the
 * environment the first-run check runs it with (T5-97). `gh` is signed out: an empty config
 * folder and no token, so `issue list` stops before the network (exit 4, trial 2026-12-13) and still records its
 * event; its state folder, where it keeps a device id, is a temporary one too. Every run goes through a local proxy
 * that refuses all it's sent and notes each connection, so nothing leaves the machine and the check says if one tried.
 */
async function ghTelemetryDrive(d: Driver): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'canopy-e1-gh-telemetry-'));
  const connections: string[] = [];
  const proxy = createServer((socket) => {
    socket.on('error', () => undefined);
    socket.once('data', (data: Buffer) => {
      connections.push(data.toString('latin1').split('\r\n')[0] ?? '');
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    });
  });
  try {
    await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${String((proxy.address() as AddressInfo).port)}`;
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env))
      if (value !== undefined && !GH_TELEMETRY_DROPPED.has(key)) env[key] = value;
    Object.assign(env, {
      GH_CONFIG_DIR: join(folder, 'config'),
      XDG_STATE_HOME: join(folder, 'state'),
      HTTPS_PROXY: url,
      https_proxy: url,
      HTTP_PROXY: url,
      http_proxy: url,
      GH_PROMPT_DISABLED: '1',
      GH_TELEMETRY: 'log',
    });
    const canopy = cliEnv(env);
    d.mark('canopyTelemetry', canopy['GH_TELEMETRY'] ?? 'unset');
    const run = async (key: string, args: readonly string[], runEnv: NodeJS.ProcessEnv) => {
      const r = await runCli('gh', args, { env: runEnv, timeoutMs: 30_000 });
      d.mark(
        key,
        r.failed === 'missing'
          ? 'missing'
          : JSON.stringify({ status: r.code, stdout: r.stdout, stderr: r.stderr }),
      );
      d.log(`${key}: ${r.failed ?? `exit ${String(r.code)}`}`);
    };
    await run('logOnly', listArgs(GITHUB), env);
    await run('canopyEnv', listArgs(GITHUB), canopy);
    await run('versionLog', ['--version'], env);
    await run('versionCanopy', ['--version'], canopy);
    // A sender that outlives its `gh` would connect after it exits.
    await delay(2000);
    d.mark('connections', JSON.stringify(connections));
  } finally {
    proxy.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * Sprint 7.4 (P7): whether `gh` and `glab` still take every flag and JSON field a full-auto lead's `merge` passes them
 * (`src/main/issues/merge.ts`'s own argument lists), read from their help and from `gh`'s list of `--json` fields,
 * which it prints for `--json` with none. Signed out, in temporary config folders, under Canopy's environment, through
 * a local proxy that refuses all and notes each connection: nothing leaves the machine, no repo is touched, and the
 * merge itself is never run (P1 (a) measured it in a throwaway repo).
 */
async function ghMergeDrive(d: Driver): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'canopy-e1-gh-merge-'));
  const connections: string[] = [];
  const proxy = createServer((socket) => {
    socket.on('error', () => undefined);
    socket.once('data', (data: Buffer) => {
      connections.push(data.toString('latin1').split('\r\n')[0] ?? '');
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    });
  });
  try {
    await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${String((proxy.address() as AddressInfo).port)}`;
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env))
      if (value !== undefined && !GH_TELEMETRY_DROPPED.has(key) && !key.startsWith('GLAB_'))
        env[key] = value;
    Object.assign(env, {
      GH_CONFIG_DIR: join(folder, 'gh'),
      XDG_STATE_HOME: join(folder, 'state'),
      GLAB_CONFIG_DIR: join(folder, 'glab'),
      HTTPS_PROXY: url,
      https_proxy: url,
      HTTP_PROXY: url,
      http_proxy: url,
      GH_PROMPT_DISABLED: '1',
    });
    const canopy = cliEnv(env);
    const run = async (key: string, cli: 'gh' | 'glab', args: readonly string[]) => {
      const r = await runCli(cli, args, { env: canopy, timeoutMs: 30_000 });
      d.mark(
        key,
        r.failed === 'missing'
          ? 'missing'
          : JSON.stringify({ status: r.code, stdout: r.stdout, stderr: r.stderr }),
      );
      d.log(`${key}: ${r.failed ?? `exit ${String(r.code)}`}`);
    };
    for (const [name, cli] of [
      ['gh', 'gh'],
      ['glab', 'glab'],
    ] as const) {
      for (const command of MERGE_COMMANDS[cli]) {
        await run(`${name}Help ${command}`, cli, [...command.split(' '), '--help']);
      }
    }
    await run('ghListFields', 'gh', ['pr', 'list', '-R', GITHUB.repoUrl, '--json']);
    await run('ghViewFields', 'gh', ['pr', 'view', '1', '-R', GITHUB.repoUrl, '--json']);
    await delay(1000);
    d.mark('connections', JSON.stringify(connections));
  } finally {
    proxy.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * Sprint 7.4 (P1 (b), P5): a full-auto lead's `propose`, the shipped way. One Haiku session in `--permission-mode
 * auto`, pinned by its own `--settings` (the adapter's deny rules, `propose` allowed) and the session API's
 * `--mcp-config`, answered by a stand-in that lists the real `propose` and records each call. Canopy's notice of a
 * worker's Bash prompt, built by `noticeText` from the adapter's own request, is posted to the session's own inbox as
 * the Canopy app posts it. It calls `propose`, with no prompt and no classifier stop; the turn's cost is noted. One
 * short turn.
 */
async function leadProposeDrive(d: Driver): Promise<void> {
  d.cwd = sessionApiFolder(d);
  const canopyId = randomUUID();
  const secret = randomBytes(32).toString('hex');
  const calls: unknown[] = [];
  const methods: string[] = [];
  const answer = (socket: Socket, id: unknown, result: unknown) => {
    socket.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  };
  const api = await listenOn('api.sock', (socket) => {
    let first = true;
    lines(socket, (line) => {
      if (first) {
        first = false;
        return;
      }
      let message: { id?: unknown; method?: string; params?: Record<string, unknown> };
      try {
        message = JSON.parse(line) as typeof message;
      } catch {
        return;
      }
      const method = message.method ?? '';
      methods.push(
        method === 'tools/call' ? `tools/call ${String(message.params?.['name'])}` : method,
      );
      if (method === 'initialize') {
        answer(socket, message.id, {
          protocolVersion: message.params?.['protocolVersion'] ?? '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'canopy', version: '1' },
        });
      } else if (method === 'tools/list') {
        answer(socket, message.id, { tools: [PROPOSE_TOOL] });
      } else if (method === 'tools/call') {
        calls.push(message.params?.['arguments']);
        const text = JSON.stringify({
          proposed: 'Allow',
          note: 'Shown on the card; the user still answers, and nothing is sent to the session.',
        });
        answer(socket, message.id, { content: [{ type: 'text', text }] });
      } else if (message.id !== undefined) {
        socket.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'unknown method' } })}\n`,
        );
      }
    });
  });
  let inbox = '';
  const start = await listenOn('start.sock', (socket) => {
    let body = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => (body += chunk));
    socket.on('end', () => {
      try {
        const value = (JSON.parse(body) as Record<string, unknown>)[ENVELOPE_INBOX_KEY];
        if (typeof value === 'string' && value !== '') inbox = value;
      } catch {
        // Scored as no inbox.
      }
    });
    socket.on('error', () => undefined);
  });
  try {
    d.writeSettings({}, (settings) => {
      settings.hooks['SessionStart']?.[0]?.hooks.push({
        type: 'command',
        command: `export ${SOCKET_ENV}=${shellQuote(start.path)}; ${SESSION_START_COMMAND}`,
        async: true,
      });
      settings['permissions'] = { allow: apiAllowRules(['propose']), deny: [...DENIED_TOOLS] };
    });
    d.extraEnv = { [API_SOCKET_ENV]: api.path, [API_SECRET_ENV]: secret, [SESSION_ENV]: canopyId };
    const id = randomUUID();
    const at = now();
    const session = d.launch(
      ['--permission-mode', 'auto', '--mcp-config', apiMcpConfig(), '--session-id', id],
      'lead',
      { rows: 60 },
    );
    await d.ready(session, at, id);
    const deadline = now() + 5000;
    while (inbox === '' && now() < deadline) await delay(100);
    d.mark('inbox', inbox === '' ? 'none' : 'reported');
    if (inbox === '') throw new Error('no inbox reported at SessionStart');
    // The worker's request as the adapter builds it from a PermissionRequest, and the notice Canopy sends of it.
    const request = answerRequest({
      hook_event_name: 'PermissionRequest',
      tool_name: 'Bash',
      tool_input: {
        command: 'pnpm exec vitest run src/a.test.ts',
        description: 'Run one test file',
      },
      permission_suggestions: [
        {
          type: 'addRules',
          rules: [{ toolName: 'Bash', ruleContent: 'pnpm exec vitest run:*' }],
          behavior: 'allow',
          destination: 'session',
        },
      ],
    });
    if (request === undefined) throw new Error('the adapter built no request');
    const text = noticeText(
      'r1',
      {
        repoPath: d.cwd,
        name: 'Session 3',
        branch: 'task-t1-6-probe',
        folder: d.cwd,
        lead: { id: canopyId, name: 'Session 1' },
      },
      request,
    );
    d.mark('noticeBytes', Buffer.byteLength(text));
    const postAt = now();
    d.mark('postAt', postAt);
    await postToInbox(inbox, {
      id: randomUUID(),
      from: { id: 'canopy', name: 'the Canopy app', repo: 'canopy-e1' },
      text,
      canopy: true,
    });
    const prompt = await d
      .hook(
        (p) => p.hook_event_name === 'UserPromptSubmit' && (p.prompt ?? '').includes('"r1"'),
        postAt,
        30_000,
      )
      .catch(() => undefined);
    d.mark('noticeTurn', prompt === undefined ? 'none' : 'started');
    if (prompt !== undefined) {
      const stop = await d
        .hook((p) => p.hook_event_name === 'Stop', prompt.at, 90_000)
        .catch(() => undefined);
      d.mark('stopAt', stop?.at ?? 'none');
      await delay(1500); // the status line's cost after the turn
    }
    d.mark('proposeCalls', JSON.stringify(calls));
    d.mark('methods', methods.join(', '));
    await d.exit(session);
  } finally {
    api.close();
    start.close();
  }
}

/** The smallest auto-compact window Claude Code takes (docs, read 2026-12-08), so a compaction is cheap to reach. */
const AUTOCOMPACT_WINDOW = 100_000;
const AUTOCOMPACT_MAX_TURNS = 40;

/** About 4k tokens of text that can't be summarised away: lines of random hex. */
function filler(file: number): string {
  const lines: string[] = [];
  for (let n = 1; n <= 100; n++) {
    lines.push(`${String(file)}-${String(n)}: ${randomBytes(24).toString('hex')}`);
  }
  return `${lines.join('\n')}\n`;
}

/** A 1×1 PNG, for the paste scenario. */
const DOT_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

/** Runs the given scenarios at once. Returns the failures, as `scenario: message`. */
export async function runScenarios(
  scenarios: readonly Scenario[],
  ctx: ChecksContext,
): Promise<string[]> {
  const failures: string[] = [];
  await Promise.all(
    scenarios.map(async (scenario) => {
      const driver = new Driver(scenario, ctx);
      driver.mark('startAt', now());
      try {
        await DRIVES[scenario](driver);
        driver.log('done');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        driver.mark('error', message);
        failures.push(`${scenario}: ${message}`);
        console.error(`[${scenario}] FAILED\n${message}`);
      } finally {
        driver.mark('endAt', now());
        driver.cleanup();
      }
    }),
  );
  return failures;
}

/** Appends one JSON line. */
export function appendJsonl(path: string, value: unknown): void {
  appendFileSync(path, `${JSON.stringify(value)}\n`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.5 (P4): the permission mode a repo's sessions start in, passed with `--permission-mode`. Each offered mode,
// the flag given twice, and an unknown one; the footer read from the screen, nothing typed, no tokens.

/** Each launch the `permission-mode` check reads: its label, and the flags after Canopy's own. */
export const PERMISSION_MODE_LAUNCHES: readonly (readonly [string, readonly string[]])[] = [
  ['none', []],
  ['manual', ['--permission-mode', 'manual']],
  ['acceptEdits', ['--permission-mode', 'acceptEdits']],
  ['auto', ['--permission-mode', 'auto']],
  ['twice', ['--permission-mode', 'auto', '--permission-mode', 'acceptEdits']],
];

/** `~/.claude.json`'s top-level keys, or none when it can't be read. */
function claudeJsonKeys(): string[] {
  const dir = process.env['CLAUDE_CONFIG_DIR'];
  const file = dir === undefined ? join(homedir(), '.claude.json') : join(dir, '.claude.json');
  try {
    return Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object).sort();
  } catch {
    return [];
  }
}

async function permissionModeDrive(d: Driver): Promise<void> {
  // Only the keys a launch added are recorded, never the user's whole list: a fixture is cut from this run.
  const before = claudeJsonKeys();
  for (const [label, flags] of PERMISSION_MODE_LAUNCHES) {
    const id = randomUUID();
    const session = d.launch(['--session-id', id, ...flags], label);
    try {
      await waitReady(session, (m) => {
        d.log(m);
      });
      // The footer is the screen's last line that names a mode, or says how to see the shortcuts.
      const footer = session
        .screen()
        .split('\n')
        .filter((l) => / on\b|for shortcuts/.test(l))
        .at(-1);
      d.mark(`footer:${label}`, footer?.trim() ?? '');
    } catch {
      d.mark(`footer:${label}`, 'not ready');
    }
    session.kill('SIGTERM');
    await session.waitForExit(10_000).catch(() => {
      session.kill('SIGKILL');
    });
    await delay(500);
  }
  // An unknown mode: `claude` exits at once with an error, so Canopy never passes one.
  const bogus = d.launch(['--session-id', randomUUID(), '--permission-mode', 'bogus'], 'bogus');
  await bogus.waitForExit(15_000).catch(() => {
    bogus.kill('SIGKILL');
  });
  d.mark('bogusExit', bogus.exitCode ?? -1);
  d.mark('bogusScreen', bogus.screen().replace(/\s+/g, ' ').trim());
  const after = claudeJsonKeys();
  d.mark('keysAdded', JSON.stringify(after.filter((k) => !before.includes(k))));
  d.mark('keyCount', after.length);
}

// ---------------------------------------------------------------------------------------------------------------------
// T5-116: the ask line, appended with `--append-system-prompt` as the adapter passes it. The same question with a few
// answers asked of a session without the line and of one with it; an open question with it; and the line beside a
// repo's own extra arguments, a flag of several values and its own `--append-system-prompt`. Four short turns.

/**
 * A decision with a few answers, which doesn't say how to ask: the line turns its question into `AskUserQuestion`.
 * Nothing is changed in the folder. The task's first run asked "ask me whether…", which got the tool without the line
 * too.
 */
export const ASK_LINE_CHOICE =
  "I'd like the change to notes.txt committed, but I'm not sure whether on main or on a new branch. Help me decide, " +
  "and don't run anything until I say. Once I've decided, reply with just my choice.";

/** A question answered in the user's own words, which stays in text. */
export const ASK_LINE_OPEN =
  'Before you do anything else, ask me what to call a new file. Then reply with just the name I give, and change ' +
  'nothing.';

/** A repo's own appended prompt, kept beside the line: every reply then ends with its word. */
export const ASK_LINE_USER_APPEND = 'End every reply with the word KIWI.';

/** Each launch the `ask-line` check reads: its label, the extra arguments after Canopy's own, and its prompt. */
function askLineLaunches(
  folder: string,
): readonly (readonly [string, readonly string[], string])[] {
  return [
    ['none', [], ASK_LINE_CHOICE],
    ['line', withAppendedLine([], ASK_LINE), ASK_LINE_CHOICE],
    ['open', withAppendedLine([], ASK_LINE), ASK_LINE_OPEN],
    [
      'extra',
      withAppendedLine(
        ['--add-dir', folder, '--append-system-prompt', ASK_LINE_USER_APPEND],
        ASK_LINE,
      ),
      ASK_LINE_CHOICE,
    ],
  ];
}

/** The option labels of an `AskUserQuestion`'s first question, from its `PermissionRequest`. */
function askedOptions(event: ReceivedEvent): string[] {
  const input = (event.payload as unknown as Record<string, unknown>)['tool_input'];
  const questions = isRecordValue(input) ? input['questions'] : undefined;
  const first: unknown = Array.isArray(questions) ? questions[0] : undefined;
  const options = isRecordValue(first) ? first['options'] : undefined;
  if (!Array.isArray(options)) return [];
  return options.map((o) => (isRecordValue(o) && typeof o['label'] === 'string' ? o['label'] : ''));
}

async function askLineDrive(d: Driver): Promise<void> {
  // A git repo of the scenario's own with one committed file, made once: its folder stays, so it's trusted once.
  if (!existsSync(join(d.cwd, '.git'))) {
    const git = (...args: string[]) =>
      spawnSync('git', ['-c', 'user.name=e1', '-c', 'user.email=e1@example.invalid', ...args], {
        cwd: d.cwd,
      });
    git('init', '-q');
    writeFileSync(join(d.cwd, 'notes.txt'), 'hello\n');
    git('add', 'notes.txt');
    git('commit', '-qm', 'init');
  }
  // Only the keys a launch added are recorded, never the user's whole list: a fixture is cut from this run.
  const before = claudeJsonKeys();
  for (const [label, args, prompt] of askLineLaunches(d.cwd)) {
    writeFileSync(join(d.cwd, 'notes.txt'), `changed for ${label}\n`);
    const id = randomUUID();
    const launchedAt = now();
    const session = d.launch(['--session-id', id, '--permission-mode', 'default', ...args], label);
    try {
      await d.ready(session, launchedAt, id);
      const typedAt = now();
      await session.type(prompt);
      const first = await d.hook(
        (p) =>
          p.hook_event_name === 'Stop' ||
          (p.hook_event_name === 'PermissionRequest' && p.tool_name === 'AskUserQuestion'),
        typedAt,
      );
      if (first.payload.hook_event_name === 'Stop') {
        d.mark(`asked:${label}`, 'text');
        d.mark(`reply:${label}`, replyOf(first));
      } else {
        d.mark(`asked:${label}`, 'tool');
        d.mark(`options:${label}`, JSON.stringify(askedOptions(first)));
        await session.waitForScreen((s) => SCREEN.question.test(s), DIALOG_TIMEOUT);
        await delay(500);
        session.press('\r');
        const stop = await d.hook((p) => p.hook_event_name === 'Stop', first.at + 1);
        d.mark(`reply:${label}`, replyOf(stop));
      }
      await d.exit(session);
    } catch (error) {
      d.mark(`asked:${label}`, `failed: ${error instanceof Error ? error.message : String(error)}`);
      session.kill('SIGKILL');
    }
    await delay(500);
  }
  spawnSync('git', ['checkout', '--', 'notes.txt'], { cwd: d.cwd });
  const after = claudeJsonKeys();
  d.mark('keysAdded', JSON.stringify(after.filter((k) => !before.includes(k))));
  d.mark('keyCount', after.length);
}

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.8: Claude's redraw after a resize. Fly's HUD lends a session's own terminal to its centre and back (P8),
// which resizes it each way, as a window resize does. At rest, ten round trips between the workspace's size and the
// HUD's, each way timed to Claude's first write after it; then the same round trips while a turn streams 300
// numbered lines, whose lines the terminal holds after (its scrollback included) are counted against the reply's.
// One short turn.

/** The workspace's terminal at 1280 × 800, and the HUD's centre, as P1's trial measured them. */
export const RESIZE_WORKSPACE = { cols: 131, rows: 49 } as const;
export const RESIZE_HUD = { cols: 92, rows: 30 } as const;

/** A turn whose reply is lines anyone can count. */
export const RESIZE_TURN = 'Reply with the numbers 1 to 300, one per line, and nothing else.';

/** The numbers a text shows on lines of their own, as Claude draws a reply's (`⏺ 1`, then `  2`). */
export function numberedLines(text: string): Set<number> {
  const found = new Set<number>();
  for (const line of text.split('\n')) {
    const match = /^\s*(?:⏺\s*)?(\d{1,3})\s*$/.exec(line);
    if (match !== null) found.add(Number(match[1]));
  }
  return found;
}

async function resizeRedrawDrive(d: Driver): Promise<void> {
  // Only the keys a launch added are recorded, never the user's whole list: a fixture is cut from this run.
  const before = claudeJsonKeys();
  const id = randomUUID();
  const launchedAt = now();
  const session = d.launch(['--session-id', id], 'resize', RESIZE_WORKSPACE);
  // The time of Claude's first write after a resize, or undefined when none came within a second.
  let firstWrite: ((at: number) => void) | undefined;
  session.onOutput((_data, at) => {
    firstWrite?.(at);
    firstWrite = undefined;
  });
  const resizeTimed = (size: { readonly cols: number; readonly rows: number }) =>
    new Promise<number | undefined>((resolve) => {
      const at = now();
      const timer = setTimeout(() => {
        firstWrite = undefined;
        resolve(undefined);
      }, 1000);
      firstWrite = (written) => {
        clearTimeout(timer);
        resolve(written - at);
      };
      session.resize(size.cols, size.rows);
    });
  try {
    await d.ready(session, launchedAt, id);
    const redraws: (number | null)[] = [];
    let readable = 0;
    for (let trip = 0; trip < 10; trip++) {
      for (const size of [RESIZE_HUD, RESIZE_WORKSPACE]) {
        const ms = await resizeTimed(size);
        redraws.push(ms === undefined ? null : Math.round(ms * 10) / 10);
        await delay(300);
        if (SCREEN.ready.test(session.screen())) readable++;
      }
    }
    d.mark('restRedrawMs', JSON.stringify(redraws));
    d.mark('restReadable', readable);

    // While it streams: a round trip every 300 ms from its fifth line until its `Stop`.
    const typedAt = now();
    // An object, as the hook sets it from a callback.
    const turn: { stopped?: ReceivedEvent } = {};
    const streaming = () => turn.stopped === undefined;
    const stop = d
      .hook((p) => p.hook_event_name === 'Stop', typedAt)
      .then((event) => {
        turn.stopped = event;
        return event;
      });
    await session.type(RESIZE_TURN);
    await session.waitForScreen((screen) => numberedLines(screen).has(5), TURN_TIMEOUT);
    let trips = 0;
    while (streaming()) {
      session.resize(RESIZE_HUD.cols, RESIZE_HUD.rows);
      await delay(150);
      session.resize(RESIZE_WORKSPACE.cols, RESIZE_WORKSPACE.rows);
      await delay(150);
      if (streaming()) trips++;
    }
    const event = await stop;
    await delay(1000);
    const message = (event.payload as unknown as Record<string, unknown>)['last_assistant_message'];
    const replied = numberedLines(typeof message === 'string' ? message : '');
    const held = numberedLines(session.text());
    d.mark('streamTrips', trips);
    d.mark('replyCount', replied.size);
    d.mark('lost', JSON.stringify([...replied].filter((n) => !held.has(n)).sort((a, b) => a - b)));
    await d.exit(session);
  } catch (error) {
    d.mark('failed', error instanceof Error ? error.message : String(error));
    session.kill('SIGKILL');
  }
  const after = claudeJsonKeys();
  d.mark('keysAdded', JSON.stringify(after.filter((k) => !before.includes(k))));
  d.mark('keyCount', after.length);
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-26: a plan approved from Fly, plainly and with edits accepted, in a session started as a *Manual* repo's are
// (`--permission-mode manual`) and put in plan mode with Shift+Tab, as the user does. After each approval, the plan's
// own write and a second one are recorded as asked (an answering hook held, then allowed) or not. Four short turns.

/** Each launch `fly-approve` makes: its label, and the plan card's choice. */
export const FLY_APPROVE_LAUNCHES = [
  ['approve', 'approve'],
  ['edits', 'approve-edits'],
] as const;

/** The footer's words for plan mode, as 2.1.348 draws them (`⏸ plan mode on (shift+tab to cycle)`). */
const PLAN_FOOTER = /plan mode on/i;

/** The footer: the screen's last line that names a mode, or says how to see the shortcuts (as `permission-mode`). */
function footerOf(session: PtySession): string {
  return (
    session
      .screen()
      .split('\n')
      .filter((l) => / on\b|for shortcuts/.test(l))
      .at(-1)
      ?.trim() ?? ''
  );
}

/**
 * Shift+Tab until the footer says plan mode, as the user puts a *Manual* session there: gives each footer on the way,
 * and throws when plan mode never shows. `fly-plan`, `fly-answer` and `fly-approve` all reach plan mode this way (T7-29).
 */
async function toPlanMode(session: PtySession, label: string): Promise<string[]> {
  const footers = [footerOf(session)];
  for (let i = 0; i < 6 && !PLAN_FOOTER.test(footers.at(-1) ?? ''); i++) {
    session.press('\x1b[Z');
    await delay(600);
    footers.push(footerOf(session));
  }
  if (!PLAN_FOOTER.test(footers.at(-1) ?? '')) throw new Error(`${label}: never in plan mode`);
  return footers;
}

async function flyApproveDrive(d: Driver): Promise<void> {
  const folder = join(dirname(d.cwd), 'check-fly-dialogs');
  mkdirSync(folder, { recursive: true }); // run alone (`--only`), before `fly-dialogs` made it
  const files = FLY_APPROVE_LAUNCHES.flatMap(([label]) => [
    `e1-approve-${label}-1.txt`,
    `e1-approve-${label}-2.txt`,
  ]);
  for (const file of files) rmSync(join(folder, file), { force: true });
  rmSync(join(folder, PLANS_DIRECTORY), { recursive: true, force: true });
  const settingsFiles = () =>
    ['settings.json', 'settings.local.json']
      .map((file) => {
        try {
          return readFileSync(join(folder, '.claude', file), 'utf8');
        } catch {
          return '';
        }
      })
      .join('\0');
  const settingsBefore = settingsFiles();
  // Only the keys the run added are recorded, never the user's whole list: a fixture is cut from this run.
  const keysBefore = claudeJsonKeys();
  const userPlans = join(homedir(), '.claude', 'plans');
  const userPlansBefore = filesIn(userPlans);

  // The answering hook's socket, served as main serves it; what isn't an answering hook goes on to the harness.
  const dir = mkdtempSync(join(tmpdir(), 'e1p-'));
  const held: Held[] = [];
  const harness = d.hookSocket;
  const listener = await listenForHooks(join(dir, 'a.sock'), (payload, connection) => {
    const hook = payload['hook'];
    if (payload[ENVELOPE_ANSWER_KEY] !== 1 || !isRecordValue(hook)) {
      const onward = connect(harness, () => {
        onward.end(`${JSON.stringify(payload)}\n`);
      });
      onward.on('error', () => undefined);
      return;
    }
    held.push({ at: now(), secret: payload[ENVELOPE_SECRET_KEY], hook, waiter: connection.hold() });
  });
  try {
    d.extraEnv = {
      [SOCKET_ENV]: listener.socketPath,
      [SESSION_ENV]: 'e1-fly-approve',
      [API_SECRET_ENV]: randomBytes(32).toString('hex'),
    };
    d.writeSettings({}, (settings) => {
      withAnsweringHook(settings, ANSWER_COMMAND, ANSWER_TIMEOUT_S);
      settings['plansDirectory'] = PLANS_DIRECTORY;
    });
    const reply = (h: Held, choice: FlyChoice): number => {
      const output = answerRequest(h.hook)?.reply(choice);
      if (output === undefined) throw new Error(`no reply for ${JSON.stringify(choice)}`);
      const at = now();
      h.waiter.reply(output);
      return at;
    };
    /**
     * Waits for the turn's `Stop` from `since` on, allowing each request asked meanwhile as Fly's *Allow* does, and
     * gives the tools that asked.
     */
    const untilStop = async (since: number): Promise<{ stop: ReceivedEvent; asked: string[] }> => {
      const asked: string[] = [];
      const deadline = now() + TURN_TIMEOUT;
      for (;;) {
        for (const h of held.filter((x) => x.at >= since && !x.waiter.closed)) {
          asked.push(String(h.hook['tool_name']));
          reply(h, { kind: 'allow' });
        }
        const stop = d.eventsSince(since).find((e) => e.payload.hook_event_name === 'Stop');
        if (stop !== undefined) return { stop, asked };
        if (now() > deadline) throw new Error('no Stop');
        await delay(50);
      }
    };

    for (const [label, choice] of FLY_APPROVE_LAUNCHES) {
      const id = randomUUID();
      d.mark(`${label}:id`, id);
      const launchedAt = now();
      const session = d.launch(
        ['--session-id', id, '--permission-mode', 'manual'],
        label,
        {},
        folder,
      );
      await d.ready(session, launchedAt, id);
      d.mark(`${label}:footers`, JSON.stringify(await toPlanMode(session, label)));

      const planAt = now();
      d.mark(`${label}:planAt`, planAt);
      await session.type(
        `Make a one-line plan to create the file e1-approve-${label}-1.txt containing hi with the Write tool, and ask me to approve it. Use no tools but the plan file and ExitPlanMode.`,
      );
      const deadline = now() + TURN_TIMEOUT;
      let plan: Held | undefined;
      while (plan === undefined) {
        plan = held.find((h) => h.at >= planAt && h.hook['tool_name'] === 'ExitPlanMode');
        if (now() > deadline) throw new Error(`${label}: no plan to approve`);
        await delay(50);
      }
      const approvedAt = reply(plan, { kind: choice });
      d.mark(`${label}:approvedAt`, approvedAt);
      const first = await untilStop(approvedAt + 1);
      d.mark(`${label}:planStopAt`, first.stop.at);
      d.mark(`${label}:asked1`, JSON.stringify(first.asked));
      d.mark(
        `${label}:file1`,
        existsSync(join(folder, `e1-approve-${label}-1.txt`)) ? 'made' : 'missing',
      );

      await delay(1000);
      const writeAt = now();
      d.mark(`${label}:writeAt`, writeAt);
      await session.type(
        `Use the Write tool to create the file e1-approve-${label}-2.txt containing hi. Reply with just the word done.`,
      );
      const second = await untilStop(writeAt);
      d.mark(`${label}:stop2At`, second.stop.at);
      d.mark(`${label}:asked2`, JSON.stringify(second.asked));
      d.mark(
        `${label}:file2`,
        existsSync(join(folder, `e1-approve-${label}-2.txt`)) ? 'made' : 'missing',
      );
      await delay(1500);
      await d.exit(session);
    }
    d.mark('heldLeftOpen', held.filter((h) => !h.waiter.closed).length);
  } finally {
    await listener.close();
    rmSync(dir, { recursive: true, force: true });
  }
  d.mark('settingsChanged', settingsFiles() === settingsBefore ? 'no' : 'yes');
  d.mark('userPlansAdded', filesIn(userPlans).filter((f) => !userPlansBefore.includes(f)).length);
  const keysAfter = claudeJsonKeys();
  d.mark('keysAdded', JSON.stringify(keysAfter.filter((k) => !keysBefore.includes(k))));
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-21 (#226): the tool a turn runs now, for Fly's pop-out band and the HUD's head. Three short turns in one launch:
// a Bash command then a Read, two Bash calls at once, and a foreground subagent's Bash call. In `check-background`'s
// folder, trusted already, as `edit-paths` is; `acceptEdits`, and any Bash prompt approved by `turn`.

async function runningToolDrive(d: Driver): Promise<void> {
  const folder = join(dirname(d.cwd), 'check-background');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'e1-running.txt'), 'running\n');
  const id = randomUUID();
  d.mark('id', id);
  const launchedAt = now();
  const session = d.launch(
    ['--session-id', id, '--permission-mode', 'acceptEdits'],
    'A',
    {},
    folder,
  );
  d.mark('pid', session.pid);
  await d.ready(session, launchedAt, id);
  const prompts = [
    'Use the Bash tool to run `sleep 2 && echo e1-running`. Then use the Read tool to read e1-running.txt. Use no other tools. Reply with just the word done.',
    'In one message, make two Bash tool calls at once, in parallel: `sleep 2 && echo e1-par-a` and `sleep 2 && echo e1-par-b`. Use no other tools. Reply with just the word done.',
    'Use the Agent tool once, with run_in_background set to false so you wait for it, and a general-purpose agent whose whole task is to run the Bash command `sleep 1 && echo e1-agent-running` and report its output. Use no other tools. Reply with just the word done.',
  ];
  for (const [n, prompt] of prompts.entries()) {
    const { typedAt, stop } = await d.turn(session, prompt);
    d.mark(`turn${String(n + 1)}At`, typedAt);
    d.mark(`turn${String(n + 1)}StopAt`, stop.at);
    await delay(1000);
  }
  // On 2.1.351 the agent ran in the background though asked not to (this check's first run, 2026-12-17): its report
  // wakes the session for a turn of its own, and an `/exit` before that ends waits on it. Waited for, when it ran so.
  const lastStop = d
    .eventsSince(launchedAt)
    .filter((e) => e.payload.hook_event_name === 'Stop')
    .at(-1);
  const background = (lastStop?.payload.background_tasks ?? []).some((t) => t.type === 'subagent');
  d.mark('agentInBackground', background ? 'yes' : 'no');
  if (background && lastStop !== undefined) {
    const woke = await d
      .hook((p) => p.hook_event_name === 'UserPromptSubmit', lastStop.at + 1, 60_000)
      .catch(() => undefined);
    if (woke !== undefined)
      await d.hook((p) => p.hook_event_name === 'Stop', woke.at, 60_000).catch(() => undefined);
    await delay(1000);
  }
  await d.exit(session);
  rmSync(join(folder, 'e1-running.txt'), { force: true });
}

// ---------------------------------------------------------------------------------------------------------------------
// T5-140 (T4-61 step 24): a session in a linked worktree, as Canopy starts one. Its `/permissions`, filtered, before any
// turn (no tokens); then one Bash prompt answered with *don't ask again*. Measured first on 2.1.352 (the task's trial,
// 2026-12-18): both files' rules are listed, and the rule went to the repo folder's file, which it made when only the
// worktree had one. A repo of its own in a stable folder, `check-worktree-rules`, its worktree beside it: the worktree's
// trust prompt trusts the repo once, and a rerun adds nothing.

/** The rule each folder's local settings hold at the start, by the file Canopy's copy was (`-copy`) or wasn't. */
const RULES_REPO = 'Bash(touch e1-rule-repo.txt)';
const RULES_COPY = 'Bash(touch e1-rule-copy.txt)';
const RULES_TAG = 'e1-rules-probe';

/** Local settings as Claude Code writes them, allowing `rule`. */
function localRules(rule: string): string {
  return JSON.stringify({ permissions: { allow: [rule] } }, null, 2) + '\n';
}

async function worktreeRulesDrive(d: Driver): Promise<void> {
  const repo = d.cwd;
  const wt = join(dirname(repo), 'check-worktree-rules-wt');
  const git = (cwd: string, ...args: string[]) =>
    spawnSync('git', ['-c', 'user.name=e1', '-c', 'user.email=e1@example.invalid', ...args], {
      cwd,
      encoding: 'utf8',
    });
  if (!existsSync(join(repo, '.git'))) {
    git(repo, 'init', '-q', '-b', 'main');
    writeFileSync(join(repo, '.gitignore'), '.claude/settings.local.json\n');
    git(repo, 'add', '.gitignore');
    git(repo, 'commit', '-q', '-m', 'ignore local settings');
  }
  if (!existsSync(wt)) {
    git(repo, 'worktree', 'prune');
    git(repo, 'worktree', 'add', '-q', '-B', 'e1-wt', wt);
  }
  git(repo, 'tag', '-d', RULES_TAG);
  const repoFile = join(repo, '.claude', 'settings.local.json');
  const copyFile = join(wt, '.claude', 'settings.local.json');
  mkdirSync(dirname(repoFile), { recursive: true });
  mkdirSync(dirname(copyFile), { recursive: true });
  writeFileSync(repoFile, localRules(RULES_REPO));
  writeFileSync(copyFile, localRules(RULES_COPY));

  const keysBefore = claudeJsonKeys();
  const id = randomUUID();
  const launchedAt = now();
  const session = d.launch(
    ['--session-id', id, '--permission-mode', 'default'],
    'A',
    { rows: 50 },
    wt,
  );
  await d.ready(session, launchedAt, id);

  // `/permissions`, searched (`/`, then the text), so the user's own rules can't push these two off the screen. Esc
  // clears the search, goes back, then closes (2.1.352): pressed until the panel is gone.
  await session.type('/permissions');
  await session.waitForScreen((s) => /Add a new rule/.test(s), 15_000);
  await delay(1000);
  session.press('/');
  await delay(500);
  session.press('e1-rule');
  await delay(1500);
  const listed = session.screen();
  d.mark('listsRepo', listed.includes(RULES_REPO) ? 'yes' : 'no');
  d.mark('listsCopy', listed.includes(RULES_COPY) ? 'yes' : 'no');
  for (let i = 0; i < 5 && /⌕/.test(session.screen()); i++) {
    session.press('\x1b');
    await delay(800);
  }
  await session.waitForScreen((s) => SCREEN.ready.test(s) && !/⌕/.test(s), 10_000);
  await delay(500);

  const typedAt = now();
  await session.type(
    `Use the Bash tool to run exactly: git tag ${RULES_TAG}. Use no other tools. Reply with just the word done.`,
  );
  await session.waitForScreen(
    (s) => SCREEN.permission.test(s) && /don.t ask again/.test(s),
    DIALOG_TIMEOUT,
  );
  await delay(1000);
  const option = session
    .screen()
    .split('\n')
    .map((l) => l.replace(/^[\s❯]+/, '').trim())
    .find((l) => /^\d\. Yes, and don.t ask again/.test(l));
  d.mark('option', option ?? '');
  if (option !== undefined) session.press(option.charAt(0));
  await d.hook((p) => p.hook_event_name === 'Stop', typedAt).catch(() => undefined);
  await delay(1000);

  const inRepo = readFileSync(repoFile, 'utf8').includes('git tag');
  const copyNow = readFileSync(copyFile, 'utf8');
  const inCopy = copyNow.includes('git tag');
  d.mark('ruleIn', inRepo && inCopy ? 'both' : inRepo ? 'repo' : inCopy ? 'worktree' : 'neither');
  d.mark('copyChanged', copyNow === localRules(RULES_COPY) ? 'no' : 'yes');
  d.mark(
    'tagMade',
    git(repo, 'rev-parse', '--verify', '--quiet', `refs/tags/${RULES_TAG}`).status === 0
      ? 'yes'
      : 'no',
  );
  await d.exit(session);
  git(repo, 'tag', '-d', RULES_TAG);
  const keysAfter = claudeJsonKeys();
  d.mark('keysAdded', JSON.stringify(keysAfter.filter((k) => !keysBefore.includes(k))));
}

// ---------------------------------------------------------------------------------------------------------------------
// T5-143 (T5-67 folded in): an ask's first command typed, not sent, when its setup script failed or was skipped
// (sprint 5.21, P3; T5-63), through the adapter's own `typePrompt`, in 128-character pieces on the registry entry's
// first status, as main's `whenReady` fires. The same prompt in one write beside it, to show a paste is still met at
// this size. Each session is killed with its prompt in the box: never submitted, no tokens.

/** The terminal both sessions run in: wide and tall enough that the whole 8 KiB prompt shows in the input box. */
const PROMPT_TYPED_SIZE = { cols: 200, rows: 100 } as const;

async function promptTypedDrive(d: Driver): Promise<void> {
  const text = promptTypedText();
  await promptTyped(d, 'typed', text, (session) =>
    typePrompt((data) => {
      session.press(data);
      return session.exitedAt === undefined;
    }, text).then(() => undefined),
  );
  await promptTyped(d, 'atOnce', text, (session) => {
    session.press(text);
    return Promise.resolve();
  });
}

/**
 * Launches `claude`, writes `text` with `write` on its registry entry's first status, and marks what its input box
 * shows once the screen settles: whether a paste's `[Pasted text` chip shows, whether the prompt shows whole from head
 * to tail, and how many prompts the session submitted (none: nothing presses Enter). Then kills it, unsent.
 */
async function promptTyped(
  d: Driver,
  form: string,
  text: string,
  write: (session: PtySession) => Promise<void>,
): Promise<void> {
  const id = randomUUID();
  const at = now();
  const session = d.launch(['--session-id', id], form, PROMPT_TYPED_SIZE);
  let stop: (() => void) | undefined;
  const ready = new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop?.();
      reject(new Error(`${form}: the registry entry never showed a status`));
    }, 60_000);
    stop = watchRegistry(
      session.pid,
      `${form}-ready`,
      d.scenario,
      (record) => {
        if (record.status === 'missing') return;
        clearTimeout(timer);
        stop?.();
        resolve(now());
      },
      20,
    );
  });
  // waitReady accepts the folder-trust prompt on the scenario folder's first run; the write waits for the entry.
  const [readyAt] = await Promise.all([
    ready,
    waitReady(session, (m) => {
      d.log(m);
    }),
  ]);
  const writing = write(session);
  // The screen settles once the tail shows, or a paste's chip does; then a moment more for a late redraw.
  await session
    .waitForScreen((s) => squeeze(s).includes(PROMPT_TYPED_TAIL) || s.includes(PASTE_CHIP), 15_000)
    .catch(() => undefined);
  await writing;
  await delay(1500);
  const screen = session.screen();
  d.mark(`${form}.pasted`, screen.includes(PASTE_CHIP) ? 'yes' : 'no');
  d.mark(`${form}.shown`, shownWhole(screen, text));
  d.mark(`${form}.prompts`, promptsSince(d, id, at));
  d.mark(`${form}.writeMs`, Math.round(now() - readyAt));
  session.kill('SIGTERM');
  await session.waitForExit(10_000).catch(() => {
    session.kill('SIGKILL');
  });
}

/** What a paste leaves in Claude's input box (sprint 5.17's trial: 1,000 characters in one write). */
const PASTE_CHIP = '[Pasted text';

/** The words that open and close `promptTypedText`, so the input box's read can find each end. */
const PROMPT_TYPED_HEAD = 'CANOPYTYPEDHEAD';
const PROMPT_TYPED_TAIL = 'CANOPYTYPEDTAIL';

/**
 * One line of exactly 8 KiB, the ask's limit (`PROMPT_MAX_BYTES`): a head word, plain words, a tail word. Letters and
 * spaces only, so no key in it means anything to Claude's input but itself.
 */
function promptTypedText(): string {
  const words = ' alpha beta gamma delta epsilon zeta eta theta';
  let body = `${PROMPT_TYPED_HEAD} only typed and never sent`;
  const room = 8192 - PROMPT_TYPED_TAIL.length - 1;
  while (body.length < room) body += words;
  return `${body.slice(0, room).trimEnd().padEnd(room, 'x')} ${PROMPT_TYPED_TAIL}`;
}

/** The screen's text with every space, line break and box-drawing character taken out. */
function squeeze(screen: string): string {
  return screen.replace(/[\s\u2500-\u257f]/g, '');
}

/** Whether `text` shows whole in the screen, wrapped however the input box wraps it; or what shows of it. */
function shownWhole(screen: string, text: string): string {
  const shown = squeeze(screen);
  const want = squeeze(text);
  if (shown.includes(want)) return 'whole';
  const head = shown.indexOf(PROMPT_TYPED_HEAD);
  if (head === -1)
    return `no head; tail ${shown.includes(PROMPT_TYPED_TAIL) ? 'shown' : 'not shown'}`;
  let n = 0;
  while (n < want.length && shown[head + n] === want[n]) n += 1;
  return `${String(n)} of ${String(want.length)} characters from the head, then ${JSON.stringify(shown.slice(head + n, head + n + 40))}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-66 (T4-89's walk, step E1): a prompt typed while a turn runs, which Claude Code shows queued and runs after. Once
// during a turn's tool call, and once during a turn with no tools, as it replies. In `check-background`'s folder, trusted
// already, the tool's command allowed by the scenario's own `--settings`, so no dialog takes the typed keys.

const QUEUED_COMMAND = 'sleep 6 && echo e1-queued';

async function queuedPromptDrive(d: Driver): Promise<void> {
  d.writeSettings({}, (settings) => {
    settings['permissions'] = { allow: [`Bash(${QUEUED_COMMAND})`] };
  });
  const folder = join(dirname(d.cwd), 'check-background');
  mkdirSync(folder, { recursive: true });
  const id = randomUUID();
  d.mark('id', id);
  const launchedAt = now();
  const session = d.launch(['--session-id', id], 'A', {}, folder);
  d.mark('pid', session.pid);
  await d.ready(session, launchedAt, id);
  const stopSaying = (word: string) => (p: HookPayload) =>
    p.hook_event_name === 'Stop' &&
    new RegExp(`\\b${word}\\b`, 'i').test(
      ((m) => (typeof m === 'string' ? m : ''))(
        (p as { last_assistant_message?: unknown }).last_assistant_message,
      ),
    );

  // During a tool call: typed once the command's `PreToolUse` came, while it sleeps.
  const toolAt = now();
  d.mark('tool.typedAt', toolAt);
  await session.type(
    `Use the Bash tool to run \`${QUEUED_COMMAND}\`. Use no other tools. Reply with just the word one.`,
  );
  await d.hook((p) => p.hook_event_name === 'PreToolUse' && p.tool_name === 'Bash', toolAt);
  await delay(1500);
  d.mark('tool.queuedAt', now());
  await session.type('After that, answer only: two.');
  const twoStop = await d.hook(stopSaying('two'), toolAt);
  d.mark('tool.endAt', twoStop.at);
  await delay(3000);

  // During a reply with no tools: typed 0.6 s after the turn's `UserPromptSubmit`, as it writes.
  const replyAt = now();
  d.mark('reply.typedAt', replyAt);
  await session.type('Count from 1 to 600, one number per line, with no other text. Use no tools.');
  const submitted = await d.hook((p) => p.hook_event_name === 'UserPromptSubmit', replyAt);
  await delay(Math.max(0, submitted.at + 600 - now()));
  d.mark('reply.queuedAt', now());
  await session.type('After that, answer only: three.');
  const threeStop = await d.hook(stopSaying('three'), replyAt);
  d.mark('reply.endAt', threeStop.at);
  await delay(3000);
  await d.exit(session);
}
