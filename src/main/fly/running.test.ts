import { describe, expect, it } from 'vitest';

import type { FlyRunning } from '../../shared/fly';
import { RunningTools, shownTool } from './running';

describe('shownTool (T7-21)', () => {
  it('shows a path inside the session’s folder relative to it, and leaves one outside it out', () => {
    expect(shownTool({ tool: 'Edit', path: '/w/repo/src/a.ts' }, '/w/repo')).toEqual({
      tool: 'Edit',
      text: 'src/a.ts',
    });
    expect(shownTool({ tool: 'Read', path: '/w/repo-other/a.ts' }, '/w/repo')).toEqual({
      tool: 'Read',
    });
    expect(shownTool({ tool: 'Read', path: '/etc/hosts' }, '/w/repo')).toEqual({ tool: 'Read' });
    expect(shownTool({ tool: 'Grep', path: '/w/repo' }, '/w/repo')).toEqual({ tool: 'Grep' });
    expect(shownTool({ tool: 'Read', path: '/w/repo/a.ts' }, undefined)).toEqual({ tool: 'Read' });
  });

  it('keeps a command, cut to one line, and the subagent mark', () => {
    expect(shownTool({ tool: 'Bash', command: 'pnpm test\nmore', agent: true }, '/w')).toEqual({
      tool: 'Bash',
      text: 'pnpm test …',
      agent: true,
    });
  });
});

describe('RunningTools in main (T7-21)', () => {
  it('keeps each session’s tools for its open turn, says when they change, and forgets an ended one', () => {
    const sent: FlyRunning[] = [];
    const tools = new RunningTools(
      (id) => (id === 's1' ? '/w/repo' : undefined),
      (r) => sent.push(r),
    );
    tools.set('s1', [{ tool: 'Edit', path: '/w/repo/a.ts' }]);
    tools.set('s1', [{ tool: 'Edit', path: '/w/repo/a.ts' }]); // no change, nothing sent
    tools.set('s2', [{ tool: 'Bash', command: 'ls' }]);
    expect(tools.all()).toEqual([
      { sessionId: 's1', tools: [{ tool: 'Edit', text: 'a.ts' }] },
      { sessionId: 's2', tools: [{ tool: 'Bash', text: 'ls' }] },
    ]);
    tools.set('s1', []);
    tools.forget('s2');
    tools.forget('s2');
    expect(tools.all()).toEqual([]);
    expect(sent.map((r) => [r.sessionId, r.tools.length])).toEqual([
      ['s1', 1],
      ['s2', 1],
      ['s1', 0],
      ['s2', 0],
    ]);
  });
});
