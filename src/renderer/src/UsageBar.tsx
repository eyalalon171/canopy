import { usageLevel } from './model';

/**
 * A usage bar (sprint 2.1, maintainer 2026-12-05): blue under 75%, yellow up to 90%, red above. The % is always written
 * beside it, so the colour is never the only sign. A context bar with a compaction point (sprint 2.11, P10) has a tick
 * there, a thin line across the bar (spike choice), and its levels are read against it.
 */
export function UsageBar({
  percent,
  label,
  point,
}: {
  percent: number;
  label: string;
  point?: number | undefined;
}) {
  const shown = Math.min(100, Math.max(0, percent));
  const tick = point === undefined ? undefined : Math.min(100, Math.max(0, point));
  return (
    <span
      className="usage-bar"
      data-level={usageLevel(percent, point)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown)}
    >
      <span className="usage-fill" style={{ width: `${String(shown)}%` }} />
      {tick !== undefined && (
        <span className="usage-tick" style={{ left: `${String(tick)}%` }} aria-hidden="true" />
      )}
    </span>
  );
}
