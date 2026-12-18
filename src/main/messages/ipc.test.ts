import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, describe, expect, it } from 'vitest';

import { MESSAGE_CHANNELS, type MessageEntry } from '../../shared/api';
import { loopNote } from './loop-guard';
import { heldAnswerText, queuedAnswerText, registerMessages, type HeldAnswer } from './ipc';
import { MESSAGES_VERSION } from './store';

const held = (id: string, extra: Partial<MessageEntry> = {}): MessageEntry => ({
  id,
  at: 1,
  from: { sessionId: 'lead', name: 'Session 1', repoPath: '/w/app' },
  to: { sessionId: 'worker', name: 'app-T1-2', repoPath: '/w/app' },
  text: 'Rebase on main\nthen push',
  status: 'held',
  ...extra,
});

describe('T7-44: the user’s answer on a held message', () => {
  const folders: string[] = [];
  afterEach(async () => {
    for (const f of folders.splice(0)) await rm(f, { recursive: true, force: true });
  });

  async function setup(entries: readonly MessageEntry[]) {
    const folder = await mkdtemp(join(tmpdir(), 'canopy-ipc-'));
    folders.push(folder);
    const file = join(folder, 'messages.json');
    await writeFile(file, JSON.stringify({ version: MESSAGES_VERSION, messages: entries }));
    const listeners = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
    const answers: HeldAnswer[] = [];
    const messages = await registerMessages({
      handle: (channel, listener) => listeners.set(channel, listener),
      fromOurWindow: () => true,
      send: () => undefined,
      file,
      running: () => [],
      saved: () => [],
      repoName: (path) => Promise.resolve(path),
      inboxOf: () => undefined,
      deliver: () => Promise.resolve(),
      leadsBatch: () => undefined,
      answered: (answer) => answers.push(answer),
    });
    const call = (channel: string, ...args: unknown[]) =>
      listeners.get(channel)?.({} as IpcMainInvokeEvent, ...args);
    return { messages, answers, call };
  }

  it('logs Deliver and Decline once each, about the sender, naming the pair, why, and the message', async () => {
    const note = loopNote('Session 1', 'app-T1-2', 10);
    const { answers, call, messages } = await setup([
      held('m1', { note }),
      held('m2', { to: { sessionId: 'away', name: 'site-1', repoPath: '/w/site' } }),
      held('m3', { status: 'delivered', settledAt: 2 }),
    ]);
    expect(await call(MESSAGE_CHANNELS.deliver, 'm1')).toBe(true);
    expect(await call(MESSAGE_CHANNELS.decline, 'm2')).toBe(true);
    // Not held (any more, or ever): nothing taken, nothing logged.
    expect(await call(MESSAGE_CHANNELS.deliver, 'm1')).toBe(false);
    expect(await call(MESSAGE_CHANNELS.decline, 'm3')).toBe(false);
    expect(await call(MESSAGE_CHANNELS.decline, 'nope')).toBe(false);
    expect(answers).toEqual([
      {
        action: 'confirm',
        sessionId: 'lead',
        repoPath: '/w/app',
        text: `Deliver: Session 1's message to app-T1-2 (${note}): "Rebase on main"`,
      },
      {
        action: 'decline',
        sessionId: 'lead',
        repoPath: '/w/app',
        text: `Decline: Session 1's message to site-1 (held from another repo): "Rebase on main"`,
      },
    ]);
    await messages.flush();
  });

  it("clips a long message's first line", () => {
    const text = heldAnswerText(held('m', { text: 'x'.repeat(200) }), 'decline');
    expect(text).toContain(`"${'x'.repeat(79)}…"`);
  });

  it('T7-46: logs the choice among the messages queued for a reopened session, about it, with the counts', async () => {
    const queued = (id: string) => held(id, { status: 'queued' });
    const { answers, call, messages } = await setup([
      queued('q1'),
      queued('q2'),
      queued('q3'),
      held('h1'),
      held('q4', {
        status: 'queued',
        to: { sessionId: 'other', name: 'site-1', repoPath: '/w/site' },
      }),
    ]);
    expect(await call(MESSAGE_CHANNELS.answerQueued, 'worker', ['q2'])).toBe(true);
    // None left for it: nothing taken, nothing logged.
    expect(await call(MESSAGE_CHANNELS.answerQueued, 'worker', [])).toBe(false);
    expect(await call(MESSAGE_CHANNELS.answerQueued, 'other', [])).toBe(true);
    expect(answers).toEqual([
      {
        action: 'confirm',
        sessionId: 'worker',
        repoPath: '/w/app',
        text: 'Messages that waited for app-T1-2, on reopening it: 1 message delivered, 2 messages declined',
      },
      {
        action: 'decline',
        sessionId: 'other',
        repoPath: '/w/site',
        text: 'Messages that waited for site-1, on reopening it: 1 message declined',
      },
    ]);
    await messages.flush();
  });

  it('T7-46: words every count', () => {
    expect(queuedAnswerText('Session 2', 3, 0)).toBe(
      'Messages that waited for Session 2, on reopening it: 3 messages delivered',
    );
  });
});
