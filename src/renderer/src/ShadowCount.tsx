/**
 * Sprint 7.4 (P6, P2's look C): a repo's shadow count, how often a full-auto lead's proposals matched the user's
 * answers. The figure on *Fly*'s rail, with the criteria in its tooltip, and the whole count on the repo's settings
 * page. When all four criteria are met it says the repo is ready for real answering, and changes nothing.
 */
import { useEffect, useState } from 'react';

import {
  SHADOW_MIN_PROPOSALS,
  shadowCriteria,
  shareText,
  type ShadowView,
} from '../../shared/shadow';

const DAY_MS = 24 * 60 * 60 * 1000;

function day(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/** Each repo's count, followed from main's Fly snapshots. */
export function useShadow(): Readonly<Record<string, ShadowView>> {
  const [views, setViews] = useState<Readonly<Record<string, ShadowView>>>({});
  useEffect(() => {
    let live = true;
    const off = window.canopy.onFlyQueue((queue) => {
      setViews(queue.shadow ?? {});
    });
    void window.canopy.fly().then((now) => {
      if (live) setViews(now.shadow ?? {});
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  return views;
}

/** The tooltip: the count and the criteria in one sentence. */
export function shadowTitle(repoName: string, view: ShadowView): string {
  const since = view.first === undefined ? '' : `, since ${day(view.first)}`;
  const met = shadowCriteria(view).filter((c) => c.met).length;
  return (
    `${repoName}, shadow: ${String(view.matched)} of ${String(view.proposals)} proposals matched ` +
    `(${shareText(view)}), ${String(view.outside)} outside${since}. Ready for real answering at ` +
    `${String(SHADOW_MIN_PROPOSALS)} proposals, 14 days, 95%, none outside: ` +
    (view.ready ? 'ready.' : `not yet (${String(met)} of 4).`)
  );
}

/** The rail's figure: the matched share, and proposals against 50. */
export function ShadowRail({
  repoName,
  view,
}: {
  readonly repoName: string;
  readonly view: ShadowView;
}) {
  return (
    <div className="fly-rail-line" title={shadowTitle(repoName, view)} aria-label="Shadow count">
      Shadow:{' '}
      <span className="fly-rail-shadow">
        {shareText(view)}
        <small>
          {String(view.proposals)}/{String(SHADOW_MIN_PROPOSALS)}
        </small>
      </span>
    </div>
  );
}

/** The repo's settings page: the count, the four criteria and whether it's ready. */
export function ShadowSettings({ view }: { readonly view: ShadowView | undefined }) {
  const [now] = useState(() => Date.now()); // the page's own day count, as it opened
  if (view === undefined) {
    return (
      <div className="settings-field">
        <span className="settings-label">The lead&apos;s proposals (shadow, full-auto)</span>
        <span className="settings-help">
          None yet: in a full-auto batch the lead proposes answers on its workers&apos; dialogs, and
          Canopy counts how often you answer the same.
        </span>
      </div>
    );
  }
  const criteria = shadowCriteria(view);
  const met = criteria.filter((c) => c.met).length;
  const days = view.first === undefined ? undefined : Math.floor((now - view.first) / DAY_MS);
  return (
    <div className="settings-field" aria-label="Shadow count">
      <span className="settings-label">The lead&apos;s proposals (shadow, full-auto)</span>
      <div>
        <div className="shadow-count-grid">
          <span className="shadow-count-fig">{view.proposals}</span>
          <span className="shadow-count-fig">{view.matched}</span>
          <span className="shadow-count-fig">{view.outside}</span>
          <span className="shadow-count-fig">{days === undefined ? '–' : `${String(days)} d`}</span>
          <span className="shadow-count-label">proposals</span>
          <span className="shadow-count-label">matched ({shareText(view)})</span>
          <span className="shadow-count-label">outside the limit</span>
          <span className="shadow-count-label">
            {view.first === undefined ? (
              'no proposal yet'
            ) : (
              <>
                since <span className="shadow-count-date">{day(view.first)}</span>
              </>
            )}
          </span>
        </div>
        <ul className="shadow-criteria">
          {criteria.map((c) => (
            <li key={c.text} className={c.met ? 'met' : 'unmet'}>
              {c.text}
            </li>
          ))}
        </ul>
        <p className="shadow-ready">
          {view.ready
            ? 'Ready for real answering. Nothing changes: you still answer every dialog.'
            : `Not yet ready for real answering (${String(met)} of 4).`}
          {view.passed + view.terminal > 0 &&
            ` Also: ${String(view.passed)} passed, ${String(view.terminal)} answered in the terminal, counted apart.`}
        </p>
      </div>
    </div>
  );
}
