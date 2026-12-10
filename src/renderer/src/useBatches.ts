/**
 * The window's copy of each repo's batch (sprint 5.7, P5): loaded once from main, then each repo's as it changes.
 */
import { useEffect, useState } from 'react';

import { withBatch, type BatchMap } from './batch-view';

export function useBatches(): BatchMap {
  const [batches, setBatches] = useState<BatchMap>(() => new Map());

  useEffect(() => {
    let live = true;
    // Subscribe first, so a batch changed while they load isn't lost; the loaded copy never overwrites it.
    const changed = new Set<string>();
    const off = window.canopy.onBatch((batch) => {
      changed.add(batch.repoPath);
      setBatches((current) => withBatch(current, batch));
    });
    void window.canopy.batches().then((loaded) => {
      if (!live) return;
      setBatches((current) => {
        let next = current;
        for (const batch of loaded) if (!changed.has(batch.repoPath)) next = withBatch(next, batch);
        return next;
      });
    });
    return () => {
      live = false;
      off();
    };
  }, []);

  return batches;
}
