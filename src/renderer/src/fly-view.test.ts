import { describe, expect, it } from 'vitest';

import type { Ask } from '../../shared/asks';
import type { FlyCard, FlyLine, FlyTurnStart } from '../../shared/fly';
import type { PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import {
  age,
  cardKind,
  EMPTY_FLY,
  feedFor,
  flyQueue,
  inboxGroups,
  inTicker,
  isLead,
  lastLine,
  markdownBlocks,
  nextSelection,
  overviewRepos,
  pillOf,
  placeText,
  plainText,
  progressOf,
  railBatch,
  reopenSelection,
  openingView,
  railMark,
  railItem,
  sessionMarks, // T7-41
  sessionWhere,
  startedBy,
  startOf,
  statusText,
  stepSelection,
  suggestionLines,
  inputLine,
  summaryOf,
  tickerLines,
  withLine,
  type FlyItem,
} from './fly-view';
import type { BatchBranch, RepoBatch } from '../../shared/batch';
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

describe('the inbox (sprint 7.7, P1)', () => {
  const claude = (
    id: string,
    sessionId: string,
    at: number,
    extra: Partial<FlyCard> = {},
  ): FlyItem => ({
    kind: 'claude',
    id,
    card: { id, sessionId, kind: 'needs-you', at, ...extra },
  });
  const sessions: Record<string, { repoPath: string; canopy?: boolean }> = {
    a1: { repoPath: '/w/a' },
    a2: { repoPath: '/w/a' },
    b1: { repoPath: '/w/b' },
    c: { repoPath: '/w/canopy-home', canopy: true },
  };
  const repos = [
    { path: '/w/b', name: 'bee' },
    { path: '/w/a', name: 'ay' },
  ];

  it("groups by repo in the sidebar's order, Canopy's own first; blocking before a turn that ended, oldest first", () => {
    const items = [
      claude('ended:a1:t', 'a1', 1, { kind: 'turn-ended', reply: 'Done.' }),
      claude('needs:a2:1', 'a2', 5, { dialog: { kind: 'plan', plan: '# Plan' } }),
      claude('needs:a1:1', 'a1', 3, { dialog: { kind: 'permission', tool: 'Bash', input: '{}' } }),
      claude('ended:b1:t', 'b1', 2, { kind: 'turn-ended' }),
      { kind: 'canopy', id: 'ask:q', item: ask('q', 4) } as FlyItem,
      claude('needs:c:1', 'c', 9),
      claude('needs:zz:1', 'zz', 0),
    ];
    const groups = inboxGroups(items, (id) => sessions[id], repos);
    expect(groups.map((g) => g.name)).toEqual(['Canopy’s session', 'bee', 'ay', 'Other']);
    expect(groups.map((g) => g.items.map((i) => i.id))).toEqual([
      ['needs:c:1'],
      ['ended:b1:t'],
      ['needs:a1:1', 'needs:a2:1', 'ended:a1:t'],
      // s2 (the ask's caller) and zz aren't known.
      ['needs:zz:1', 'ask:q'],
    ]);
    expect(groups[1]?.repoPath).toBe('/w/b');
  });

  it('gives each kind its pill and a one-line summary', () => {
    expect(
      pillOf(
        claude('x', 'a1', 0, {
          dialog: { kind: 'permission', tool: 'Bash', input: '{\n "c": 1\n}' },
        }),
      ),
    ).toBe('Permission');
    expect(pillOf(claude('x', 'a1', 0, { kind: 'turn-ended' }))).toBe('Turn ended');
    expect(pillOf({ kind: 'canopy', id: 'ask:q', item: ask('q', 4) })).toBe('Canopy asks');
    expect(
      summaryOf(
        claude('x', 'a1', 0, { kind: 'turn-ended', reply: '## Done\n\nThe **form** posts.' }),
      ),
    ).toBe('Done');
    expect(
      summaryOf(
        claude('x', 'a1', 0, {
          dialog: { kind: 'permission', tool: 'Bash', input: '{\n "c": 1\n}' },
        }),
      ),
    ).toBe('Bash: { "c": 1 }');
    expect(summaryOf(claude('x', 'a1', 0, { kind: 'turn-ended' }))).toBe(
      'Its turn ended with no reply.',
    );
  });
});

describe('the selection (sprint 7.7, P2, P8)', () => {
  it('keeps the selected row; when it leaves, the next, or the one before at the end, else the first', () => {
    expect(nextSelection(['a', 'b', 'c'], 'b', ['a', 'b', 'c'])).toBe('b');
    expect(nextSelection(['a', 'b', 'c'], 'b', ['a', 'c'])).toBe('c');
    expect(nextSelection(['a', 'b', 'c'], 'c', ['a', 'b'])).toBe('b');
    expect(nextSelection(['a', 'b', 'c'], 'b', ['a', 'c', 'd'])).toBe('c');
    expect(nextSelection(['a'], 'a', ['x'])).toBe('x');
    expect(nextSelection([], undefined, ['x', 'y'])).toBe('x');
    expect(nextSelection(['a'], 'a', [])).toBeUndefined();
  });

  it('steps by one, held at the ends', () => {
    expect(stepSelection(['a', 'b'], 'a', 1)).toBe('b');
    expect(stepSelection(['a', 'b'], 'b', 1)).toBe('b');
    expect(stepSelection(['a', 'b'], 'a', -1)).toBe('a');
    expect(stepSelection(['a', 'b'], undefined, 1)).toBe('a');
    expect(stepSelection([], undefined, 1)).toBeUndefined();
  });

  it('keeps the row selected when Fly closed while it still shows, else the first (T7-15)', () => {
    expect(reopenSelection('b', ['a', 'b', 'c'])).toBe('b');
    expect(reopenSelection('b', ['a', 'c'])).toBe('a');
    expect(reopenSelection(undefined, ['a', 'c'])).toBe('a');
    expect(reopenSelection('b', [])).toBeUndefined();
  });
});

describe('the inbox or the overview (sprint 7.7, P5; T7-35)', () => {
  it('opens on the view last picked, whatever waits', () => {
    expect(openingView('overview', 3)).toBe('overview');
    expect(openingView('inbox', 0)).toBe('inbox');
  });

  it('opens before any pick on the inbox when something waits, else on the overview', () => {
    expect(openingView(undefined, 1)).toBe('inbox');
    expect(openingView(undefined, 0)).toBe('overview');
  });
});

describe('the rail’s mark (T7-24, T7-33)', () => {
  it("marks the HUD's centre, else the overview's focused tile, and nothing in the inbox or while Fly is closed", () => {
    expect(railMark(false, 'overview', 'hud', 'tile')).toBe('hud');
    expect(railMark(false, 'inbox', 'hud', 'tile')).toBe('hud');
    expect(railMark(false, 'overview', undefined, 'tile')).toBe('tile');
    expect(railMark(false, 'inbox', undefined, 'tile')).toBeUndefined();
    expect(railMark(true, 'overview', 'hud', 'tile')).toBeUndefined();
  });
});

describe('the ticker (sprint 7.7, P6; C4)', () => {
  const l = (id: string, extra: Partial<FlyLine>): FlyLine => ({
    id,
    at: 1,
    kind: 'turn',
    text: id,
    ...extra,
  });

  it('passes turns, messages between sessions, notes to the user and the user’s answers, by sender and kind', () => {
    expect(inTicker(l('turn', {}))).toBe(true);
    expect(inTicker(l('between', { kind: 'message', from: 'session', to: 'session' }))).toBe(true);
    expect(inTicker(l('train', { kind: 'message', from: 'app', to: 'user' }))).toBe(true);
    expect(inTicker(l('yes', { kind: 'window', action: 'confirm', by: 'you' }))).toBe(true);
    expect(inTicker(l('no', { kind: 'window', action: 'decline', by: 'you' }))).toBe(true);
    // A semi-auto lead's run, in the user's place: T7-3's ✓ on Fly's button points to it.
    expect(inTicker(l('ran', { kind: 'window', action: 'ran', by: 'lead' }))).toBe(true);
  });

  it("leaves out Canopy's notices to a session, task lines and the window's other actions, whatever their text", () => {
    // The same words as a line that passes: the rule never reads the text.
    expect(inTicker(l('Turn ended', { kind: 'message', from: 'app', to: 'session' }))).toBe(false);
    expect(inTicker(l('Task: x', { kind: 'task' }))).toBe(false);
    for (const action of ['lead', 'started', 'ended', 'spend'] as const)
      expect(inTicker(l(action, { kind: 'window', action }))).toBe(false);
  });

  it('keeps the newest few for the repo filter', () => {
    const feed = [
      l('t3', { repoPath: '/w/a' }),
      l('task', { kind: 'task', repoPath: '/w/a' }),
      l('t2', { repoPath: '/w/b' }),
      l('t1', { repoPath: '/w/a' }),
      l('t0', { repoPath: '/w/a' }),
    ];
    expect(tickerLines(feed, undefined).map((x) => x.id)).toEqual(['t3', 't2', 't1']);
    expect(tickerLines(feed, '/w/a', 2).map((x) => x.id)).toEqual(['t3', 't1']);
  });
});

describe('the context rail and the overview (sprint 7.7, P4, P5)', () => {
  const batch: RepoBatch = {
    repoPath: '/w/a',
    base: 'main',
    baseSha: 'abc',
    branches: [
      {
        branch: 'sprint-7.7-x',
        item: '7.7',
        state: 'ready',
        waitsOn: [],
        reason: '',
        sessionIds: ['w1'],
        after: [],
        held: false,
        ahead: false,
        batched: true,
      },
      {
        branch: 'task-t7-1-y',
        item: 'T7-1',
        state: 'working',
        waitsOn: [],
        reason: '',
        sessionIds: ['w2'],
        after: [],
        held: false,
        ahead: false,
        batched: true,
      },
    ],
    train: {
      state: 'building',
      lead: 'lead',
      plan: 'plan-2026-12-14',
      cars: [],
      reason: 'T7-1 isn’t ready',
      mode: 'semi-auto',
    },
  };
  const names: Record<string, string> = { lead: 'canopy-lead' };

  it("lists the batch's branches with their states, one that asks as *asks you*, the plan branch *rides last*", () => {
    const rail = railBatch(
      { id: 'w1', repoPath: '/w/a', branch: 'sprint-7.7-x' },
      batch,
      new Set(['w2']),
      (id) => names[id],
    );
    expect(rail).toEqual({
      branches: [
        { branch: 'sprint-7.7-x', item: '7.7', state: 'ready', tone: 'ready', own: true },
        { branch: 'task-t7-1-y', item: 'T7-1', state: 'asks you', tone: 'asks', own: false },
        { branch: 'plan-2026-12-14', state: 'rides last', tone: 'last', own: false },
      ],
      lead: 'canopy-lead',
      mode: 'semi-auto',
      train: { state: 'building', reason: 'T7-1 isn’t ready' },
    });
    // The lead's own session is in it; a session on another branch isn't.
    expect(
      railBatch(
        { id: 'lead', repoPath: '/w/a', branch: 'main' },
        batch,
        new Set(),
        () => undefined,
      ),
    ).toBeDefined();
    expect(
      railBatch({ id: 'x', repoPath: '/w/a', branch: 'other' }, batch, new Set(), () => undefined),
    ).toBeUndefined();
    expect(
      railBatch(
        { id: 'x', repoPath: '/w/a', branch: 'other' },
        undefined,
        new Set(),
        () => undefined,
      ),
    ).toBeUndefined();
  });

  it("gives a sprint's steps as its file has them, and a task's row text and next step", () => {
    const plans = [
      {
        kind: 'plan',
        repo: '/w/a',
        sprints: [
          {
            row: {
              id: '7.7',
              slug: 'fly-inbox',
              notes: 'The inbox',
              status: { mark: 'in-progress' },
              branch: 'sprint-7.7-x',
              progress: {
                done: 1,
                total: 2,
                steps: [
                  { text: '**P1** one', done: true },
                  { text: 'P2', done: false },
                ],
              },
            },
            branches: [],
          },
        ],
        tasks: [
          {
            row: { id: 'T7-1', text: 'Fix it', next: 'Read the log', status: { mark: 'planned' } },
            branches: [],
          },
        ],
      },
    ] as unknown as RepoPlan[];
    expect(railItem({ repoPath: '/w/a', branch: 'sprint-7.7-x' }, plans)).toEqual({
      kind: 'sprint',
      label: '7.7 fly-inbox',
      title: 'The inbox',
      status: { mark: 'in-progress' },
      done: 1,
      total: 2,
      steps: [
        { text: '**P1** one', done: true },
        { text: 'P2', done: false },
      ],
    });
    expect(railItem({ repoPath: '/w/a', branch: 'task-t7-1-y' }, plans)).toEqual({
      kind: 'task',
      label: 'T7-1',
      status: { mark: 'planned' },
      text: 'Fix it',
      next: 'Read the log',
    });
    expect(railItem({ repoPath: '/w/a', branch: 'main' }, plans)).toBeUndefined();
  });

  it("builds the overview's repos from the running sessions, in the sidebar's order, with the batch's bars", () => {
    const repos = [
      { path: '/w/b', name: 'bee' },
      { path: '/w/a', name: 'ay' },
      { path: '/w/c', name: 'sea' },
    ];
    const running = [
      { repoPath: '/w/a', id: 'w1' },
      { repoPath: '/w/b', id: 'b1' },
      { repoPath: '/w/a', id: 'w2' },
    ];
    const view = overviewRepos(repos, running, new Map([['/w/a', batch]]));
    expect(view.map((r) => [r.repo.name, r.sessions.map((s) => s.id)])).toEqual([
      ['bee', ['b1']],
      ['ay', ['w1', 'w2']],
    ]);
    expect(view[1]?.bars).toEqual([
      { branch: 'sprint-7.7-x', tone: 'ready', label: '7.7: ready' },
      { branch: 'task-t7-1-y', tone: 'working', label: 'T7-1: working' },
    ]);
    expect(view[1]?.train).toEqual({ state: 'building', reason: 'T7-1 isn’t ready' });
    expect(view[0]?.train).toBeUndefined();
    expect(lastLine('## Done\n\nAll **green**.\n')).toBe('All green.');
  });
});

describe('a reply as blocks (sprint 7.7, P3, T7-11)', () => {
  it('reads headings, paragraphs, lists, code, quotes, tables and rules, leaving inline marks for the renderer', () => {
    const reply = [
      '## Done',
      'The **form** posts',
      'to `/auth/login`.',
      '',
      '- one *item*',
      '  carried on',
      '  - [x] a nested one',
      '1. first',
      '> quoted',
      '```ts',
      'const x = 1;',
      '',
      '```',
      '---',
      '| File | Why |',
      '|---|:--:|',
      '| `a.ts` | the \\| form |',
    ].join('\n');
    expect(markdownBlocks(reply)).toEqual([
      { kind: 'heading', level: 2, text: 'Done' },
      { kind: 'paragraph', text: 'The **form** posts\nto `/auth/login`.' },
      { kind: 'list', ordered: false, items: ['one *item* carried on', '☑ a nested one'] },
      { kind: 'list', ordered: true, items: ['first'] },
      { kind: 'quote', text: 'quoted' },
      { kind: 'code', text: 'const x = 1;\n' },
      { kind: 'rule' },
      {
        kind: 'table',
        rows: [
          ['File', 'Why'],
          ['`a.ts`', 'the | form'],
        ],
      },
    ]);
    expect(markdownBlocks('')).toEqual([]);
  });
});

describe('what started it (sprint 7.7, P12)', () => {
  const starts = {
    s1: [
      { turnId: 't1', from: 'user' as const, prompt: 'Fix the form.', answers: [] },
      {
        turnId: 't2',
        from: 'message' as const,
        sender: 'lead',
        answers: [{ question: 'Q?', answer: 'A' }],
      },
    ],
  };

  it("finds a turn-ended item's own turn, any other item's latest, and none it didn't see", () => {
    const ended: FlyItem = {
      kind: 'claude',
      id: 'ended:s1:t1',
      card: { id: 'ended:s1:t1', sessionId: 's1', kind: 'turn-ended', at: 1 },
    };
    const needs: FlyItem = { kind: 'claude', id: 'needs:s1:1', card: card('needs:s1:1', 2) };
    expect(startOf(ended, starts)?.prompt).toBe('Fix the form.');
    expect(startOf(needs, starts)?.turnId).toBe('t2');
    const unseen: FlyItem = {
      kind: 'claude',
      id: 'ended:s1:t0',
      card: { id: 'ended:s1:t0', sessionId: 's1', kind: 'turn-ended', at: 0 },
    };
    expect(startOf(unseen, starts)).toBeUndefined();
    expect(startOf({ ...needs, card: { ...needs.card, sessionId: 'zz' } }, starts)).toBeUndefined();
  });

  it('words who else started a turn', () => {
    expect(startedBy(starts.s1[0] as FlyTurnStart)).toBeUndefined();
    expect(startedBy(starts.s1[1] as FlyTurnStart)).toBe('lead');
    expect(startedBy({ turnId: 'x', from: 'task', answers: [] })).toBe('a background task');
  });
});

describe('inputLine', () => {
  it("shows what the call does: a command, then a file, else the input's JSON on one line", () => {
    expect(inputLine('{"command":"touch b3.txt","description":"Create b3.txt"}')).toBe(
      'touch b3.txt',
    );
    expect(inputLine('{"file_path":"src/a.ts","content":"x"}')).toBe('src/a.ts');
    expect(inputLine('{\n  "query": "fly"\n}')).toBe('{ "query": "fly" }');
    // Cut past 64 KiB, it is no JSON: its text.
    expect(inputLine('{"command":"echo')).toBe('{"command":"echo');
  });
});

describe("a session's status and its lead mark (T7-23)", () => {
  it('names the light as the legend does, with the time since it changed', () => {
    const now = 10 * 60_000;
    expect(statusText('working', now - 2 * 60_000, now)).toBe('Working · 2 min');
    expect(statusText('needs_you', now - 5_000, now)).toBe('Needs you · now');
    expect(statusText('finished', now - 3 * 3_600_000, now + 0)).toBe('Finished · 3 h');
    expect(statusText('idle', 0, now)).toBe('Idle');
  });

  it("marks the train's lead, else the repo's, and no one else", () => {
    const batch = (extra: Partial<RepoBatch>) =>
      ({ branches: [], ...extra }) as unknown as RepoBatch;
    const batches = new Map([
      ['/w/a', batch({ coordinator: 'lead-a' })],
      [
        '/w/b',
        batch({ coordinator: 'old', train: { lead: 'lead-b' } as NonNullable<RepoBatch['train']> }),
      ],
    ]);
    expect(isLead({ id: 'lead-a', repoPath: '/w/a' }, batches)).toBe(true);
    expect(isLead({ id: 'other', repoPath: '/w/a' }, batches)).toBe(false);
    expect(isLead({ id: 'lead-b', repoPath: '/w/b' }, batches)).toBe(true);
    expect(isLead({ id: 'old', repoPath: '/w/b' }, batches)).toBe(false);
    expect(isLead({ repoPath: '/w/a' }, batches)).toBe(false);
    expect(isLead({ id: 'lead-a', repoPath: '/w/c' }, batches)).toBe(false);
  });
});

describe("a session's marks as its sidebar card shows them, for Fly's pills (T7-41)", () => {
  const branch = (over: Partial<BatchBranch> = {}): BatchBranch => ({
    branch: 'task-t1-2-b',
    item: 'T1-2',
    state: 'working',
    waitsOn: [],
    reason: 'why it is so',
    sessionIds: ['s2'],
    after: [],
    held: false,
    ahead: false,
    ...over,
  });
  const batches = (b: BatchBranch, train?: RepoBatch['train']): ReadonlyMap<string, RepoBatch> =>
    new Map([
      [
        '/w/app',
        {
          repoPath: '/w/app',
          base: 'main',
          baseSha: 'a'.repeat(40),
          branches: [b],
          ...(train === undefined ? {} : { train }),
        },
      ],
    ]);
  const entry = (extra: Partial<SessionEntry> = {}) =>
    ({
      id: 's2',
      repoPath: '/w/app',
      folder: '/w/app-b',
      branch: 'task-t1-2-b',
      gone: false,
      shells: [],
      ...extra,
    }) as unknown as SessionEntry;
  const none = { batches: new Map(), waiting: [], unseen: () => 0 };
  const texts = (marks: readonly { readonly text: string }[]) => marks.map((m) => m.text);

  it('has none for a session with none, and none for a branch still worked on', () => {
    expect(sessionMarks(entry(), none)).toEqual([]);
    expect(sessionMarks(entry(), { ...none, batches: batches(branch()) })).toEqual([]);
  });

  it("puts the chip first, in batch-view's words and colour, then what the branch waits on", () => {
    const waits = branch({
      state: 'waiting',
      place: 2,
      waitsOn: [{ on: 'T1-1', why: 'merge order' }] as BatchBranch['waitsOn'],
    });
    const marks = sessionMarks(entry(), { ...none, batches: batches(waits) });
    expect(texts(marks)).toEqual(['2 · waits', 'waits on T1-1 to merge']);
    expect(marks.map((m) => m.className)).toEqual(['batch-chip waiting', 'batch-mark waiting']);
    expect(marks[0]?.title).toBe('why it is so');
  });

  it('says needs main once, in the chip', () => {
    const marks = sessionMarks(entry(), {
      ...none,
      batches: batches(branch({ state: 'needs-main', place: 1 })),
    });
    expect(texts(marks)).toEqual(['1 · needs main']);
    expect(marks[0]?.className).toBe('batch-chip needs-main');
  });

  it("shows a ready branch's train label, as the sidebar's chip does", () => {
    const marks = sessionMarks(entry(), {
      ...none,
      batches: batches(branch({ state: 'ready', place: 3, batched: true }), {
        state: 'gating',
        lead: 'lead',
        cars: [],
        reason: '',
      }),
    });
    expect(texts(marks)).toEqual(['3 · gating']);
    expect(marks[0]?.className).toBe('batch-chip gating');
  });

  it('adds asks you, folder gone, the setup mark and new messages, in that order after the chip', () => {
    const waiting: Waiting[] = [
      { kind: 'ask', ask: { id: 'a1', at: 1, caller: { sessionId: 's2' } } as unknown as Ask },
    ];
    const marks = sessionMarks(
      entry({
        gone: true,
        shells: [{ key: 'sh', setup: true }] as unknown as SessionEntry['shells'],
      }),
      {
        batches: batches(branch({ state: 'clear', place: 1 })),
        waiting,
        unseen: (id) => (id === 's2' ? 2 : 0),
      },
    );
    expect(texts(marks)).toEqual(['1 · clear', 'asks you', 'folder gone', 'setting up', '✉ 2 new']);
    expect(marks.map((m) => m.kind)).toEqual(['chip', 'asks', 'gone', 'setup', 'messages']);
  });

  it("names a setup script that changed or failed as the sidebar's card does, and none once it passed", () => {
    const setup = (shell: object) =>
      texts(
        sessionMarks(
          entry({
            shells: [{ key: 'sh', setup: true, ...shell }] as unknown as SessionEntry['shells'],
          }),
          none,
        ),
      );
    expect(setup({ asks: true })).toEqual(['setup changed']);
    expect(setup({ ended: 1 })).toEqual(['setup failed']);
    expect(setup({ ended: 0 })).toEqual([]);
    expect(setup({ skipped: true })).toEqual([]);
  });

  it('counts asks only for its own session, and messages only for a session with an id', () => {
    const waiting: Waiting[] = [
      { kind: 'ask', ask: { id: 'a1', at: 1, caller: { sessionId: 's9' } } as unknown as Ask },
    ];
    expect(sessionMarks(entry(), { ...none, waiting, unseen: () => 1 }).map((m) => m.kind)).toEqual(
      ['messages'],
    );
    expect(
      sessionMarks({ ...entry(), id: undefined } as unknown as SessionEntry, {
        ...none,
        unseen: () => 1,
      }),
    ).toEqual([]);
  });
});
