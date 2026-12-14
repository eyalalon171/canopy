/**
 * Whether a session's folder holds anything (T7-2), for Canopy's own session, whose *Files* tab shows only then:
 * Canopy writes nothing in its folder, but its Claude may. Read once when it's asked for, and again when the
 * session's state changes (a turn that wrote a file ends), with no poll: only the folder's own listing, as *Files*
 * reads it. Undefined until it's read.
 */
import { useEffect, useState } from 'react';

import type { SessionState } from '../../shared/api';

export function useFolderHasFiles(
  sessionId: string | undefined,
  state: SessionState | undefined,
  asked: boolean,
): boolean | undefined {
  const [read, setRead] = useState<{ readonly id: string; readonly has: boolean }>();

  useEffect(() => {
    if (sessionId === undefined || !asked) return;
    let live = true;
    void window.canopy.listFolder(sessionId, '').then((listing) => {
      if (!live) return;
      const has = listing.kind === 'listed' && (listing.entries.length > 0 || listing.more > 0);
      setRead({ id: sessionId, has });
    });
    return () => {
      live = false;
    };
  }, [sessionId, state, asked]);

  // Undefined until this session's folder is read; a later read keeps the last answer until it's in.
  return asked && read !== undefined && read.id === sessionId ? read.has : undefined;
}
