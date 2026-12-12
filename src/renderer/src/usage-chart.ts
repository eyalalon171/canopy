/**
 * The Usage view's charts, as numbers (sprint 2.8, P7): the bars' geometry and the labels, kept apart from the SVG so
 * they're tested without a DOM. Hand-made, no chart library (the sprint's choice).
 *
 * Bars rest on the baseline; a stack's segments sit 2 px apart, so each reads on its own; the axis has four steps of
 * a round size.
 */
import { USAGE_LIGHTS, type LightTime, type UsageLight } from '../../shared/api';

export interface ChartBox {
  readonly width: number;
  readonly height: number;
  /** Room for the axis labels on the left, and the day labels below. */
  readonly left: number;
  readonly bottom: number;
  readonly top: number;
}

export interface Segment<K extends string> {
  readonly key: K;
  readonly value: number;
  readonly y: number;
  readonly height: number;
}

export interface BarGeometry<K extends string> {
  readonly x: number;
  readonly width: number;
  /** Bottom first. Zero values have none. */
  readonly segments: readonly Segment<K>[];
}

export interface Scale {
  /** The axis's top value, a whole number of steps. */
  readonly top: number;
  readonly step: number;
  readonly ticks: readonly number[];
}

/** The gap between a stack's segments, and between bars. */
export const GAP = 2;
const BAR_GAP_SHARE = 0.25;

/** Four steps of 1, 2, 2.5 or 5 × a power of ten, covering `max`. */
export function niceScale(max: number, steps = 4): Scale {
  if (!(max > 0)) return { top: steps, step: 1, ticks: [0, 1, 2, 3, 4].slice(0, steps + 1) };
  const raw = max / steps;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const top = step * steps;
  return { top, step, ticks: Array.from({ length: steps + 1 }, (_, i) => round(i * step)) };
}

const round = (n: number) => Math.round(n * 1e9) / 1e9;

/** Lays out one bar per stack, each stack's values bottom first. */
export function layoutBars<K extends string>(
  stacks: readonly (readonly { key: K; value: number }[])[],
  box: ChartBox,
  scale: Scale,
): BarGeometry<K>[] {
  const plotWidth = box.width - box.left;
  const plotHeight = box.height - box.top - box.bottom;
  const slot = stacks.length === 0 ? 0 : plotWidth / stacks.length;
  const gap = Math.min(slot * BAR_GAP_SHARE, 8);
  const baseline = box.height - box.bottom;
  const px = (value: number) => (value / scale.top) * plotHeight;
  return stacks.map((stack, i) => {
    let y = baseline;
    const segments: Segment<K>[] = [];
    for (const { key, value } of stack) {
      if (!(value > 0)) continue;
      const full = px(value);
      const lift = segments.length === 0 ? 0 : Math.min(GAP, full / 2);
      const height = Math.max(full - lift, 1);
      y -= lift + height;
      segments.push({ key, value, y, height });
    }
    return { x: box.left + i * slot + gap / 2, width: Math.max(slot - gap, 1), segments };
  });
}

/** The y of a value on the axis. */
export function yOf(value: number, box: ChartBox, scale: Scale): number {
  const plotHeight = box.height - box.top - box.bottom;
  return box.height - box.bottom - (value / scale.top) * plotHeight;
}

/** Which day indexes get a label: about `most` of them, always the last. */
export function labelledDays(count: number, most = 8): number[] {
  if (count <= 0) return [];
  const every = Math.max(1, Math.ceil(count / most));
  const out: number[] = [];
  for (let i = count - 1; i >= 0; i -= every) out.unshift(i);
  return out;
}

/** A light's time, bottom first, in the order the legend lists them. */
export function timeStack(time: LightTime): { key: UsageLight; value: number }[] {
  return USAGE_LIGHTS.map((key) => ({ key, value: time[key] }));
}

export const totalOf = (time: LightTime): number =>
  USAGE_LIGHTS.reduce((sum, light) => sum + time[light], 0);

/** A session's active time (T2-34): every light but *idle*. */
export const activeOf = (time: LightTime): number => totalOf(time) - time.idle;

/** Its time neither *idle* nor *needs you* (T2-34): Claude at work, in the foreground or the background. */
export const workingOf = (time: LightTime): number => time.working + time.background;

/** The lights a hover card lists (T2-34): those with any time, in the legend's order. */
export function lightsWithTime(time: LightTime): { light: UsageLight; ms: number }[] {
  return USAGE_LIGHTS.filter((light) => time[light] > 0).map((light) => ({
    light,
    ms: time[light],
  }));
}

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The room a hover card keeps from its anchor and from the window's edges. */
export const CARD_MARGIN = 8;

/**
 * Where a hover card goes (T2-34), in window coordinates: centred above its anchor, below it when there's no room
 * above, and kept inside the window.
 */
export function placeCard(
  anchor: Rect,
  card: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
): { left: number; top: number } {
  const centred = anchor.left + anchor.width / 2 - card.width / 2;
  const maxLeft = view.width - card.width - CARD_MARGIN;
  const left = Math.max(CARD_MARGIN, Math.min(centred, maxLeft));
  const above = anchor.top - card.height - CARD_MARGIN;
  const top = above >= CARD_MARGIN ? above : anchor.top + anchor.height + CARD_MARGIN;
  return { left, top };
}

/** "$12.34", "$0.04", "<$0.01" for a little above nothing, "$0" for nothing. */
export function formatUsd(value: number): string {
  if (value === 0) return '$0';
  if (value < 0.005) return '<$0.01';
  return `$${value.toFixed(2)}`;
}

/** An axis label: "$1.5", "$10". */
export function formatUsdTick(value: number): string {
  return `$${String(round(value))}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** "0 m", "45 m", "3.2 h", "12 h" (whole hours from 10). */
export function formatDuration(ms: number): string {
  if (ms < HOUR) return `${String(Math.round(ms / MINUTE))} m`;
  const hours = ms / HOUR;
  return `${hours >= 10 ? String(Math.round(hours)) : hours.toFixed(1)} h`;
}

/** An axis label in hours: "0 h", "2.5 h". */
export function formatHoursTick(ms: number): string {
  return `${String(round(ms / HOUR))} h`;
}

/** A scale for durations in round hours (or minutes, under one). */
export function durationScale(maxMs: number): Scale {
  if (maxMs < HOUR) {
    const minutes = niceScale(Math.max(maxMs / MINUTE, 1));
    return {
      top: minutes.top * MINUTE,
      step: minutes.step * MINUTE,
      ticks: minutes.ticks.map((t) => t * MINUTE),
    };
  }
  const hours = niceScale(maxMs / HOUR);
  return {
    top: hours.top * HOUR,
    step: hours.step * HOUR,
    ticks: hours.ticks.map((t) => t * HOUR),
  };
}

/** An axis label for a duration scale: minutes under an hour, else hours. */
export function formatDurationTick(ms: number, scale: Scale): string {
  return scale.top <= HOUR ? `${String(Math.round(ms / MINUTE))} m` : formatHoursTick(ms);
}

/** "6 Dec", from `YYYY-MM-DD`, in the user's locale. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}
