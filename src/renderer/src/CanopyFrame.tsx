/**
 * The *CANOPY* frame (sprint 5.25, P6): what Canopy itself asks, in the window's own element and font, so text a
 * session prints in its terminal can't pass for it. Docked, its top edge joins the session's Claude tab (styles.css);
 * Fly's cards will hold it too (7.1). It knows nothing about tabs or sessions.
 */
import type { ReactNode } from 'react';

interface Props {
  /** The region's name, as tests and screen readers find it: "A session asks you". */
  readonly region: string;
  /** Beside the label: "1 of 3" when more wait. */
  readonly more?: string;
  readonly children: ReactNode;
}

export function CanopyFrame({ region, more, children }: Props) {
  return (
    <section className="canopy-frame" role="region" aria-label={region}>
      <header className="canopy-frame-head">
        <span className="canopy-frame-label">Canopy</span>
        {more !== undefined && <span className="canopy-frame-more">{more}</span>}
      </header>
      <div className="canopy-frame-body">{children}</div>
    </section>
  );
}
