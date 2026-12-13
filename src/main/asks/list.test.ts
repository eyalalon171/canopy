import { describe, expect, it, vi } from 'vitest';

import type { Ask } from '../../shared/asks';
import {
  actOnRows,
  AskList,
  MAX_ASKS_PER_SESSION,
  type AskAction,
  type AskSpec,
  type RowAction,
} from './list';

const CALLER: Ask['caller'] = { sessionId: 's1', name: 'canopy-5.11', repoPath: '/w/canopy' };
const OTHER: Ask['caller'] = { sessionId: 's2', name: 'canopy-5.14', repoPath: '/w/canopy' };

function world() {
  let n = 0;
  const lists: (readonly Ask[])[] = [];
  const notices: [string, string][] = [];
  return {
    lists,
    notices,
    world: {
      now: () => 1000,
      newId: () => `a${String(++n)}`,
      changed: (asks: readonly Ask[]) => {
        lists.push(asks);
      },
      notify: (sessionId: string, text: string) => {
        notices.push([sessionId, text]);
        return Promise.resolve();
      },
    },
  };
}

function spec(act: AskAction, extra: Partial<AskSpec> = {}): AskSpec {
  return {
    kind: 'end_session',
    title: 'End canopy-5.14',
    details: ['On sprint-5.14-session-names'],
    act,
    ...extra,
  };
}

describe('AskList', () => {
  it('keeps an ask without running it, and shows it to the window', () => {
    const w = world();
    const asks = new AskList(w.world);
    const act = vi.fn<AskAction>(() => Promise.resolve('Ended.'));
    const answer = asks.add(CALLER, spec(act));
    expect(answer.kind).toBe('asked');
    expect(act).not.toHaveBeenCalled();
    expect(asks.list()).toEqual([
      {
        id: 'a1',
        kind: 'end_session',
        caller: CALLER,
        title: 'End canopy-5.14',
        details: ['On sprint-5.14-session-names'],
        notes: [],
        choices: [],
        rows: [],
        at: 1000,
      },
    ]);
    expect(w.lists.at(-1)).toHaveLength(1);
  });

  it('runs an ask on Confirm with the choices left on, and tells its caller the outcome', async () => {
    const w = world();
    const asks = new AskList(w.world);
    const act = vi.fn<AskAction>(() => Promise.resolve('Removed the worktree.'));
    asks.add(
      CALLER,
      spec(act, {
        kind: 'remove_worktree',
        choices: [{ id: 'delete-branch', label: 'Also delete the branch', on: false }],
      }),
    );
    expect(await asks.confirm('a1', ['delete-branch', 'not-a-choice'])).toBe(true);
    expect(act).toHaveBeenCalledWith(new Set(['delete-branch']));
    expect(asks.list()).toEqual([]);
    expect(w.lists.at(-1)).toEqual([]);
    expect(w.notices).toEqual([['s1', 'Removed the worktree.']]);
  });

  it('runs nothing on Decline, and tells its caller', async () => {
    const w = world();
    const asks = new AskList(w.world);
    const act = vi.fn<AskAction>(() => Promise.resolve('Ended.'));
    asks.add(CALLER, spec(act));
    expect(await asks.decline('a1')).toBe(true);
    expect(act).not.toHaveBeenCalled();
    expect(asks.list()).toEqual([]);
    expect(w.notices).toEqual([['s1', 'The user declined "End canopy-5.14". Nothing was done.']]);
  });

  it('answers each ask once: a second Confirm or Decline finds nothing', async () => {
    const w = world();
    const asks = new AskList(w.world);
    const act = vi.fn<AskAction>(() => Promise.resolve('Ended.'));
    asks.add(CALLER, spec(act));
    const [first, second] = await Promise.all([asks.confirm('a1', []), asks.confirm('a1', [])]);
    expect([first, second]).toEqual([true, false]);
    expect(await asks.decline('a1')).toBe(false);
    expect(act).toHaveBeenCalledTimes(1);
  });

  it('tells the caller when a confirmed ask fails', async () => {
    const w = world();
    const asks = new AskList(w.world);
    asks.add(
      CALLER,
      spec(() => Promise.reject(new Error('git said no'))),
    );
    await asks.confirm('a1', []);
    expect(w.notices).toEqual([
      ['s1', 'The user confirmed "End canopy-5.14", but it failed: git said no'],
    ]);
  });

  it('sends no notice when the action answers none', async () => {
    const w = world();
    const asks = new AskList(w.world);
    asks.add(
      CALLER,
      spec(() => Promise.resolve(undefined)),
    );
    await asks.confirm('a1', []);
    expect(w.notices).toEqual([]);
  });

  it("drops a caller's asks when it ends, and keeps the others'", () => {
    const w = world();
    const asks = new AskList(w.world);
    const act = vi.fn<AskAction>(() => Promise.resolve('Ended.'));
    asks.add(CALLER, spec(act));
    asks.add(OTHER, spec(act));
    asks.add(CALLER, spec(act));
    asks.ended('s1');
    expect(asks.list().map((a) => a.id)).toEqual(['a2']);
    expect(w.lists.at(-1)?.map((a) => a.id)).toEqual(['a2']);
    expect(act).not.toHaveBeenCalled();
    expect(w.notices).toEqual([]);
  });

  it('refuses more than its limit of waiting asks from one session', () => {
    const w = world();
    const asks = new AskList(w.world);
    const act = vi.fn<AskAction>(() => Promise.resolve('Ended.'));
    for (let i = 0; i < MAX_ASKS_PER_SESSION; i++)
      expect(asks.add(CALLER, spec(act)).kind).toBe('asked');
    const refused = asks.add(CALLER, spec(act));
    expect(refused).toEqual({
      kind: 'refused',
      reason: `${String(MAX_ASKS_PER_SESSION)} of your asks already wait for the user in Canopy; wait for their answer first.`,
    });
    expect(asks.add(OTHER, spec(act)).kind).toBe('asked');
  });
});

describe('a batch’s rows (sprint 5.17, P3)', () => {
  const row = (id: string, title: string, choices: string[] = []) => ({
    id,
    title,
    details: [],
    choices: choices.map((c) => ({ id: c, label: c, on: false })),
  });

  it('passes on the row ticks and row choices the user left on, and nothing else', async () => {
    const w = world();
    const asks = new AskList(w.world);
    const act = vi.fn<AskAction>(() => Promise.resolve('done'));
    asks.add(
      CALLER,
      spec(act, { kind: 'remove_worktrees', rows: [row('row-1', 'a', ['row-1:delete-branch'])] }),
    );
    expect(asks.list()[0]?.rows).toHaveLength(1);
    await asks.confirm('a1', ['row-1', 'row-1:delete-branch', 'row-9', 'nope']);
    expect(act).toHaveBeenCalledWith(new Set(['row-1', 'row-1:delete-branch']));
  });

  it('counts as one of the five asks, whatever its rows', () => {
    const w = world();
    const asks = new AskList(w.world);
    const many = Array.from({ length: 12 }, (_, n) => row(`row-${String(n + 1)}`, 'x'));
    for (let n = 0; n < MAX_ASKS_PER_SESSION; n++)
      expect(
        asks.add(
          CALLER,
          spec(() => Promise.resolve('x'), { rows: many }),
        ).kind,
      ).toBe('asked');
    expect(
      asks.add(
        CALLER,
        spec(() => Promise.resolve('x')),
      ).kind,
    ).toBe('refused');
  });

  it('runs the ticked rows in order, each alone, and names every row’s outcome', async () => {
    const ran: string[] = [];
    const rows: RowAction[] = [
      {
        row: row('row-1', 'A new worktree on a'),
        act: () => (ran.push('a'), Promise.resolve('started.')),
      },
      {
        row: row('row-2', 'A new worktree on b'),
        act: () => (ran.push('b'), Promise.resolve('started.')),
      },
      {
        row: row('row-3', 'A new worktree on c'),
        act: () => Promise.reject(new Error('the branch is taken')),
      },
      {
        row: row('row-4', 'A new worktree on d'),
        act: () => (ran.push('d'), Promise.resolve('started.')),
      },
    ];
    const notice = await actOnRows('Start 4 sessions', rows, new Set(['row-1', 'row-3', 'row-4']));
    expect(ran).toEqual(['a', 'd']);
    expect(notice).toBe(
      [
        'The user confirmed "Start 4 sessions":',
        '1. A new worktree on a: started.',
        '2. A new worktree on b: unticked by the user, nothing done.',
        '3. A new worktree on c: failed: the branch is taken',
        '4. A new worktree on d: started.',
      ].join('\n'),
    );
  });
});
