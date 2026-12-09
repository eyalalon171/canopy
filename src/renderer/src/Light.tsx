/**
 * A session's light. Each state has its own colour *and* shape, so it reads without colour too: a pulsing dot for
 * working, a pulsing ring for background work, a dot with a halo for needs you, a solid dot for finished, a green ring
 * for seen (sprint 2.14), a grey ring for idle, a dashed ring for exited, a ring around a dot for closed (from an earlier run, sprint 1.5). Each tooltip says
 * what its light means, and the legend lists them all (sprint 2.6, P5).
 *
 * Sprint 2.8 makes it louder: a bar down the session row's left edge with the same colour and shape cues (P2, the
 * spike's thick edge bar), and the light's name on a pill in the session's header (P3).
 */
import type { Light as LightState } from './model';

export const LIGHT_NAMES: Readonly<Record<LightState, string>> = {
  starting: 'Starting',
  working: 'Working',
  background: 'Running in the background',
  needs_you: 'Needs you',
  finished: 'Finished',
  seen: 'Seen',
  idle: 'Idle',
  exited: 'Exited',
  closed: 'Closed',
};

/** What each light means, for its tooltip and the legend (sprint 2.6, P5, T2-5). */
export const LIGHT_MEANINGS: Readonly<Record<LightState, string>> = {
  starting: 'Claude is starting up.',
  working: 'Claude is working on your prompt.',
  background:
    "The turn ended, but something Claude started is still running. An artifact's watch doesn't count.",
  needs_you: 'Waiting for your answer: a permission or a question.',
  finished: "The turn ended and you haven't looked at it yet.",
  seen: "The turn ended and you've seen it.",
  idle: 'Nothing has run in this conversation yet.',
  exited: 'Claude has exited.',
  closed: 'From an earlier run. Reopen it to go on.',
};

/** A light's name and meaning, as its tooltip says them: "Finished: the turn ended and …". */
export function lightTitle(light: LightState): string {
  const meaning = LIGHT_MEANINGS[light];
  return `${LIGHT_NAMES[light]}: ${meaning.charAt(0).toLowerCase()}${meaning.slice(1)}`;
}

/** The order the legend lists them in: from starting to the end of a session. */
const LEGEND_ORDER: readonly LightState[] = [
  'starting',
  'working',
  'background',
  'needs_you',
  'finished',
  'seen',
  'idle',
  'exited',
  'closed',
];

export function Light({ light }: { readonly light: LightState }) {
  return (
    <span
      className={`light light-${light}`}
      role="img"
      aria-label={LIGHT_NAMES[light]}
      title={lightTitle(light)}
      data-light={light}
    />
  );
}

/** The bar down a session row's left edge (sprint 2.8, P2). Decoration: the row's dot carries the name. */
export function LightEdge({ light }: { readonly light: LightState }) {
  return <span className={`light-edge light-edge-${light}`} aria-hidden="true" />;
}

/** The light's name on a pill of its colour, in the session's header (sprint 2.8, P3). */
export function LightPill({ light }: { readonly light: LightState }) {
  return (
    <span className={`light-pill light-pill-${light}`} title={lightTitle(light)} data-light={light}>
      {LIGHT_NAMES[light]}
    </span>
  );
}

/**
 * The ? beside the sidebar's title and the legend it opens (sprint 2.6, P5): all nine lights with their meanings, each with its edge bar (sprint 2.8). A
 * native popover, so Esc and a click elsewhere close it, and it sits above the sidebar's scrolling list.
 */
export function LightLegend() {
  return (
    <>
      <button
        type="button"
        className="legend-button"
        popoverTarget="light-legend"
        aria-label="What the lights mean"
        title="What the lights mean"
      >
        ?
      </button>
      <div
        id="light-legend"
        className="light-legend"
        popover="auto"
        role="region"
        aria-label="What the lights mean"
      >
        <ul>
          {LEGEND_ORDER.map((light) => (
            <li key={light}>
              <LightEdge light={light} />
              <Light light={light} />
              <span>
                <b>{LIGHT_NAMES[light]}</b> — {LIGHT_MEANINGS[light]}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
