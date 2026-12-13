/**
 * A setup script's change from the version the user trusted (T5-63), as a read-only diff: all of it new when Canopy
 * kept no copy. The *Setup* tab's ask and the repo's settings page show it the same way (sprint 5.26, P2).
 */
import type { SetupChange } from '../../shared/api';
import { DiffView } from './DiffView';

export function SetupDiff({
  change,
  group,
}: {
  readonly change: SetupChange & { readonly current: string };
  /** The diff's own key among the window's diffs. */
  readonly group: `setup-${string}`;
}) {
  return (
    <DiffView
      group={group}
      path={change.script}
      original={change.trusted ?? ''}
      modified={change.current}
      ignoreWhitespace={false}
    />
  );
}
