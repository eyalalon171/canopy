import { describe, expect, it } from 'vitest';

import type { FlyDialog } from './fly';
import {
  choiceCode,
  isShadowFile,
  sameChoice,
  shadowCriteria,
  shadowView,
  shareText,
  type ShadowOutcome,
  type ShadowRecord,
} from './shadow';

// Sprint 7.4 (P6): the count, and the four criteria at their edges.
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 31);

function records(
  matched: number,
  overridden: number,
  firstDaysAgo = 20,
  more: ShadowOutcome[] = [],
): ShadowRecord[] {
  const out: ShadowRecord[] = [];
  const at = NOW - firstDaysAgo * DAY;
  const add = (outcome: ShadowOutcome, i: number) =>
    out.push({ at: at + i, kind: 'permission', tool: 'Bash', outcome });
  for (let i = 0; i < matched; i++) add('matched', i);
  for (let i = 0; i < overridden; i++) add('overridden', matched + i);
  more.forEach((o, i) => add(o, matched + overridden + i));
  return out;
}

describe('shadowView', () => {
  it('meets all four criteria at their edges: 50 proposals, 14 days, 95%, none outside', () => {
    const view = shadowView(records(95, 5, 14), NOW);
    expect(view).toMatchObject({ proposals: 100, share: 0.95, ready: true });
    expect(view.criteria).toEqual({ proposals: true, age: true, share: true, outside: true });
    expect(shadowView(records(50, 0, 14), NOW).ready).toBe(true);
  });

  it('misses each one just below it: 49 proposals, 13 days, 94.9%, one outside', () => {
    expect(shadowView(records(49, 0), NOW).criteria.proposals).toBe(false);
    expect(shadowView(records(50, 0, 13), NOW).criteria.age).toBe(false);
    expect(shadowView(records(50, 0, 14 - 1 / (24 * 60)), NOW).criteria.age).toBe(false);
    const share = shadowView(records(949, 51), NOW);
    expect(share.share).toBeCloseTo(0.949);
    expect(share.criteria.share).toBe(false);
    expect(share.ready).toBe(false);
    const outside = shadowView(records(100, 0, 20, ['outside']), NOW);
    expect(outside.criteria.outside).toBe(false);
    expect(outside.ready).toBe(false);
  });

  it('keeps passed and terminal out of the share and the first proposal', () => {
    const view = shadowView(
      [
        { at: NOW - 30 * DAY, kind: 'permission', tool: 'Bash', outcome: 'passed' },
        { at: NOW - 29 * DAY, kind: 'permission', tool: 'Bash', outcome: 'terminal' },
        { at: NOW - DAY, kind: 'permission', tool: 'Bash', outcome: 'matched' },
      ],
      NOW,
    );
    expect(view).toMatchObject({ matched: 1, passed: 1, terminal: 1, proposals: 1, share: 1 });
    expect(view.first).toBe(NOW - DAY);
    expect(view.criteria.age).toBe(false);
  });

  it('shows the share without rounding up to a criterion it misses', () => {
    expect(shareText({ share: 0.9496 })).toBe('94.9%');
    expect(shareText({ share: 0.95 })).toBe('95.0%');
    expect(shareText({})).toBe('–');
    expect(shadowCriteria(shadowView(records(949, 51), NOW)).map((c) => c.met)).toEqual([
      true,
      true,
      false,
      true,
    ]);
  });
});

describe('choice codes', () => {
  const question: FlyDialog = {
    kind: 'question',
    questions: [
      {
        question: 'A?',
        options: [{ label: 'x' }, { label: 'y' }, { label: 'z' }],
        multiSelect: true,
      },
      { question: 'B?', options: [{ label: 'p' }], multiSelect: false },
    ],
  };
  const permission: FlyDialog = { kind: 'permission', tool: 'Bash', input: '{}' };

  it('codes a choice with no text: indices, and a mark for typed text', () => {
    expect(choiceCode({ kind: 'rule', index: 2 }, permission)).toBe('rule:2');
    expect(choiceCode({ kind: 'keep-planning', feedback: 'secret' }, permission)).toBe(
      'keep-planning',
    );
    expect(
      choiceCode(
        { kind: 'answers', answers: [{ picks: ['z', 'x'] }, { picks: [], typed: 'secret' }] },
        question,
      ),
    ).toBe('answers:0+2;typed');
  });

  it('matches the same picks in any order, never typed text', () => {
    const a = { kind: 'answers', answers: [{ picks: ['x', 'z'] }, { picks: ['p'] }] } as const;
    const b = { kind: 'answers', answers: [{ picks: ['z', 'x'] }, { picks: ['p'] }] } as const;
    expect(sameChoice(a, b, question)).toBe(true);
    expect(
      sameChoice(
        a,
        { kind: 'answers', answers: [{ picks: ['x', 'z'] }, { picks: ['p'], typed: 'q' }] },
        question,
      ),
    ).toBe(false);
    expect(sameChoice({ kind: 'allow' }, { kind: 'allow' }, permission)).toBe(true);
    expect(sameChoice({ kind: 'allow' }, { kind: 'rule', index: 0 }, permission)).toBe(false);
  });

  it('reads shadow.json of version 1, and refuses a newer one or a bad record', () => {
    const rec = { at: 1, kind: 'permission', tool: 'Bash', outcome: 'matched' };
    expect(isShadowFile({ version: 1, repos: { '/r': [rec] } })).toBe(true);
    expect(isShadowFile({ version: 2, repos: {} })).toBe(false);
    expect(isShadowFile({ version: 1, repos: { '/r': [{ ...rec, outcome: 'maybe' }] } })).toBe(
      false,
    );
  });
});
