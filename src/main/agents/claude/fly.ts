/**
 * What Claude Code's hooks carry for Fly (sprint 7.1, P3; ADR 0003 amended), read here and nowhere else (ADR 0004).
 * Measured on 2.1.346 (sprint 7.1 Log, P2; the Fly brief's trial of 2026-12-11 on 2.1.345):
 * - `PermissionRequest` carries `tool_name`, the whole `tool_input` and `permission_suggestions`, an array of rules or
 *   mode changes (`addDirectories`, `setMode`) in the session's scope;
 * - `AskUserQuestion`'s `PreToolUse` and `PermissionRequest` carry `tool_input.questions`: each `question`, `header`,
 *   `options` (`label`, `description`) and `multiSelect`;
 * - `ExitPlanMode`'s carry `tool_input.plan`, the plan as Markdown, beside `planFilePath`, which is never read
 *   (`CLAUDE.md`: Claude Code's own files only as an ADR names);
 * - `TaskCreated` and `TaskCompleted` (only with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`) carry `task_id`, `task_subject`
 *   and `task_description`.
 * - `AskUserQuestion`'s `PostToolUse` carries `tool_response.answers`, an object keyed by each question's text with
 *   the answer as a string (`{"Which colour?": "Red"}`), beside `questions` and `annotations` (sprint 7.7, P12;
 *   measured in the e1 run of 2026-12-14 on 2.1.347, `pnpm e1 checks`' `fly-answers`). Only `answers` is read.
 * The payload is untrusted JSON: every field's shape is checked, and a dialog whose shape isn't known is left out, so
 * its card is an unknown kind with *Open* only.
 */
import type { TurnFrom } from '../../../shared/activity';
import {
  FLY_ANSWERS_MAX,
  type FlyAnswer,
  type FlyDialog,
  type FlyEvent,
  type FlyQuestion,
} from '../../../shared/fly';

const QUESTION_TOOL = 'AskUserQuestion';
const PLAN_TOOL = 'ExitPlanMode';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function questionsOf(input: unknown): FlyQuestion[] | undefined {
  if (!isRecord(input) || !Array.isArray(input['questions'])) return undefined;
  const out: FlyQuestion[] = [];
  for (const q of input['questions'] as unknown[]) {
    if (!isRecord(q) || typeof q['question'] !== 'string' || !Array.isArray(q['options'])) {
      return undefined;
    }
    const options: FlyQuestion['options'][number][] = [];
    for (const o of q['options'] as unknown[]) {
      if (!isRecord(o) || typeof o['label'] !== 'string') return undefined;
      options.push(
        typeof o['description'] === 'string'
          ? { label: o['label'], description: o['description'] }
          : { label: o['label'] },
      );
    }
    out.push({
      question: q['question'],
      ...(typeof q['header'] === 'string' ? { header: q['header'] } : {}),
      options,
      multiSelect: q['multiSelect'] === true,
    });
  }
  return out.length === 0 ? undefined : out;
}

/** The dialog a `PermissionRequest` (or a question's `PreToolUse`) asks, or undefined when its shape isn't known. */
export function flyDialog(hook: Readonly<Record<string, unknown>>): FlyDialog | undefined {
  const event = hook['hook_event_name'];
  const tool = hook['tool_name'];
  if (typeof tool !== 'string') return undefined;
  const input = hook['tool_input'];
  if (tool === QUESTION_TOOL) {
    if (event !== 'PermissionRequest' && event !== 'PreToolUse') return undefined;
    const questions = questionsOf(input);
    return questions === undefined ? undefined : { kind: 'question', questions };
  }
  if (event !== 'PermissionRequest') return undefined;
  if (tool === PLAN_TOOL) {
    const plan = isRecord(input) ? input['plan'] : undefined;
    return typeof plan === 'string' ? { kind: 'plan', plan } : undefined;
  }
  const suggestions = hook['permission_suggestions'];
  return {
    kind: 'permission',
    tool,
    input: JSON.stringify(input ?? {}, null, 2),
    ...(Array.isArray(suggestions) && suggestions.length > 0
      ? { suggestions: JSON.stringify(suggestions) }
      : {}),
  };
}

/**
 * The questions the user answered (sprint 7.7, P12), from `AskUserQuestion`'s `PostToolUse`: `tool_response.answers`
 * and nothing else of the response, each a question's text and a string answer. Undefined when there are none or the
 * shape isn't known.
 */
export function questionAnswers(hook: Readonly<Record<string, unknown>>): FlyAnswer[] | undefined {
  if (hook['hook_event_name'] !== 'PostToolUse' || hook['tool_name'] !== QUESTION_TOOL)
    return undefined;
  const response = hook['tool_response'];
  const answers = isRecord(response) ? response['answers'] : undefined;
  if (!isRecord(answers)) return undefined;
  const out: FlyAnswer[] = [];
  for (const [question, answer] of Object.entries(answers)) {
    if (typeof answer === 'string') out.push({ question, answer });
  }
  return out.length === 0 ? undefined : out.slice(-FLY_ANSWERS_MAX);
}

/** The Fly event a hook carries, if any. */
export function flyEvent(hook: Readonly<Record<string, unknown>>): FlyEvent | undefined {
  const event = hook['hook_event_name'];
  const answers = questionAnswers(hook); // 7.7, P12
  if (answers !== undefined) return { type: 'answers', answers };
  if (event === 'TaskCreated' || event === 'TaskCompleted') {
    const subject = hook['task_subject'];
    return typeof subject === 'string' && subject !== ''
      ? { type: 'task', done: event === 'TaskCompleted', subject }
      : undefined;
  }
  const dialog = flyDialog(hook);
  return dialog === undefined ? undefined : { type: 'dialog', dialog };
}

/**
 * Who started a turn (sprint 7.1, P3), from the same wrappers `turns.ts`' `shownPrompt` reads: the user, a message (another
 * session's, or Canopy's notice) with its sender's `from-name`, a background task's end, or a subagent's report.
 */
export function turnFrom(prompt: string): { readonly from: TurnFrom; readonly sender?: string } {
  const start = prompt.trimStart();
  if (start.startsWith('<cross-session-message')) {
    const sender = /from-name="([^"]*)"/.exec(start)?.[1];
    return sender === undefined ? { from: 'message' } : { from: 'message', sender };
  }
  if (start.startsWith('<task-notification>')) return { from: 'task' };
  if (start.startsWith('<agent-message')) return { from: 'subagent' };
  return { from: 'user' };
}
