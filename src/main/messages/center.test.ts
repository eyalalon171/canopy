import { describe, expect, it } from 'vitest';

import type { MessageEntry } from '../../shared/api';
import type { AgentMessage } from '../agents';
import { SessionDirectory } from '../api/directory';
import {
  MessageCenter,
  MESSAGE_MAX_BYTES,
  runningSessions,
  type LeadsBatch,
  type MessageSession,
  type MessageWorld,
} from './center';

interface Fake {
  readonly world: MessageWorld;
  readonly running: MessageSession[];
  readonly saved: MessageSession[];
  readonly inboxes: Map<string, string>;
  readonly posted: { sessionId: string; inbox: string; message: AgentMessage }[];
  readonly changes: MessageEntry[];
  readonly saves: (readonly MessageEntry[])[];
  /** The next post's failure, if any. */
  fail: Error | undefined;
  /** T5-131: each repo's lead and its batch's sessions. */
  readonly batches: Map<string, LeadsBatch>;
}

const ME: MessageSession = {
  id: 'me',
  name: 'canopy-5.6',
  repoPath: '/w/canopy',
  branch: 'sprint-5.6-messages',
};
const PEER: MessageSession = {
  id: 'peer',
  label: 'Fix the flaky link test',
  repoPath: '/w/canopy',
};
const ELSEWHERE: MessageSession = { id: 'away', name: 'site-1.2', repoPath: '/w/site' };
const CLOSED: MessageSession = {
  id: 'closed',
  name: 'canopy-5.3',
  label: 'x',
  repoPath: '/w/canopy',
};

function fake(): Fake {
  let id = 0;
  let now = 1000;
  const f: Fake = {
    running: [ME, PEER, ELSEWHERE],
    saved: [CLOSED],
    inboxes: new Map([
      ['peer', '/tmp/cc-socks/2.sock'],
      ['away', '/tmp/cc-socks/3.sock'],
    ]),
    posted: [],
    changes: [],
    saves: [],
    fail: undefined,
    batches: new Map(),
    world: {
      running: () => f.running,
      saved: () => f.saved,
      repoName: (path) => Promise.resolve(path.split('/').pop() ?? path),
      inboxOf: (sessionId) => f.inboxes.get(sessionId),
      deliver: (sessionId, inbox, message) => {
        if (f.fail !== undefined) return Promise.reject(f.fail);
        f.posted.push({ sessionId, inbox, message });
        return Promise.resolve();
      },
      now: () => (now += 1),
      newId: () => `m${String((id += 1))}`,
      changed: (entry) => {
        f.changes.push(entry);
      },
      save: (entries) => {
        f.saves.push(entries);
        return Promise.resolve();
      },
      leadsBatch: (repoPath) => f.batches.get(repoPath),
    },
  };
  return f;
}

describe('MessageCenter.send: the trust rule', () => {
  it('delivers a message to a session of the same repo at once, named and placed', async () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    const answer = await center.send('me', 'peer', 'T5-5 merged');
    expect(answer).toEqual({
      kind: 'ok',
      value: {
        id: 'm1',
        to: 'Fix the flaky link test',
        status: 'delivered',
        detail: 'Delivered to Fix the flaky link test.',
      },
    });
    expect(f.posted).toEqual([
      {
        sessionId: 'peer',
        inbox: '/tmp/cc-socks/2.sock',
        message: {
          id: 'm1',
          from: { id: 'me', name: 'canopy-5.6', repo: 'canopy', branch: 'sprint-5.6-messages' },
          text: 'T5-5 merged',
        },
      },
    ]);
    expect(center.log()[0]).toMatchObject({
      status: 'delivered',
      from: { sessionId: 'me', name: 'canopy-5.6' },
      to: { sessionId: 'peer', name: 'Fix the flaky link test' },
      settledAt: expect.any(Number) as number,
    });
    expect(f.saves.at(-1)?.[0]?.status).toBe('delivered');
  });

  it('names the receiver by its name too', async () => {
    const f = fake();
    f.running.push({ id: 'named', name: 'canopy-t2-22', repoPath: '/w/canopy' });
    f.inboxes.set('named', '/tmp/cc-socks/9.sock');
    const answer = await new MessageCenter(f.world).send('me', 'canopy-t2-22', 'hello');
    expect(answer).toMatchObject({ kind: 'ok', value: { status: 'delivered' } });
    expect(f.posted[0]?.sessionId).toBe('named');
  });

  it('finds a session by its label too (T5-23), a named one as well as one with none', async () => {
    const f = fake();
    const answer = await new MessageCenter(f.world).send('me', 'Fix the flaky link test', 'hello');
    expect(answer).toMatchObject({ kind: 'ok', value: { status: 'delivered' } });
    expect(f.posted[0]?.sessionId).toBe('peer');
    expect(await new MessageCenter(fake().world).send('me', 'x', 'hello')).toMatchObject({
      kind: 'ok',
      value: { to: 'canopy-5.3', status: 'queued' },
    });
  });

  it('signs a labelled session with no name Session N, the name it was found by before its label (T5-23)', async () => {
    const f = fake();
    f.running.push({ id: 'lead', number: 4, label: 'Merge 1.1 into main', repoPath: '/w/canopy' });
    f.inboxes.set('lead', '/tmp/cc-socks/4.sock');
    f.inboxes.set('me', '/tmp/cc-socks/1.sock');
    const center = new MessageCenter(f.world);
    expect(await center.send('me', 'Merge 1.1 into main', 'hello')).toMatchObject({
      kind: 'ok',
      value: { to: 'Session 4', status: 'delivered' },
    });
    expect(center.log()[0]?.to.name).toBe('Session 4');
    await center.send('lead', 'canopy-5.6', 'thanks');
    expect(center.log()[0]?.from.name).toBe('Session 4');
    expect(f.posted[1]?.message.from.name).toBe('Session 4');
  });

  it('names a session with no name or label Session N, as the sidebar does, and finds it so (sprint 5.10)', async () => {
    const f = fake();
    f.running.push({ id: 'abcdef0123456789', number: 2, repoPath: '/w/canopy' });
    f.inboxes.set('abcdef0123456789', '/tmp/cc-socks/4.sock');
    f.inboxes.set('me', '/tmp/cc-socks/1.sock');
    const center = new MessageCenter(f.world);
    expect(await center.send('me', 'Session 2', 'hello')).toMatchObject({
      kind: 'ok',
      value: { to: 'Session 2', status: 'delivered' },
    });
    expect(f.posted[0]?.sessionId).toBe('abcdef0123456789');
    // Its answer is signed Session 2 in the log and in the post.
    await center.send('abcdef0123456789', 'canopy-5.6', 'thanks');
    expect(center.log()[0]?.from.name).toBe('Session 2');
    expect(f.posted[1]?.message.from.name).toBe('Session 2');
  });

  it("sends a name sessions of several repos share to the sender's repo, and refuses one its repo has twice", async () => {
    const f = fake();
    const here = { id: 'here', number: 1, repoPath: '/w/canopy' };
    f.running.push({ id: 'there', number: 1, repoPath: '/w/site' }, here);
    f.inboxes.set('here', '/tmp/cc-socks/5.sock');
    const center = new MessageCenter(f.world);
    expect(await center.send('me', 'Session 1', 'hello')).toMatchObject({
      kind: 'ok',
      value: { status: 'delivered' },
    });
    expect(f.posted[0]?.sessionId).toBe('here');
    // From the other repo, the same name reaches that repo's own session.
    expect(await center.send('away', 'Session 1', 'hi')).toMatchObject({ kind: 'ok' });
    expect(center.log()[0]?.to.sessionId).toBe('there');
    // Twice in the sender's repo: refused.
    f.running.push({ id: 'here-too', number: 1, repoPath: '/w/canopy' });
    expect(await center.send('me', 'Session 1', 'hello')).toEqual({
      kind: 'error',
      message: 'More than one session is named Session 1: give one of their ids, here, here-too.',
    });
  });

  it('lets the receiver answer a sender labelled with spaces and an ellipsis, by the id the post gives', async () => {
    const f = fake();
    const sender = {
      id: 'sender',
      label: 'Tell the other canopy session through…',
      repoPath: '/w/canopy',
    };
    f.running.push(sender);
    f.inboxes.set('sender', '/tmp/cc-socks/6.sock');
    const center = new MessageCenter(f.world);
    await center.send('sender', 'peer', 'the API changed');
    const from = f.posted[0]?.message.from;
    expect(from).toMatchObject({ id: 'sender', name: 'Tell the other canopy session through…' });
    expect(await center.send('peer', from?.id, 'got it')).toMatchObject({
      kind: 'ok',
      value: { status: 'delivered' },
    });
    expect(f.posted[1]?.sessionId).toBe('sender');
    // And by the label itself, spaces and ellipsis kept.
    expect(
      await center.send('peer', 'Tell the other canopy session through…', 'again'),
    ).toMatchObject({
      kind: 'ok',
    });
  });

  it('holds a message for a session in another repo, and posts nothing until the user delivers it', async () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    const answer = await center.send('me', 'site-1.2', 'the API changed');
    expect(answer).toMatchObject({ kind: 'ok', value: { status: 'held' } });
    expect(f.posted).toEqual([]);
    expect(await center.deliverHeld('m1')).toBe(true);
    expect(f.posted.map((p) => p.sessionId)).toEqual(['away']);
    expect(center.log()[0]?.status).toBe('delivered');
    // Only once.
    expect(await center.deliverHeld('m1')).toBe(false);
    expect(f.posted).toHaveLength(1);
  });

  it('declines a held message: nothing is posted, and the log says declined', async () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    await center.send('me', 'away', 'x');
    expect(center.declineHeld('m1')).toBe(true);
    expect(f.posted).toEqual([]);
    expect(center.log()[0]).toMatchObject({
      status: 'declined',
      settledAt: expect.any(Number) as number,
    });
    expect(center.declineHeld('m1')).toBe(false);
  });

  it('queues a message for a closed session, and delivers only what the user chooses on reopening it', async () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    expect(await center.send('me', 'canopy-5.3', 'one')).toMatchObject({
      kind: 'ok',
      value: { status: 'queued' },
    });
    await center.send('me', 'closed', 'two');
    expect(f.posted).toEqual([]);
    // Reopened: running, its inbox known, but nothing goes before the user answers.
    f.running.push(CLOSED);
    f.inboxes.set('closed', '/tmp/cc-socks/4.sock');
    await center.inboxKnown('closed');
    expect(f.posted).toEqual([]);
    expect(await center.answerQueued('closed', ['m2'])).toBe(true);
    expect(f.posted.map((p) => p.message.text)).toEqual(['two']);
    expect(center.log().map((e) => [e.id, e.status])).toEqual([
      ['m2', 'delivered'],
      ['m1', 'declined'],
    ]);
    expect(await center.answerQueued('closed', [])).toBe(false);
  });

  it('a held message delivered to a closed session waits for its reopening', async () => {
    const f = fake();
    f.saved.push({ id: 'gone', name: 'site-1.1', label: 'y', repoPath: '/w/site' });
    const center = new MessageCenter(f.world);
    await center.send('me', 'site-1.1', 'x');
    expect(await center.deliverHeld('m1')).toBe(true);
    expect(center.log()[0]?.status).toBe('queued');
  });

  it('keeps a message pending until the receiver reports its inbox, then delivers it once', async () => {
    const f = fake();
    f.inboxes.delete('peer');
    const center = new MessageCenter(f.world);
    const answer = await center.send('me', 'peer', 'x');
    expect(answer).toMatchObject({ kind: 'ok', value: { status: 'pending' } });
    expect(center.log()[0]?.note).toMatch(/inbox isn't known/);
    f.inboxes.set('peer', '/tmp/cc-socks/2.sock');
    await Promise.all([center.inboxKnown('peer'), center.inboxKnown('peer')]);
    expect(f.posted).toHaveLength(1);
    expect(center.log()[0]).toMatchObject({ status: 'delivered' });
    expect(center.log()[0]).not.toHaveProperty('note');
  });

  it("keeps a message pending when the inbox doesn't take it, and queues it if the receiver ends first", async () => {
    const f = fake();
    f.fail = new Error('connect ECONNREFUSED');
    const center = new MessageCenter(f.world);
    await center.send('me', 'peer', 'x');
    expect(center.log()[0]).toMatchObject({
      status: 'pending',
      note: "its inbox didn't take it: connect ECONNREFUSED",
    });
    center.ended('peer');
    expect(center.log()[0]?.status).toBe('queued');
  });
});

describe('MessageCenter.send: refusals', () => {
  it.each([
    ['an unknown receiver', 'nobody', 'x', /no session named nobody/],
    ['itself', 'canopy-5.6', 'x', /That's this session/],
    ['no receiver', '', 'x', /Name the receiver/],
    ['an empty text', 'peer', '   ', /empty/],
    ['a text too long', 'peer', 'x'.repeat(MESSAGE_MAX_BYTES + 1), /at most 8192/],
  ])('refuses %s, and logs nothing', async (_what, to, text, reason) => {
    const f = fake();
    const center = new MessageCenter(f.world);
    const answer = await center.send('me', to, text);
    expect(answer.kind).toBe('error');
    expect(answer.kind === 'error' ? answer.message : '').toMatch(reason);
    expect(center.log()).toEqual([]);
  });

  it('refuses a caller that is not running, and a name two running sessions share', async () => {
    const f = fake();
    f.running.push({ id: 'twin1', name: 'twin', repoPath: '/w/canopy' });
    f.running.push({ id: 'twin2', name: 'twin', repoPath: '/w/canopy' });
    const center = new MessageCenter(f.world);
    expect(await center.send('ghost', 'peer', 'x')).toMatchObject({ kind: 'error' });
    expect(await center.send('me', 'twin', 'x')).toEqual({
      kind: 'error',
      message: 'More than one session is named twin: give one of their ids, twin1, twin2.',
    });
    expect(await center.send('me', 'twin2', 'x')).toMatchObject({ kind: 'ok' });
  });

  it('names the ids and branches of two running sessions in one worktree that share a name, and sends to neither (T5-19)', async () => {
    const f = fake();
    f.running.push({
      id: 'a1',
      name: 'canopy-T1-3',
      repoPath: '/w/canopy',
      branch: 'task-t1-3-fix',
    });
    f.running.push({
      id: 'b2',
      name: 'canopy-T1-3',
      repoPath: '/w/canopy',
      branch: 'task-t1-3-fix',
    });
    f.running.push({ id: 'c3', name: 'canopy-T1-3', repoPath: '/w/site' });
    f.inboxes.set('a1', '/tmp/cc-socks/1.sock');
    f.inboxes.set('b2', '/tmp/cc-socks/2.sock');
    const center = new MessageCenter(f.world);
    expect(await center.send('me', 'canopy-T1-3', 'x')).toEqual({
      kind: 'error',
      message:
        'More than one session is named canopy-T1-3: give one of their ids, a1 (on task-t1-3-fix), b2 (on task-t1-3-fix).',
    });
    expect(f.posted).toEqual([]);
    expect(center.log()).toEqual([]);
  });
});

describe('MessageCenter: the log', () => {
  it('starts from what was saved, newest first, and goes on from there', async () => {
    const f = fake();
    const saved: MessageEntry = {
      id: 'old',
      at: 1,
      from: { sessionId: 'x', name: 'x', repoPath: '/w/canopy' },
      to: { sessionId: 'closed', name: 'canopy-5.3', repoPath: '/w/canopy' },
      text: 'from yesterday',
      status: 'queued',
    };
    const center = new MessageCenter(f.world, [saved]);
    await center.send('me', 'peer', 'today');
    expect(center.log().map((e) => e.id)).toEqual(['m1', 'old']);
    expect(f.changes.map((e) => e.status)).toEqual(['pending', 'delivered']);
  });
});

describe('MessageCenter.notify: a notice from Canopy (sprint 5.7, P4)', () => {
  it('delivers to a running session as from the Canopy app, in its repo, and logs it (7.3, P6)', async () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    expect(await center.notify('peer', 'Clear to merge.')).toBe(true);
    expect(f.posted).toEqual([
      {
        sessionId: 'peer',
        inbox: '/tmp/cc-socks/2.sock',
        message: {
          id: 'm1',
          from: { id: 'canopy', name: 'the Canopy app', repo: 'canopy' },
          text: 'Clear to merge.',
          canopy: true,
        },
      },
    ]);
    expect(center.log()[0]).toMatchObject({
      from: { sessionId: 'canopy', name: 'the Canopy app', repoPath: '/w/canopy' },
      to: { sessionId: 'peer' },
      status: 'delivered',
    });
  });

  it('queues one for a closed session, and refuses a session Canopy has none of', async () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    expect(await center.notify('closed', 'T1-1 merged.')).toBe(true);
    expect(center.log()[0]).toMatchObject({ to: { sessionId: 'closed' }, status: 'queued' });
    expect(f.posted).toEqual([]);
    expect(await center.notify('nobody', 'x')).toBe(false);
    expect(center.log()).toHaveLength(1);
  });

  it('is not an address a session can send to', async () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    expect(await center.send('me', 'canopy', 'hi')).toMatchObject({ kind: 'error' });
  });
});

describe('MessageCenter.show (sprint 5.11, P5)', () => {
  it('logs a link from the session to the user, settled, and posts nothing to any session', () => {
    const f = fake();
    const center = new MessageCenter(f.world);
    expect(center.show('me', 'The new rule', { kind: 'file', path: 'src/a.ts', line: 12 })).toBe(
      true,
    );
    expect(center.log()).toEqual([
      {
        id: 'm1',
        at: 1001,
        from: {
          sessionId: 'me',
          name: 'canopy-5.6',
          repoPath: '/w/canopy',
          branch: 'sprint-5.6-messages',
        },
        to: { sessionId: 'user', name: 'You', repoPath: '/w/canopy' },
        text: 'The new rule',
        status: 'delivered',
        settledAt: 1001,
        link: { kind: 'file', path: 'src/a.ts', line: 12 },
      },
    ]);
    expect(f.posted).toEqual([]);
    expect(f.saves).toHaveLength(1);
  });

  it('refuses a session that is not running', () => {
    const f = fake();
    expect(new MessageCenter(f.world).show('closed', 'x', { kind: 'plan', item: '5.3' })).toBe(
      false,
    );
    expect(f.changes).toEqual([]);
  });
});

// Sprint 7.3: Canopy's own session (P3, P6) and the loop guard (P5).
const CANOPY: MessageSession = {
  id: 'canopy-session',
  name: 'Canopy',
  repoPath: '/data/canopy-session',
  canopy: true,
};

function withCanopy(): Fake {
  const f = fake();
  f.running.push(CANOPY);
  f.inboxes.set('canopy-session', '/tmp/cc-socks/9.sock');
  f.inboxes.set('me', '/tmp/cc-socks/1.sock');
  return f;
}

describe("MessageCenter: Canopy's own session (sprint 7.3, P3, P6)", () => {
  it('delivers its message to a session of any repo at once, signed Canopy with no repo', async () => {
    const f = withCanopy();
    const center = new MessageCenter(f.world);
    const answer = await center.send('canopy-session', 'site-1.2', 'How far is 1.2?');
    expect(answer).toMatchObject({ kind: 'ok', value: { status: 'delivered' } });
    expect(f.posted).toEqual([
      {
        sessionId: 'away',
        inbox: '/tmp/cc-socks/3.sock',
        message: {
          id: 'm1',
          from: { id: 'canopy-session', name: 'Canopy', repo: 'canopy-session' },
          text: 'How far is 1.2?',
          fromCanopySession: true,
        },
      },
    ]);
  });

  it("delivers a session's message to it at once, from any repo", async () => {
    const f = withCanopy();
    const center = new MessageCenter(f.world);
    expect(await center.send('away', 'Canopy', '1.2 is ready.')).toMatchObject({
      kind: 'ok',
      value: { to: 'Canopy', status: 'delivered' },
    });
    expect(f.posted.map((p) => p.sessionId)).toEqual(['canopy-session']);
    expect(f.posted[0]?.message.fromCanopySession).toBeUndefined();
  });

  it('still holds a message between two other repos', async () => {
    const f = withCanopy();
    const center = new MessageCenter(f.world);
    expect(await center.send('me', 'site-1.2', 'hi')).toMatchObject({
      value: { status: 'held' },
    });
  });
});

describe('MessageCenter: the loop guard (sprint 7.3, P5)', () => {
  it('holds the next message once two sessions woke each other 3 times without the user, and says why', async () => {
    const f = withCanopy();
    const center = new MessageCenter(f.world);
    await center.send('me', 'peer', 'one');
    await center.send('peer', 'me', 'two');
    await center.send('me', 'peer', 'three');
    expect(f.posted).toHaveLength(3);
    const answer = await center.send('peer', 'me', 'four');
    expect(answer).toEqual({
      kind: 'ok',
      value: {
        id: 'm4',
        to: 'canopy-5.6',
        status: 'held',
        detail:
          "It is held by the loop guard: Fix the flaky link test and canopy-5.6 woke each other 3 times without you: the message waits for the user's OK in Canopy's window.",
      },
    });
    expect(f.posted).toHaveLength(3);
    expect(center.log()[0]).toMatchObject({
      status: 'held',
      note: 'held by the loop guard: Fix the flaky link test and canopy-5.6 woke each other 3 times without you',
    });
    // Another pair counts on its own.
    expect(await center.send('canopy-session', 'me', 'status?')).toMatchObject({
      value: { status: 'delivered' },
    });
  });

  it("starts again on a user's turn in either session, and on the user's Deliver", async () => {
    const f = withCanopy();
    const center = new MessageCenter(f.world);
    for (const [from, to] of [
      ['me', 'peer'],
      ['peer', 'me'],
      ['me', 'peer'],
    ] as const)
      await center.send(from, to, 'ping');
    center.userTurn('peer');
    expect(await center.send('peer', 'me', 'after the user')).toMatchObject({
      value: { status: 'delivered' },
    });
    for (const [from, to] of [
      ['me', 'peer'],
      ['peer', 'me'],
    ] as const)
      await center.send(from, to, 'ping');
    const held = await center.send('me', 'peer', 'held');
    expect(held).toMatchObject({ value: { status: 'held' } });
    const id = held.kind === 'ok' ? held.value.id : '';
    expect(await center.deliverHeld(id)).toBe(true);
    expect(center.log()[0]).toMatchObject({ id, status: 'delivered' });
    expect(center.log()[0]?.note).toBeUndefined();
    expect(await center.send('peer', 'me', 'counted again from 1')).toMatchObject({
      value: { status: 'delivered' },
    });
  });

  it("counts no notice from the app, and holds Canopy's own session's messages too", async () => {
    const f = withCanopy();
    const center = new MessageCenter(f.world);
    for (let n = 0; n < 5; n++) await center.notify('me', `notice ${String(n)}`);
    expect(await center.send('me', 'Canopy', 'one')).toMatchObject({
      value: { status: 'delivered' },
    });
    await center.send('canopy-session', 'me', 'two');
    await center.send('me', 'Canopy', 'three');
    expect(await center.send('canopy-session', 'me', 'four')).toMatchObject({
      value: { status: 'held' },
    });
  });
});

describe("MessageCenter: the loop guard and a lead's own batch (T5-131)", () => {
  const WORKER: MessageSession = { id: 'worker', name: 'canopy-t5-9', repoPath: '/w/canopy' };

  function batchFake(): Fake {
    const f = fake();
    f.running.push(WORKER);
    f.inboxes.set('me', '/tmp/cc-socks/1.sock');
    f.inboxes.set('worker', '/tmp/cc-socks/4.sock');
    // `me` leads the repo's batch; `peer` and `worker` are on its branches.
    f.batches.set('/w/canopy', { lead: 'me', workers: ['peer', 'worker'] });
    return f;
  }

  async function wake(center: MessageCenter, a: string, b: string, times: number): Promise<void> {
    for (let n = 0; n < times; n++) {
      const answer = await center.send(
        n % 2 === 0 ? a : b,
        n % 2 === 0 ? b : a,
        `ping ${String(n)}`,
      );
      expect(answer).toMatchObject({ value: { status: 'delivered' } });
    }
  }

  it('holds a lead and its worker only after 10 wakes, either way, and says 10', async () => {
    const f = batchFake();
    const center = new MessageCenter(f.world);
    await wake(center, 'me', 'peer', 10);
    expect(await center.send('peer', 'me', 'eleven')).toMatchObject({
      value: { status: 'held' },
    });
    expect(center.log()[0]?.note).toBe(
      'held by the loop guard: Fix the flaky link test and canopy-5.6 woke each other 10 times without you',
    );
    expect(await center.send('me', 'peer', 'the lead too')).toMatchObject({
      value: { status: 'held' },
    });
  });

  it("starts the lead's pair again on a user's turn, as any pair's", async () => {
    const f = batchFake();
    const center = new MessageCenter(f.world);
    await wake(center, 'worker', 'me', 10);
    center.userTurn('worker');
    await wake(center, 'worker', 'me', 10);
    expect(await center.send('worker', 'me', 'eleven')).toMatchObject({
      value: { status: 'held' },
    });
  });

  it('keeps 3 for two workers of one batch, a lead and a session outside its batch, and a repo with no lead', async () => {
    const f = batchFake();
    f.running.push({ id: 'other', name: 'canopy-t5-8', repoPath: '/w/canopy' });
    f.inboxes.set('other', '/tmp/cc-socks/5.sock');
    const center = new MessageCenter(f.world);
    await wake(center, 'peer', 'worker', 3);
    expect(await center.send('worker', 'peer', 'four')).toMatchObject({
      value: { status: 'held' },
    });
    await wake(center, 'me', 'other', 3);
    expect(await center.send('other', 'me', 'four')).toMatchObject({ value: { status: 'held' } });

    f.batches.clear();
    const later = new MessageCenter(f.world);
    await wake(later, 'me', 'peer', 3);
    expect(await later.send('peer', 'me', 'four')).toMatchObject({ value: { status: 'held' } });
  });

  it('holds at once a pair whose worker left the batch after 3 wakes', async () => {
    const f = batchFake();
    const center = new MessageCenter(f.world);
    await wake(center, 'me', 'worker', 5);
    f.batches.set('/w/canopy', { lead: 'me', workers: ['peer'] });
    expect(await center.send('worker', 'me', 'six')).toMatchObject({ value: { status: 'held' } });
  });
});

describe('MessageCenter: a session whose card shows exited before its process ends (T4-59)', () => {
  const LEAD = { repoPath: '/w/unled', folder: '/w/unled', branch: 'main', number: 1 };

  /** Main's world as `index.ts` builds it: the running sessions read from the session API's own directory. */
  function directoryWorld(): { f: Fake; directory: SessionDirectory; world: MessageWorld } {
    const f = fake();
    const directory = new SessionDirectory(() => 1);
    directory.started('lead', LEAD);
    f.inboxes.set('lead', '/tmp/cc-socks/9.sock');
    f.saved.push({ id: 'lead', repoPath: '/w/unled', branch: 'main', number: 1 });
    return {
      f,
      directory,
      world: { ...f.world, running: () => runningSessions(directory.list()) },
    };
  }

  it("queues a notice sent after its SessionEnd and before its process's exit, and posts nothing", async () => {
    const { f, directory, world } = directoryWorld();
    const center = new MessageCenter(world);
    directory.state('lead', 'working');
    await center.notify('lead', 'You lead the batch.');
    expect(center.log()[0]).toMatchObject({ status: 'delivered' });

    // The order T4-59's gate met: `SessionEnd` set the light (the window shows the card exited), and the user picked
    // *No lead* on it before the PTY's exit dropped the session from the directory.
    directory.state('lead', 'exited');
    await center.notify('lead', 'The user picked No lead.');
    expect(center.log()[0]).toMatchObject({ to: { sessionId: 'lead' }, status: 'queued' });
    expect(f.posted).toHaveLength(1);

    // The exit comes after, and changes nothing.
    directory.ended('lead');
    center.ended('lead');
    expect(center.log()[0]?.status).toBe('queued');
  });

  it('queues a message from another session in that gap too, and refuses the ended session as a sender', async () => {
    const { f, directory, world } = directoryWorld();
    directory.started('peer', {
      repoPath: '/w/unled',
      folder: '/w/unled-2',
      branch: 'task-t1-1-x',
    });
    const center = new MessageCenter(world);
    directory.state('lead', 'exited');
    expect(await center.send('peer', 'lead', 'merged')).toMatchObject({
      kind: 'ok',
      value: { status: 'queued' },
    });
    expect(await center.send('lead', 'peer', 'hi')).toMatchObject({ kind: 'error' });
    expect(f.posted).toEqual([]);
  });

  it('queues a notice whose receiver ended while it was handed over, once the post fails', async () => {
    const f = fake();
    let refuse: (error: Error) => void = () => undefined;
    let posting: () => void = () => undefined;
    const posted = new Promise<void>((resolve) => {
      posting = resolve;
    });
    const center = new MessageCenter({
      ...f.world,
      deliver: () =>
        new Promise<void>((_resolve, reject) => {
          refuse = reject;
          posting();
        }),
    });
    const notice = center.notify('peer', 'Clear to merge.');
    await posted;
    // The exit lands while the post waits on the closing inbox: `ended` passes over an entry being handed over.
    f.running.splice(f.running.indexOf(PEER), 1);
    f.saved.push(PEER);
    center.ended('peer');
    expect(center.log()[0]?.status).toBe('pending');
    refuse(new Error('connect ECONNREFUSED'));
    await notice;
    expect(center.log()[0]).toMatchObject({ status: 'queued' });
    expect(center.log()[0]).not.toHaveProperty('note');
  });
});

describe('runningSessions (T4-59)', () => {
  it("reads the directory's sessions as the rules need them, leaving out one whose light is exited", () => {
    const directory = new SessionDirectory(() => 1);
    directory.started('a', {
      repoPath: '/w/r',
      folder: '/w/r',
      branch: 'main',
      name: 'n',
      label: 'l',
      number: 2,
    });
    directory.started('b', { repoPath: '/w/r', folder: '/w/r-2', branch: undefined });
    directory.started('c', { repoPath: '/c', folder: '/c', branch: undefined, canopy: true });
    expect(runningSessions(directory.list())).toEqual([
      { id: 'a', repoPath: '/w/r', name: 'n', label: 'l', number: 2, branch: 'main' },
      { id: 'b', repoPath: '/w/r' },
      { id: 'c', repoPath: '/c', canopy: true },
    ]);
    directory.state('b', 'exited');
    expect(runningSessions(directory.list()).map((s) => s.id)).toEqual(['a', 'c']);
  });
});
