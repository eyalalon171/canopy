import { describe, expect, it } from 'vitest';

import {
  activeOf,
  CARD_MARGIN,
  durationScale,
  formatDuration,
  formatDurationTick,
  formatUsd,
  GAP,
  labelledDays,
  layoutBars,
  lightsWithTime,
  niceScale,
  placeCard,
  workingOf,
  yOf,
  type ChartBox,
} from './usage-chart';

const BOX: ChartBox = { width: 140, height: 120, left: 40, bottom: 20, top: 0 };
const HOUR = 3_600_000;

describe('niceScale', () => {
  it('covers the largest value in four round steps', () => {
    expect(niceScale(4.7).ticks).toEqual([0, 2, 4, 6, 8]);
    expect(niceScale(9).ticks).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(niceScale(0.03).ticks).toEqual([0, 0.01, 0.02, 0.03, 0.04]);
    expect(niceScale(100).ticks).toEqual([0, 25, 50, 75, 100]);
  });

  it('gives a plain axis when everything is 0', () => {
    expect(niceScale(0).top).toBeGreaterThan(0);
  });
});

describe('layoutBars', () => {
  it('rests bars on the baseline, scaled to the axis, one slot per day', () => {
    const scale = { top: 10, step: 2.5, ticks: [0, 2.5, 5, 7.5, 10] };
    const bars = layoutBars([[{ key: 'a', value: 10 }], [{ key: 'a', value: 5 }]], BOX, scale);
    expect(bars).toHaveLength(2);
    expect(bars[0]?.segments[0]).toEqual({ key: 'a', value: 10, y: 0, height: 100 });
    expect(bars[1]?.segments[0]).toEqual({ key: 'a', value: 5, y: 50, height: 50 });
    expect(bars[1]?.x).toBeGreaterThan((bars[0]?.x ?? 0) + (bars[0]?.width ?? 0));
  });

  it('stacks segments bottom first, 2 px apart, and skips zeros', () => {
    const scale = { top: 10, step: 2.5, ticks: [] };
    const [bar] = layoutBars(
      [
        [
          { key: 'working', value: 4 },
          { key: 'needs_you', value: 0 },
          { key: 'idle', value: 6 },
        ],
      ],
      BOX,
      scale,
    );
    expect(bar?.segments.map((s) => s.key)).toEqual(['working', 'idle']);
    const [low, high] = bar?.segments ?? [];
    expect(low?.y).toBe(60);
    expect((high?.y ?? 0) + (high?.height ?? 0)).toBe((low?.y ?? 0) - GAP);
    expect(high?.y).toBe(0);
  });

  it('places the axis', () => {
    const scale = { top: 10, step: 2.5, ticks: [] };
    expect(yOf(0, BOX, scale)).toBe(100);
    expect(yOf(10, BOX, scale)).toBe(0);
  });
});

describe('labels', () => {
  it('labels about eight days, always the last', () => {
    expect(labelledDays(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const thirty = labelledDays(30);
    expect(thirty.at(-1)).toBe(29);
    expect(thirty.length).toBeLessThanOrEqual(8);
    expect(labelledDays(0)).toEqual([]);
  });

  it('formats money and time', () => {
    expect(formatUsd(0)).toBe('$0');
    expect(formatUsd(0.001)).toBe('<$0.01');
    expect(formatUsd(12.345)).toBe('$12.35');
    expect(formatDuration(0)).toBe('0 m');
    expect(formatDuration(45 * 60_000)).toBe('45 m');
    expect(formatDuration(3.24 * HOUR)).toBe('3.2 h');
    expect(formatDuration(12.6 * HOUR)).toBe('13 h');
  });

  it('a short range counts in minutes, a long one in hours', () => {
    const minutes = durationScale(20 * 60_000);
    expect(minutes.ticks.map((t) => formatDurationTick(t, minutes))).toEqual([
      '0 m',
      '5 m',
      '10 m',
      '15 m',
      '20 m',
    ]);
    const hours = durationScale(7 * HOUR);
    expect(hours.ticks.map((t) => formatDurationTick(t, hours))).toEqual([
      '0 h',
      '2 h',
      '4 h',
      '6 h',
      '8 h',
    ]);
  });
});

describe('a session’s time beyond its lights (T2-34)', () => {
  const time = { working: 2 * HOUR, background: HOUR / 2, needs_you: HOUR / 4, idle: 5 * HOUR };

  it('counts active time as every light but idle, and working time as working and background', () => {
    expect(activeOf(time)).toBe(2.75 * HOUR);
    expect(workingOf(time)).toBe(2.5 * HOUR);
  });

  it('lists only the lights with time, in the legend’s order', () => {
    expect(lightsWithTime({ ...time, background: 0 })).toEqual([
      { light: 'working', ms: 2 * HOUR },
      { light: 'needs_you', ms: HOUR / 4 },
      { light: 'idle', ms: 5 * HOUR },
    ]);
    expect(lightsWithTime({ working: 0, background: 0, needs_you: 0, idle: 0 })).toEqual([]);
  });
});

describe('placeCard', () => {
  const view = { width: 1000, height: 800 };
  const card = { width: 200, height: 100 };

  it('centres the card above its anchor', () => {
    const anchor = { left: 400, top: 300, width: 20, height: 50 };
    expect(placeCard(anchor, card, view)).toEqual({ left: 310, top: 300 - 100 - CARD_MARGIN });
  });

  it('puts it below when there is no room above', () => {
    const anchor = { left: 400, top: 60, width: 20, height: 50 };
    expect(placeCard(anchor, card, view).top).toBe(60 + 50 + CARD_MARGIN);
  });

  it('keeps it inside the window at either edge', () => {
    expect(placeCard({ left: 0, top: 300, width: 10, height: 10 }, card, view).left).toBe(
      CARD_MARGIN,
    );
    expect(placeCard({ left: 990, top: 300, width: 10, height: 10 }, card, view).left).toBe(
      1000 - 200 - CARD_MARGIN,
    );
  });
});
