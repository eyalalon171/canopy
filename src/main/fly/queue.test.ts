import { describe, expect, it } from 'vitest';

import type { TurnRecord } from '../../shared/activity';
import type { FlyDialog } from '../../shared/fly';
import { cutDialog, FlyQueue } from './queue';

const BASH: FlyDialog = { kind: 'permission', tool: 'Bash', input: '{"command":"ls"}' };

function queue(canopy: Record<string, string> = {}) {
  let now = 1000;
  let sends = 0;
  const q = new FlyQueue({
    changed: () => {
      sends += 1;
    },
    canopyItem: (key) => canopy[key],
    now: () => (now += 1),
  });
  return { q, sends: () => sends };
}

function turn(id: string, extra: Partial<TurnRecord> = {}): TurnRecord {
  return {
    id,
    startedAt: 1,
    endedAt: 2,
    prompt: 'fix it',
    reply: 'Fixed.',
    tools: [],
    calls: [],
    files: [],
    ending: 'done',
    from: 'user',
    ...extra,
  };
}

describe('FlyQueue (sprint 7.1, P4)', () => {
  it('makes a needs-you card with the dialog reported just before it, and drops it when the light moves on', () => {
    const { q } = queue();
    q.state('s1', 'working');
    q.dialog('s1', BASH);
    q.state('s1', 'needs_you');
    expect(q.cards()).toMatchObject([{ sessionId: 's1', kind: 'needs-you', dialog: BASH }]);
    q.state('s1', 'working');
    expect(q.cards()).toEqual([]);
  });

  it('shows the latest dialog of one wait, and an unknown kind when none was read', () => {
    const { q } = queue();
    q.state('s1', 'needs_you');
    expect(q.cards()[0]).not.toHaveProperty('dialog');
    q.dialog('s1', BASH);
    expect(q.cards()[0]?.dialog).toEqual(BASH);
  });

  it("forgets a dialog whose wait never came, so a later needs-you doesn't show it", () => {
    const { q } = queue();
    q.dialog('s1', BASH);
    q.state('s1', 'working');
    q.state('s1', 'needs_you');
    expect(q.cards()[0]).not.toHaveProperty('dialog');
  });

  it("cards a user's ended turn with its reply; a message's, a task's or a subagent's makes none", () => {
    const { q } = queue();
    q.turn('s1', turn('t1', { from: 'message', sender: 'lead' }));
    q.turn('s1', turn('t2', { from: 'task' }));
    q.turn('s1', turn('t3', { from: 'subagent' }));
    q.turn('s1', turn('t4', { ending: 'failed' }));
    q.turn('s1', turn('t5', { ending: 'exited' }));
    expect(q.cards()).toEqual([]);
    q.turn('s1', turn('t6'));
    expect(q.cards()).toMatchObject([{ id: 'ended:s1:t6', kind: 'turn-ended', reply: 'Fixed.' }]);
    // A row from before 7.1 carries no `from`: the user's.
    const old: TurnRecord = { ...turn('t7') };
    delete (old as { from?: unknown }).from;
    q.turn('s2', old);
    expect(q.cards().map((c) => c.id)).toEqual(['ended:s1:t6', 'ended:s2:t7']);
  });

  it("keeps the user's card when a message wakes the session, and drops it on the user's own turn", () => {
    const { q } = queue();
    q.turn('s1', turn('t1'));
    q.turn('s1', turn('t2', { from: 'message', sender: 'lead', endedAt: 5 }));
    expect(q.cards()).toHaveLength(1);
    q.prompt('s1');
    expect(q.cards()).toEqual([]);
  });

  // T7-13: canopy-T4-35's card from 21:14 kept its reply through a task's turn from 21:15 to 21:37.
  it("puts the reply and time of a message's, task's or subagent's turn on the user's waiting card", () => {
    const { q, sends } = queue();
    q.turn('s1', turn('t1', { endedAt: 10 }));
    for (const [n, from] of (['message', 'task', 'subagent'] as const).entries()) {
      const id = `t${String(n + 2)}`;
      const before = sends();
      q.turn('s1', turn(id, { from, endedAt: 20 + n, reply: `Reply of ${from}.` }));
      expect(q.cards()).toEqual([
        {
          id: `ended:s1:${id}`,
          sessionId: 's1',
          kind: 'turn-ended',
          at: 20 + n,
          reply: `Reply of ${from}.`,
        },
      ]);
      expect(sends()).toBe(before + 1);
    }
    // One with no reply leaves none of the older one's.
    const noReply: TurnRecord = { ...turn('t5', { from: 'task', endedAt: 30 }) };
    delete (noReply as { reply?: unknown }).reply;
    q.turn('s1', noReply);
    expect(q.cards()[0]).not.toHaveProperty('reply');
    // A late update of an older turn leaves the newer reply.
    q.turn('s1', turn('t1', { endedAt: 10, spendUsd: 0.3 }));
    q.turn('s1', turn('t4', { from: 'subagent', endedAt: 22, spendUsd: 0.1 }));
    expect(q.cards().map((c) => c.id)).toEqual(['ended:s1:t5']);
  });

  it("makes no card for a message's turn when none waits, nor once the user's was seen", () => {
    const { q } = queue();
    q.turn('s1', turn('t1', { from: 'message', sender: 'lead' }));
    expect(q.cards()).toEqual([]);
    q.turn('s1', turn('t2', { endedAt: 5 }));
    q.windowLight('s1', 'seen');
    q.turn('s1', turn('t3', { from: 'task', endedAt: 5_000 }));
    expect(q.cards()).toEqual([]);
  });

  // T7-13: the window reports *seen* only at rest, so *Open* on a working session left its card.
  it("drops a turn-ended card by its own Open or Mark seen while the session works, and the turn's late record makes none", () => {
    const { q, sends } = queue();
    q.turn('s1', turn('t1'));
    q.state('s1', 'working');
    const before = sends();
    expect(q.seen('ended:s1:t1')).toBe(true);
    expect(q.cards()).toEqual([]);
    expect(sends()).toBe(before + 1);
    expect(q.seen('ended:s1:t1')).toBe(false);
    // Its record again, with its cost: no card.
    q.turn('s1', turn('t1', { spendUsd: 0.2 }));
    // The message's turn the session was working on ends after: none waits, so none.
    q.turn('s1', turn('t2', { from: 'message', endedAt: 5_000 }));
    expect(q.cards()).toEqual([]);
  });

  it('refuses Mark seen on any card but a turn-ended one', () => {
    const { q } = queue();
    q.state('s1', 'needs_you');
    q.setupFailed('s2');
    for (const card of q.cards()) expect(q.seen(card.id)).toBe(false);
    expect(q.seen('ended:s3:t1')).toBe(false);
    expect(q.cards()).toHaveLength(2);
  });

  it("drops the card once seen, and a late update of the same turn doesn't make it again", () => {
    const { q } = queue();
    q.turn('s1', turn('t1'));
    q.windowLight('s1', 'finished');
    expect(q.cards()).toHaveLength(1);
    q.windowLight('s1', 'seen');
    expect(q.cards()).toEqual([]);
    q.turn('s1', turn('t1', { spendUsd: 0.2 }));
    expect(q.cards()).toEqual([]);
    q.turn('s1', turn('t2', { endedAt: 5_000 }));
    expect(q.cards().map((c) => c.id)).toEqual(['ended:s1:t2']);
  });

  // The e2e run's order: the user watched the turn end, and its record reached main after the window's *seen*.
  it('makes no card for a turn that ended before the window showed it seen', () => {
    const { q } = queue();
    q.windowLight('s1', 'seen');
    q.turn('s1', turn('t1', { endedAt: 900 }));
    expect(q.cards()).toEqual([]);
  });

  it("keeps a session's next turn in one card, the newest", () => {
    const { q } = queue();
    q.turn('s1', turn('t1'));
    q.turn('s1', turn('t2'));
    expect(q.cards().map((c) => c.id)).toEqual(['ended:s1:t2']);
  });

  it('cards a failed setup until it passes, the user types, or the session ends', () => {
    const { q } = queue();
    q.setupFailed('s1');
    q.setupFailed('s1');
    expect(q.cards()).toMatchObject([{ id: 'setup:s1', kind: 'setup-failed' }]);
    q.setupPassed('s1');
    expect(q.cards()).toEqual([]);
    q.setupFailed('s1');
    q.prompt('s1');
    expect(q.cards()).toEqual([]);
    q.setupFailed('s1');
    q.state('s1', 'exited');
    expect(q.cards()).toEqual([]);
  });

  it('drops every card of a session that ended', () => {
    const { q } = queue();
    q.state('s1', 'needs_you');
    q.turn('s2', turn('t1'));
    q.ended('s1');
    q.ended('s2');
    expect(q.cards()).toEqual([]);
  });
});

describe('Later (sprint 7.1, P5)', () => {
  it('folds a card, and brings it back when the user picks it', () => {
    const { q } = queue();
    q.turn('s1', turn('t1'));
    expect(q.notYet('ended:s1:t1')).toBe(true);
    expect(q.notYet('ended:s1:t1')).toBe(false);
    expect(q.later()).toEqual(['ended:s1:t1']);
    expect(q.pick('ended:s1:t1')).toBe(true);
    expect(q.pick('ended:s1:t1')).toBe(false);
    expect(q.later()).toEqual([]);
  });

  it('brings a card back when its session does anything new, and leaves the others folded', () => {
    const { q } = queue();
    q.turn('s1', turn('t1'));
    q.turn('s2', turn('t2'));
    q.notYet('ended:s1:t1');
    q.notYet('ended:s2:t2');
    q.activity('s1');
    expect(q.later()).toEqual(['ended:s2:t2']);
    q.state('s2', 'needs_you');
    expect(q.later()).toEqual([]);
  });

  it("a message's turn brings the session's cards back too", () => {
    const { q } = queue();
    q.turn('s1', turn('t1'));
    q.notYet('ended:s1:t1');
    q.turn('s1', turn('t2', { from: 'message', sender: 'lead' }));
    expect(q.later()).toEqual([]);
  });

  it('folds a Canopy item by its key only while it waits, and drops it from Later once it no longer does', () => {
    const canopy: Record<string, string> = { 'ask:a1': 's1' };
    const { q } = queue(canopy);
    expect(q.notYet('ask:gone')).toBe(false);
    expect(q.notYet('ask:a1')).toBe(true);
    expect(q.later()).toEqual(['ask:a1']);
    delete canopy['ask:a1'];
    expect(q.later()).toEqual([]);
  });

  it('refuses an id no card has', () => {
    const { q } = queue();
    expect(q.notYet('needs:s1:1')).toBe(false);
  });
});

describe('cutDialog (sprint 7.1, P4)', () => {
  it('leaves a dialog that fits, and cuts one over the limit', () => {
    expect(cutDialog(BASH, 100)).toBeUndefined();
    const big: FlyDialog = {
      kind: 'permission',
      tool: 'Write',
      input: 'x'.repeat(500),
      suggestions: '[]',
    };
    expect(cutDialog(big, 100)).toEqual({
      kind: 'permission',
      tool: 'Write',
      input: 'x'.repeat(100),
    });
    expect(cutDialog({ kind: 'plan', plan: 'p'.repeat(500) }, 100)).toEqual({
      kind: 'plan',
      plan: 'p'.repeat(100),
    });
  });

  it("keeps a long question's first questions, each field cut", () => {
    const q = { question: 'q'.repeat(5000), options: [{ label: 'A' }], multiSelect: false };
    const cut = cutDialog({ kind: 'question', questions: [q, q, q] }, 4500);
    expect(cut?.kind).toBe('question');
    if (cut?.kind !== 'question') return;
    expect(cut.questions).toHaveLength(2);
    expect(cut.questions[0]?.question).toHaveLength(2000);
  });

  it('marks a card whose dialog was cut, without its suggestions', () => {
    const { q } = queue();
    q.state('s1', 'needs_you');
    q.dialog('s1', {
      kind: 'permission',
      tool: 'Write',
      input: 'x'.repeat(70_000),
      suggestions: '[{}]',
    });
    const card = q.cards()[0];
    expect(card?.cut).toBe(true);
    expect(card?.dialog).toEqual({
      kind: 'permission',
      tool: 'Write',
      input: 'x'.repeat(64 * 1024),
    });
  });
});
