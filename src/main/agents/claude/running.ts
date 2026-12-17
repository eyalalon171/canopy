/**
 * The tools a session runs now (T7-21, #226), for Fly's pop-out band and the HUD's head while a turn is open. Read from
 * the hooks every session already sends (ADR 0003), here and nowhere else (ADR 0004); kept in memory for the open turn
 * only.
 *
 * Measured in the saved e1 runs of 2026-12-06 to 2026-12-16 (Claude Code 2.1.336–2.1.348; `pnpm e1 checks`'
 * `running-tool` after an upgrade):
 * - `PreToolUse`, `PostToolUse` and `PostToolUseFailure` each carry the call's `tool_use_id`, which pairs them;
 * - the hooks are sent async, so a quick call's `PostToolUse` can arrive before its `PreToolUse` (ToolSearch, 1 ms
 *   apart, the `tools-changed` run of 2026-12-14): a call that already ended is remembered and never shown;
 * - a call inside a subagent carries `agent_id`; a background subagent's calls come after the turn's `Stop` (the
 *   `background-agent` runs of 2026-12-07 to 2026-12-09), when no turn is open, and aren't shown;
 * - a call the user turned down gets no `PostToolUse`, and its thread goes on (*Keep planning* on `ExitPlanMode`, the
 *   `fly-answer` run of 2026-12-15); its `PermissionRequest` carries no `tool_use_id`. So a call that asked is marked
 *   by its tool's name, and its thread's next `PreToolUse` ends it;
 * - an Esc on a permission prompt sends no hook at all (the `dialogs` runs): the turn's end clears what's left.
 */
import { FLY_RUNNING_MAX, oneLine, type FlyRunningCall } from '../../../shared/fly';
import type { HookPayload } from './state';

interface Call {
  readonly call: FlyRunningCall;
  /** The subagent it runs in; '' for the session's own thread. */
  readonly thread: string;
  /** A permission prompt was shown for it. */
  asked: boolean;
}

/** The hook fields this reads beyond the state rule's. */
interface ToolHook extends HookPayload {
  readonly tool_use_id?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The absolute path a call names: a file's, a notebook's, or a search's folder. */
function pathOf(input: Record<string, unknown>): string | undefined {
  for (const key of ['file_path', 'notebook_path', 'path']) {
    const value = input[key];
    if (typeof value === 'string' && value.startsWith('/') && !value.includes('\0')) return value;
  }
  return undefined;
}

/** A call as Fly shows it: its tool, and a Bash command's first line, cut, or the path it names. */
export function runningCall(hook: HookPayload): FlyRunningCall | undefined {
  const tool = hook.tool_name;
  if (typeof tool !== 'string' || tool === '') return undefined;
  const input = isRecord(hook.tool_input) ? hook.tool_input : {};
  const agent = typeof hook.agent_id === 'string' ? { agent: true as const } : {};
  const command = input['command'];
  if (tool === 'Bash' && typeof command === 'string' && command.trim() !== '') {
    return { tool, command: oneLine(command), ...agent };
  }
  const path = pathOf(input);
  return path === undefined ? { tool, ...agent } : { tool, path, ...agent };
}

/** Follows one session's running tools. `report` gets them all, oldest first, each time they change. */
export class RunningTools {
  #open = false;
  /** By `tool_use_id`, in the order they started. */
  readonly #running = new Map<string, Call>();
  /** Calls whose `PostToolUse` came before their `PreToolUse`. */
  readonly #ended = new Set<string>();

  readonly #report: (calls: readonly FlyRunningCall[]) => void;

  // A plain field, not a parameter property: `pnpm e1 checks` runs this file with Node's type stripping.
  constructor(report: (calls: readonly FlyRunningCall[]) => void) {
    this.#report = report;
  }

  /** A turn opened. */
  open(): void {
    this.#clear();
    this.#open = true;
  }

  /** The turn ended, whatever ended it: nothing runs that Fly shows. */
  close(): void {
    this.#open = false;
    this.#clear();
  }

  hook(payload: HookPayload): void {
    if (!this.#open) return;
    const hook = payload as ToolHook;
    const id = typeof hook.tool_use_id === 'string' ? hook.tool_use_id : undefined;
    const thread = typeof hook.agent_id === 'string' ? hook.agent_id : '';
    switch (hook.hook_event_name) {
      case 'PreToolUse': {
        if (id === undefined) return;
        if (this.#ended.delete(id)) return;
        const call = runningCall(hook);
        // The thread's call that asked and got no `PostToolUse` was turned down: the thread has moved on.
        let changed = this.#drop((c) => c.thread === thread && c.asked);
        if (call !== undefined && !this.#running.has(id)) {
          this.#running.set(id, { call, thread, asked: false });
          while (this.#running.size > FLY_RUNNING_MAX) {
            const oldest = this.#running.keys().next().value;
            if (oldest === undefined) break;
            this.#running.delete(oldest);
          }
          changed = true;
        }
        if (changed) this.#send();
        return;
      }
      case 'PermissionRequest': {
        let latest: Call | undefined;
        for (const c of this.#running.values()) {
          if (c.thread === thread && c.call.tool === hook.tool_name) latest = c;
        }
        if (latest !== undefined) latest.asked = true;
        return;
      }
      case 'PostToolUse':
      case 'PostToolUseFailure':
        if (id === undefined) return;
        if (this.#running.delete(id)) this.#send();
        else this.#ended.add(id);
        return;
      default:
        return;
    }
  }

  #drop(match: (call: Call) => boolean): boolean {
    let dropped = false;
    for (const [id, c] of this.#running) {
      if (match(c)) {
        this.#running.delete(id);
        dropped = true;
      }
    }
    return dropped;
  }

  #clear(): void {
    this.#ended.clear();
    if (this.#running.size === 0) return;
    this.#running.clear();
    this.#send();
  }

  #send(): void {
    this.#report([...this.#running.values()].map((c) => c.call));
  }
}
