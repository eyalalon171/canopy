import { describe, expect, it } from 'vitest';

import {
  arrowOf,
  askedLabel,
  askedOf,
  cardOf,
  grownCell,
  hudStep,
  moveFocus,
  plainBoxes,
  reach,
  revealBy,
  RING_CELLS,
  ringOf,
  ringPages,
  scrollCue,
  scrollOf,
  scrollStep,
  toolsLine,
  towardCentre,
  withTurn,
  type Box,
  type RingCell,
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

/** A key press as a `KeyboardEvent` gives it. */
const press = (key: string, shiftKey = false) => ({ key, shiftKey });

describe('arrowOf', () => {
  it('names the arrows and nothing else', () => {
    expect(arrowOf(press('ArrowUp'))).toBe('up');
    expect(arrowOf(press('ArrowRight'))).toBe('right');
    expect(arrowOf(press('j'))).toBeUndefined();
  });

  it('leaves every Shift+arrow alone, so none moves the focus (T7-36)', () => {
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
      expect(arrowOf(press(key, true))).toBeUndefined();
  });
});

describe('scrollOf (T7-36)', () => {
  it('scrolls on Shift+↑ and Shift+↓ only', () => {
    expect(scrollOf(press('ArrowUp', true))).toBe('up');
    expect(scrollOf(press('ArrowDown', true))).toBe('down');
    expect(scrollOf(press('ArrowUp'))).toBeUndefined();
    expect(scrollOf(press('ArrowLeft', true))).toBeUndefined();
    // T7-34's keys no longer scroll: they move the inbox's selection.
    expect(scrollOf(press('j'))).toBeUndefined();
    expect(scrollOf(press('K', true))).toBeUndefined();
  });
});

describe('plainBoxes (T7-25)', () => {
  it("lays each repo's sessions in rows of the columns, the repos one under another", () => {
    const boxes = plainBoxes([['a', 'b', 'c', 'd', 'e'], ['f'], ['g', 'h']], 4);
    const at = (key: string) => {
      const b = boxes.find((x) => x.key === key);
      return [b?.x, b?.y];
    };
    expect(at('a')).toEqual([0, 0]);
    expect(at('d')).toEqual([300, 0]);
    expect(at('e')).toEqual([0, 100]);
    expect(at('f')).toEqual([0, 200]);
    expect(at('h')).toEqual([100, 300]);
  });

  it('moves as the plain grid does, whatever room a grown tile makes: → the next in its row, ↓ the one under it', () => {
    const boxes = plainBoxes(
      [
        ['a', 'b', 'c', 'd', 'e', 'f'],
        ['g', 'h'],
      ],
      4,
    );
    // From the last column, where the tile grows left and its neighbour moves down a row: → stays, ← is the neighbour.
    expect(moveFocus(boxes, 'd', 'right')).toBe('d');
    expect(moveFocus(boxes, 'd', 'left')).toBe('c');
    expect(moveFocus(boxes, 'b', 'down')).toBe('f');
    expect(moveFocus(boxes, 'd', 'down')).toBe('f');
    expect(moveFocus(boxes, 'f', 'down')).toBe('h');
    expect(moveFocus(boxes, 'g', 'up')).toBe('e');
  });

  it('reaches any of twelve sessions in three repos in five presses, as the plain layout (C1)', () => {
    const groups = [0, 1, 2].map((g) => [0, 1, 2, 3].map((n) => `r${String(g)}s${String(n)}`));
    expect(reach(plainBoxes(groups, 4))).toBe(5);
    expect(reach(plainBoxes(groups, 4))).toBe(reach(layout([4, 4, 4], 4)));
  });

  it('takes one column for none or a fraction', () => {
    expect(plainBoxes([['a', 'b']], 0).map((b) => b.y)).toEqual([0, 100]);
  });
});

describe('grownCell (T7-25)', () => {
  it('grows from its own place over two columns and two rows', () => {
    expect(grownCell(0, 4)).toEqual({ row: 1, column: 1, rowSpan: 2, columnSpan: 2 });
    expect(grownCell(5, 4)).toEqual({ row: 2, column: 2, rowSpan: 2, columnSpan: 2 });
  });

  it('grows left from the last column, so nothing passes the right edge', () => {
    expect(grownCell(3, 4)).toEqual({ row: 1, column: 3, rowSpan: 2, columnSpan: 2 });
    expect(grownCell(7, 4)).toEqual({ row: 2, column: 3, rowSpan: 2, columnSpan: 2 });
    expect(grownCell(2, 3)).toEqual({ row: 1, column: 2, rowSpan: 2, columnSpan: 2 });
  });

  it('grows down only in one column', () => {
    expect(grownCell(2, 1)).toEqual({ row: 3, column: 1, rowSpan: 2, columnSpan: 1 });
    expect(grownCell(0, 0)).toEqual({ row: 1, column: 1, rowSpan: 2, columnSpan: 1 });
  });
});

describe('askedOf (T7-23)', () => {
  const row = (id: string, prompt: string, extra: object = {}) => ({
    id,
    prompt,
    from: 'user' as const,
    tools: [{ name: 'Read', count: 3 }],
    calls: [{ name: 'gate', count: 1 }],
    ...extra,
  });

  it('shows the open turn while the session is in it and Activity has no row for it, with no tools yet', () => {
    const starts = [
      { turnId: 't1', from: 'user' as const, prompt: 'first' },
      { turnId: 't2', from: 'user' as const, prompt: 'Fix the parser\nand its test' },
    ];
    expect(askedOf(starts, [row('t1', 'first')], true)).toEqual({
      from: 'user',
      prompt: 'Fix the parser\nand its test',
      tools: '',
      open: true,
    });
  });

  it('shows the newest row with its tools once the turn ended, its prompt whole when main still has it', () => {
    const starts = [{ turnId: 't1', from: 'user' as const, prompt: 'Fix it\nwhole' }];
    expect(askedOf(starts, [row('t1', 'Fix it')], false)).toEqual({
      from: 'user',
      prompt: 'Fix it\nwhole',
      tools: 'Read ×3 · gate',
      open: false,
    });
    // An open start the session is no longer in (it rests) gives way to the newest row.
    const open = [...starts, { turnId: 't2', from: 'user' as const, prompt: 'later' }];
    expect(askedOf(open, [row('t1', 'Fix it')], false)?.open).toBe(false);
    // Main kept nothing (a restart): the row's own first line.
    expect(askedOf(undefined, [row('t1', 'Fix it')], true)?.prompt).toBe('Fix it');
  });

  it("names a message's sender, and nothing without a turn", () => {
    const starts = [{ turnId: 't3', from: 'message' as const, sender: 'Session 2' }];
    expect(askedOf(starts, [], true)).toMatchObject({ from: 'message', sender: 'Session 2' });
    expect(askedOf(undefined, [], true)).toBeUndefined();
    expect(askedOf([], [], false)).toBeUndefined();
  });

  it('labels who asked', () => {
    expect(askedLabel('user', undefined)).toBe('You asked');
    expect(askedLabel(undefined, undefined)).toBe('You asked');
    expect(askedLabel('message', 'Session 2')).toBe('From Session 2');
    expect(askedLabel('message', undefined)).toBe('A message');
    expect(askedLabel('task', undefined)).toBe('A background task');
    expect(askedLabel('subagent', undefined)).toBe('A subagent');
  });
});

describe('ringOf (T7-42)', () => {
  /** `n` sessions of each repo, keyed `<repo><n>` from 1. */
  const sessions = (...repos: readonly (readonly [string, number])[]) =>
    repos.flatMap(([repo, n]) =>
      Array.from({ length: n }, (_, i) => ({ key: `${repo}${String(i + 1)}`, repo })),
    );
  /** A ring's cells in a word each: `[a]` a divider, `[a…]` one continued, `*a1` the socket, `+3 1/2` the last cell. */
  const show = (cells: readonly RingCell[]) =>
    cells.map((c) => {
      switch (c.kind) {
        case 'repo':
          return c.continued ? `[${c.repo}…]` : `[${c.repo}]`;
        case 'session':
          return c.centre ? `*${c.key}` : c.key;
        case 'more':
          return `+${String(c.rest)} ${String(c.page)}/${String(c.pages)}`;
        default:
          return '';
      }
    });

  it('keeps every session in its slot, the centred one a socket, each repo opened by a divider', () => {
    const order = sessions(['a', 3], ['b', 2]);
    expect(show(ringOf(order, 'a2'))).toEqual(['[a]', 'a1', '*a2', 'a3', '[b]', 'b1', 'b2']);
    expect(show(ringOf(order, 'b1'))).toEqual(['[a]', 'a1', 'a2', 'a3', '[b]', '*b1', 'b2']);
    expect(ringOf(order, 'a1')[0]).toEqual({ kind: 'repo', repo: 'a', count: 3, continued: false });
    expect(RING_CELLS).toHaveLength(16);
  });

  it('fills all 16 cells on one page while they fit', () => {
    const order = sessions(['a', 7], ['b', 7]);
    expect(ringOf(order, 'b7')).toHaveLength(16);
    expect(ringPages(order)).toHaveLength(1);
  });

  it('cuts more into fixed pages of 15 and a last cell, a repo cut short under its divider again', () => {
    const order = sessions(['a', 10], ['b', 8]);
    const first = show(ringOf(order, 'a1'));
    expect(first).toHaveLength(16);
    expect(first.slice(0, 3)).toEqual(['[a]', '*a1', 'a2']);
    expect(first.slice(11, 16)).toEqual(['[b]', 'b1', 'b2', 'b3', '+5 1/2']);
    // The pages hold still as the centre moves on its page, and the next page goes on with b.
    const plain = (cells: readonly RingCell[]) => show(cells).map((c) => c.replace('*', ''));
    expect(plain(ringOf(order, 'b3'))).toEqual(plain(ringOf(order, 'a1')));
    expect(show(ringOf(order, 'b3'))[14]).toBe('*b3');
    expect(show(ringOf(order, 'b4'))).toEqual([
      '[b…]',
      '*b4',
      'b5',
      'b6',
      'b7',
      'b8',
      ...Array.from({ length: 9 }, () => ''),
      '+13 2/2',
    ]);
  });

  it('never leaves a divider in a page’s last cell', () => {
    // 13 of a fill cells 1 to 14; b's divider would be the 15th, so b starts the next page.
    const pages = ringPages(sessions(['a', 13], ['b', 3]));
    expect(pages.map((p) => show(p).length)).toEqual([14, 4]);
    expect(show(pages[1] ?? [])[0]).toBe('[b]');
  });

  it('shows the first page when the centre runs nowhere', () => {
    expect(show(ringOf(sessions(['a', 2]), 'gone'))).toEqual(['[a]', 'a1', 'a2']);
  });
});

describe('towardCentre (T7-42)', () => {
  it('points each ring cell’s socket at the centre', () => {
    expect(RING_CELLS.map((c) => towardCentre(c).arrow).join('')).toBe('↘↓↓↓↙←←←↖↑↑↑↗→→→');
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

  it('steps to the previous or next session, round the ring at the ends (T7-42)', () => {
    expect(hudStep(order, 'a2', 'right')).toBe('b1');
    expect(hudStep(order, 'b1', 'left')).toBe('a2');
    expect(hudStep(order, 'a1', 'left')).toBe('c2');
    expect(hudStep(order, 'c2', 'right')).toBe('a1');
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

describe('scrollCue (T7-34)', () => {
  it('says whether text runs past the top or the bottom edge', () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 300, scrollHeight: 300 })).toEqual({
      above: false,
      below: false,
    });
    expect(scrollCue({ scrollTop: 0, clientHeight: 300, scrollHeight: 700 })).toEqual({
      above: false,
      below: true,
    });
    expect(scrollCue({ scrollTop: 200, clientHeight: 300, scrollHeight: 700 })).toEqual({
      above: true,
      below: true,
    });
    expect(scrollCue({ scrollTop: 400, clientHeight: 300, scrollHeight: 700 })).toEqual({
      above: true,
      below: false,
    });
  });

  it('takes a pixel of rounding for none', () => {
    expect(scrollCue({ scrollTop: 0.5, clientHeight: 300, scrollHeight: 301 })).toEqual({
      above: false,
      below: false,
    });
  });
});

describe('scrollStep (T7-34)', () => {
  it('is three lines, or 60 px with no line height', () => {
    expect(scrollStep(22)).toBe(66);
    expect(scrollStep(Number.NaN)).toBe(60);
    expect(scrollStep(0)).toBe(60);
  });
});

describe('revealBy (T7-34)', () => {
  const body = { top: 100, bottom: 500 };
  it('scrolls a dialog below the fold up until its bottom shows', () => {
    expect(revealBy(body, { top: 450, bottom: 650 })).toBe(150);
  });
  it('never scrolls its top out of view', () => {
    expect(revealBy(body, { top: 300, bottom: 900 })).toBe(200);
  });
  it('scrolls nothing when it shows already', () => {
    expect(revealBy(body, { top: 200, bottom: 480 })).toBe(0);
  });
});
