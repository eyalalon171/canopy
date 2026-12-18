import { describe, expect, it, vi } from 'vitest';

import type { Ask } from '../../shared/asks';
import { DONE_KEEP_MS, type DoneAsk } from '../../shared/modes'; // sprint 7.6
import {
  actOnRows,
  AskList,
  endCause, // T5-104
  MAX_ASKS_PER_SESSION,
  ranBy, // sprint 7.6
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
    expect(act).toHaveBeenCalledWith(new Set(['delete-branch']), 'confirmed');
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
    expect(act).toHaveBeenCalledWith(new Set(['row-1', 'row-1:delete-branch']), 'confirmed');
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

// Sprint 7.6 (P4): an ask a semi-auto batch covers runs with no *Confirm*.
describe('run: an ask with no Confirm (sprint 7.6, P4)', () => {
  it('runs at once with every row and choice on, keeps nothing waiting, and tells the caller', async () => {
    const w = world();
    const ran: DoneAsk[][] = [];
    const modes: unknown[] = [];
    const asks = new AskList({
      ...w.world,
      ran: (_d, all, mode) => {
        ran.push([...all]);
        modes.push(mode);
      },
    });
    const act = vi.fn<AskAction>(() => Promise.resolve('Ran: removed.'));
    const done = await asks.run(
      CALLER,
      spec(act, {
        kind: 'remove_worktrees',
        title: 'Remove 2 worktrees',
        choices: [{ id: 'c', label: 'C', on: false }],
        rows: [
          {
            id: 'row-1',
            title: 'a',
            details: [],
            choices: [{ id: 'row-1:x', label: 'x', on: false }],
          },
          { id: 'row-2', title: 'b', details: [], choices: [] },
        ],
      }),
      'full-auto',
    );
    // T5-154: the ask runs, and is told on, in the batch's own mode.
    expect(act).toHaveBeenCalledWith(new Set(['c', 'row-1', 'row-1:x', 'row-2']), 'full-auto');
    expect(modes).toEqual(['full-auto']);
    expect(asks.list()).toEqual([]);
    expect(w.lists).toEqual([]);
    expect(w.notices).toEqual([['s1', 'Ran: removed.']]);
    expect(done).toMatchObject({
      sessionId: 's1',
      name: 'canopy-5.11',
      repoPath: '/w/canopy',
      title: 'Remove 2 worktrees',
      outcome: 'Ran: removed.',
    });
    expect(ran).toEqual([[done]]);
    expect(asks.done()).toEqual([done]);
  });

  it('tells the caller of a failure as a run in its batch’s mode (T5-154)', async () => {
    const w = world();
    const asks = new AskList(w.world);
    await asks.run(
      CALLER,
      spec(() => Promise.reject(new Error('dirty'))),
      'full-auto',
    );
    expect(w.notices[0]?.[1]).toBe(
      `Ran with no Confirm (your batch is full-auto, by the user's choice at its start): "End canopy-5.14" failed: dirty`,
    );
  });

  it('forgets a done ask after a minute', async () => {
    let now = 1000;
    const w = world();
    const asks = new AskList({ ...w.world, now: () => now });
    await asks.run(
      CALLER,
      spec(() => Promise.resolve('ok')),
      'semi-auto',
    );
    now += DONE_KEEP_MS - 1;
    expect(asks.done()).toHaveLength(1);
    now += 1;
    expect(asks.done()).toEqual([]);
  });

  it('heads a batch’s outcome by how it ran', async () => {
    const rows: RowAction[] = [
      {
        row: { id: 'row-1', title: 'End x', details: [], choices: [] },
        act: () => Promise.resolve('ended.'),
      },
    ];
    expect(await actOnRows('End 1 session', rows, new Set(['row-1']), 'semi-auto')).toBe(
      `${ranBy('semi-auto')} "End 1 session":\n1. End x: ended.`,
    );
    expect(await actOnRows('End 1 session', rows, new Set(['row-1']))).toBe(
      'The user confirmed "End 1 session":\n1. End x: ended.',
    );
  });

  it('passes how it ran to each row, and names an end by it (T5-104)', async () => {
    const heard: unknown[] = [];
    const rows: RowAction[] = [
      {
        row: { id: 'row-1', title: 'End x', details: [], choices: [] },
        act: (_on, how) => {
          heard.push(how);
          return Promise.resolve('ended.');
        },
      },
    ];
    await actOnRows('End 1 session', rows, new Set(['row-1']), 'semi-auto');
    await actOnRows('End 1 session', rows, new Set(['row-1']), 'confirmed');
    expect(heard).toEqual(['semi-auto', 'confirmed']);
    expect(endCause('semi-auto')).toBe("a semi-auto lead's ask");
    expect(endCause('confirmed')).toBe('a confirmed ask');
    expect(endCause()).toBe('a confirmed ask');
  });

  // T5-154, the guard of the class `mode-wording`: each text naming a mode takes it from how the ask ran, which is the
  // batch's own mode; a full-auto batch's never says semi-auto.
  it('names the batch’s own mode in an outcome’s head and an end’s cause, full-auto too (T5-154)', async () => {
    for (const mode of ['semi-auto', 'full-auto'] as const) {
      expect(ranBy(mode)).toBe(
        `Ran with no Confirm (your batch is ${mode}, by the user's choice at its start)`,
      );
      expect(endCause(mode)).toBe(`a ${mode} lead's ask`);
    }
    expect(ranBy('full-auto')).not.toContain('semi-auto');
    expect(endCause('full-auto')).not.toContain('semi-auto');
    const rows: RowAction[] = [
      {
        row: { id: 'row-1', title: 'End x', details: [], choices: [] },
        act: () => Promise.resolve('ended.'),
      },
    ];
    expect(await actOnRows('End 1 session', rows, new Set(['row-1']), 'full-auto')).toBe(
      `${ranBy('full-auto')} "End 1 session":\n1. End x: ended.`,
    );
  });
});
