import { describe, expect, it } from 'vitest';

import {
  SUBMIT_WAIT_MS,
  type SubmitCheck,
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

  it('types each piece with a pause between, then presses Enter after a pause', async () => {
    const r = recorder();
    expect(await typePrompt(r.write, 'b'.repeat(200), true, { wait: r.wait })).toBe(true);
    expect(r.log).toEqual([
      'b'.repeat(128),
      `wait ${String(TYPE_GAP_MS)}`,
      'b'.repeat(72),
      `wait ${String(TYPE_GAP_MS)}`,
      '\r',
    ]);
  });

  it('presses no Enter when the prompt is only typed', async () => {
    const r = recorder();
    await typePrompt(r.write, 'hello', false, { wait: r.wait });
    expect(r.log).toEqual(['hello']);
  });

  it('stops, and sends nothing more, once the session is gone', async () => {
    const log: string[] = [];
    const write = (data: string) => {
      log.push(data);
      return log.length < 1;
    };
    expect(await typePrompt(write, 'c'.repeat(300), true, { wait: () => Promise.resolve() })).toBe(
      false,
    );
    expect(log).toEqual(['c'.repeat(128)]);
  });

  // T5-41: in T5-40's check one of three first commands sent together stayed typed, its Enter lost.
  describe('with a check that the prompt was submitted', () => {
    /** A check whose session reports a submit or not, and waits at its input or not; it logs what it was asked. */
    function checked(submitted: boolean, waitsForInput: boolean | undefined) {
      const r = recorder();
      const check: SubmitCheck = {
        listen: () => {
          r.log.push('listen');
          return (ms) => {
            r.log.push(`submitted within ${String(ms)}?`);
            return Promise.resolve(submitted);
          };
        },
        waitsForInput: () => {
          r.log.push('waits for input?');
          return Promise.resolve(waitsForInput);
        },
      };
      return { ...r, check };
    }

    it('presses Enter once when the session reports the prompt submitted', async () => {
      const r = checked(true, true);
      expect(await typePrompt(r.write, 'go', true, { check: r.check, wait: r.wait })).toBe(true);
      expect(r.log).toEqual([
        'go',
        `wait ${String(TYPE_GAP_MS)}`,
        'listen',
        '\r',
        `submitted within ${String(SUBMIT_WAIT_MS)}?`,
      ]);
    });

    it('presses Enter once more when no submit comes and the session still waits at its input', async () => {
      const r = checked(false, true);
      expect(await typePrompt(r.write, 'go', true, { check: r.check, wait: r.wait })).toBe(true);
      expect(r.log).toEqual([
        'go',
        `wait ${String(TYPE_GAP_MS)}`,
        'listen',
        '\r',
        `submitted within ${String(SUBMIT_WAIT_MS)}?`,
        'waits for input?',
        '\r',
      ]);
    });

    it("presses no second Enter when the session is in a turn or a dialog, or can't tell", async () => {
      for (const waits of [false, undefined]) {
        const r = checked(false, waits);
        await typePrompt(r.write, 'go', true, { check: r.check, wait: r.wait });
        expect(r.log.filter((l) => l === '\r')).toHaveLength(1);
      }
    });

    it('asks nothing of a prompt only typed', async () => {
      const r = checked(false, true);
      await typePrompt(r.write, 'go', false, { check: r.check, wait: r.wait });
      expect(r.log).toEqual(['go']);
    });
  });
});
