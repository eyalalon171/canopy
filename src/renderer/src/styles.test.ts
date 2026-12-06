// Type-checked with the Node code (tsconfig.node.json): it reads the stylesheet's text, which a CSS import under
// Vitest would leave empty.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/** The window's own styles, without their comments. */
const css = readFileSync(new URL('styles.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The first `:root { … }` block, where every colour is declared (sprint 2.6, P2). */
const root = /^:root\s*\{([^}]*)\}/m.exec(css);
const rest = root === null ? css : css.replace(root[0], '');

const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi;

describe('styles.css', () => {
  it('declares its colours in :root', () => {
    expect(root).not.toBeNull();
  });

  it('names no colour outside :root, only its variables', () => {
    expect(rest.match(COLOUR) ?? []).toEqual([]);
  });

  // Variables set from code (a repo's tint) carry a fallback, `var(--name, …)`; every other one is declared.
  it('uses only variables it declares, or ones given a fallback', () => {
    const declared = new Set([...(root?.[1] ?? '').matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    const used = new Set([...css.matchAll(/var\((--[\w-]+)\s*\)/g)].map((m) => m[1]));
    expect([...used].filter((name) => !declared.has(name))).toEqual([]);
  });
});
