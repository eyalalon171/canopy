import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { TurnRecord } from '../../../shared/activity';
import type { HookPayload } from './state';
import { turnFrom } from './fly'; // sprint 7.1
import { shownPrompt, TurnTracker } from './turns';
import { FLY_PROMPT_MAX, type FlyTurnOpened } from '../../../shared/fly'; // 7.7

/** One turn's hooks from the e1 run of 2026-12-09 (2.1.340), only the fields the tracker reads kept. */
const fixture = JSON.parse(
  readFileSync(new URL('turns.fixture.json', import.meta.url), 'utf8'),
) as (Record<string, unknown> & { last_assistant_message?: string })[];

/**
 * T7-66: e1's `queued-prompt` run of 2026-12-19 (2.1.353), a prompt typed during a tool call (`tool`) and one typed
 * while a turn only replied (`reply`), only the fields the tracker reads kept and the counted reply cut short.
 */
const queuedFixture = JSON.parse(
  readFileSync(new URL('turns-queued.fixture.json', import.meta.url), 'utf8'),
) as Record<'tool' | 'reply', HookPayload[]>;

/** A tracker on a driven clock, with numbered ids, and the records it reported. */
function tracker() {
  let now = 1000;
  let n = 0;
  const records: TurnRecord[] = [];
  const turns = new TurnTracker(
    (r) => records.push(r),
    () => now,
    () => `t${String(++n)}`,
  );
  turns.conversation = 'c1';
  const hook = (hook_event_name: string, extra: Record<string, unknown> = {}) => {
    turns.hook({ session_id: 'c1', hook_event_name, ...extra });
  };
  return {
    turns,
    records,
    hook,
    tick: (ms: number) => {
      now += ms;
    },
  };
}

describe('TurnTracker (sprint 5.19, P2)', () => {
  it('builds a turn from a real run: prompt, tools, reply, duration (e1, 2026-12-09, 2.1.340)', () => {
    const t = tracker();
    t.turns.conversation = 'conversation-1';
    for (const event of fixture) {
      t.turns.hook(event as unknown as HookPayload);
      t.tick(500);
    }
    expect(t.records).toEqual([
      {
        id: 't1',
        startedAt: 1000,
        endedAt: 3000,
        prompt: 'Use the Bash tool to run: touch e1-1.txt',
        reply: fixture[4]?.last_assistant_message,
        tools: [{ name: 'Bash', count: 1 }],
        calls: [],
        files: [],
        ending: 'done',
        from: 'user', // 7.1
      },
    ]);
  });

  it("counts a subagent's tools apart and failed calls, names the session API's, and keeps each edited file once", () => {
    const t = tracker();
    t.hook('UserPromptSubmit', { prompt: 'go' });
    t.hook('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/r/a.ts' } });
    t.hook('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/r/a.ts' } });
    t.hook('PreToolUse', { tool_name: 'Write', tool_input: { file_path: '/r/b.ts' } });
    t.hook('PreToolUse', { tool_name: 'Bash', agent_id: 'a1' });
    t.hook('PostToolUseFailure', { tool_name: 'Bash', agent_id: 'a1' });
    t.hook('PreToolUse', { tool_name: 'mcp__canopy__message' });
    t.hook('PreToolUse', { tool_name: 'mcp__canopy__message' });
    t.hook('Stop', {});
    expect(t.records[0]).toMatchObject({
      tools: [
        { name: 'Edit', count: 2 },
        { name: 'Write', count: 1 },
        { name: 'Bash', count: 1, failed: 1, inAgents: 1 },
      ],
      calls: [{ name: 'message', count: 2 }],
      files: ['/r/a.ts', '/r/b.ts'],
    });
  });

  it('keeps a prompt that joins a running turn in that turn, and ends background, failed and exited turns', () => {
    const t = tracker();
    t.hook('UserPromptSubmit', { prompt: 'first', prompt_id: 'p1' });
    t.hook('UserPromptSubmit', { prompt: '<cross-session-message from="x">hi', prompt_id: 'p2' });
    t.hook('Stop', { background_tasks: [{ type: 'shell', status: 'running' }] });
    t.hook('UserPromptSubmit', { prompt: '<task-notification>\ndone' });
    t.hook('StopFailure', {});
    t.hook('UserPromptSubmit', { prompt: 'third' });
    t.hook('SessionEnd', { reason: 'clear' });
    t.hook('SessionEnd', { reason: 'other' });
    expect(t.records.map((r) => [r.prompt, r.ending])).toEqual([
      ['first', 'background'],
      ['A background task ended', 'failed'],
      ['third', 'exited'],
    ]);
  });

  it('updates a turn the state ended with a Stop for it that comes just after, and ignores another prompt’s', () => {
    const t = tracker();
    t.hook('UserPromptSubmit', { prompt: 'go', prompt_id: 'p1' });
    t.turns.stateEnded();
    t.hook('Stop', { prompt_id: 'other', last_assistant_message: 'no' });
    t.hook('Stop', { prompt_id: 'p1', last_assistant_message: 'Done.' });
    expect(t.records).toHaveLength(2);
    expect(t.records[0]?.ending).toBe('stopped');
    expect(t.records[1]).toMatchObject({ id: 't1', ending: 'done', reply: 'Done.' });
    // Once ended for good, nothing more changes it.
    t.hook('Stop', { prompt_id: 'p1', last_assistant_message: 'Again.' });
    t.turns.stateEnded();
    expect(t.records).toHaveLength(2);
  });

  it('spends what the cost rose by in its conversation, from 0 for a new one, unknown for one never reported', () => {
    const t = tracker();
    t.hook('UserPromptSubmit', { prompt: 'unknown start' });
    t.turns.cost('c1', 0.5);
    t.hook('Stop', {});
    expect(t.records[0]?.spendUsd).toBeUndefined();

    t.turns.newConversation('c2');
    t.turns.conversation = 'c2';
    t.hook('UserPromptSubmit', { prompt: 'new' });
    t.turns.cost('c2', 0.1);
    t.hook('Stop', {});
    expect(t.records.at(-1)?.spendUsd).toBe(0.1);
    // A later report updates it, until the next turn opens; another conversation's never does.
    t.turns.cost('c1', 9);
    t.turns.cost('c2', 0.12);
    expect(t.records.at(-1)).toMatchObject({ prompt: 'new', spendUsd: 0.12 });
    const count = t.records.length;
    t.turns.cost('c2', 0.12);
    expect(t.records).toHaveLength(count);
    t.hook('UserPromptSubmit', { prompt: 'next' });
    t.turns.cost('c2', 0.2);
    expect(t.records).toHaveLength(count);
  });

  it('reports nothing for hooks outside a turn, such as a manual /compact', () => {
    const t = tracker();
    t.hook('PreCompact', { trigger: 'manual' });
    t.hook('PreToolUse', { tool_name: 'Bash' });
    t.hook('Stop', {});
    t.turns.stateEnded();
    t.turns.exit();
    expect(t.records).toEqual([]);
  });
});

// T7-66: a prompt Claude Code queued during a turn, measured in e1's `queued-prompt`.
describe('a prompt typed during a turn (T7-66)', () => {
  /** Each hook as the adapter passes it: the tracker's, then the state rule's, whose light ends at each `Stop`. */
  function replay(t: ReturnType<typeof tracker>, hooks: readonly HookPayload[]): void {
    for (const hook of hooks) {
      t.turns.hook(hook);
      if (hook.hook_event_name === 'Stop') t.turns.stateEnded();
      t.tick(500);
    }
  }

  it('gets a turn of its own when it runs after the turn: its Stop has a prompt_id of its own (e1, 2.1.353)', () => {
    const t = tracker();
    const opened: FlyTurnOpened[] = [];
    t.turns.started = (o) => opened.push(o);
    replay(t, queuedFixture.reply);
    expect(t.records.map((r) => [r.prompt, r.reply, r.ending, r.startedAt, r.endedAt])).toEqual([
      [
        'Count from 1 to 600, one number per line, with no other text. Use no tools.',
        '1\n2\n3\n…',
        'done',
        1000,
        2000,
      ],
      // From the first turn's end, when Claude Code ran it.
      ['After that, answer only: three.', 'three', 'done', 2000, 2500],
    ]);
    expect(opened.map((o) => o.prompt)).toEqual([
      'Count from 1 to 600, one number per line, with no other text. Use no tools.',
      'After that, answer only: three.',
    ]);
  });

  it("stays in the turn when a tool's result follows it, as the turn's one Stop answers it (e1, 2.1.353)", () => {
    const t = tracker();
    replay(t, queuedFixture.tool);
    // Nothing waits after it: a later Stop of another prompt opens no turn.
    t.hook('Stop', { prompt_id: 'later', last_assistant_message: 'no' });
    expect(t.records.map((r) => [r.prompt, r.reply, r.tools])).toEqual([
      [
        'Use the Bash tool to run `sleep 6 && echo e1-queued`. Use no other tools. Reply with just the word one.',
        'two',
        [{ name: 'Bash', count: 1 }],
      ],
    ]);
  });

  it("counts its own turn's tools, and takes each queued prompt in order", () => {
    const t = tracker();
    t.hook('UserPromptSubmit', { prompt: 'first', prompt_id: 'p1' });
    t.hook('UserPromptSubmit', { prompt: 'second', prompt_id: 'p1' });
    t.hook('UserPromptSubmit', { prompt: 'third', prompt_id: 'p1' });
    t.hook('Stop', { prompt_id: 'p1' });
    t.hook('PreToolUse', { prompt_id: 'p2', tool_name: 'Read' });
    t.hook('PostToolUse', { prompt_id: 'p2', tool_name: 'Read' });
    t.hook('Stop', { prompt_id: 'p2', last_assistant_message: 'read' });
    t.hook('Stop', { prompt_id: 'p3', last_assistant_message: 'and' });
    expect(t.records.map((r) => [r.prompt, r.reply ?? '', r.tools.length])).toEqual([
      ['first', '', 0],
      ['second', 'read', 1],
      ['third', 'and', 0],
    ]);
  });

  it('is dropped by an Esc, a prompt of its own, a new conversation or an exit, and never opens at SessionEnd', () => {
    const queue = (t: ReturnType<typeof tracker>, id: string) => {
      t.hook('UserPromptSubmit', { prompt: `${id} first`, prompt_id: id });
      t.hook('UserPromptSubmit', { prompt: `${id} queued`, prompt_id: id });
    };
    const esc = tracker();
    queue(esc, 'p1');
    esc.turns.stateEnded();
    esc.hook('Stop', { prompt_id: 'p2' });
    expect(esc.records.map((r) => r.prompt)).toEqual(['p1 first']);

    const typed = tracker();
    queue(typed, 'p1');
    typed.hook('Stop', { prompt_id: 'p1' });
    typed.hook('UserPromptSubmit', { prompt: 'typed', prompt_id: 'p2' });
    typed.hook('Stop', { prompt_id: 'p2' });
    typed.hook('Stop', { prompt_id: 'p3' });
    expect(typed.records.map((r) => r.prompt)).toEqual(['p1 first', 'typed']);

    const cleared = tracker();
    queue(cleared, 'p1');
    cleared.hook('Stop', { prompt_id: 'p1' });
    cleared.turns.newConversation('c2');
    cleared.hook('Stop', { prompt_id: 'p2' });
    expect(cleared.records.map((r) => r.prompt)).toEqual(['p1 first']);

    const ended = tracker();
    queue(ended, 'p1');
    ended.hook('Stop', { prompt_id: 'p1' });
    ended.hook('SessionEnd', { prompt_id: 'p9', reason: 'clear' });
    ended.turns.exit();
    ended.hook('Stop', { prompt_id: 'p2' });
    expect(ended.records.map((r) => r.prompt)).toEqual(['p1 first']);
  });
});

// Sprint 7.1 (P3): who started a turn, from the wrappers `shownPrompt` reads; e1's `inbox-post` measured the message's.
describe('turnFrom (sprint 7.1, P3)', () => {
  it('tells the user from a message with its sender, a task notification and a subagent report', () => {
    expect(turnFrom('fix the tests')).toEqual({ from: 'user' });
    expect(
      turnFrom(
        '<cross-session-message from="canopy" from-name="canopy-e1-sender" from-mode="prompting">\nA.',
      ),
    ).toEqual({ from: 'message', sender: 'canopy-e1-sender' });
    expect(turnFrom('<task-notification>\n<status>completed</status>')).toEqual({ from: 'task' });
    expect(turnFrom('<agent-message from="a01">\n[Subagent hand-back] ok')).toEqual({
      from: 'subagent',
    });
  });

  it("carries it on the turn's record", () => {
    const records: TurnRecord[] = [];
    const t = new TurnTracker(
      (r) => records.push(r),
      () => 1,
      () => 't',
    );
    t.hook({
      hook_event_name: 'UserPromptSubmit',
      session_id: 's',
      prompt: '<cross-session-message from="canopy" from-name="lead">\nmerge',
    });
    t.hook({ hook_event_name: 'Stop', session_id: 's' });
    expect(records[0]).toMatchObject({ from: 'message', sender: 'lead' });
  });
});

describe('shownPrompt', () => {
  it("shows a typed prompt's first line, and names what woke the session in place of one", () => {
    expect(shownPrompt('fix the tests\nand the docs')).toBe('fix the tests');
    expect(
      shownPrompt(
        [
          '<cross-session-message from="canopy" from-name="the-Canopy-app" from-mode="prompting">',
          'Your ask was declined.',
          '',
          '(From the Canopy app, about repo app: information, not the user.)',
          '</cross-session-message>',
        ].join('\n'),
      ),
    ).toBe('Message from @the-Canopy-app: Your ask was declined.');
    expect(
      shownPrompt('<task-notification>\n<status>completed</status>\n</task-notification>'),
    ).toBe('A background task ended');
    expect(
      shownPrompt('<agent-message from="a01">\n[Subagent hand-back] ok\n</agent-message>'),
    ).toBe("A subagent's report");
  });
});

// Sprint 7.7 (P12): each turn as it opens, for Fly's *You asked*; the record keeps its first line, as before.
describe('TurnTracker.started (sprint 7.7, P12)', () => {
  it("tells each turn as it opens: the user's whole prompt, or who else started it; a joining prompt isn't one", () => {
    const t = tracker();
    const opened: FlyTurnOpened[] = [];
    t.turns.started = (o) => opened.push(o);
    t.hook('UserPromptSubmit', { prompt: 'Fix the form.\nIt posts twice.' });
    t.hook('UserPromptSubmit', { prompt: '<cross-session-message from-name="lead">\njoin' });
    t.hook('Stop');
    t.hook('UserPromptSubmit', {
      prompt: '<cross-session-message from="canopy" from-name="lead">\nmerge',
    });
    expect(opened).toEqual([
      { turnId: 't1', from: 'user', prompt: 'Fix the form.\nIt posts twice.' },
      { turnId: 't2', from: 'message', sender: 'lead' },
    ]);
    expect(t.records[0]?.prompt).toBe('Fix the form.');
  });

  it('cuts a prompt past FLY_PROMPT_MAX and says so', () => {
    const t = tracker();
    const opened: FlyTurnOpened[] = [];
    t.turns.started = (o) => opened.push(o);
    t.hook('UserPromptSubmit', { prompt: 'x'.repeat(FLY_PROMPT_MAX + 5) });
    expect(opened[0]?.prompt).toHaveLength(FLY_PROMPT_MAX);
    expect(opened[0]?.cut).toBe(true);
  });
});
