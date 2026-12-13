import { describe, expect, it } from 'vitest';
import {
  SIDEBAR_DEFAULT,
  SIDEBAR_WIDTH_KEY,
  clampWidth,
  isCompact,
  loadWidth,
  readWidth,
  saveWidth,
} from './sidebar-width';

describe('clampWidth', () => {
  it('keeps a width inside 150–360, rounded', () => {
    expect(clampWidth(200)).toBe(200);
    expect(clampWidth(200.6)).toBe(201);
    expect(clampWidth(150)).toBe(150);
    expect(clampWidth(360)).toBe(360);
  });

  it('brings a width outside it to the nearest end', () => {
    expect(clampWidth(80)).toBe(150);
    expect(clampWidth(-5)).toBe(150);
    expect(clampWidth(900)).toBe(360);
  });

  it('reads what is not a finite number as 240', () => {
    expect(clampWidth(Number.NaN)).toBe(SIDEBAR_DEFAULT);
    expect(clampWidth(Number.POSITIVE_INFINITY)).toBe(SIDEBAR_DEFAULT);
  });
});

describe('readWidth', () => {
  it('reads a stored width in range', () => {
    expect(readWidth('160')).toBe(160);
    expect(readWidth('150')).toBe(150);
    expect(readWidth('360')).toBe(360);
  });

  it('reads a missing value as 240', () => {
    expect(readWidth(null)).toBe(240);
    expect(readWidth(undefined)).toBe(240);
    expect(readWidth('')).toBe(240);
  });

  it('reads a value that is not a whole number as 240', () => {
    for (const bad of ['abc', '160px', '16.5', ' 160', '-160', '1e3', 'NaN', '0x a0']) {
      expect(readWidth(bad)).toBe(240);
    }
  });

  it('reads a value out of range as 240, not clamped', () => {
    expect(readWidth('149')).toBe(240);
    expect(readWidth('361')).toBe(240);
    expect(readWidth('0')).toBe(240);
    expect(readWidth('99999')).toBe(240);
  });
});

describe('isCompact', () => {
  it('is compact below 180 only', () => {
    expect(isCompact(150)).toBe(true);
    expect(isCompact(179)).toBe(true);
    expect(isCompact(180)).toBe(false);
    expect(isCompact(240)).toBe(false);
  });
});

describe('loadWidth and saveWidth', () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => {
        kept.set(key, value);
      },
      kept,
    };
  };

  it('keeps a width and reads it back', () => {
    const storage = memory();
    saveWidth(storage, 160);
    expect(storage.kept.get(SIDEBAR_WIDTH_KEY)).toBe('160');
    expect(loadWidth(storage)).toBe(160);
  });

  it('keeps a width clamped', () => {
    const storage = memory();
    saveWidth(storage, 20);
    expect(loadWidth(storage)).toBe(150);
  });

  it('reads 240 with no storage, or one that throws', () => {
    expect(loadWidth(undefined)).toBe(240);
    const throwing = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('blocked');
      },
    };
    expect(loadWidth(throwing)).toBe(240);
    expect(() => {
      saveWidth(throwing, 200);
    }).not.toThrow();
  });
});
