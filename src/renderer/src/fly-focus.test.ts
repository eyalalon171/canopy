import { describe, expect, it } from 'vitest';

import {
  arrowOf,
  cardOf,
  hudStep,
  moveFocus,
  popoutPlacement,
  reach,
  RING_CELLS,
  ringOf,
  toolsLine,
  withTurn,
  type Box,
} from './fly-focus';

const W = 240;
const H = 90;
const GAP = 8;
const HEAD = 24;

/** The overview's layout: each repo's tiles in rows of `columns`, under its heading, the repos one under another. */
function layout(groups: readonly number[], columns: number): Box[] {
  const boxes: Box[] = [];
  let y = 0;
  groups.forEach((count, g) => {
    y += HEAD;
    for (let n = 0; n < count; n++) {
      const row = Math.floor(n / columns);
      const col = n % columns;
      boxes.push({
        key: `r${String(g)}s${String(n)}`,
        x: col * (W + GAP),
        y: y + row * (H + GAP),
        w: W,
        h: H,
      });
    }
    y += Math.ceil(count / columns) * (H + GAP) + 14;
  });
  return boxes;
}

describe('moveFocus', () => {
  const boxes = layout([5, 2, 3], 4);

  it('moves along a row, and stays past its last tile', () => {
    expect(moveFocus(boxes, 'r0s0', 'right')).toBe('r0s1');
    expect(moveFocus(boxes, 'r0s3', 'right')).toBe('r0s3');
    expect(moveFocus(boxes, 'r0s0', 'left')).toBe('r0s0');
    expect(moveFocus(boxes, 'r0s2', 'left')).toBe('r0s1');
  });

  it('moves to the nearest row, the tile nearest across, within and across repo groups', () => {
    expect(moveFocus(boxes, 'r0s0', 'down')).toBe('r0s4');
    // r0's second row has one tile: down from its third column lands on it, the nearest across.
    expect(moveFocus(boxes, 'r0s2', 'down')).toBe('r0s4');
    // Across a group: r1 has two tiles, under r0s4's row.
    expect(moveFocus(boxes, 'r0s4', 'down')).toBe('r1s0');
    expect(moveFocus(boxes, 'r1s1', 'down')).toBe('r2s1');
    expect(moveFocus(boxes, 'r2s2', 'up')).toBe('r1s1');
    expect(moveFocus(boxes, 'r1s0', 'up')).toBe('r0s4');
    expect(moveFocus(boxes, 'r0s3', 'up')).toBe('r0s3');
    expect(moveFocus(boxes, 'r2s0', 'down')).toBe('r2s0');
  });

  it('focuses the first tile when the focus is on none of them', () => {
    expect(moveFocus(boxes, undefined, 'down')).toBe('r0s0');
    expect(moveFocus(boxes, 'gone', 'left')).toBe('r0s0');
    expect(moveFocus([], 'gone', 'left')).toBeUndefined();
  });

  it('reaches any of twelve sessions in three repos from any other in five presses or fewer (C1)', () => {
    // 1280 × 800: four 240 px columns, four sessions a repo.
    expect(reach(layout([4, 4, 4], 4))).toBe(5);
  });

  it('reaches every tile in the grid’s own distance: its columns and rows less one each (C1 as amended)', () => {
    // Uneven repos take a row more: 5, 4 and 3 sessions are four rows of up to four.
    expect(reach(layout([5, 4, 3], 4))).toBe(3 + 3);
    expect(reach(layout([2, 2, 2], 4))).toBe(1 + 2);
    expect(reach(layout([12], 4))).toBe(3 + 2);
  });
});

describe('arrowOf', () => {
  it('names the arrows and nothing else', () => {
    expect(arrowOf('ArrowUp')).toBe('up');
    expect(arrowOf('ArrowRight')).toBe('right');
    expect(arrowOf('j')).toBeUndefined();
  });
});

describe('popoutPlacement', () => {
  const area = { x: 0, y: 0, w: 1000, h: 600 };
  const size = { w: 488, h: 300 };

  it('opens right and down from the tile', () => {
    expect(popoutPlacement({ key: 'a', x: 0, y: 0, w: W, h: H }, size, area)).toEqual({
      x: 0,
      y: 0,
      left: false,
      up: false,
    });
  });

  it('opens left near the right edge, its right edge on the tile’s', () => {
    expect(popoutPlacement({ key: 'a', x: 744, y: 0, w: W, h: H }, size, area)).toEqual({
      x: 744 + W - 488,
      y: 0,
      left: true,
      up: false,
    });
  });

  it('opens up near the bottom edge, its bottom edge on the tile’s', () => {
    expect(popoutPlacement({ key: 'a', x: 248, y: 500, w: W, h: H }, size, area)).toEqual({
      x: 248,
      y: 500 + H - 300,
      left: false,
      up: true,
    });
  });

  it('opens left and up in the corner, and never past the area’s top or left', () => {
    expect(popoutPlacement({ key: 'a', x: 744, y: 500, w: W, h: H }, size, area)).toMatchObject({
      left: true,
      up: true,
    });
    const tall = popoutPlacement({ key: 'a', x: 0, y: 100, w: W, h: H }, { w: 488, h: 700 }, area);
    expect(tall.y).toBe(100);
    expect(tall.up).toBe(false);
  });

  it('measures against the visible part of a scrolled area', () => {
    expect(
      popoutPlacement({ key: 'a', x: 0, y: 900, w: W, h: H }, size, {
        x: 0,
        y: 500,
        w: 1000,
        h: 600,
      }),
    ).toMatchObject({ up: true, y: 900 + H - 300 });
  });
});

describe('ringOf', () => {
  const keys = (n: number) => Array.from({ length: n }, (_, i) => `s${String(i)}`);

  it('has every other session in the overview’s order while they fit', () => {
    expect(ringOf(keys(5), 's2')).toEqual(['s0', 's1', 's3', 's4']);
    expect(RING_CELLS).toHaveLength(16);
  });

  it('keeps the 16 nearest in order when there are more', () => {
    const ring = ringOf(keys(20), 's0');
    expect(ring).toEqual(keys(17).slice(1));
    const middle = ringOf(keys(20), 's10');
    expect(middle).toHaveLength(16);
    expect(middle[0]).toBe('s2');
    expect(middle.at(-1)).toBe('s18');
    expect(middle).not.toContain('s10');
  });
});

describe('hudStep', () => {
  const order = [
    { key: 'a1', repo: 'a' },
    { key: 'a2', repo: 'a' },
    { key: 'b1', repo: 'b' },
    { key: 'c1', repo: 'c' },
    { key: 'c2', repo: 'c' },
  ];

  it('steps to the previous or next session, held at the ends', () => {
    expect(hudStep(order, 'a2', 'right')).toBe('b1');
    expect(hudStep(order, 'b1', 'left')).toBe('a2');
    expect(hudStep(order, 'a1', 'left')).toBe('a1');
    expect(hudStep(order, 'c2', 'right')).toBe('c2');
  });

  it('steps to the previous or next repo’s first session, held at the ends', () => {
    expect(hudStep(order, 'a2', 'down')).toBe('b1');
    expect(hudStep(order, 'c2', 'up')).toBe('b1');
    expect(hudStep(order, 'b1', 'up')).toBe('a1');
    expect(hudStep(order, 'c1', 'down')).toBe('c1');
    expect(hudStep(order, 'a1', 'up')).toBe('a1');
  });
});

describe('cardOf', () => {
  const card = (
    id: string,
    sessionId: string,
    kind: 'needs-you' | 'turn-ended' | 'setup-failed',
    at: number,
  ) => ({
    id,
    sessionId,
    kind,
    at,
  });

  it('takes what waits on the user before a turn that ended, the newest of each', () => {
    const cards = [
      card('e1', 's1', 'turn-ended', 5),
      card('n1', 's1', 'needs-you', 1),
      card('n2', 's1', 'needs-you', 3),
      card('x', 's2', 'needs-you', 9),
    ];
    expect(cardOf(cards, 's1')?.id).toBe('n2');
    expect(cardOf([card('e1', 's1', 'turn-ended', 5)], 's1')?.id).toBe('e1');
    expect(cardOf(cards, 's3')).toBeUndefined();
  });
});

describe('toolsLine', () => {
  it('counts each tool past one, the calls last', () => {
    expect(
      toolsLine(
        [
          { name: 'Read', count: 3 },
          { name: 'Edit', count: 1 },
        ],
        [{ name: 'message', count: 2 }],
      ),
    ).toBe('Read ×3 · Edit · message ×2');
    expect(toolsLine([])).toBe('');
  });
});

describe('withTurn', () => {
  const turn = (id: string, startedAt: number, reply = '') => ({ id, startedAt, reply });

  it('keeps the newest three, a row reported again in its place', () => {
    let rows = [turn('a', 1), turn('b', 2), turn('c', 3)];
    rows = withTurn(rows, turn('d', 4));
    expect(rows.map((r) => r.id)).toEqual(['d', 'c', 'b']);
    rows = withTurn(rows, turn('c', 3, 'later'));
    expect(rows.map((r) => r.id)).toEqual(['d', 'c', 'b']);
    expect(rows[1]?.reply).toBe('later');
  });
});
