import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  answerRequest,
  DENIED_MESSAGE,
  offeredRules,
  planFeedback,
  requestKey,
  suggestionText,
} from './answers';

type Hook = Readonly<Record<string, unknown>>;
type Fixture = Record<
  'permission' | 'question' | 'multiSelect' | 'twoQuestions' | 'plan',
  Hook & { tool_input: object }
>;
const fixture = JSON.parse(
  readFileSync(new URL('answers.fixture.json', import.meta.url), 'utf8'),
) as Fixture;
const hook = (name: keyof Fixture): Hook => fixture[name];

/** The decision a reply carries, parsed as Claude Code reads the hook's output. */
function decision(output: string | undefined): Record<string, unknown> {
  expect(output).toBeDefined();
  const parsed = JSON.parse(output ?? '') as {
    hookSpecificOutput: { hookEventName: string; decision: Record<string, unknown> };
  };
  expect(parsed.hookSpecificOutput.hookEventName).toBe('PermissionRequest');
  return parsed.hookSpecificOutput.decision;
}

describe('requestKey (P8)', () => {
  it('keys a request by its tool and whole input: the same input the same, another anew', () => {
    const key = requestKey(hook('question'));
    expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(requestKey({ ...hook('question'), hook_event_name: 'PreToolUse' })).toBe(key);
    expect(requestKey(hook('multiSelect'))).not.toBe(key);
    expect(requestKey({ hook_event_name: 'PermissionRequest' })).toBeUndefined();
  });
});

describe('a permission prompt (P4)', () => {
  const request = answerRequest(hook('permission'));

  it('offers each suggestion as a session rule with its words, and a mode only as accepting edits', () => {
    expect(request?.rules).toEqual([
      { index: 0, text: "Allow, and don't ask again this session: Bash(touch:*)" },
      { index: 1, text: 'Allow, and allow access to /w/project this session' },
      { index: 2, text: 'Allow, and accept edits this session' },
    ]);
    expect(
      suggestionText({ type: 'setMode', mode: 'auto', destination: 'session' }),
    ).toBeUndefined();
    expect(suggestionText({ type: 'setMode', mode: 'bypassPermissions' })).toBeUndefined();
    expect(suggestionText({ type: 'somethingNew' })).toBeUndefined();
    expect(offeredRules({ permission_suggestions: 'no' })).toEqual([]);
  });

  it('allows, denies with its message, and applies one rule in the session scope only', () => {
    expect(decision(request?.reply({ kind: 'allow' }))).toEqual({ behavior: 'allow' });
    expect(decision(request?.reply({ kind: 'deny' }))).toEqual({
      behavior: 'deny',
      message: DENIED_MESSAGE,
    });
    expect(decision(request?.reply({ kind: 'rule', index: 0 }))).toEqual({
      behavior: 'allow',
      updatedPermissions: [
        {
          type: 'addRules',
          rules: [{ toolName: 'Bash', ruleContent: 'touch:*' }],
          behavior: 'allow',
          destination: 'session',
        },
      ],
    });
  });

  it("never writes a rule to a settings file, whatever the suggestion's destination", () => {
    const local = answerRequest({
      ...hook('permission'),
      permission_suggestions: [
        {
          type: 'addRules',
          rules: [{ toolName: 'Bash', ruleContent: 'ls:*' }],
          behavior: 'allow',
          destination: 'localSettings',
        },
      ],
    });
    const updated = decision(local?.reply({ kind: 'rule', index: 0 }))['updatedPermissions'];
    expect(updated).toEqual([expect.objectContaining({ destination: 'session' })]);
  });

  it('refuses a choice it never offered', () => {
    expect(request?.reply({ kind: 'rule', index: 7 })).toBeUndefined();
    expect(request?.reply({ kind: 'approve' })).toBeUndefined();
    expect(request?.reply({ kind: 'answers', answers: [{ picks: ['Red'] }] })).toBeUndefined();
  });
});

describe('a question (P5)', () => {
  it('answers with the questions as given plus each answer, a pick or typed text', () => {
    const request = answerRequest(hook('question'));
    const input = fixture.question.tool_input;
    expect(decision(request?.reply({ kind: 'answers', answers: [{ picks: ['Blue'] }] }))).toEqual({
      behavior: 'allow',
      updatedInput: { ...input, answers: { 'Which colour?': 'Blue' } },
    });
    // P1 (d): free text reached Claude as given.
    const typed = decision(
      request?.reply({
        kind: 'answers',
        answers: [{ picks: [], typed: 'Teal, which I typed myself' }],
      }),
    );
    expect(typed['updatedInput']).toMatchObject({
      answers: { 'Which colour?': 'Teal, which I typed myself' },
    });
  });

  it('joins a multi-select\'s picks with ", ", and refuses two picks of a single one', () => {
    const multi = answerRequest(hook('multiSelect'));
    expect(
      decision(multi?.reply({ kind: 'answers', answers: [{ picks: ['Red', 'Blue'] }] }))[
        'updatedInput'
      ],
    ).toMatchObject({ answers: { 'Which colours?': 'Red, Blue' } });
    const single = answerRequest(hook('question'));
    expect(
      single?.reply({ kind: 'answers', answers: [{ picks: ['Red', 'Blue'] }] }),
    ).toBeUndefined();
  });

  it('sends every question of a card in one answer, and refuses one left out or a label not offered', () => {
    const two = answerRequest(hook('twoQuestions'));
    expect(
      decision(
        two?.reply({ kind: 'answers', answers: [{ picks: ['Blue'] }, { picks: ['Large'] }] }),
      )['updatedInput'],
    ).toMatchObject({ answers: { 'Which colour?': 'Blue', 'Which size?': 'Large' } });
    expect(two?.reply({ kind: 'answers', answers: [{ picks: ['Blue'] }] })).toBeUndefined();
    expect(
      two?.reply({ kind: 'answers', answers: [{ picks: ['Green'] }, { picks: ['Large'] }] }),
    ).toBeUndefined();
    expect(
      two?.reply({ kind: 'answers', answers: [{ picks: [] }, { picks: ['Large'] }] }),
    ).toBeUndefined();
  });
});

describe('a plan approval (P6)', () => {
  const request = answerRequest(hook('plan'));
  const input = fixture.plan.tool_input;

  it('approves with the input as given, which closes the approval (P1 (c)), and names `default` (T7-26)', () => {
    // With no mode, Claude Code returns to the mode before plan mode: `acceptEdits` after Shift+Tab from *Manual*.
    expect(decision(request?.reply({ kind: 'approve' }))).toEqual({
      behavior: 'allow',
      updatedInput: input,
      updatedPermissions: [{ type: 'setMode', mode: 'default', destination: 'session' }],
    });
  });

  it('approves and accepts edits for the session, never another mode', () => {
    expect(decision(request?.reply({ kind: 'approve-edits' }))).toEqual({
      behavior: 'allow',
      updatedInput: input,
      updatedPermissions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }],
    });
  });

  it('keeps planning with the feedback as its message', () => {
    expect(
      decision(request?.reply({ kind: 'keep-planning', feedback: '  Add a step first. ' })),
    ).toEqual({ behavior: 'deny', message: planFeedback('Add a step first.') });
    // Said as the user's: a bare message was read as a tool's text (the e1 run of 2026-12-15).
    expect(planFeedback(' Add a step first. ')).toMatch(
      /^The user did not approve this plan\..*\n\nAdd a step first\.$/s,
    );
    expect(request?.reply({ kind: 'keep-planning', feedback: '   ' })).toBeUndefined();
    expect(request?.reply({ kind: 'allow' })).toBeUndefined();
  });
});

describe('what Fly leaves to the terminal', () => {
  it("a hook other than PermissionRequest, a subagent's request, and a kind not known", () => {
    expect(answerRequest({ ...hook('permission'), hook_event_name: 'PreToolUse' })).toBeUndefined();
    expect(answerRequest({ ...hook('permission'), agent_id: 'a1' })).toBeUndefined();
    expect(
      answerRequest({
        hook_event_name: 'PermissionRequest',
        tool_name: 'ExitPlanMode',
        tool_input: {},
      }),
    ).toBeUndefined();
  });
});
