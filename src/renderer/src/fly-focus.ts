/**
 * Fly's focus as data (sprint 7.8, the Fly focus brief), apart from React: an arrow's move through the overview's
 * tiles by where they are, the side the focused tile's pop-out opens to, and the HUD's ring of sessions around its
 * centre.
 */

/** A tile's box, as the window lays it out, in one coordinate space. */
export interface Box {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type Direction = 'left' | 'right' | 'up' | 'down';

/** The arrow key's direction, or undefined for any other key. */
export function arrowOf(key: string): Direction | undefined {
  switch (key) {
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    default:
      return undefined;
  }
}

const centreX = (b: Box) => b.x + b.w / 2;
const centreY = (b: Box) => b.y + b.h / 2;
/** Less than a pixel's difference counts as none: boxes come from layout, in fractions. */
const EPSILON = 1;

/**
 * The tile an arrow focuses (decision 2): the nearest in its direction by position, across repo groups. ←/→ move along
 * the focused tile's row; ↑/↓ to the nearest row above or below, on the tile whose centre is nearest across. Past the
 * last tile in that direction the focus stays. The first tile when `from` isn't one of them; undefined with none.
 */
export function moveFocus(
  boxes: readonly Box[],
  from: string | undefined,
  direction: Direction,
): string | undefined {
  const current = boxes.find((b) => b.key === from);
  if (current === undefined) return boxes[0]?.key;
  if (direction === 'left' || direction === 'right') {
    const sign = direction === 'right' ? 1 : -1;
    const row = boxes.filter(
      (b) =>
        b !== current &&
        centreY(b) > current.y &&
        centreY(b) < current.y + current.h &&
        sign * (centreX(b) - centreX(current)) > EPSILON,
    );
    return nearest(row, (b) => Math.abs(centreX(b) - centreX(current)))?.key ?? current.key;
  }
  const beyond = boxes.filter((b) =>
    direction === 'down'
      ? b.y >= current.y + current.h - EPSILON
      : b.y + b.h <= current.y + EPSILON,
  );
  // The nearest row in that direction: the tiles whose centre lines up with the nearest one's.
  const edge = (b: Box) =>
    direction === 'down' ? b.y - current.y : current.y + current.h - b.y - b.h;
  const first = nearest(beyond, edge);
  if (first === undefined) return current.key;
  const row = beyond.filter((b) => Math.abs(centreY(b) - centreY(first)) < first.h / 2);
  return nearest(row, (b) => Math.abs(centreX(b) - centreX(current)))?.key ?? current.key;
}

/** The box `by` measures least, the first of a tie (the leftmost or topmost, in layout order). */
function nearest(boxes: readonly Box[], by: (b: Box) => number): Box | undefined {
  let best: Box | undefined;
  let least = Infinity;
  for (const b of boxes) {
    const d = by(b);
    if (d < least - 0.5) {
      best = b;
      least = d;
    }
  }
  return best;
}

/** The fewest arrow presses from each tile to each other, as `moveFocus` moves (C1): the largest of them. */
export function reach(boxes: readonly Box[]): number {
  const directions: readonly Direction[] = ['left', 'right', 'up', 'down'];
  let most = 0;
  for (const start of boxes) {
    const seen = new Map([[start.key, 0]]);
    let wave = [start.key];
    while (wave.length > 0) {
      const next: string[] = [];
      for (const key of wave) {
        for (const d of directions) {
          const to = moveFocus(boxes, key, d);
          if (to === undefined || seen.has(to)) continue;
          seen.set(to, (seen.get(key) ?? 0) + 1);
          next.push(to);
        }
      }
      wave = next;
    }
    if (seen.size < boxes.length) return Infinity;
    most = Math.max(most, ...seen.values());
  }
  return most;
}

/** Where the pop-out goes: its top-left in the area's coordinates, and the sides it opened to. */
export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly left: boolean;
  readonly up: boolean;
}

/**
 * The focused tile's pop-out (decision 3): from the tile's top-left, over the tiles to its right and below; left or up
 * instead when that side would leave the visible area, its far edge on the tile's, and never past the area's top or
 * left. `area` is the visible part, in the tile's coordinates.
 */
export function popoutPlacement(
  tile: Box,
  size: { readonly w: number; readonly h: number },
  area: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
): Placement {
  const left = tile.x + size.w > area.x + area.w && tile.x + tile.w - size.w >= area.x;
  const up = tile.y + size.h > area.y + area.h && tile.y + tile.h - size.h >= area.y;
  const x = left ? tile.x + tile.w - size.w : tile.x;
  const y = up ? tile.y + tile.h - size.h : tile.y;
  return { x: Math.max(area.x, x), y: Math.max(area.y, y), left, up };
}

/** The HUD's grid: 5 × 5, the centre 3 × 3 (decision 5). */
export const HUD_SIZE = 5;

/** The ring's 16 cells, `[row, column]` from 1, clockwise from the top-left corner. */
export const RING_CELLS: readonly (readonly [number, number])[] = [
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [2, 5],
  [3, 5],
  [4, 5],
  [5, 5],
  [5, 4],
  [5, 3],
  [5, 2],
  [5, 1],
  [4, 1],
  [3, 1],
  [2, 1],
];

/**
 * The sessions in the HUD's ring (decision 5): every other session in the overview's order, the 16 nearest to the
 * centre in that order when there are more, which then keep that order. Clockwise from the top-left, in `RING_CELLS`.
 */
export function ringOf(order: readonly string[], centre: string): string[] {
  const at = order.indexOf(centre);
  const others = order.map((key, n) => ({ key, n })).filter(({ key }) => key !== centre);
  if (others.length <= RING_CELLS.length) return others.map((o) => o.key);
  const kept = [...others]
    .sort((a, b) => Math.abs(a.n - at) - Math.abs(b.n - at) || a.n - b.n)
    .slice(0, RING_CELLS.length);
  return kept.sort((a, b) => a.n - b.n).map((o) => o.key);
}

/** A session in the HUD's order: its key, and its repo's. */
export interface HudSession {
  readonly key: string;
  readonly repo: string;
}

/**
 * The session an arrow puts in the HUD's centre (decision 5): ←/→ the previous or next in the overview's order, ↑/↓
 * the previous or next repo's first. Held at the ends.
 */
export function hudStep(
  order: readonly HudSession[],
  centre: string,
  direction: Direction,
): string {
  const at = order.findIndex((s) => s.key === centre);
  if (at < 0) return order[0]?.key ?? centre;
  if (direction === 'left') return order[Math.max(0, at - 1)]?.key ?? centre;
  if (direction === 'right') return order[Math.min(order.length - 1, at + 1)]?.key ?? centre;
  const repos = [...new Set(order.map((s) => s.repo))];
  const r = repos.indexOf(order[at]?.repo ?? '');
  const to = repos[direction === 'up' ? r - 1 : r + 1];
  if (to === undefined) return centre;
  return order.find((s) => s.repo === to)?.key ?? centre;
}

/** What the pop-out and the HUD's centre need of a card: its session, kind and time. */
interface SessionCard {
  readonly sessionId: string;
  readonly kind: 'needs-you' | 'turn-ended' | 'setup-failed';
  readonly at: number;
}

/**
 * A session's card for the pop-out and the HUD's centre (decisions 3 and 5): its newest that waits on the user (a
 * dialog, a failed setup) before a turn that ended.
 */
export function cardOf<C extends SessionCard>(
  cards: readonly C[],
  sessionId: string,
): C | undefined {
  const own = cards.filter((c) => c.sessionId === sessionId).sort((a, b) => b.at - a.at);
  return own.find((c) => c.kind !== 'turn-ended') ?? own[0];
}

/** A turn's tools in one line (decision 5): `Read ×3 · Edit · Bash ×2`, the session API's calls after them. */
export function toolsLine(
  tools: readonly { readonly name: string; readonly count: number }[],
  calls: readonly { readonly name: string; readonly count: number }[] = [],
): string {
  return [...tools, ...calls]
    .map((t) => (t.count > 1 ? `${t.name} ×${String(t.count)}` : t.name))
    .join(' · ');
}

/** The HUD's turns (P6): a session's latest `max`, newest first, a row reported again replacing its older self. */
export function withTurn<R extends { readonly id: string; readonly startedAt: number }>(
  rows: readonly R[],
  row: R,
  max = 3,
): R[] {
  return [row, ...rows.filter((r) => r.id !== row.id)]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, max);
}
