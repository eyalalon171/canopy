import { describe, expect, it } from 'vitest';

import { reordered } from './tab-drag';

describe('reordering tabs by dragging one (T2-21)', () => {
  const row = ['a', 'b', 'c', 'd'] as const;
  const move = (from: string, to: string, after: boolean) =>
    reordered(row, (key) => key, from, to, after);

  it('drops a tab before or after another, either way along the row', () => {
    expect(move('a', 'c', false)).toEqual(['b', 'a', 'c', 'd']);
    expect(move('a', 'c', true)).toEqual(['b', 'c', 'a', 'd']);
    expect(move('d', 'b', false)).toEqual(['a', 'd', 'b', 'c']);
    expect(move('d', 'b', true)).toEqual(['a', 'b', 'd', 'c']);
    expect(move('a', 'd', true)).toEqual(['b', 'c', 'd', 'a']);
    expect(move('d', 'a', false)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('keeps the same row when the tab lands where it was, or a key is unknown', () => {
    expect(move('b', 'c', false)).toBe(row);
    expect(move('c', 'b', true)).toBe(row);
    expect(move('b', 'b', true)).toBe(row);
    expect(move('x', 'b', true)).toBe(row);
    expect(move('b', 'x', true)).toBe(row);
  });
});
