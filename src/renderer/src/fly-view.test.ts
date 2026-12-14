import { describe, expect, it } from 'vitest';

import type { Ask } from '../../shared/asks';
import type { FlyCard, FlyLine } from '../../shared/fly';
import type { PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import {
  age,
  cardKind,
  EMPTY_FLY,
  feedFor,
  flyQueue,
  placeText,
  plainText,
  progressOf,
  sessionWhere,
  suggestionLines,
  withLine,
} from './fly-view';
import type { SessionEntry } from './model';
import type { Waiting } from './waiting';

const card = (id: string, at: number, extra: Partial<FlyCard> = {}): FlyCard => ({
  id,
  sessionId: 's1',
  kind: 'needs-you',
  at,
  ...extra,
});

const ask = (id: string, at: number): Waiting => ({
  kind: 'ask',
  ask: { id, at, caller: { sessionId: 's2' } } as unknown as Ask,
});

describe('flyQueue (sprint 7.1, P4, P5)', () => {
  it("puts main's cards and Canopy's items in one queue, oldest first, and folds what's in Later", () => {
    const { queue, later } = flyQueue(
      [card('needs:s1:1', 30), card('ended:s1:t', 10, { kind: 'turn-ended' })],
      [ask('a1', 20)],
      ['needs:s1:1'],
    );
    expect(queue.map((i) => i.id)).toEqual(['ended:s1:t', 'ask:a1']);
    expect(later.map((i) => i.id)).toEqual(['needs:s1:1']);
  });
});

describe('the feed (sprint 7.1, P6)', () => {
  const line = (id: string, repoPath?: string): FlyLine => ({
    id,
    at: 1,
    kind: 'turn',
    text: id,
    ...(repoPath === undefined ? {} : { repoPath }),
  });

  it('adds a line once, newest first, and filters by repo with Canopy’s own lines under every repo', () => {
    let fly = withLine(EMPTY_FLY, line('a', '/w/one'));
    fly = withLine(fly, line('b', '/w/two'));
    fly = withLine(fly, line('c'));
    expect(withLine(fly, line('c'))).toBe(fly);
    expect(fly.feed.map((l) => l.id)).toEqual(['c', 'b', 'a']);
    expect(feedFor(fly.feed, '/w/one').map((l) => l.id)).toEqual(['c', 'a']);
    expect(feedFor(fly.feed, undefined)).toHaveLength(3);
  });

  it('keeps at most 1,000 lines', () => {
    let fly = EMPTY_FLY;
    for (let n = 0; n < 1005; n += 1) fly = withLine(fly, line(String(n)));
    expect(fly.feed).toHaveLength(1000);
    expect(fly.feed[0]?.id).toBe('1004');
  });
});

describe('progressOf (sprint 7.1, P7)', () => {
  const sprint = (branch: string, done: number): PlanSprint =>
    ({
      id: '5.2',
      slug: 'setup',
      phase: '5',
      status: 'in-progress',
      branch,
      progress: { done, total: 6 },
    }) as unknown as PlanSprint;
  const plan = (sprints: unknown[], tasks: unknown[] = []) =>
    ({ kind: 'plan', repo: '/w/app', sprints, tasks }) as unknown as RepoPlan;

  it("reads a sprint's progress as the session's branch has it, else as the default branch does", () => {
    const plans = [
      plan([
        { row: sprint('sprint-5.2-setup', 1), branches: [] },
        { row: sprint('sprint-5.2-setup', 4), branches: ['sprint-5.2-setup'] },
      ]),
    ];
    expect(progressOf({ repoPath: '/w/app', branch: 'sprint-5.2-setup' }, plans)).toEqual({
      label: '5.2 setup',
      status: 'in-progress',
      progress: { done: 4, total: 6 },
    });
    expect(progressOf({ repoPath: '/w/other', branch: 'sprint-5.2-setup' }, plans)).toBeUndefined();
    expect(progressOf({ repoPath: '/w/app', branch: 'main' }, plans)).toBeUndefined();
  });

  it("finds a task by the item a session was started for, or by its branch's name", () => {
    const task = { id: 'T5-40', text: 'Name the settings', status: 'todo' } as unknown as PlanTask;
    const plans = [plan([], [{ row: task, branches: [] }])];
    const expected = { label: 'T5-40', status: 'todo', text: 'Name the settings' };
    expect(progressOf({ repoPath: '/w/app', branch: 'task-t5-40-settings' }, plans)).toEqual(
      expected,
    );
    expect(
      progressOf(
        { repoPath: '/w/app', branch: 'my-branch', item: { kind: 'task', id: 'T5-40' } },
        plans,
      ),
    ).toEqual(expected);
  });
});

describe('suggestionLines (sprint 7.1, P3; P2 verdict b)', () => {
  it("words each suggestion, a change of mode as one, and drops what it can't read", () => {
    // From P2's run (fly.fixture.json), and a rule as the hooks reference shows one.
    const json = JSON.stringify([
      { type: 'addDirectories', directories: ['/w/project'], destination: 'session' },
      { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
      {
        type: 'addRules',
        rules: [{ toolName: 'Bash', ruleContent: 'pnpm e2e:*' }],
        behavior: 'allow',
        destination: 'session',
      },
      { type: 'something-new' },
      3,
    ]);
    expect(suggestionLines(json)).toEqual([
      'Allow the folder /w/project (session)',
      'Switch this session to acceptEdits (session)',
      'Allow Bash(pnpm e2e:*) (session)',
    ]);
    expect(suggestionLines('not json')).toEqual([]);
    expect(suggestionLines(undefined)).toEqual([]);
  });
});

describe('a card’s words', () => {
  it('names its kind and its age', () => {
    expect(cardKind(card('x', 0))).toBe('needs you');
    expect(cardKind(card('x', 0, { dialog: { kind: 'plan', plan: 'p' } }))).toBe('plan approval');
    expect(cardKind(card('x', 0, { kind: 'setup-failed' }))).toBe('setup failed');
    expect(age(0, 5_000)).toBe('now');
    expect(age(0, 40_000)).toBe('40 s');
    expect(age(0, 180_000)).toBe('3 min');
    expect(age(0, 7_200_000)).toBe('2 h');
  });
});

describe("a session's place and its reply's words (T7-7, T7-8)", () => {
  const entry = (extra: Partial<SessionEntry>) =>
    ({
      repoPath: '/w/app',
      folder: '/w/app',
      branch: undefined,
      detached: false,
      ...extra,
    }) as SessionEntry;

  it('names the worktree as the sidebar titles it: its branch, detached, else its folder', () => {
    expect(sessionWhere(entry({ branch: 'main' }))).toBe('main');
    expect(sessionWhere(entry({ detached: true }))).toBe('detached');
    expect(sessionWhere(entry({ folder: '/w/app-t1-2' }))).toBe('app-t1-2');
    expect(sessionWhere(entry({ canopy: true, branch: 'main' }))).toBeUndefined();
    expect(placeText('app', 'main')).toBe('app › main');
    expect(placeText(undefined, 'main')).toBe('main');
    expect(placeText('app', undefined)).toBe('app');
  });

  it("drops a reply's Markdown marks and blank lines, keeping its words", () => {
    const reply = [
      '## Done',
      '',
      'The **form** posts to `/auth/login`; see [the docs](https://example.com).',
      '',
      '- one *item*',
      '  * [x] a nested one',
      '> quoted',
      '```ts',
      'const x = 1;',
      '```',
      '---',
      '| File | Why |',
      '|---|:--:|',
      '| `a.ts` | the form |',
    ].join('\n');
    expect(plainText(reply)).toBe(
      [
        'Done',
        'The form posts to /auth/login; see the docs.',
        '• one item',
        '  • a nested one',
        'quoted',
        'const x = 1;',
        'File · Why',
        'a.ts · the form',
      ].join('\n'),
    );
    expect(plainText('\n\n')).toBe('');
  });
});
