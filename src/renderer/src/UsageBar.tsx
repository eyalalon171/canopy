import { usageLevel } from './model';

/**
 * A usage bar (sprint 2.1, maintainer 2026-12-05): blue under 75%, yellow up to 90%, red above. The % is always written
 * beside it, so the colour is never the only sign.
 */
export function UsageBar({ percent, label }: { percent: number; label: string }) {
  const shown = Math.min(100, Math.max(0, percent));
  return (
    <span
      className="usage-bar"
      data-level={usageLevel(percent)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown)}
    >
      <span className="usage-fill" style={{ width: `${String(shown)}%` }} />
    </span>
  );
}
