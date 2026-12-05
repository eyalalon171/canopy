/**
 * A session's light. Each state has its own colour *and* shape, so it reads without colour too: a pulsing dot for
 * working, a pulsing ring for background work, a dot with a halo for needs you, a solid dot for finished, a ring for
 * idle, a dashed ring for exited, a ring around a dot for closed (from an earlier run, sprint 1.5).
 */
import type { Light as LightState } from './model';

export const LIGHT_NAMES: Readonly<Record<LightState, string>> = {
  starting: 'Starting',
  working: 'Working',
  background: 'Running in the background',
  needs_you: 'Needs you',
  finished: 'Finished',
  idle: 'Idle',
  exited: 'Exited',
  closed: 'Closed',
};

export function Light({ light }: { readonly light: LightState }) {
  const name = LIGHT_NAMES[light];
  return (
    <span
      className={`light light-${light}`}
      role="img"
      aria-label={name}
      title={name}
      data-light={light}
    />
  );
}
