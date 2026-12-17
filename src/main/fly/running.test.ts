import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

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

  describe('a folder reached through a link (T7-43)', () => {
    let base: string | undefined;
    afterEach(() => {
      if (base !== undefined) rmSync(base, { recursive: true, force: true });
      base = undefined;
    });

    /** `base/real/repo` with a file in it, `base/linked` a link to `base/real`, and `base/other` beside them. */
    function linked() {
      base = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-running-')));
      mkdirSync(join(base, 'real', 'repo', 'src'), { recursive: true });
      writeFileSync(join(base, 'real', 'repo', 'src', 'a.ts'), '');
      mkdirSync(join(base, 'other'));
      writeFileSync(join(base, 'other', 'b.ts'), '');
      symlinkSync(join(base, 'real'), join(base, 'linked'));
      return { real: join(base, 'real', 'repo'), viaLink: join(base, 'linked', 'repo'), base };
    }

    it('keeps the path of a file inside the folder, whichever side goes through the link', () => {
      const f = linked();
      // macOS's case: the folder Canopy keeps goes through `/var`, the hook names `/private/var`.
      expect(shownTool({ tool: 'Write', path: join(f.real, 'src', 'a.ts') }, f.viaLink)).toEqual({
        tool: 'Write',
        text: join('src', 'a.ts'),
      });
      expect(shownTool({ tool: 'Edit', path: join(f.viaLink, 'src', 'a.ts') }, f.real)).toEqual({
        tool: 'Edit',
        text: join('src', 'a.ts'),
      });
      // A `Write` of a file not on disk yet, in a folder that isn't either.
      expect(shownTool({ tool: 'Write', path: join(f.real, 'new', 'c.ts') }, f.viaLink)).toEqual({
        tool: 'Write',
        text: join('new', 'c.ts'),
      });
    });

    it('still shows no path for a file outside it, or for the folder itself', () => {
      const f = linked();
      expect(shownTool({ tool: 'Read', path: join(f.base, 'other', 'b.ts') }, f.viaLink)).toEqual({
        tool: 'Read',
      });
      expect(shownTool({ tool: 'Read', path: join(f.base, 'linked', 'x.ts') }, f.viaLink)).toEqual({
        tool: 'Read',
      });
      expect(shownTool({ tool: 'Grep', path: f.real }, f.viaLink)).toEqual({ tool: 'Grep' });
    });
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
