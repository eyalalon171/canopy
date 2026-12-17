/**
 * Fly's focus as data (sprint 7.8, the Fly focus brief), apart from React: an arrow's move through the overview's
 * tiles by where they are, the cell the focused tile grows over (T7-25), what its turn asked (T7-23), and the HUD's
 * ring of sessions around its centre.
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

/** A key press as `arrowOf` and `scrollOf` read it: a `KeyboardEvent`'s key and Shift. */
export interface KeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
}

/**
 * The arrow key's direction, or undefined for any other key. A Shift+arrow is no arrow here (T7-36): Shift+↑ and
 * Shift+↓ scroll (`scrollOf`), and none of them moves the focus.
 */
export function arrowOf({ key, shiftKey }: KeyPress): Direction | undefined {
  if (shiftKey) return undefined;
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

/** A plain box's pitch and the gap inside it (`plainBoxes`): whole pixels, well past `EPSILON`. */
const CELL = 100;
const CELL_GAP = 10;

/**
 * The overview's tiles at their places with no tile grown (T7-25): each repo's sessions in rows of `columns`, the repos
 * one under another, a cell a box. The arrows move over these (decision 2), so the room a grown tile makes, which
 * moves the tiles after it, never changes where an arrow goes: → is always the next tile in its row, ↓ the one under it.
 */
export function plainBoxes(groups: readonly (readonly string[])[], columns: number): Box[] {
  const across = Math.max(1, Math.floor(columns));
  const boxes: Box[] = [];
  let row = 0;
  for (const keys of groups) {
    keys.forEach((key, n) => {
      boxes.push({
        key,
        x: (n % across) * CELL,
        y: (row + Math.floor(n / across)) * CELL,
        w: CELL - CELL_GAP,
        h: CELL - CELL_GAP,
      });
    });
    row += Math.ceil(keys.length / across);
  }
  return boxes;
}

/** Where the focused tile grows (T7-25): its first row and column, CSS grid lines from 1, and its spans. */
export interface GrownCell {
  readonly row: number;
  readonly column: number;
  readonly rowSpan: number;
  readonly columnSpan: number;
}

/**
 * The focused tile's cell, grown in place (T7-25, spike B; the Fly focus brief's decision 3 as amended): from its own
 * place over two columns and two rows, and the grid makes room. In the last column it grows left instead, so nothing
 * goes past the grid's right edge; in a one-column grid it grows down only.
 */
export function grownCell(index: number, columns: number): GrownCell {
  const across = Math.max(1, Math.floor(columns));
  const columnSpan = Math.min(2, across);
  const column = index % across;
  return {
    row: Math.floor(index / across) + 1,
    column: Math.min(column, across - columnSpan) + 1,
    rowSpan: 2,
    columnSpan,
  };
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

/** Who started a turn (`TurnFrom`), as the pop-out's turn names it. */
type From = 'user' | 'message' | 'task' | 'subagent';

/** What the pop-out shows of a session's latest turn (T7-23, spike 2's D): who asked what, and its tools. */
export interface AskedTurn {
  readonly from: From | undefined;
  readonly sender?: string;
  readonly prompt: string;
  /** Its tools in a line (`toolsLine`); empty while the turn is open, as a turn's tools are known at its end. */
  readonly tools: string;
  readonly open: boolean;
}

/**
 * The latest turn for the pop-out (T7-23): the open one while the session works or waits in it and *Activity* has no
 * row for it yet, with its prompt as main kept it; else the newest row, with its prompt whole when main still has it,
 * and its tools. Undefined with neither: nothing is guessed.
 */
export function askedOf(
  starts:
    | readonly {
        readonly turnId: string;
        readonly from: From;
        readonly sender?: string;
        readonly prompt?: string;
      }[]
    | undefined,
  turns: readonly {
    readonly id: string;
    readonly prompt: string;
    readonly from?: From;
    readonly sender?: string;
    readonly tools: readonly { readonly name: string; readonly count: number }[];
    readonly calls: readonly { readonly name: string; readonly count: number }[];
  }[],
  inTurn: boolean,
): AskedTurn | undefined {
  const open = starts?.at(-1);
  if (inTurn && open !== undefined && !turns.some((t) => t.id === open.turnId))
    return {
      from: open.from,
      ...(open.sender === undefined ? {} : { sender: open.sender }),
      prompt: open.prompt ?? '',
      tools: '',
      open: true,
    };
  const newest = turns[0];
  if (newest === undefined) return undefined;
  return {
    from: newest.from,
    ...(newest.sender === undefined ? {} : { sender: newest.sender }),
    prompt: starts?.find((s) => s.turnId === newest.id)?.prompt ?? newest.prompt,
    tools: toolsLine(newest.tools, newest.calls),
    open: false,
  };
}

/** Who asked, in a few words before the prompt (T7-23): *You asked*, a message's sender, or what else started it. */
export function askedLabel(from: From | undefined, sender: string | undefined): string {
  switch (from) {
    case 'message':
      return sender === undefined ? 'A message' : `From ${sender}`;
    case 'task':
      return 'A background task';
    case 'subagent':
      return 'A subagent';
    default:
      return 'You asked';
  }
}

/** A scroller's place, as the HUD's centre and the grown tile read it (T7-34, T7-36). */
export interface ScrollBox {
  readonly scrollTop: number;
  readonly clientHeight: number;
  readonly scrollHeight: number;
}

/**
 * Whether the HUD's centre, or the overview's grown tile (T7-36), has text past its top or its bottom edge (T7-34,
 * maintainer): the cues that say so, which a waiting dialog below the fold hid in T4-50's walk. A pixel or two of
 * rounding is no text.
 */
export function scrollCue(box: ScrollBox): { readonly above: boolean; readonly below: boolean } {
  return {
    above: box.scrollTop > 1,
    below: box.scrollHeight - box.scrollTop - box.clientHeight > 1,
  };
}

/**
 * The way Shift+↑ or Shift+↓ scrolls the HUD's centre and the overview's grown tile (T7-36, in place of T7-34's `j`
 * and `k`, which move the inbox's selection), or undefined for any other key.
 */
export function scrollOf({ key, shiftKey }: KeyPress): 'up' | 'down' | undefined {
  if (!shiftKey) return undefined;
  if (key === 'ArrowUp') return 'up';
  if (key === 'ArrowDown') return 'down';
  return undefined;
}

/**
 * How far Shift+↑ and Shift+↓ scroll the HUD's centre and the grown tile (T7-34, T7-36): three of its lines, or 60 px
 * where its line height says none.
 */
export function scrollStep(lineHeight: number): number {
  return Number.isFinite(lineHeight) && lineHeight > 0 ? Math.round(lineHeight * 3) : 60;
}

/**
 * How far to scroll the HUD's centre, or the grown tile (T7-36), so a waiting dialog that opened shows (T7-34): its
 * bottom in view, but never its top out of it, and nothing when it shows already. Both boxes in the window's
 * coordinates.
 */
export function revealBy(
  body: { readonly top: number; readonly bottom: number },
  dialog: { readonly top: number; readonly bottom: number },
): number {
  if (dialog.bottom <= body.bottom) return 0;
  return Math.max(0, Math.min(dialog.bottom - body.bottom, dialog.top - body.top));
}
