import { describe, expect, it } from 'vitest';

import type { FlyRunningCall } from '../../../shared/fly';
import { runningCall, RunningTools } from './running';
import type { HookPayload } from './state';

/** A hook as Claude Code sends it, with only the fields the tracker reads. */
function hook(
  event: string,
  tool?: string,
  id?: string,
  input?: unknown,
  agent?: string,
): HookPayload {
  return {
    hook_event_name: event,
    session_id: 'c-1',
    ...(tool === undefined ? {} : { tool_name: tool }),
    ...(id === undefined ? {} : { tool_use_id: id }),
    ...(input === undefined ? {} : { tool_input: input }),
    ...(agent === undefined ? {} : { agent_id: agent }),
  };
}

function tracker() {
  const reports: (readonly FlyRunningCall[])[] = [];
  const running = new RunningTools((calls) => reports.push(calls));
  const names = () => (reports.at(-1) ?? []).map((c) => c.tool);
  return { running, reports, names };
}

describe('runningCall (T7-21)', () => {
  it("reads a Bash command's first line, cut, and the absolute path a file tool names", () => {
    expect(runningCall(hook('PreToolUse', 'Bash', 't1', { command: 'pnpm test' }))).toEqual({
      tool: 'Bash',
      command: 'pnpm test',
    });
    expect(
      runningCall(hook('PreToolUse', 'Bash', 't1', { command: 'cd a\nmake all' }))?.command,
    ).toBe('cd a …');
    const long = runningCall(hook('PreToolUse', 'Bash', 't1', { command: 'x'.repeat(500) }));
    expect(long?.command).toHaveLength(120);
    expect(long?.command?.endsWith('…')).toBe(true);
    expect(runningCall(hook('PreToolUse', 'Edit', 't2', { file_path: '/w/src/a.ts' }))).toEqual({
      tool: 'Edit',
      path: '/w/src/a.ts',
    });
    expect(
      runningCall(hook('PreToolUse', 'NotebookEdit', 't3', { notebook_path: '/w/n.ipynb' }))?.path,
    ).toBe('/w/n.ipynb');
    expect(runningCall(hook('PreToolUse', 'Grep', 't4', { pattern: 'a', path: '/w/src' }))).toEqual(
      { tool: 'Grep', path: '/w/src' },
    );
  });

  it('names only the tool for a relative path, another input or none, and marks a subagent', () => {
    expect(runningCall(hook('PreToolUse', 'Read', 't1', { file_path: 'a.ts' }))).toEqual({
      tool: 'Read',
    });
    expect(runningCall(hook('PreToolUse', 'WebFetch', 't1', { url: 'https://x' }))).toEqual({
      tool: 'WebFetch',
    });
    expect(runningCall(hook('PreToolUse', 'Bash', 't1'))).toEqual({ tool: 'Bash' });
    expect(runningCall(hook('PreToolUse', 'Bash', 't1', { command: 'ls' }, 'a1'))).toEqual({
      tool: 'Bash',
      command: 'ls',
      agent: true,
    });
    expect(runningCall(hook('PreToolUse'))).toBeUndefined();
  });
});

describe('RunningTools (T7-21)', () => {
  it('shows a call from its PreToolUse to its PostToolUse, paired by tool_use_id', () => {
    const t = tracker();
    t.running.open();
    t.running.hook(hook('PreToolUse', 'Bash', 'b1', { command: 'sleep 2' }));
    expect(t.names()).toEqual(['Bash']);
    t.running.hook(hook('PostToolUse', 'Bash', 'b1'));
    expect(t.names()).toEqual([]);
    t.running.hook(hook('PreToolUse', 'Read', 'r1', { file_path: '/w/a' }));
    t.running.hook(hook('PostToolUseFailure', 'Read', 'r1'));
    expect(t.reports).toHaveLength(4);
    expect(t.names()).toEqual([]);
  });

  it('keeps calls that run at once, oldest first, a subagent’s among them', () => {
    const t = tracker();
    t.running.open();
    t.running.hook(hook('PreToolUse', 'Agent', 'a0', { description: 'look' }));
    t.running.hook(hook('PreToolUse', 'Bash', 'b1', { command: 'sleep 1' }, 'agent-1'));
    t.running.hook(hook('PreToolUse', 'Read', 'r1', { file_path: '/w/a' }));
    expect(t.names()).toEqual(['Agent', 'Bash', 'Read']);
    expect(t.reports.at(-1)?.[1]).toEqual({ tool: 'Bash', command: 'sleep 1', agent: true });
    t.running.hook(hook('PostToolUse', 'Bash', 'b1', undefined, 'agent-1'));
    expect(t.names()).toEqual(['Agent', 'Read']);
  });

  it('never shows a call whose PostToolUse came first (the tools-changed run of 2026-12-14: 1 ms apart)', () => {
    const t = tracker();
    t.running.open();
    t.running.hook(hook('PostToolUse', 'ToolSearch', 's1'));
    t.running.hook(hook('PreToolUse', 'ToolSearch', 's1', { query: 'x' }));
    expect(t.reports).toEqual([]);
  });

  it('ends a call turned down, which gets no PostToolUse, at its thread’s next call (the fly-answer run of 2026-12-15)', () => {
    const t = tracker();
    t.running.open();
    // Keep planning: ExitPlanMode asks, gets no PostToolUse, and the turn goes on with a Write.
    t.running.hook(hook('PreToolUse', 'ExitPlanMode', 'p1', { plan: '…' }));
    t.running.hook(hook('PermissionRequest', 'ExitPlanMode'));
    // A subagent's call doesn't end the session's own.
    t.running.hook(hook('PreToolUse', 'Bash', 'x1', { command: 'ls' }, 'agent-1'));
    expect(t.names()).toEqual(['ExitPlanMode', 'Bash']);
    t.running.hook(hook('PreToolUse', 'Write', 'w1', { file_path: '/w/plan.md' }));
    expect(t.names()).toEqual(['Bash', 'Write']);
  });

  it('keeps a call that asked and was allowed until its PostToolUse', () => {
    const t = tracker();
    t.running.open();
    t.running.hook(hook('PreToolUse', 'Bash', 'b1', { command: 'touch a' }));
    t.running.hook(hook('PermissionRequest', 'Bash'));
    expect(t.names()).toEqual(['Bash']);
    t.running.hook(hook('PostToolUse', 'Bash', 'b1'));
    expect(t.names()).toEqual([]);
  });

  it('clears what is left when the turn ends (an Esc sends no hook), and shows nothing between turns', () => {
    const t = tracker();
    t.running.open();
    t.running.hook(hook('PreToolUse', 'Bash', 'b1', { command: 'touch e1-esc.txt' }));
    t.running.close();
    expect(t.names()).toEqual([]);
    // A background subagent's calls after the turn's Stop (the background-agent runs of 2026-12-07 to 2026-12-09).
    const before = t.reports.length;
    t.running.hook(hook('PreToolUse', 'Bash', 'b2', { command: 'sleep 3' }, 'agent-1'));
    expect(t.reports).toHaveLength(before);
    // A close with nothing running says nothing.
    t.running.close();
    expect(t.reports).toHaveLength(before);
  });

  it('keeps at most 16 calls, the newest', () => {
    const t = tracker();
    t.running.open();
    for (let n = 0; n < 20; n += 1) t.running.hook(hook('PreToolUse', 'Read', `r${String(n)}`));
    expect(t.reports.at(-1)).toHaveLength(16);
  });
});
