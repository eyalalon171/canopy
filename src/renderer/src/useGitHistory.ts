/**
 * The selected session's push status and history (sprint 2.5). While the *Changes* tab is shown, its history is read
 * as its list is: every 3 s, on a state change and on *Refresh*, one read at a time. Otherwise only the push status is
 * read, when the session is selected and when its state changes, for the tab's mark.
 */
import { useEffect, useState } from 'react';

import type { History, PushStatus, SessionState } from '../../shared/api';
import { CHANGES_POLL_MS } from './useChangeList';

export function useGitHistory(
  sessionId: string | undefined,
  state: SessionState | undefined,
  shown: boolean,
  limit: number,
): { history: History | undefined; status: PushStatus | undefined; refresh: () => void } {
  const [tick, setTick] = useState(0);
  const [read, setRead] = useState<{ id: string; history: History }>();
  const [status, setStatus] = useState<{ id: string; status: PushStatus }>();

  useEffect(() => {
    if (sessionId === undefined) return;
    let live = true;
    let reading = false;
    const readNow = () => {
      if (reading) return;
      reading = true;
      const done = () => {
        reading = false;
      };
      if (shown) {
        void window.canopy
          .readHistory(sessionId, limit)
          .then((history) => {
            if (!live) return;
            setRead({ id: sessionId, history });
            setStatus({
              id: sessionId,
              status: history.kind === 'listed' ? history.status : history,
            });
          })
          .finally(done);
      } else {
        void window.canopy
          .pushStatus(sessionId)
          .then((next) => {
            if (live) setStatus({ id: sessionId, status: next });
          })
          .finally(done);
      }
    };
    readNow();
    const timer = shown ? setInterval(readNow, CHANGES_POLL_MS) : undefined;
    return () => {
      live = false;
      if (timer !== undefined) clearInterval(timer);
    };
  }, [sessionId, state, shown, limit, tick]);

  return {
    history: read !== undefined && read.id === sessionId ? read.history : undefined,
    status: status !== undefined && status.id === sessionId ? status.status : undefined,
    refresh: () => {
      setTick((n) => n + 1);
    },
  };
}
