import { describe, expect, it } from 'vitest';

import {
  SEND_CONFIRM_MS,
  sendPrompt,
  TYPE_GAP_MS,
  TYPE_PIECE_CHARS,
  typePrompt,
  typingPieces,
} from './typing';

describe('typingPieces', () => {
  it('cuts a prompt into pieces of at most 128 characters, in order', () => {
    const text = 'a'.repeat(300);
    const pieces = typingPieces(text);
    expect(pieces.map((p) => p.length)).toEqual([TYPE_PIECE_CHARS, TYPE_PIECE_CHARS, 44]);
    expect(pieces.join('')).toBe(text);
  });

  it('keeps an 8 KiB prompt under the measured paste size of about 800 characters, even if six pieces merge', () => {
    const pieces = typingPieces('x'.repeat(8192));
    expect(pieces).toHaveLength(64);
    expect(TYPE_PIECE_CHARS * 6).toBeLessThan(800);
  });

  it('never splits a character outside the basic plane', () => {
    const text = '🌳'.repeat(200);
    const pieces = typingPieces(text);
    expect(pieces.every((p) => !/[\ud800-\udbff]$/.test(p))).toBe(true);
    expect(pieces.join('')).toBe(text);
  });

  it('keeps the size and pause e1 measured as typed text, not a paste (T5-143): a change reruns `prompt-typed`', () => {
    // e1's `prompt-typed` types an 8 KiB prompt with these into a real `claude` and reads its input box. Larger pieces
    // or a shorter pause are a change of what it measured: run `pnpm e1 checks --only prompt-typed`, then move these.
    expect(TYPE_PIECE_CHARS).toBe(128);
    expect(TYPE_GAP_MS).toBe(10);
  });

  it('gives a short prompt as one piece', () => {
    expect(typingPieces('/sprint-start 5.17')).toEqual(['/sprint-start 5.17']);
  });
});

describe('typePrompt', () => {
  function recorder() {
    const log: string[] = [];
    return {
      log,
      write: (data: string) => {
        log.push(data);
        return true;
      },
      wait: (ms: number) => {
        log.push(`wait ${String(ms)}`);
        return Promise.resolve();
      },
    };
  }

  it('types each piece with a pause between, and presses no Enter (T5-55)', async () => {
    const r = recorder();
    expect(await typePrompt(r.write, 'b'.repeat(200), { wait: r.wait })).toBe(true);
    expect(r.log).toEqual(['b'.repeat(128), `wait ${String(TYPE_GAP_MS)}`, 'b'.repeat(72)]);
  });

  it('stops, and types nothing more, once the session is gone', async () => {
    const log: string[] = [];
    const write = (data: string) => {
      log.push(data);
      return log.length < 1;
    };
    expect(await typePrompt(write, 'c'.repeat(300), { wait: () => Promise.resolve() })).toBe(false);
    expect(log).toEqual(['c'.repeat(128)]);
  });
});

// Sprint 7.2 (P7, P1 (a)): a card's prompt, typed, then Enter, confirmed by the session's next prompt.
describe('sendPrompt', () => {
  const noWait = { wait: () => Promise.resolve() };

  it('types it in pieces, presses Enter once, and is done when the prompt came', async () => {
    const written: string[] = [];
    const checks: number[] = [];
    const outcome = await sendPrompt(
      (d) => written.push(d) > 0,
      'Go on\nwith the tests',
      (ms) => {
        checks.push(ms);
        return Promise.resolve(true);
      },
      noWait,
    );
    expect(outcome).toBe('sent');
    expect(written).toEqual(['Go on\nwith the tests', '\r']);
    expect(checks).toEqual([SEND_CONFIRM_MS]);
  });

  it('presses Enter once more when no prompt came in 2 s, and says typed when none came again', async () => {
    const written: string[] = [];
    const answers = [false, true];
    expect(
      await sendPrompt(
        (d) => written.push(d) > 0,
        'hi',
        () => Promise.resolve(answers.shift() ?? false),
        noWait,
      ),
    ).toBe('sent');
    expect(written).toEqual(['hi', '\r', '\r']);
    written.length = 0;
    expect(
      await sendPrompt(
        (d) => written.push(d) > 0,
        'hi',
        () => Promise.resolve(false),
        noWait,
      ),
    ).toBe('typed');
    expect(written).toEqual(['hi', '\r', '\r']);
  });

  it('stops when the session is gone', async () => {
    expect(
      await sendPrompt(
        () => false,
        'hi',
        () => Promise.resolve(true),
        noWait,
      ),
    ).toBe('gone');
  });
});
