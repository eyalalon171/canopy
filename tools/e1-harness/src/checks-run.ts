/**
 * Drives the scenarios of `pnpm e1 checks` (sprint 2.7) against the real `claude`. Each scenario runs short sessions
 * in its own folder under `canopy-e1/`, with hooks and a status line passed by `--settings` that tag what they send
 * with the scenario's name, so scenarios can run at once. What the checks score is in `checks.ts`.
 *
 * Measured sequences this re-checks, and where they were first measured, are cited on each check there.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { MarkRecord, MarkValue, Scenario } from './checks.ts';
import { now } from './clock.ts';
import { buildHookSettings, shellQuote } from './hooks-config.ts';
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

  /** Hooks (Canopy's events, `PreCompact` included) and a status line, both tagged with the scenario. */
  writeSettings(statusLine: { refreshInterval?: number } = {}): string {
    const emit = `${shellQuote(process.execPath)} ${shellQuote(this.ctx.emitPath)} ${shellQuote(this.scenario)}`;
    const settings = {
      ...buildHookSettings({ kind: 'command', command: emit }),
      statusLine: { type: 'command', command: `${emit} status`, padding: 0, ...statusLine },
    };
    const path = join(this.ctx.runDir, `settings-${this.scenario}.json`);
    writeFileSync(path, JSON.stringify(settings, null, 2));
    this.settingsPath = path;
    return path;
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
  launch(args: readonly string[], label: string, cwd = this.cwd): PtySession {
    const session = new PtySession({
      label: `${this.scenario}:${label}`,
      cwd,
      args: ['--settings', this.settingsPath, '--model', this.ctx.model, ...args],
      env: { ...this.ctx.env, ...this.extraEnv },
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

const DRIVES: Record<Scenario, Drive> = {
  /** `--resume`: keeps the id; a second one runs too; an unknown id exits 1 (sprint 1.5 trial). */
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
      const first = d.launch([], 'fresh', fresh);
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
};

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
