import { describe, expect, it } from 'vitest';

import { withOptional } from './optional';

describe('withOptional', () => {
  interface Thing {
    readonly a: number;
    readonly b?: string;
    readonly c: number;
  }
  const thing: Thing = { a: 1, b: 'x', c: 3 };

  it('sets a field in its place, or adds it last', () => {
    expect(Object.entries(withOptional(thing, 'b', 'y'))).toEqual([
      ['a', 1],
      ['b', 'y'],
      ['c', 3],
    ]);
    const without: Thing = { a: 1, c: 3 };
    expect(Object.keys(withOptional(without, 'b', 'y'))).toEqual(['a', 'c', 'b']);
  });

  it('drops the field for undefined, leaving the object as it was', () => {
    expect(withOptional(thing, 'b', undefined)).toEqual({ a: 1, c: 3 });
    expect('b' in withOptional(thing, 'b', undefined)).toBe(false);
    expect(thing).toEqual({ a: 1, b: 'x', c: 3 });
  });
});
