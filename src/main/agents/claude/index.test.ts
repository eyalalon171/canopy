import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TurnRecord } from '../../../shared/activity';
import type { FlyEvent } from '../../../shared/fly'; // 7.1
import type { ConversationStart, PlanLimits, SessionLink, SessionUsage } from '../../../shared/api';
import type { AgentAdapter, AgentState, SessionWatcher } from '../adapter';
import { createClaudeAdapter } from '.';
import { requestKey } from './answers'; // 7.2
import { ASK_LINE } from './args'; // T5-116
import { apiMcpConfig } from './hooks';

/**
 * The watcher's registry reads (T4-17): the real read, recorded in order, after `delayMs` when a test sets it, as a
 * loaded machine delays it.
 */
const registryReads = vi.hoisted(() => ({ statuses: [] as (string | undefined)[], delayMs: 0 }));
vi.mock('./registry', async (importOriginal) => {
  const real = await importOriginal<typeof import('./registry')>();
  return {
    ...real,
    readRegistryStatus: async (...args: Parameters<typeof real.readRegistryStatus>) => {
      if (registryReads.delayMs > 0) await new Promise((r) => setTimeout(r, registryReads.delayMs));
      const status = await real.readRegistryStatus(...args);
      registryReads.statuses.push(status);
      return status;
    },
  };
});

const SESSION = 'f6c1a9d2-0000-4000-8000-000000000001';
const PID = 4242;

describe('Claude adapter', () => {
  let dir = '';
  let adapter: AgentAdapter;
  let watcher: SessionWatcher | undefined;
  let states: AgentState[] = [];
  let prompts: string[] = [];
  let usages: [SessionUsage, PlanLimits | undefined][] = [];
  let conversations: string[] = [];
  let inboxes: string[] = [];
  let links: [SessionLink, string][] = [];
  let starts: ConversationStart[] = [];
  let edits: string[] = [];
  let turns: TurnRecord[] = [];
  /** Sprint 7.1: each Fly event, with the last state reported before it. */
  let flies: { event: FlyEvent; state: AgentState | undefined }[] = [];

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-adapter-'));
    adapter = createClaudeAdapter({ registryDir: dir, pollMs: 10, heldIdleMs: 150 });
    await adapter.prepare({ runDir: dir, socketPath: join(dir, 'h.sock') });
    states = [];
    prompts = [];
    usages = [];
    conversations = [];
    inboxes = [];
    links = [];
    starts = [];
    edits = [];
    turns = [];
    flies = [];
    watcher = adapter.watch(SESSION, PID, {
      state: (s) => states.push(s),
      prompt: (t) => prompts.push(t),
      usage: (u, l) => usages.push([u, l]),
      conversation: (c) => conversations.push(c),
      inbox: (path) => inboxes.push(path),
      link: (l, url) => links.push([l, url]),
      conversationStart: (s) => starts.push(s),
      edit: (path) => edits.push(path),
      turn: (record) => turns.push(record),
      fly: (event) => flies.push({ event, state: states.at(-1) }), // 7.1
    });
  });

  afterEach(() => {
    watcher?.dispose();
    rmSync(dir, { recursive: true, force: true });
    registryReads.delayMs = 0;
  });

  const registry = (status: string | undefined, sessionId = SESSION): void => {
    const file = join(dir, `${String(PID)}.json`);
    if (status === undefined) unlinkSync(file);
    else writeFileSync(file, JSON.stringify({ sessionId, status }));
  };
  /** A hook as the forwarder sends it: wrapped with Canopy's id (P13). */
  const hook = (
    hook_event_name: string,
    extra: Record<string, unknown> = {},
    conversation = SESSION,
  ): void => {
    watcher?.hook({
      canopy_session: SESSION,
      hook: { session_id: conversation, hook_event_name, ...extra },
    });
  };
  const statusReport = (conversation: string, body: Record<string, unknown>) => ({
    canopy_session: SESSION,
    canopy_status: { session_id: conversation, ...body },
  });

  // Sprint 7.1, P3: a dialog reaches Fly before the state that shows it, so the card has it; tasks as they come.
  it("reports a permission prompt's dialog before its needs you, and a task made and done", () => {
    hook('UserPromptSubmit', { prompt: 'Run it' });
    hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
    hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } });
    expect(flies).toEqual([
      // 7.7, P12: the turn as it opened, for Fly's *You asked*.
      {
        event: {
          type: 'turn-start',
          turnId: expect.any(String) as string,
          from: 'user',
          prompt: 'Run it',
        },
        state: undefined,
      },
      {
        event: {
          type: 'dialog',
          dialog: { kind: 'permission', tool: 'Bash', input: '{\n  "command": "ls"\n}' },
          // 7.2 (P8): the exact request it shows, keyed by its tool and input.
          request: requestKey({ tool_name: 'Bash', tool_input: { command: 'ls' } }),
        },
        state: 'working',
      },
    ]);
    expect(states.at(-1)).toBe('needs_you');
    hook('PostToolUse', { tool_name: 'Bash' });
    hook('TaskCreated', { task_id: '1', task_subject: 'Say hi' });
    hook('TaskCompleted', { task_id: '1', task_subject: 'Say hi' });
    // 7.7, P12: a question's answers, from its PostToolUse.
    hook('PostToolUse', {
      tool_name: 'AskUserQuestion',
      tool_response: { answers: { 'Which colour?': 'Red' } },
    });
    expect(flies.slice(2).map((f) => f.event)).toEqual([
      { type: 'task', done: false, subject: 'Say hi' },
      { type: 'task', done: true, subject: 'Say hi' },
      { type: 'answers', answers: [{ question: 'Which colour?', answer: 'Red' }] },
    ]);
  });

  // T7-21: the tools the open turn runs, from its PreToolUse and PostToolUse; none once it ends, and none after.
  it('reports the running tools while the turn is open, and none once it ends', () => {
    const running = () =>
      flies.flatMap((f) => (f.event.type === 'running' ? [f.event.calls.map((c) => c.tool)] : []));
    hook('PreToolUse', { tool_name: 'Bash', tool_use_id: 'b0', tool_input: { command: 'ls' } });
    hook('UserPromptSubmit', { prompt: 'Run it' });
    hook('PreToolUse', { tool_name: 'Bash', tool_use_id: 'b1', tool_input: { command: 'ls' } });
    hook('PreToolUse', { tool_name: 'Read', tool_use_id: 'r1', tool_input: { file_path: '/w/a' } });
    hook('PostToolUse', { tool_name: 'Bash', tool_use_id: 'b1' });
    hook('Stop', { last_assistant_message: 'done' });
    hook('PreToolUse', { tool_name: 'Bash', tool_use_id: 'b2', agent_id: 'a1' });
    expect(running()).toEqual([['Bash'], ['Bash', 'Read'], ['Read'], []]);
  });

  // Sprint 5.12, P2: an edit's path at its PreToolUse, for the ownership warning; a read's is not an edit.
  it('passes on the path an Edit, Write or NotebookEdit is about to change, and nothing else', () => {
    hook('UserPromptSubmit', { prompt: 'Edit it' });
    hook('PreToolUse', { tool_name: 'Read', tool_input: { file_path: '/w/a.ts' } });
    hook('PreToolUse', {
      tool_name: 'Edit',
      tool_input: { file_path: '/w/a.ts', old_string: 'a', new_string: 'b' },
    });
    hook('PostToolUse', { tool_name: 'Edit', tool_input: { file_path: '/w/a.ts' } });
    hook('PreToolUse', { tool_name: 'NotebookEdit', tool_input: { notebook_path: '/w/n.ipynb' } });
    expect(edits).toEqual(['/w/a.ts', '/w/n.ipynb']);
  });

  // Sprint 2.12, P2 and P4: the trial's publish and the Stop after it (2.1.340, sprint Log), cut to what's read.
  it('passes on a published artifact as a link, and ends the turn with only its watch left', () => {
    const url = 'https://claude.ai/artifact/Aj9RfEWHkR1iJCUf67o9Wx';
    hook('UserPromptSubmit', { prompt: 'Publish an artifact' });
    hook('PreToolUse', { tool_name: 'mcp__claude-artifacts__publish_version' });
    hook('PostToolUse', {
      tool_name: 'mcp__claude-artifacts__publish_version',
      mcp_server: { name: 'claude-artifacts', source: 'dynamic' },
      tool_response: [
        { type: 'text', text: JSON.stringify({ title: 'Canopy e1 probe', url }) },
        { type: 'text', text: "Once this session's watch on this artifact connects, …" },
      ],
    });
    hook('Stop', {
      background_tasks: [
        {
          id: 'sb1yh32w1',
          type: 'monitor',
          status: 'running',
          description: `live updates for artifact ${url} (auto-armed on publish)`,
        },
      ],
    });
    expect(links).toEqual([[{ kind: 'artifact', title: 'Canopy e1 probe' }, url]]);
    expect(states).toEqual(['working', 'turn_ended']);
  });

  // Sprint 2.12, P4: why the ring stuck. The registry went `idle` 22 ms before the `Stop` in two of the trial's three
  // turns; a read in that gap ends the turn, and the `Stop` listing the watch then set background, with polling's new
  // baseline already `idle`, so nothing ended it.
  // T4-17: it waits for the reads, not a fixed time. With 30 ms for the `busy` baseline and 50 ms for the `idle` read,
  // a loaded machine read `idle` as the baseline, which only the held-idle rule ends, 150 ms after the hook; the
  // 40 ms delay on each read is that machine, every run. The waits' bound is for a machine slower still.
  it(
    'stays a finished turn when the registry ends it just before a Stop that lists only the watch',
    { timeout: 15_000 },
    async () => {
      const watch = {
        type: 'monitor',
        status: 'running',
        description:
          'live updates for artifact https://claude.ai/artifact/x (auto-armed on publish)',
      };
      registryReads.delayMs = 40;
      registry('busy');
      registryReads.statuses = [];
      hook('UserPromptSubmit', { prompt: 'Publish an artifact' });
      await expect.poll(() => registryReads.statuses, { timeout: 5_000 }).toContain('busy');
      registry('idle');
      await expect.poll(() => states, { timeout: 5_000 }).toEqual(['working', 'turn_ended']);
      expect(registryReads.statuses.at(-1)).toBe('idle');
      hook('Stop', { background_tasks: [watch] });
      await new Promise((r) => setTimeout(r, 50));
      expect(states).toEqual(['working', 'turn_ended']);
      // A shell listed beside it is still background work.
      hook('UserPromptSubmit', { prompt: 'Start a shell' });
      hook('Stop', { background_tasks: [watch, { type: 'shell', status: 'running' }] });
      expect(states).toEqual(['working', 'turn_ended', 'working', 'background']);
    },
  );

  it("writes each session's settings privately and launches claude with them and the session id", () => {
    const launch = adapter.launch(SESSION, { PATH: '/bin', CLAUDECODE: '1' });
    const settings = join(dir, `claude-${SESSION}.json`);
    expect(statSync(settings).mode & 0o777).toBe(0o600);
    const written = JSON.parse(readFileSync(settings, 'utf8')) as Record<string, unknown>;
    expect(written).toHaveProperty('hooks.Stop');
    expect(written['statusLine']).toEqual({
      type: 'command',
      command: `sh "${join(dir, 'canopy-statusline.sh')}"`,
    });
    expect(statSync(join(dir, 'canopy-statusline.sh')).mode & 0o777).toBe(0o700);
    expect(launch.args).toEqual(['--settings', settings, '--session-id', SESSION]);
    expect(launch.env).toMatchObject({ PATH: '/bin', CANOPY_HOOK_SOCKET: join(dir, 'h.sock') });
    expect(launch.env).not.toHaveProperty('CLAUDECODE');
    expect(launch.env).not.toHaveProperty('CANOPY_USER_STATUSLINE');
    expect(launch.env['CANOPY_SESSION']).toBe(SESSION);
    expect(adapter.launch(SESSION, {}, { resume: 'other-conversation' }).args).toEqual([
      '--settings',
      settings,
      '--resume',
      'other-conversation',
    ]);
  });

  it('passes only a permission mode claude takes, after the extra arguments (sprint 7.5, P2, P3)', () => {
    const settings = join(dir, `claude-${SESSION}.json`);
    expect(
      adapter.launch(SESSION, {}, { extraArgs: ['--model', 'opus'], permissionMode: 'acceptEdits' })
        .args,
    ).toEqual([
      '--settings',
      settings,
      '--session-id',
      SESSION,
      '--model',
      'opus',
      '--permission-mode',
      'acceptEdits',
    ]);
    // A mode Canopy doesn't offer, or an unknown one, is never passed: `claude` would exit on the latter.
    for (const permissionMode of ['bypassPermissions', 'bogus'])
      expect(adapter.launch(SESSION, {}, { permissionMode }).args).toEqual([
        '--settings',
        settings,
        '--session-id',
        SESSION,
      ]);
  });

  it("appends the ask line only when asked, with a user's own after it, before the mode and prompt (T5-116)", () => {
    const settings = join(dir, `claude-${SESSION}.json`);
    expect(
      adapter.launch(
        SESSION,
        {},
        {
          extraArgs: ['--append-system-prompt', 'Be brief.', '--model', 'opus'],
          askWithOptions: true,
          permissionMode: 'auto',
          prompt: 'Start the task.',
        },
      ).args,
    ).toEqual([
      '--settings',
      settings,
      '--session-id',
      SESSION,
      '--model',
      'opus',
      '--append-system-prompt',
      `${ASK_LINE}\n\nBe brief.`,
      '--permission-mode',
      'auto',
      '--',
      'Start the task.',
    ]);
    // Off, the user's own arguments pass as they are, and no line.
    expect(
      adapter.launch(SESSION, {}, { extraArgs: ['--append-system-prompt', 'Be brief.'] }).args,
    ).toEqual([
      '--settings',
      settings,
      '--session-id',
      SESSION,
      '--append-system-prompt',
      'Be brief.',
    ]);
    expect(adapter.launch(SESSION, {}, { askWithOptions: false }).args).not.toContain(
      '--append-system-prompt',
    );
  });

  it("passes on the user's own status line, with its padding and refresh, for the session's folder", () => {
    const folder = join(dir, 'repo');
    const config = join(dir, 'config');
    mkdirSync(join(folder, '.claude'), { recursive: true });
    mkdirSync(config);
    writeFileSync(
      join(config, 'settings.json'),
      JSON.stringify({
        statusLine: { type: 'command', command: 'user-line', padding: 1, refreshInterval: 5 },
      }),
    );
    const launch = adapter.launch(
      SESSION,
      { PATH: '/bin', CLAUDE_CONFIG_DIR: config },
      { cwd: folder },
    );
    expect(launch.env['CANOPY_USER_STATUSLINE']).toBe('user-line');
    const written = JSON.parse(readFileSync(join(dir, `claude-${SESSION}.json`), 'utf8')) as {
      statusLine: Record<string, unknown>;
    };
    expect(written.statusLine).toMatchObject({ padding: 1, refreshInterval: 5 });
  });

  it("removes a session's settings file once it ends", () => {
    adapter.launch(SESSION, { PATH: '/bin' });
    const settings = join(dir, `claude-${SESSION}.json`);
    expect(existsSync(settings)).toBe(true);
    watcher?.exit();
    watcher?.dispose();
    expect(existsSync(settings)).toBe(false);
  });

  it("reports the status line's usage and limits, without changing the state", () => {
    const status = (body: Record<string, unknown>) => statusReport(SESSION, body);
    watcher?.hook(
      status({ context_window: { used_percentage: null }, cost: { total_cost_usd: 0 } }),
    );
    watcher?.hook(
      status({
        context_window: { used_percentage: 10 },
        cost: { total_cost_usd: 0.16 },
        rate_limits: { five_hour: { used_percentage: 65, resets_at: 1000 } },
      }),
    );
    watcher?.hook(statusReport('someone-else', { cost: { total_cost_usd: 9 } }));
    expect(usages).toEqual([
      [{ costUsd: 0, conversationId: SESSION }, undefined],
      [
        { contextPercent: 10, costUsd: 0.16, conversationId: SESSION },
        { fiveHour: { usedPercent: 65, resetsAt: 1_000_000 } },
      ],
    ]);
    expect(states).toEqual([]);
  });

  // Sprint 2.11, P6 and P9: the reports around the trial's compaction (100k window, 2.1.339, sprint Log).
  it('keeps the compaction point through the report at 0, and hands the PR address to main apart', () => {
    const urls: (string | undefined)[] = [];
    const id = 'f6c1a9d2-0000-4000-8000-000000000002';
    adapter.launch(id, { PATH: '/bin', CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '60' });
    const own = adapter.watch(id, PID + 1, {
      state: () => undefined,
      prompt: () => undefined,
      inbox: () => undefined,
      usage: (u, _l, url) => {
        usages.push([u, undefined]);
        urls.push(url);
      },
      conversation: () => undefined,
      link: () => undefined,
      conversationStart: () => undefined,
      edit: () => undefined,
      turn: () => undefined,
      fly: () => undefined,
    });
    const report = (body: Record<string, unknown>) => {
      own.hook({ canopy_session: id, canopy_status: { session_id: id, ...body } });
    };
    const pr = {
      number: 29,
      url: 'https://github.com/eyalalon171/canopy/pull/29',
      review_state: 'draft',
    };
    report({ context_window: { used_percentage: 66, total_input_tokens: 66245 }, pr });
    report({ context_window: { used_percentage: 0, total_input_tokens: 0 }, pr });
    report({ context_window: { used_percentage: null, total_input_tokens: 0 } });
    own.dispose();
    const pullRequest = { number: 29, kind: 'pr', reviewState: 'draft' };
    expect(usages.map(([u]) => u)).toEqual([
      // The override (60) is below the derived point (67%), so it wins.
      { contextPercent: 66, compactPercent: 60, pullRequest, conversationId: id },
      { contextPercent: 0, compactPercent: 60, pullRequest, conversationId: id },
      // No context yet: no bar, so no point; and the PR has gone.
      { conversationId: id },
    ]);
    expect(urls).toEqual([pr.url, pr.url, undefined]);
  });

  // T2-26: an override in the folder's settings `env` beats the launch environment's, as it does in Claude Code.
  it("takes the compaction override from the session's folder settings over Canopy's environment", () => {
    const id = 'f6c1a9d2-0000-4000-8000-000000000003';
    const folder = join(dir, 'repo-override');
    mkdirSync(join(folder, '.claude'), { recursive: true });
    writeFileSync(
      join(folder, '.claude', 'settings.local.json'),
      JSON.stringify({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50' } }),
    );
    adapter.launch(
      id,
      {
        PATH: '/bin',
        CLAUDE_CONFIG_DIR: join(dir, 'no-config'),
        CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '60',
      },
      { cwd: folder },
    );
    const points: (number | undefined)[] = [];
    const own = adapter.watch(id, PID + 2, {
      state: () => undefined,
      prompt: () => undefined,
      inbox: () => undefined,
      usage: (u) => points.push(u.compactPercent),
      conversation: () => undefined,
      link: () => undefined,
      conversationStart: () => undefined,
      edit: () => undefined,
      turn: () => undefined,
      fly: () => undefined,
    });
    own.hook({
      canopy_session: id,
      canopy_status: {
        session_id: id,
        context_window: { used_percentage: 66, total_input_tokens: 66245 },
      },
    });
    own.dispose();
    expect(points).toEqual([50]);
  });

  it('gives a session the API only with its secret: the MCP server, the read tools allowed, and its name (sprint 5.4)', async () => {
    const withApi = createClaudeAdapter({ registryDir: dir });
    await withApi.prepare({
      runDir: dir,
      socketPath: join(dir, 'h.sock'),
      api: { socketPath: join(dir, 'a.sock'), tools: ['sessions', 'plan'] },
    });
    const settings = join(dir, `claude-${SESSION}.json`);
    const launch = withApi.launch(
      SESSION,
      { PATH: '/bin' },
      { apiSecret: 'c'.repeat(64), name: 'app-5.4' },
    );
    expect(launch.args.slice(0, 4)).toEqual([
      '--settings',
      settings,
      '--mcp-config',
      apiMcpConfig(),
    ]);
    expect(launch.args.slice(4)).toEqual(['--session-id', SESSION, '-n', 'app-5.4']);
    expect(launch.env).toMatchObject({
      CANOPY_API_SOCKET: join(dir, 'a.sock'),
      CANOPY_API_SECRET: 'c'.repeat(64),
    });
    const written = JSON.parse(readFileSync(settings, 'utf8')) as Record<string, unknown>;
    expect(written['permissions']).toEqual({
      allow: ['mcp__canopy__sessions', 'mcp__canopy__plan'],
      deny: ['SendMessage', 'ListAgents'],
    });
    // No secret, no API: nothing to call it with.
    const bare = withApi.launch(SESSION, { PATH: '/bin' });
    expect(bare.args).toEqual(['--settings', settings, '--session-id', SESSION]);
    expect(bare.env).not.toHaveProperty('CANOPY_API_SOCKET');
    expect(JSON.parse(readFileSync(settings, 'utf8'))).not.toHaveProperty('permissions');
  });

  it("reports the inbox SessionStart's forwarder adds, a plain absolute path only (sprint 5.4, P6)", () => {
    const start = (inbox: unknown) => {
      watcher?.hook({
        canopy_session: SESSION,
        canopy_inbox: inbox,
        hook: { session_id: SESSION, hook_event_name: 'SessionStart', source: 'startup' },
      });
    };
    start('');
    start('relative.sock');
    start(7);
    expect(inboxes).toEqual([]);
    start('/tmp/cc-socks/4242.sock');
    expect(inboxes).toEqual(['/tmp/cc-socks/4242.sock']);
    // Only SessionStart's report carries it.
    watcher?.hook({
      canopy_session: SESSION,
      canopy_inbox: '/tmp/other.sock',
      hook: { session_id: SESSION, hook_event_name: 'Stop' },
    });
    expect(inboxes).toEqual(['/tmp/cc-socks/4242.sock']);
  });

  it("matches payloads to sessions by Canopy's id, not Claude Code's (P13)", () => {
    expect(adapter.sessionOf({ canopy_session: 'k1', hook: { session_id: 'c9' } })).toBe('k1');
    expect(adapter.sessionOf(statusReport('c9', {}))).toBe(SESSION);
    expect(adapter.sessionOf({ session_id: SESSION, hook_event_name: 'Stop' })).toBeUndefined();
    expect(adapter.sessionOf({ canopy_session: '', hook: {} })).toBeUndefined();
    expect(adapter.sessionOf({ canopy_session: 7, hook: {} })).toBeUndefined();
  });

  // The sequences measured on 2.1.337 (sprint 2.1 Log).
  const RESUMED = 'aaaaaaaa-1111-4111-8111-000000000001';
  const CLEARED = 'cccccccc-3333-4333-8333-000000000003';

  it('follows /resume: the light carries on, the resumed conversation is the one to reopen', async () => {
    hook('SessionStart', { source: 'startup' });
    hook('UserPromptSubmit', { prompt: 'first' });
    hook('Stop');
    hook('SessionEnd', { reason: 'resume' });
    hook('SessionStart', { source: 'resume' }, RESUMED);
    expect(conversations).toEqual([RESUMED]);
    watcher?.hook(statusReport(RESUMED, { context_window: { used_percentage: 4 } }));
    hook('UserPromptSubmit', { prompt: 'go on' }, RESUMED);
    // Late reports from the conversation it left count for nothing.
    hook('Stop', {}, SESSION);
    watcher?.hook(statusReport(SESSION, { context_window: { used_percentage: 50 } }));
    registry('busy', RESUMED);
    await new Promise((r) => setTimeout(r, 30));
    registry('idle', RESUMED);
    // The switch itself leaves the session idle: the user typed it, so the finished turn was seen.
    await expect
      .poll(() => states)
      .toEqual(['working', 'turn_ended', 'idle', 'working', 'turn_ended']);
    expect(prompts).toEqual(['first', 'go on']);
    expect(usages).toEqual([[{ contextPercent: 4, conversationId: RESUMED }, undefined]]);
  });

  it('follows /clear: the new conversation is the one to reopen only once it has a prompt', () => {
    hook('UserPromptSubmit', { prompt: 'first' });
    hook('Stop');
    hook('SessionEnd', { reason: 'clear' });
    // Hooks are async: the status line's report can arrive before the SessionStart that switches.
    watcher?.hook(statusReport(CLEARED, { cost: { total_cost_usd: 0 } }));
    hook('SessionStart', { source: 'clear' }, CLEARED);
    // Each report names the conversation its cost counts for (sprint 2.8, ADR 0017).
    expect(usages).toEqual([[{ costUsd: 0, conversationId: CLEARED }, undefined]]);
    expect(conversations).toEqual([]);
    hook('UserPromptSubmit', { prompt: 'fresh start' }, CLEARED);
    expect(conversations).toEqual([CLEARED]);
    expect(states).toEqual(['working', 'turn_ended', 'idle', 'working']);
  });

  it("follows /clear when the new SessionStart arrives before the old SessionEnd (hooks are async; sprint 2.7's checks)", () => {
    hook('UserPromptSubmit', { prompt: 'first' });
    hook('Stop');
    hook('SessionStart', { source: 'clear' }, CLEARED);
    hook('SessionEnd', { reason: 'clear' });
    hook('UserPromptSubmit', { prompt: 'fresh start' }, CLEARED);
    expect(conversations).toEqual([CLEARED]);
    expect(states).toEqual(['working', 'turn_ended', 'idle', 'working']);
  });

  // T2-29: the saved e1 runs of 2026-12-09 and the task's trial on 2.1.341 (`resume-clear-before-prompt`).
  it('reports each conversation it starts holding, new or resumed, for the light; not /compact', () => {
    hook('SessionStart', { source: 'startup' });
    hook('UserPromptSubmit', { prompt: 'first' });
    hook('Stop');
    hook('PreCompact', { trigger: 'manual' });
    hook('SessionStart', { source: 'compact' });
    hook('SessionEnd', { reason: 'resume' });
    hook('SessionStart', { source: 'resume' }, RESUMED);
    hook('SessionEnd', { reason: 'clear' }, RESUMED);
    hook('SessionStart', { source: 'clear' }, CLEARED);
    // A source it doesn't know says nothing.
    hook('SessionStart', { source: 'something-new' }, CLEARED);
    expect(starts).toEqual(['new', 'resumed', 'new']);
  });

  it('reports a --resume launch as resumed, whose id is the one it began with, and its /clear before a prompt as new', () => {
    // The watcher of a reopened session begins with the saved id, so its SessionStart switches nothing.
    hook('SessionStart', { source: 'resume' });
    hook('SessionEnd', { reason: 'clear' });
    hook('SessionStart', { source: 'clear' }, CLEARED);
    expect(starts).toEqual(['resumed', 'new']);
    // Main's state doesn't change: it reports only changes, and both leave it idle.
    expect(states).toEqual([]);
  });

  it('still ends on a real exit after a switch', () => {
    hook('SessionEnd', { reason: 'clear' });
    hook('SessionStart', { source: 'clear' }, CLEARED);
    hook('SessionEnd', { reason: 'other' }, CLEARED);
    expect(states).toEqual(['exited']);
  });

  it('reports state changes only, and each prompt', () => {
    hook('SessionStart');
    hook('UserPromptSubmit', { prompt: 'fix the login bug' });
    hook('PreToolUse', { tool_name: 'Read' });
    hook('PermissionRequest', { tool_name: 'Bash' });
    hook('PostToolUse', { tool_name: 'Bash' });
    hook('Stop');
    expect(states).toEqual(['working', 'needs_you', 'working', 'turn_ended']);
    expect(prompts).toEqual(['fix the login bug']);
  });

  it("doesn't report prompts Claude Code submits itself (a background task waking it)", () => {
    hook('UserPromptSubmit', { prompt: '<task-notification>\n<status>completed</status>' });
    hook('UserPromptSubmit', { prompt: 'the real one' });
    expect(prompts).toEqual(['the real one']);
  });

  it('keeps reading the registry while background work runs, and ends it on idle', async () => {
    registry('busy');
    hook('UserPromptSubmit', { prompt: 'go' });
    await new Promise((r) => setTimeout(r, 30));
    registry('shell');
    hook('Stop', { background_tasks: [{ type: 'shell', status: 'running' }] });
    await new Promise((r) => setTimeout(r, 50));
    expect(states).toEqual(['working', 'background']);
    registry('idle');
    await expect.poll(() => states).toEqual(['working', 'background', 'turn_ended']);
  });

  it('reads the registry at a question, so Esc (no hook) ends it', async () => {
    registry('busy');
    hook('UserPromptSubmit', { prompt: 'ask me' });
    hook('PreToolUse', { tool_name: 'AskUserQuestion' });
    registry('waiting');
    await new Promise((r) => setTimeout(r, 50));
    expect(states).toEqual(['working', 'needs_you']);
    registry('idle');
    await expect.poll(() => states).toEqual(['working', 'needs_you', 'turn_ended']);
  });

  it('turns working when an approved tool runs: the registry goes waiting → busy, no hook yet (T1-8)', async () => {
    registry('busy');
    hook('UserPromptSubmit', { prompt: 'run the tests' });
    hook('PermissionRequest', { tool_name: 'Bash' });
    await new Promise((r) => setTimeout(r, 50));
    registry('waiting');
    await new Promise((r) => setTimeout(r, 50));
    expect(states).toEqual(['working', 'needs_you']);
    registry('busy');
    await expect.poll(() => states).toEqual(['working', 'needs_you', 'working']);
  });

  it("keeps a background agent's light through its own hooks, and returns there once its prompt is answered (T1-9)", async () => {
    // The sequence of sprint 1.6's second trial: the registry stays busy while the agent runs.
    const agent = { agent_id: 'a1', agent_type: 'general-purpose' };
    registry('busy');
    hook('UserPromptSubmit', { prompt: 'start an agent' });
    hook('Stop', { background_tasks: [{ type: 'subagent', status: 'running' }] });
    hook('PreToolUse', { tool_name: 'Bash', ...agent });
    hook('PostToolUse', { tool_name: 'Bash', ...agent });
    await new Promise((r) => setTimeout(r, 50));
    registry('waiting');
    hook('PermissionRequest', { tool_name: 'Bash', ...agent });
    await new Promise((r) => setTimeout(r, 50));
    expect(states).toEqual(['working', 'background', 'needs_you']);
    registry('busy');
    await expect.poll(() => states).toEqual(['working', 'background', 'needs_you', 'background']);
  });

  it("ignores payloads that aren't wrapped, and a conversation's reports before it switches to it", () => {
    watcher?.hook({ session_id: SESSION, hook_event_name: 'UserPromptSubmit' });
    hook('UserPromptSubmit', {}, 'other');
    expect(states).toEqual([]);
  });

  // Sprint 5.2, P5: the registry entry appears only once the folder-trust prompt is answered (2.1.339, sprint 5.2 Log).
  it('says the session is ready once its registry entry appears, not before, and only once', async () => {
    let ready = 0;
    watcher?.whenReady(() => (ready += 1));
    await new Promise((r) => setTimeout(r, 250));
    expect(ready).toBe(0);
    // Another session's entry at this pid (a stale one) says nothing.
    registry('idle', 'someone-else');
    await new Promise((r) => setTimeout(r, 250));
    expect(ready).toBe(0);
    registry('idle');
    await expect.poll(() => ready).toBe(1);
    registry('busy');
    await new Promise((r) => setTimeout(r, 250));
    expect(ready).toBe(1);
    expect(states).toEqual([]);
  });

  it('never says a session is ready once it has ended', async () => {
    let ready = 0;
    watcher?.whenReady(() => (ready += 1));
    watcher?.exit();
    registry('idle');
    await new Promise((r) => setTimeout(r, 250));
    expect(ready).toBe(0);
    watcher?.whenReady(() => (ready += 1));
    await new Promise((r) => setTimeout(r, 250));
    expect(ready).toBe(0);
  });

  // Sprint 5.19, P2: a turn's record, its spend from the status line's cost, its end from `Stop` or the state.
  it("reports a turn at its Stop, with its reply, tools, files and spend from the status line's cost", () => {
    watcher?.hook({ ...statusReport(SESSION, { cost: { total_cost_usd: 0.1 } }) });
    hook('UserPromptSubmit', { prompt: 'Fix it\nplease', prompt_id: 'p1' });
    hook('PreToolUse', {
      tool_name: 'Edit',
      tool_input: { file_path: '/repo/a.ts' },
      prompt_id: 'p1',
    });
    hook('PreToolUse', { tool_name: 'mcp__canopy__batch', tool_input: {}, prompt_id: 'p1' });
    watcher?.hook({ ...statusReport(SESSION, { cost: { total_cost_usd: 0.25 } }) });
    hook('Stop', { last_assistant_message: 'Fixed.', prompt_id: 'p1' });
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({
      prompt: 'Fix it',
      reply: 'Fixed.',
      tools: [{ name: 'Edit', count: 1 }],
      calls: [{ name: 'batch', count: 1 }],
      files: ['/repo/a.ts'],
      spendUsd: 0.15,
      ending: 'done',
    });
    // A report after the Stop, before the next prompt, updates the spend under the same id.
    watcher?.hook({ ...statusReport(SESSION, { cost: { total_cost_usd: 0.3 } }) });
    expect(turns).toHaveLength(2);
    expect(turns[1]).toMatchObject({ id: turns[0]?.id, spendUsd: 0.2 });
  });

  it('records a turn the registry ended with no Stop as stopped, and one ended by the exit as exited', async () => {
    registry('idle');
    hook('UserPromptSubmit', { prompt: 'go', prompt_id: 'p1' });
    await new Promise((r) => setTimeout(r, 50));
    registry('busy');
    await new Promise((r) => setTimeout(r, 50));
    registry('idle');
    await expect.poll(() => turns.map((t) => t.ending)).toEqual(['stopped']);
    hook('UserPromptSubmit', { prompt: 'again', prompt_id: 'p2' });
    watcher?.exit();
    expect(turns.map((t) => [t.prompt, t.ending])).toEqual([
      ['go', 'stopped'],
      ['again', 'exited'],
    ]);
  });

  it('ends a working turn when the registry changes to idle (an interrupt: no hook)', async () => {
    registry('idle');
    hook('UserPromptSubmit', { prompt: 'go' });
    // The stale idle read at the start of the turn is a baseline, not an end.
    await new Promise((r) => setTimeout(r, 50));
    expect(states).toEqual(['working']);
    registry('busy');
    await new Promise((r) => setTimeout(r, 50));
    registry('idle');
    await expect.poll(() => states).toEqual(['working', 'turn_ended']);
  });

  it('ends a turn whose registry was idle from the first read, once idle has held past the last hook (T1-6)', async () => {
    // Esc 50 ms after Enter (sprint 1.6 Log): the registry went busy → idle before the prompt's hook arrived.
    registry('idle');
    hook('UserPromptSubmit', { prompt: 'go' });
    await new Promise((r) => setTimeout(r, 60));
    expect(states).toEqual(['working']);
    await expect.poll(() => states).toEqual(['working', 'turn_ended']);
  });

  it("doesn't end a turn on a held idle while hooks keep coming, or once the registry turned busy", async () => {
    registry('idle');
    hook('UserPromptSubmit', { prompt: 'go' });
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 80));
      hook('PreToolUse', { tool_name: 'Read' });
    }
    expect(states).toEqual(['working']);
    registry('busy');
    await new Promise((r) => setTimeout(r, 300));
    expect(states).toEqual(['working']);
  });

  it("doesn't end a turn from another session's registry entry", async () => {
    hook('UserPromptSubmit');
    registry('busy');
    await new Promise((r) => setTimeout(r, 50));
    writeFileSync(
      join(dir, `${String(PID)}.json`),
      JSON.stringify({ sessionId: 'x', status: 'idle' }),
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(states).toEqual(['working']);
  });

  it('turns exited when the process exits, without SessionEnd, and stays there', async () => {
    hook('UserPromptSubmit');
    watcher?.exit();
    registry('busy');
    await new Promise((r) => setTimeout(r, 30));
    registry(undefined);
    hook('UserPromptSubmit');
    expect(states).toEqual(['working', 'exited']);
  });

  // T1-18: the folder-trust prompt, read from the output; its real writes on 2.1.346 (T1-18's trial).
  describe('the folder-trust prompt', () => {
    const trustWrites = (
      JSON.parse(readFileSync(new URL('trust.fixture.json', import.meta.url), 'utf8')) as {
        writes: string[];
      }
    ).writes;
    const showPrompt = () => {
      for (const write of trustWrites) watcher?.output?.(write);
    };

    it('needs you while it shows, idle once the registry entry appears, and stays idle at SessionStart', async () => {
      showPrompt();
      await expect.poll(() => states).toEqual(['needs_you']);
      await new Promise((r) => setTimeout(r, 50));
      // Measured order once answered: the entry (idle) with SessionStart.
      registry('idle');
      await expect.poll(() => states).toEqual(['needs_you', 'idle']);
      hook('SessionStart', { source: 'startup' });
      expect(states).toEqual(['needs_you', 'idle']);
      expect(starts).toEqual(['new']);
    });

    it('ends at SessionStart when it comes before the registry is read', async () => {
      showPrompt();
      await expect.poll(() => states).toEqual(['needs_you']);
      hook('SessionStart', { source: 'startup' });
      expect(states).toEqual(['needs_you', 'idle']);
    });

    it('is exited when the user answers No, exit', async () => {
      showPrompt();
      await expect.poll(() => states).toEqual(['needs_you']);
      watcher?.exit();
      expect(states).toEqual(['needs_you', 'exited']);
    });

    it("isn't read once the session started, nor while its registry entry exists", async () => {
      registry('idle');
      showPrompt();
      await new Promise((r) => setTimeout(r, 100));
      expect(states).toEqual([]);
      hook('SessionStart', { source: 'resume' });
      registry(undefined);
      showPrompt();
      await new Promise((r) => setTimeout(r, 100));
      expect(states).toEqual([]);
    });

    it("isn't raised by a registry read that ends after the session started", async () => {
      registryReads.delayMs = 80;
      showPrompt();
      hook('SessionStart', { source: 'startup' });
      await new Promise((r) => setTimeout(r, 200));
      expect(states).toEqual([]);
    });

    it('says nothing for output without the prompt', async () => {
      watcher?.output?.('fake agent ready (session 1)\r\n> ');
      await new Promise((r) => setTimeout(r, 100));
      expect(states).toEqual([]);
    });
  });
});
