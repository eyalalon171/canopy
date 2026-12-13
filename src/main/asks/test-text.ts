/**
 * For the ask builders' tests (sprint 5.25, P3): every string an ask shows in the window, and the check that none holds
 * an absolute path and every title is one line.
 */
import { expect } from 'vitest';

import type { AskSpec } from './list';

/** An ask as the window gets it, or its spec before it's added. */
type Shown = Omit<AskSpec, 'act' | 'kind'>;

/**
 * Every string of Canopy's own an ask shows: its title, details, notes, rows and choices. A first command is the
 * session's, shown whole as it was asked (decision 12), so it isn't among them.
 */
export function shownText(spec: Shown): string[] {
  return [
    spec.title,
    ...spec.details,
    ...(spec.notes ?? []),
    ...(spec.choices ?? []).map((c) => c.label),
    ...(spec.rows ?? []).flatMap((r) => [r.title, ...r.details, ...r.choices.map((c) => c.label)]),
  ];
}

/** A `/`-rooted path at the start of a word: `/Users/…`, `(/tmp/x)`; `~/w`, `…/w` and `origin/main` aren't. */
const ROOTED = /(^|[\s(:`'"])\/[^\s]/;

/** No string of `spec` holds `home` or a `/`-rooted path, and its titles are one line each. */
export function expectTrimmed(spec: Shown, home: string): void {
  for (const title of [spec.title, ...(spec.rows ?? []).map((r) => r.title)])
    expect(title).not.toContain('\n');
  for (const line of shownText(spec)) {
    expect(line).not.toContain(home);
    expect(line).not.toMatch(ROOTED);
  }
}
