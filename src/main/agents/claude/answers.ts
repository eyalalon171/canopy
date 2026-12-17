/**
 * Answering Claude Code's dialogs from Fly (sprint 7.2; ADR 0026), read and built here and nowhere else (ADR 0004).
 * Every kind is answered by the reply of a synchronous `PermissionRequest` hook (the Fly brief, rule (b)), as measured
 * on 2.1.347 (sprint 7.2 Log, P1):
 * - a permission prompt: `allow`, `deny`, or `allow` with one of the request's own `permission_suggestions` in
 *   `updatedPermissions`, its `destination` always `session` (no settings file is written);
 * - a question (`AskUserQuestion`): `allow` with `updatedInput`, the questions as given plus `answers`, each question's
 *   text to a string. A typed answer is taken as given; a multi-select's picks are joined with ", " (P1 (d));
 * - a plan approval (`ExitPlanMode`): `allow` with `updatedInput`, the input as given (without it the approval stays
 *   on screen, P1 (c)), and a session `setMode` to `default`; the same with `acceptEdits` in its place; or `deny` with
 *   the user's feedback as its message, which keeps Claude planning.
 * A suggestion that would switch the session to any other mode (auto, bypass) is never offered: a session's mode is
 * its repo's (sprint 7.5).
 */
import { createHash } from 'node:crypto';

import {
  FLY_FEEDBACK_MAX_BYTES,
  FLY_TYPED_MAX,
  isPlainText,
  type FlyChoice,
  type FlyDialog,
  type FlyRule,
} from '../../../shared/fly';
import type { AgentRequest } from '../adapter';
import { flyDialog } from './fly';
import { screenRequest } from './screen'; // sprint 7.4

/** The one mode a card may switch a session to (P4, P6): accepting edits, never auto or bypass. */
const OFFERED_MODE = 'acceptEdits';

/**
 * The mode a plain *Approve* puts a session in (T7-26): the terminal's *Yes, manually approve edits*. Named, as an
 * `allow` with no mode returns the session to the mode it had before plan mode: the task's trial on 2.1.348, in a
 * session started in *Manual* and put in plan mode with Shift+Tab, which passes `acceptEdits` on the way, wrote twice
 * with no request. It never widens a mode.
 */
const APPROVED_MODE = 'default';

/** The message Claude gets when the user denies a permission from Fly. */
export const DENIED_MESSAGE = 'The user denied this from Canopy.';

/**
 * The message Claude gets with a plan sent back from Fly (P6), said as the user's answer. A deny's `message` reaches
 * Claude as the tool's result: the e1 run of 2026-12-15 (2.1.347) sent the bare feedback, and Claude set it aside as
 * text from a tool, not the user, and asked again with the same plan.
 */
export function planFeedback(feedback: string): string {
  return `The user did not approve this plan. They answered from Canopy, the app this session runs in, and asked for this change:\n\n${feedback.trim()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The exact request a dialog asks (P8): its tool and its whole input, hashed. A question's `PreToolUse` and its
 * `PermissionRequest` carry the same input, so they key the same; a new request with another input keys anew.
 */
export function requestKey(hook: Readonly<Record<string, unknown>>): string | undefined {
  const tool = hook['tool_name'];
  if (typeof tool !== 'string') return undefined;
  return createHash('sha256')
    .update(`${tool}\0${JSON.stringify(hook['tool_input'] ?? {})}`)
    .digest('base64url')
    .slice(0, 32);
}

/** A rule's words, as the terminal writes a permission rule: `Bash(touch:*)`, or the tool alone. */
function ruleText(rule: unknown): string | undefined {
  if (!isRecord(rule) || typeof rule['toolName'] !== 'string') return undefined;
  const content = rule['ruleContent'];
  return typeof content === 'string' && content !== ''
    ? `${rule['toolName']}(${content})`
    : rule['toolName'];
}

/**
 * A suggestion's words on its button (P4), or undefined when it isn't offered: a mode other than accepting edits, a
 * kind not measured, or a shape not known.
 */
export function suggestionText(suggestion: unknown): string | undefined {
  if (!isRecord(suggestion)) return undefined;
  switch (suggestion['type']) {
    case 'addRules': {
      if (suggestion['behavior'] !== 'allow' || !Array.isArray(suggestion['rules']))
        return undefined;
      const rules = suggestion['rules'].map(ruleText);
      if (rules.length === 0 || rules.some((r) => r === undefined)) return undefined;
      return `Allow, and don't ask again this session: ${rules.join(', ')}`;
    }
    case 'addDirectories': {
      const dirs = suggestion['directories'];
      if (!Array.isArray(dirs) || dirs.length === 0 || dirs.some((d) => typeof d !== 'string')) {
        return undefined;
      }
      return `Allow, and allow access to ${dirs.join(', ')} this session`;
    }
    case 'setMode':
      // 7.1's P2: a `setMode` is what it is, never inside a plain "don't ask again".
      return suggestion['mode'] === OFFERED_MODE
        ? 'Allow, and accept edits this session'
        : undefined;
    default:
      return undefined;
  }
}

/** The session rules a permission request offers (P4), each by its index in `permission_suggestions`. */
export function offeredRules(hook: Readonly<Record<string, unknown>>): FlyRule[] {
  const suggestions = hook['permission_suggestions'];
  if (!Array.isArray(suggestions)) return [];
  const rules: FlyRule[] = [];
  suggestions.forEach((suggestion, index) => {
    const text = suggestionText(suggestion);
    if (text !== undefined) rules.push({ index, text });
  });
  return rules;
}

function output(decision: Record<string, unknown>): string {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PermissionRequest', decision },
  });
}

/** One question's answer as Claude gets it (P5), or undefined when it isn't one the question takes. */
function questionAnswer(
  question: Extract<FlyDialog, { kind: 'question' }>['questions'][number],
  picks: readonly string[],
  typed: string | undefined,
): string | undefined {
  const labels = new Set(question.options.map((o) => o.label));
  if (picks.some((p) => !labels.has(p)) || new Set(picks).size !== picks.length) return undefined;
  if (!question.multiSelect && picks.length > 1) return undefined;
  const text = typed?.trim();
  if (text !== undefined && text !== '' && !isPlainText(text, 4 * FLY_TYPED_MAX)) return undefined;
  if (text !== undefined && text.length > FLY_TYPED_MAX) return undefined;
  const parts = [...picks, ...(text === undefined || text === '' ? [] : [text])];
  return parts.length === 0 ? undefined : parts.join(', ');
}

/**
 * The request a waiting `PermissionRequest` hook holds (P2), or undefined when Fly can't answer it: a kind not known,
 * which keeps *Open* only, and the hook then returns at once with no decision.
 */
export function answerRequest(hook: Readonly<Record<string, unknown>>): AgentRequest | undefined {
  if (hook['hook_event_name'] !== 'PermissionRequest') return undefined;
  // A subagent's request (sprint 1.6: it carries `agent_id`) was never answered by a hook in a trial: the terminal's.
  if (hook['agent_id'] !== undefined) return undefined;
  const dialog = flyDialog(hook);
  const key = requestKey(hook);
  if (dialog === undefined || key === undefined) return undefined;
  const input = isRecord(hook['tool_input']) ? hook['tool_input'] : {};
  const suggestions = Array.isArray(hook['permission_suggestions'])
    ? (hook['permission_suggestions'] as unknown[])
    : [];
  const rules = dialog.kind === 'permission' ? offeredRules(hook) : [];
  const reply = (choice: FlyChoice): string | undefined => {
    switch (dialog.kind) {
      case 'permission':
        if (choice.kind === 'allow') return output({ behavior: 'allow' });
        if (choice.kind === 'deny') return output({ behavior: 'deny', message: DENIED_MESSAGE });
        if (choice.kind === 'rule' && rules.some((r) => r.index === choice.index)) {
          const suggestion = suggestions[choice.index] as Record<string, unknown>;
          return output({
            behavior: 'allow',
            updatedPermissions: [{ ...suggestion, destination: 'session' }],
          });
        }
        return undefined;
      case 'question': {
        if (choice.kind !== 'answers' || choice.answers.length !== dialog.questions.length) {
          return undefined;
        }
        const answers: Record<string, string> = {};
        for (const [i, question] of dialog.questions.entries()) {
          const given = choice.answers[i];
          const answer =
            given === undefined ? undefined : questionAnswer(question, given.picks, given.typed);
          if (answer === undefined) return undefined;
          answers[question.question] = answer;
        }
        return output({ behavior: 'allow', updatedInput: { ...input, answers } });
      }
      case 'plan':
        if (choice.kind === 'approve' || choice.kind === 'approve-edits') {
          const mode = choice.kind === 'approve' ? APPROVED_MODE : OFFERED_MODE;
          return output({
            behavior: 'allow',
            updatedInput: input,
            updatedPermissions: [{ type: 'setMode', mode, destination: 'session' }],
          });
        }
        if (
          choice.kind === 'keep-planning' &&
          isPlainText(choice.feedback, FLY_FEEDBACK_MAX_BYTES) &&
          choice.feedback.trim() !== ''
        ) {
          return output({ behavior: 'deny', message: planFeedback(choice.feedback) });
        }
        return undefined;
    }
  };
  // Sprint 7.4 (P4): the screen reads the same payload, the request alone.
  return { dialog, key, rules, reply, screen: (worktree) => screenRequest(hook, worktree) };
}
