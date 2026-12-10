/**
 * The window's copy of the asks (sprint 5.11, P1): loaded once from main, then the whole list each time it changes.
 */
import { useEffect, useState } from 'react';

import type { Ask } from '../../shared/asks';

export function useAsks(): readonly Ask[] {
  const [asks, setAsks] = useState<readonly Ask[]>([]);
  useEffect(() => {
    let live = true;
    // Subscribe first, so a change while the list loads isn't lost; the loaded copy never overwrites a newer one.
    let changed = false;
    const off = window.canopy.onAsks((list) => {
      changed = true;
      setAsks(list);
    });
    void window.canopy.asks().then((list) => {
      if (live && !changed) setAsks(list);
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  return asks;
}
