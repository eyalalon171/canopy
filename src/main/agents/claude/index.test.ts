import { mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AgentAdapter, AgentState, SessionWatcher } from '../adapter';
import { createClaudeAdapter } from '.';

const SESSION = 'f6c1a9d2-0000-4000-8000-000000000001';
const PID = 4242;

describe('Claude adapter', () => {
  let dir = '';
  let adapter: AgentAdapter;
  let watcher: SessionWatcher | undefined;
  let states: AgentState[] = [];
  let prompts: string[] = [];

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-adapter-'));
    adapter = createClaudeAdapter({ registryDir: dir, pollMs: 10 });
    await adapter.prepare({ runDir: dir, socketPath: join(dir, 'h.sock') });
    states = [];
    prompts = [];
    watcher = adapter.watch(SESSION, PID, {
      state: (s) => states.push(s),
      prompt: (t) => prompts.push(t),
    });
  });

  afterEach(() => {
    watcher?.dispose();
    rmSync(dir, { recursive: true, force: true });
  });

  const registry = (status: string | undefined): void => {
    const file = join(dir, `${String(PID)}.json`);
    if (status === undefined) unlinkSync(file);
    else writeFileSync(file, JSON.stringify({ sessionId: SESSION, status }));
  };
  const hook = (hook_event_name: string, extra: Record<string, unknown> = {}): void => {
    watcher?.hook({ session_id: SESSION, hook_event_name, ...extra });
  };

  it('writes its hook settings privately and launches claude with them and the session id', () => {
    const settings = join(dir, 'claude-hooks.json');
    expect(statSync(settings).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(settings, 'utf8'))).toHaveProperty('hooks.Stop');
    const launch = adapter.launch(SESSION, { PATH: '/bin', CLAUDECODE: '1' });
    expect(launch.args).toEqual(['--settings', settings, '--session-id', SESSION]);
    expect(launch.env).toMatchObject({ PATH: '/bin', CANOPY_HOOK_SOCKET: join(dir, 'h.sock') });
    expect(launch.env).not.toHaveProperty('CLAUDECODE');
  });

  it('matches payloads to sessions by session_id', () => {
    expect(adapter.sessionOf({ session_id: SESSION, hook_event_name: 'Stop' })).toBe(SESSION);
    expect(adapter.sessionOf({ hook_event_name: 'Stop' })).toBeUndefined();
    expect(adapter.sessionOf({ session_id: 7, hook_event_name: 'Stop' })).toBeUndefined();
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

  it("ignores another session's payloads", () => {
    watcher?.hook({ session_id: 'other', hook_event_name: 'UserPromptSubmit' });
    expect(states).toEqual([]);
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
});
