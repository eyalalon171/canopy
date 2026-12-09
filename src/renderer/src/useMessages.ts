/**
 * The window's copy of the message log (sprint 5.6, P7, P8): loaded once from main, then each entry as it changes.
 * Also what the user has seen, for each card's *✉ N new*: what was delivered before the log loaded, and what reached
 * the selected session.
 */
import { useEffect, useState } from 'react';

import { unseenIds, withEntry, withSeen, type MessageMap, type Seen } from './messages-view';

export interface Messages {
  readonly log: MessageMap;
  readonly warning: string | undefined;
  /** How many deliveries to a session the user hasn't seen. */
  readonly unseen: (sessionId: string) => number;
}

/** `selectedId`: the selected session's id, whose deliveries are seen as they come. */
export function useMessages(selectedId: string | undefined): Messages {
  const [log, setLog] = useState<MessageMap>(() => new Map());
  const [warning, setWarning] = useState<string>();
  const [seen, setSeen] = useState<Seen>(() => new Set());

  useEffect(() => {
    let live = true;
    // Subscribe first, so an entry changed while the log loads isn't lost; the loaded copy never overwrites it.
    const changed = new Set<string>();
    const off = window.canopy.onMessage((entry) => {
      changed.add(entry.id);
      setLog((current) => withEntry(current, entry));
    });
    void window.canopy.messageLog().then((loaded) => {
      if (!live) return;
      setWarning(loaded.warning);
      setSeen((current) =>
        withSeen(
          current,
          loaded.entries.filter((e) => e.status === 'delivered').map((e) => e.id),
        ),
      );
      setLog((current) => {
        let next: MessageMap = current;
        for (const entry of loaded.entries)
          if (!changed.has(entry.id)) next = withEntry(next, entry);
        return next;
      });
    });
    return () => {
      live = false;
      off();
    };
  }, []);

  // What reaches the selected session is seen as it comes (state adjusted while rendering, as React's docs show).
  if (selectedId !== undefined) {
    const fresh = unseenIds(log, seen, selectedId);
    if (fresh.length > 0) setSeen(withSeen(seen, fresh));
  }

  return {
    log,
    warning,
    unseen: (sessionId) => (sessionId === selectedId ? 0 : unseenIds(log, seen, sessionId).length),
  };
}
