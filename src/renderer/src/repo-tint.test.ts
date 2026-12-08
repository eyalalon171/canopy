import { describe, expect, it } from 'vitest';

import { repoHue, repoTintStyle } from './repo-tint';

describe('repoHue', () => {
  it('depends only on the path', () => {
    const paths = ['/work/app', '/work/site', '/work/notes'];
    const before = paths.map(repoHue);
    // Another repo added, one removed, the list reordered: each repo's hue stays.
    const after = ['/work/new', ...paths.slice(0, 2).reverse()].map(repoHue);
    expect(after.slice(1)).toEqual([before[1], before[0]]);
    expect(paths.map(repoHue)).toEqual(before);
  });

  it('stays within 0–359 and spreads different paths apart', () => {
    const hues = [
      '/a',
      '/b',
      '/work/app',
      '/work/app-2',
      '/work/a/very/long/path/to/a/repository',
    ].map(repoHue);
    for (const hue of hues) {
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(360);
      expect(Number.isInteger(hue)).toBe(true);
    }
    expect(new Set(hues).size).toBe(hues.length);
  });
});

describe('repoTintStyle', () => {
  it("sets the tint, the stripe and the titles' band from the same hue", () => {
    const hue = String(repoHue('/work/app'));
    expect(repoTintStyle('/work/app')).toEqual({
      '--repo-tint': `hsl(${hue} 30% 50% / 9%)`,
      '--repo-stripe': `hsl(${hue} 45% 55% / 70%)`,
      '--repo-band': `hsl(${hue} 35% 50% / 20%)`,
    });
  });
});
