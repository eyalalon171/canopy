import { describe, expect, it } from 'vitest';

import { TYPE_GAP_MS, TYPE_PIECE_CHARS, typePrompt, typingPieces } from './typing';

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
