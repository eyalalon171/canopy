/**
 * T7-4: a repo past its spend figure today, marked where the user looks: one amber `$` after its name in the sidebar
 * and in *Fly*'s sessions (the maintainer's pick, B, 2026-12-14), its sentence the one *Activity*'s row says. Main
 * works the list out from its own check and sends it whole; the window only shows it.
 */
import { useEffect, useState } from 'react';

import { spendPastText, type SpendMark as Mark } from '../../shared/project-settings';

/** The repos past their figure, by folder, as main sent them last. */
export function useSpendMarks(): ReadonlyMap<string, Mark> {
  const [marks, setMarks] = useState<ReadonlyMap<string, Mark>>(new Map());
  useEffect(() => {
    let live = true;
    const take = (list: readonly Mark[]) => {
      setMarks(new Map(list.map((m) => [m.repoPath, m])));
    };
    const off = window.canopy.onSpendMarks((list) => {
      live = false; // a change sent after the read began is newer than its answer
      take(list);
    });
    void window.canopy.spendMarks().then((list) => {
      if (live) take(list);
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  return marks;
}

export function SpendMark({ repoName, mark }: { repoName: string; mark: Mark | undefined }) {
  if (mark === undefined) return null;
  const text = spendPastText(repoName, mark.spentUsd, mark.figureUsd);
  return (
    <span className="spend-mark" role="img" aria-label={text} title={text}>
      $
    </span>
  );
}
