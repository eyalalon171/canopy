/**
 * The file a Claude Code tool call is about to edit (sprint 5.12, P2), read from its `PreToolUse` hook, for Canopy's
 * ownership warnings. The hooks reference documents `Edit` and `Write` with `tool_input.file_path`, always absolute;
 * `NotebookEdit` takes `notebook_path` (Claude Code 2.1.345), and there is no `MultiEdit` tool any more. `pnpm e1
 * checks`' `edit-paths` measures all three after an upgrade. An edit through `Bash` (`sed`, a script) names no file.
 */
import type { HookPayload } from './state';

/** Each tool that edits a file, and the key of its input that names it. */
export const EDIT_TOOLS: Readonly<Record<string, string>> = {
  Edit: 'file_path',
  Write: 'file_path',
  NotebookEdit: 'notebook_path',
};

/** The absolute path a `PreToolUse` hook's edit names; undefined for another hook, another tool, or no such path. */
export function editedPath(hook: HookPayload): string | undefined {
  if (hook.hook_event_name !== 'PreToolUse' || hook.tool_name === undefined) return undefined;
  const key = Object.hasOwn(EDIT_TOOLS, hook.tool_name) ? EDIT_TOOLS[hook.tool_name] : undefined;
  const input = hook.tool_input;
  if (key === undefined || typeof input !== 'object' || input === null) return undefined;
  const path = (input as Record<string, unknown>)[key];
  return typeof path === 'string' && path.startsWith('/') && !path.includes('\0')
    ? path
    : undefined;
}
