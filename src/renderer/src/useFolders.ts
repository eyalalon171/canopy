/**
 * The open folders of the selected session's tree (sprint 2.3, P2), read when the *Files* tab is shown, when the
 * session's state changes, every 3 s while shown, and on *Refresh*. A folder is read when it's opened. One round of
 * reads at a time, as `useChangeList` does.
 */
import { useEffect, useState } from 'react';

import type { FolderListing, SessionState } from '../../shared/api';
import { CHANGES_POLL_MS } from './useChangeList';

export function useFolders(
  sessionId: string | undefined,
  open: readonly string[],
  state: SessionState | undefined,
  shown: boolean,
): { listings: ReadonlyMap<string, FolderListing>; refresh: () => void } {
  const [read, setRead] = useState<{ id: string; listings: ReadonlyMap<string, FolderListing> }>();
  const [tick, setTick] = useState(0);
  // As a key, so a new array with the same folders doesn't start a read.
  const folders = open.join('\0');

  useEffect(() => {
    if (sessionId === undefined || !shown) return;
    let live = true;
    let reading = false;
    const paths = ['', ...folders.split('\0').filter((p) => p !== '')];
    const readNow = () => {
      if (reading) return;
      reading = true;
      void Promise.all(paths.map((p) => window.canopy.listFolder(sessionId, p)))
        .then((results) => {
          if (live)
            setRead({
              id: sessionId,
              listings: new Map(
                paths.map((p, i) => [p, results[i] ?? { kind: 'none', reason: 'gone' }]),
              ),
            });
        })
        .finally(() => {
          reading = false;
        });
    };
    readNow();
    const timer = setInterval(readNow, CHANGES_POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [sessionId, folders, state, shown, tick]);

  return {
    listings: read !== undefined && read.id === sessionId ? read.listings : new Map(),
    refresh: () => {
      setTick((n) => n + 1);
    },
  };
}
