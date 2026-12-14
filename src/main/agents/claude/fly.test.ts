import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { flyDialog, flyEvent, questionAnswers } from './fly';

type Hook = Record<string, unknown> & {
  readonly tool_input: Record<string, unknown> & { readonly plan?: string };
  readonly permission_suggestions?: unknown[];
};
const fixture = JSON.parse(
  readFileSync(new URL('fly.fixture.json', import.meta.url), 'utf8'),
) as Record<'permission' | 'question' | 'questionPreToolUse' | 'plan', Hook> &
  Record<'taskCreated' | 'taskCompleted' | 'questionAnswers', Record<string, unknown>>;

// Sprint 7.1 (P3): the hooks P2 measured on 2.1.346, cut to what Fly reads.
describe('flyEvent (sprint 7.1, P3)', () => {
  it('reads a permission prompt: the tool, its whole input and its suggestions', () => {
    const dialog = flyDialog(fixture.permission);
    expect(dialog).toEqual({
      kind: 'permission',
      tool: 'Bash',
      input: JSON.stringify(fixture.permission.tool_input, null, 2),
      suggestions: JSON.stringify(fixture.permission.permission_suggestions),
    });
  });

  it('reads a question from its PermissionRequest and from its PreToolUse alike', () => {
    const expected = {
      kind: 'question',
      questions: [
        {
          question: 'Which colour?',
          header: 'Colour',
          options: [
            { label: 'Red', description: 'Choose red' },
            { label: 'Blue', description: 'Choose blue' },
          ],
          multiSelect: false,
        },
      ],
    };
    expect(flyDialog(fixture.question)).toEqual(expected);
    expect(flyDialog(fixture.questionPreToolUse)).toEqual(expected);
  });

  it("reads a plan approval's text from the payload's plan, and never its planFilePath", () => {
    const dialog = flyDialog(fixture.plan);
    expect(dialog).toEqual({ kind: 'plan', plan: fixture.plan.tool_input.plan });
    expect(JSON.stringify(dialog)).not.toContain('planFilePath');
    expect(JSON.stringify(dialog)).not.toContain('.claude/plans');
  });

  it('reads a task made and a task done by its subject', () => {
    expect(flyEvent(fixture.taskCreated)).toEqual({
      type: 'task',
      done: false,
      subject: 'Say hi',
    });
    expect(flyEvent(fixture.taskCompleted)).toEqual({
      type: 'task',
      done: true,
      subject: 'Say hi',
    });
  });

  it("leaves out what it can't read, so the card is an unknown kind", () => {
    // A question whose shape changed, a plan with no text, a tool's PreToolUse, a hook with no tool.
    expect(
      flyDialog({
        hook_event_name: 'PermissionRequest',
        tool_name: 'AskUserQuestion',
        tool_input: { questions: [{ text: 'Which?' }] },
      }),
    ).toBeUndefined();
    expect(
      flyDialog({
        hook_event_name: 'PermissionRequest',
        tool_name: 'ExitPlanMode',
        tool_input: {},
      }),
    ).toBeUndefined();
    expect(
      flyDialog({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'ls' },
      }),
    ).toBeUndefined();
    expect(flyEvent({ hook_event_name: 'Stop' })).toBeUndefined();
    expect(flyEvent({ hook_event_name: 'TaskCreated', task_subject: 3 })).toBeUndefined();
  });

  it('a permission prompt with no suggestions carries none, and a missing input is an empty object', () => {
    expect(flyDialog({ hook_event_name: 'PermissionRequest', tool_name: 'WebFetch' })).toEqual({
      kind: 'permission',
      tool: 'WebFetch',
      input: '{}',
    });
  });
});

// Sprint 7.7 (P12): the answers to a question, from its PostToolUse as the e1 checks run of 2026-12-14 measured it.
describe('questionAnswers (sprint 7.7, P12)', () => {
  it("reads each question's answer from tool_response.answers, as an answers event", () => {
    expect(flyEvent(fixture.questionAnswers)).toEqual({
      type: 'answers',
      answers: [{ question: 'Which colour?', answer: 'Red' }],
    });
  });

  it('reads nothing else of the response, and nothing from another tool or event', () => {
    const response = {
      questions: [{ question: 'Which colour?' }],
      answers: { 'Which colour?': 'Red', 'Odd?': 3 },
      annotations: { 'Which colour?': { notes: 'private' } },
    };
    expect(
      questionAnswers({
        hook_event_name: 'PostToolUse',
        tool_name: 'AskUserQuestion',
        tool_response: response,
      }),
    ).toEqual([{ question: 'Which colour?', answer: 'Red' }]);
    expect(
      questionAnswers({
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_response: response,
      }),
    ).toBeUndefined();
    expect(
      questionAnswers({
        hook_event_name: 'PreToolUse',
        tool_name: 'AskUserQuestion',
        tool_response: response,
      }),
    ).toBeUndefined();
    expect(
      questionAnswers({
        hook_event_name: 'PostToolUse',
        tool_name: 'AskUserQuestion',
        tool_response: { answers: [] },
      }),
    ).toBeUndefined();
  });
});
