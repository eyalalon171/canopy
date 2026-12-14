// Type-checked with the Node code (tsconfig.node.json), as styles.test.ts: it reads the components' source text.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/**
 * Sprint 5.25, P2: the answering component mounts anywhere, Fly's cards included (7.1), so it and what it's made of
 * import nothing local but each other, the waiting list and the shared types: never `App.tsx`, the model or tabs.
 */
const PARTS = ['CanopyFrame.tsx', 'AskPanel.tsx', 'WaitingPanel.tsx', 'waiting.ts'];
const ALLOWED = new Set([
  './CanopyFrame',
  './AskPanel',
  './WaitingPanel',
  './waiting',
  './messages-view',
  '../../shared/api',
  '../../shared/asks',
  '../../shared/modes', // T7-3: the done lines' type and how long they last
]);

function localImports(file: string): string[] {
  const text = readFileSync(new URL(file, import.meta.url), 'utf8');
  return [...text.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm)]
    .map((m) => m[1] ?? '')
    .filter((spec) => spec.startsWith('.'));
}

describe('the answering component’s imports (sprint 5.25, P2)', () => {
  for (const file of PARTS) {
    it(`${file} imports nothing local but its own parts and the shared types`, () => {
      expect(localImports(file).filter((spec) => !ALLOWED.has(spec))).toEqual([]);
    });
  }

  it('reads the imports it checks', () => {
    expect(localImports('WaitingPanel.tsx')).toEqual([
      '../../shared/api',
      './AskPanel',
      './CanopyFrame',
      './waiting',
    ]);
  });

  it('messages-view, which the list reads, imports only the shared types', () => {
    expect(localImports('messages-view.ts').filter((s) => s !== '../../shared/api')).toEqual([]);
  });
});
