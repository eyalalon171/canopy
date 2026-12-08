/**
 * Each repo's tint in the sidebar (sprint 2.6, P4): a faint hue of its own, with a thin stripe of it, so repos are told
 * apart at a glance. The hue comes from the repo's path alone, so nothing is stored: a repo keeps its tint across
 * restarts, and adding or removing another repo doesn't change it. Two repos may land on close hues; their names
 * still tell them apart.
 */
import type { CSSProperties } from 'react';

/** 0–359, from an FNV-1a hash of the path. */
export function repoHue(path: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < path.length; i += 1) {
    hash ^= path.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 360;
}

/**
 * The variables `.repo` reads in styles.css: the background tint and the stripe on its left, and the band behind its
 * worktree titles (sprint 2.11, P4; spike: a band of the repo's hue, so the titles stand out from the tint).
 */
export function repoTintStyle(path: string): CSSProperties {
  const hue = repoHue(path);
  return {
    '--repo-tint': `hsl(${String(hue)} 30% 50% / 9%)`,
    '--repo-stripe': `hsl(${String(hue)} 45% 55% / 70%)`,
    '--repo-band': `hsl(${String(hue)} 35% 50% / 20%)`,
  } as CSSProperties;
}
