/**
 * The selected session's changes (sprint 2.2, P5), read: when the session is selected, when its state changes (so
 * the count follows Claude's turns), every 3 s while the *Changes* tab is shown, and on *Refresh*. One read at a time:
 * a slow `git status` in a big folder is skipped over, not queued.
 */
import { useEffect, useState } from 'react';

import type { ChangeList, SessionState } from '../../shared/api';

/** How often the list is read while the *Changes* tab is shown. */
export const CHANGES_POLL_MS = 3000;

export function useChangeList(
  sessionId: string | undefined,
  state: SessionState | undefined,
  shown: boolean,
): { list: ChangeList | undefined; refresh: () => void } {
  const [read, setRead] = useState<{ id: string; list: ChangeList }>();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (sessionId === undefined) return;
    let live = true;
    // Per effect run: a read still going for another session doesn't hold this one up.
    let reading = false;
    const readNow = () => {
      if (reading) return;
      reading = true;
      void window.canopy
        .listChanges(sessionId)
        .then((list) => {
          if (live) setRead({ id: sessionId, list });
        })
        .finally(() => {
          reading = false;
        });
    };
    readNow();
    const timer = shown ? setInterval(readNow, CHANGES_POLL_MS) : undefined;
    return () => {
      live = false;
      if (timer !== undefined) clearInterval(timer);
    };
  }, [sessionId, state, shown, tick]);

  return {
    list: read !== undefined && read.id === sessionId ? read.list : undefined,
    refresh: () => {
      setTick((n) => n + 1);
    },
  };
}
