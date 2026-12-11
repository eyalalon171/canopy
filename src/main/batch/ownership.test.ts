import { describe, expect, it } from 'vitest';

import type { PlanSprint, RepoPlan } from '../../shared/plan';
import { covers, ownershipText, relativeIn, sprintRowOf } from './ownership';

const sprint = (id: string, branch: string, touches?: string[]): PlanSprint => ({
  id,
  slug: 's',
  phase: id.split('.')[0] ?? '',
  status: { mark: 'in-progress', note: '' },
  notes: '',
  branch,
  ...(touches === undefined ? {} : { touches }),
  line: 1,
});

describe('ownership (sprint 5.12)', () => {
  it('covers a file it lists, and a file inside a folder it lists, not one beside either', () => {
    const touches = ['src/main/batch/', 'docs/guide.md'];
    expect(covers(touches, 'docs/guide.md')).toBe(true);
    expect(covers(touches, 'src/main/batch/service.ts')).toBe(true);
    expect(covers(touches, 'src/main/batch/deep/x.ts')).toBe(true);
    expect(covers(touches, 'src/main/batchy.ts')).toBe(false);
    expect(covers(touches, 'docs/guide.md.bak')).toBe(false);
    expect(covers(touches, 'src/main/index.ts')).toBe(false);
    expect(covers(undefined, 'docs/guide.md')).toBe(false);
  });

  it('reads a path inside the session’s folder, as written or as the disk resolves it, and nothing outside', () => {
    const folders = ['/tmp/wt', '/private/tmp/wt'];
    expect(relativeIn(folders, '/tmp/wt/src/a.ts')).toBe('src/a.ts');
    expect(relativeIn(folders, '/private/tmp/wt/src/a.ts')).toBe('src/a.ts');
    expect(relativeIn(['/tmp/wt/'], '/tmp/wt/src/./b/../a.ts')).toBe('src/a.ts');
    expect(relativeIn(folders, '/tmp/wt-other/src/a.ts')).toBeUndefined();
    expect(relativeIn(folders, '/tmp/wt/../x/a.ts')).toBeUndefined();
    expect(relativeIn(folders, '/tmp/wt')).toBeUndefined();
    expect(relativeIn(folders, 'src/a.ts')).toBeUndefined();
  });

  it('finds a branch’s own sprint row: its branch’s copy first, else the default branch’s', () => {
    const plan: RepoPlan = {
      kind: 'plan',
      sprints: [
        { row: sprint('1.1', 'sprint-1.1-a', ['main.ts']), branches: [] },
        {
          row: sprint('1.1', 'sprint-1.1-a', ['own.ts']),
          branches: ['sprint-1.1-a'],
          change: 'changed',
        },
        { row: sprint('1.2', 'sprint-1.2-b', ['b.ts']), branches: [] },
        { row: sprint('1.3', 'sprint-1.3-c'), branches: ['sprint-1.3-c'], change: 'deleted' },
      ],
    } as unknown as RepoPlan;
    expect(sprintRowOf(plan, 'sprint-1.1-a')?.touches).toEqual(['own.ts']);
    expect(sprintRowOf(plan, 'sprint-1.2-b')?.touches).toEqual(['b.ts']);
    expect(sprintRowOf(plan, 'sprint-1.3-c')).toBeUndefined();
    expect(sprintRowOf(plan, 'task-t1-1-x')).toBeUndefined();
    expect(sprintRowOf(undefined, 'sprint-1.1-a')).toBeUndefined();
  });

  it('names each branch with the file, its session, and whether that session is closed', () => {
    expect(
      ownershipText('src/b.ts', [
        { branch: 'sprint-1.2-b', item: '1.2', sessions: ['app-1.2'], running: true },
      ]),
    ).toBe(
      "`src/b.ts` is in 1.2's `touches` (branch `sprint-1.2-b`, session `app-1.2`): message it if your change " +
        "affects its work. Your own sprint's `touches` doesn't list it, so no one planned this overlap.",
    );
    const two = ownershipText('src/b.ts', [
      { branch: 'sprint-1.2-b', item: '1.2', sessions: ['app-1.2'], running: false },
      { branch: 'sprint-x', sessions: [], running: false },
    ]);
    expect(two).toContain("session `app-1.2`, closed) and in `sprint-x`'s `touches` (no session)");
    expect(two).toContain('message them');
  });
});
