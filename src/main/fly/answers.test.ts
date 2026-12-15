import { describe, expect, it, vi } from 'vitest';

import type { SessionState } from '../../shared/api';
import type { FlyCard, FlyChoice } from '../../shared/fly';
import type { AgentRequest, SendOutcome } from '../agents';
import type { HookWaiter } from '../hook-listener';
import { FlyAnswers } from './answers';

/** A waiting hook's connection as main holds it, recording the reply. */
function waiter(): HookWaiter & { replies: (string | undefined)[]; end(): void } {
  let closed = false;
  const listeners: (() => void)[] = [];
  const close = () => {
    if (closed) return;
    closed = true;
    for (const l of listeners.splice(0)) l();
  };
  const replies: (string | undefined)[] = [];
  return {
    replies,
    reply(output) {
      if (closed) return;
      replies.push(output);
      close();
    },
    get closed() {
      return closed;
    },
    onClose(l) {
      if (closed) l();
      else listeners.push(l);
    },
    end: close,
  };
}

function request(key = 'r1'): AgentRequest {
  return {
    key,
    dialog: { kind: 'permission', tool: 'Bash', input: '{}' },
    rules: [{ index: 0, text: "Allow, and don't ask again this session: Bash(ls:*)" }],
    reply: (choice: FlyChoice) =>
      choice.kind === 'allow' || (choice.kind === 'rule' && choice.index === 0)
        ? `{"${choice.kind}":true}`
        : undefined,
  };
}

const needsCard: FlyCard = {
  id: 'needs:s1:1',
  sessionId: 's1',
  kind: 'needs-you',
  at: 1,
  request: 'r1',
};
const endedCard: FlyCard = { id: 'ended:s1:t1', sessionId: 's1', kind: 'turn-ended', at: 1 };

function setup(
  options: {
    state?: SessionState;
    cards?: FlyCard[];
    sendInput?: (text: string, submitted: (ms: number) => Promise<boolean>) => Promise<SendOutcome>;
  } = {},
) {
  let state: SessionState | undefined = options.state ?? 'needs_you';
  const cards = new Map((options.cards ?? [needsCard, endedCard]).map((c) => [c.id, c]));
  const lines: string[] = [];
  const changed = vi.fn();
  const answers = new FlyAnswers({
    changed,
    state: () => state,
    card: (id) => cards.get(id),
    sendInput: (_s, text, submitted) =>
      options.sendInput?.(text, submitted) ?? Promise.resolve('sent'),
    line: (_s, text) => lines.push(text),
    now: () => 1000,
  });
  return {
    answers,
    lines,
    changed,
    cards,
    setState: (s: SessionState | undefined) => {
      state = s;
    },
  };
}

describe('answering a card (P8, P9)', () => {
  it("sends the adapter's reply for the request the card showed, and logs it", () => {
    const { answers, lines } = setup();
    const w = waiter();
    answers.waiting('s1', request(), w);
    expect(answers.offer('s1', 'r1')).toEqual({ request: 'r1', rules: request().rules });
    expect(answers.answer('needs:s1:1', 'r1', { kind: 'rule', index: 0 })).toEqual({ ok: true });
    expect(w.replies).toEqual(['{"rule":true}']);
    expect(lines).toEqual([
      "Answered from Fly: Allow, and don't ask again this session: Bash(ls:*)",
    ]);
    // Answered: no hook waits for it now.
    expect(answers.offer('s1', 'r1')).toBeUndefined();
  });

  it.each<[string, (t: ReturnType<typeof setup>) => void, string]>([
    ['the card is gone', (t) => t.cards.delete('needs:s1:1'), 'This card is gone'],
    [
      'the light left needs you',
      (t) => {
        t.setState('working');
      },
      'isn’t waiting on this any more',
    ],
    [
      'the session ended',
      (t) => {
        t.setState(undefined);
      },
      'isn’t waiting on this any more',
    ],
  ])('refuses, and sends nothing, when %s', (_name, change, reason) => {
    const t = setup();
    const w = waiter();
    t.answers.waiting('s1', request(), w);
    change(t);
    const result = t.answers.answer('needs:s1:1', 'r1', { kind: 'allow' });
    expect(result).toEqual({ ok: false, reason: expect.stringContaining(reason) as string });
    expect(w.replies).toEqual([]);
  });

  it('refuses an answer given for another request than the one that waits now', () => {
    const { answers, lines } = setup();
    const w = waiter();
    answers.waiting('s1', request(), w);
    expect(answers.answer('needs:s1:1', 'r0', { kind: 'allow' })).toEqual({
      ok: false,
      reason: 'A different request waits now.',
    });
    expect(w.replies).toEqual([]);
    expect(lines).toEqual(['Answer from Fly refused: A different request waits now.']);
  });

  it('refuses once no hook waits for it: the terminal answered first, or its timeout passed', () => {
    const { answers } = setup();
    const w = waiter();
    answers.waiting('s1', request(), w);
    w.end();
    expect(answers.answer('needs:s1:1', 'r1', { kind: 'allow' })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('answer it in the terminal') as string,
    });
  });

  it('refuses a choice the card never offered, and keeps the hook waiting', () => {
    const { answers } = setup();
    const w = waiter();
    answers.waiting('s1', request(), w);
    expect(answers.answer('needs:s1:1', 'r1', { kind: 'deny' })).toMatchObject({ ok: false });
    expect(w.closed).toBe(false);
  });

  it('refuses an answer to a turn that ended', () => {
    const { answers } = setup();
    expect(answers.answer('ended:s1:t1', 'r1', { kind: 'allow' })).toMatchObject({ ok: false });
  });
});

describe('waiting hooks, tracked (P12)', () => {
  it('counts them with the oldest start, and closes them with no decision once the light leaves needs you', () => {
    const { answers, changed } = setup();
    const a = waiter();
    const b = waiter();
    answers.waiting('s1', request('r1'), a);
    answers.waiting('s2', request('r2'), b);
    expect(answers.hooks()).toEqual({ count: 2, since: 1000 });
    expect(changed).toHaveBeenCalled();
    answers.state('s1', 'needs_you');
    expect(a.closed).toBe(false);
    answers.state('s1', 'working');
    expect(a.replies).toEqual([undefined]);
    expect(answers.hooks()).toEqual({ count: 1, since: 1000 });
    answers.ended('s2');
    expect(b.replies).toEqual([undefined]);
    expect(answers.hooks()).toBeUndefined();
  });
});

describe("a turn-ended card's prompt (P7)", () => {
  it("sends it, confirmed by the next prompt of the user's, and logs it", async () => {
    const t = setup({
      state: 'turn_ended',
      sendInput: async (_text, submitted) => {
        t.answers.prompted('s1');
        return (await submitted(2000)) ? 'sent' : 'typed';
      },
    });
    await expect(t.answers.send('ended:s1:t1', 'Go on\nwith the tests')).resolves.toEqual({
      ok: true,
      sent: true,
    });
    expect(t.lines).toEqual(['Sent from Fly: Go on']);
  });

  it('says typed and not sent when no prompt came', async () => {
    vi.useFakeTimers();
    try {
      const t = setup({
        state: 'turn_ended',
        sendInput: async (_text, submitted) => ((await submitted(2000)) ? 'sent' : 'typed'),
      });
      const sent = t.answers.send('ended:s1:t1', 'hello');
      await vi.advanceTimersByTimeAsync(2000);
      await expect(sent).resolves.toEqual({ ok: true, sent: false });
      expect(t.lines).toEqual(['Typed from Fly, not sent: hello']);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each<[string, SessionState | undefined, string, string]>([
    ['a turn started', 'working', 'ended:s1:t1', 'isn’t waiting for a prompt'],
    ['the session ended', undefined, 'ended:s1:t1', 'isn’t waiting for a prompt'],
    ['a dialog card', 'turn_ended', 'needs:s1:1', 'Only a turn that ended'],
  ])('refuses, and types nothing, when %s', async (_name, state, card, reason) => {
    const sendInput = vi.fn(() => Promise.resolve<SendOutcome>('sent'));
    const t = setup({ ...(state === undefined ? {} : { state }), sendInput });
    if (state === undefined) t.setState(undefined);
    await expect(t.answers.send(card, 'hello')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining(reason) as string,
    });
    expect(sendInput).not.toHaveBeenCalled();
  });

  it('refuses a prompt over 8 KiB, or with a control character', async () => {
    const sendInput = vi.fn(() => Promise.resolve<SendOutcome>('sent'));
    const { answers } = setup({ state: 'turn_ended', sendInput });
    await expect(answers.send('ended:s1:t1', 'x'.repeat(8 * 1024 + 1))).resolves.toMatchObject({
      ok: false,
    });
    await expect(answers.send('ended:s1:t1', 'a\u001b[2Jb')).resolves.toMatchObject({ ok: false });
    // 8 KiB exactly, of several lines, goes.
    await expect(answers.send('ended:s1:t1', `${'x'.repeat(8 * 1024 - 2)}\n.`)).resolves.toEqual({
      ok: true,
      sent: true,
    });
    expect(sendInput).toHaveBeenCalledTimes(1);
  });
});
