/**
 * A record per turn (sprint 5.19, P2; ADR 0025), built from the hooks every session already sends (ADR 0003) and the
 * status line's cost (ADR 0011). No transcript is read and no model runs.
 *
 * Measured in the e1 runs of 2026-12-09 to 2026-12-13 (Claude Code 2.1.340–2.1.346; `pnpm e1 checks`' `turn-fields`
 * after an upgrade): every hook of a turn carries the same `prompt_id`; `Stop` carries the reply as
 * `last_assistant_message`, beside `background_tasks`; an Esc fires no hook, and the state rule ends that turn from the
 * registry (`state.ts`). A turn opens at a `UserPromptSubmit` while none is open, and everything until its end counts
 * to it: a message joining a running turn submits a prompt of its own, which doesn't start another.
 *
 * T7-66, measured in e1's `queued-prompt` (2.1.353, 2026-12-19): a prompt typed while a turn runs is submitted at once,
 * with the running turn's `prompt_id`. During a tool call it joins that turn: the tool's `PostToolUse` follows, and the
 * turn's one `Stop` answers it. Typed while the turn only replies, Claude Code runs it after: the turn's `Stop`, then a
 * `Stop` with a `prompt_id` of its own and no `UserPromptSubmit` before it. So such a prompt waits, and opens a turn at
 * the first hook of a `prompt_id` no turn had, unless a tool's result in its own turn came after it.
 */
import { randomUUID } from 'node:crypto';

import {
  firstLine,
  type ToolCount,
  type TurnEnding,
  type TurnFrom,
  type TurnRecord,
} from '../../../shared/activity';
import { FLY_PROMPT_MAX, type FlyTurnOpened } from '../../../shared/fly'; // sprint 7.7, P12
import { API_SERVER_NAME } from './commands';
import { editedPath } from './edits';
import { turnFrom } from './fly'; // sprint 7.1
import { hasBackgroundWork, type HookPayload } from './state';

/** The fields a turn reads beyond the state rule's. */
interface TurnHook extends HookPayload {
  readonly prompt_id?: string;
  readonly last_assistant_message?: string;
}

/** The session API's tools, as Claude Code names them: `mcp__canopy__<tool>`. */
const API_PREFIX = `mcp__${API_SERVER_NAME}__`;

interface Tally {
  count: number;
  failed: number;
  inAgents: number;
}

interface Open {
  readonly id: string;
  readonly promptId: string | undefined;
  readonly startedAt: number;
  readonly prompt: string;
  /** Who started it (sprint 7.1). */
  readonly from: ReturnType<typeof turnFrom>;
  readonly conversation: string;
  /** The conversation's cost when the turn opened; undefined when unknown. */
  readonly costAtStart: number | undefined;
  readonly tools: Map<string, Tally>;
  readonly files: Set<string>;
}

/** A prompt submitted while a turn was open (T7-66), as typed, and that turn's id. */
interface Queued {
  readonly prompt: string;
  readonly during: string;
}

/** The hooks that carry a turn's `prompt_id` and count to it; a queued prompt's turn opens at the first (T7-66). */
const TURN_HOOKS: ReadonlySet<string> = new Set([
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'Stop',
  'StopFailure',
]);

/** A turn that ended, kept until the next opens: a later cost report or `Stop` updates it. */
interface Ended {
  readonly open: Open;
  record: TurnRecord;
}

/**
 * A turn's prompt as *Activity* shows it: the line the user typed, or what woke the session in place of one. Claude
 * Code submits these itself (`state.ts`, `MACHINE_PROMPTS`): another session's message or a notice from Canopy in its
 * `<cross-session-message>` wrapper, whose first line inside is the text and whose `from-name` the receiver shows
 * (`inbox.ts`); a background task's end; a subagent's report.
 */
export function shownPrompt(prompt: string): string {
  const start = prompt.trimStart();
  if (start.startsWith('<cross-session-message')) {
    const from = /from-name="([^"]*)"/.exec(start)?.[1] ?? 'session';
    const text = firstLine(start.slice(start.indexOf('>') + 1));
    return `Message from @${from}: ${text}`;
  }
  if (start.startsWith('<task-notification>')) return 'A background task ended';
  if (start.startsWith('<agent-message')) return "A subagent's report";
  return firstLine(prompt);
}

/** A turn as it opened, for Fly (P12): the user's prompt whole up to `FLY_PROMPT_MAX`, or who else started it. */
export function opened(
  turnId: string,
  prompt: string,
  from: { readonly from: TurnFrom; readonly sender?: string },
): FlyTurnOpened {
  if (from.from !== 'user') return { turnId, ...from };
  const cut = prompt.length > FLY_PROMPT_MAX;
  return {
    turnId,
    from: 'user',
    prompt: cut ? prompt.slice(0, FLY_PROMPT_MAX) : prompt,
    ...(cut ? { cut: true as const } : {}),
  };
}

function tally(map: Map<string, Tally>, name: string): Tally {
  let entry = map.get(name);
  if (entry === undefined) {
    entry = { count: 0, failed: 0, inAgents: 0 };
    map.set(name, entry);
  }
  return entry;
}

function counts(map: Map<string, Tally>, api: boolean): ToolCount[] {
  const out: ToolCount[] = [];
  for (const [name, t] of map) {
    if (name.startsWith(API_PREFIX) !== api) continue;
    out.push({
      name: api ? name.slice(API_PREFIX.length) : name,
      count: t.count,
      ...(t.failed > 0 ? { failed: t.failed } : {}),
      ...(t.inAgents > 0 ? { inAgents: t.inAgents } : {}),
    });
  }
  return out;
}

/** Follows one session's turns. `report` gets each record, and again under its id when it changes. */
export class TurnTracker {
  /** The conversation the next turn is in, set by the watcher as it follows switches. */
  conversation = '';
  #open: Open | undefined;
  #ended: Ended | undefined;
  /** Prompts submitted while a turn was open, that no tool's result joined to it (T7-66). */
  #queued: Queued[] = [];
  /** The last cost the status line reported, per conversation. */
  readonly #costs = new Map<string, number>();
  /**
   * Sprint 7.7 (P12): told each turn as it opens, with the user's whole prompt, for Fly's *You asked*. Kept in main's
   * memory only: the record keeps the first line, as *Activity* writes it.
   */
  started: ((opened: FlyTurnOpened) => void) | undefined;

  constructor(
    private readonly report: (record: TurnRecord) => void,
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = randomUUID,
  ) {}

  /** A hook of the conversation the session holds now. */
  hook(hook: HookPayload): void {
    const event = hook as TurnHook;
    if (this.#open === undefined) this.#startQueued(event);
    switch (event.hook_event_name) {
      case 'UserPromptSubmit':
        if (this.#open === undefined) this.#start(event);
        else if (typeof event.prompt === 'string') {
          this.#queued.push({ prompt: event.prompt, during: this.#open.id });
        }
        return;
      case 'PreToolUse': {
        const open = this.#open;
        if (open === undefined || event.tool_name === undefined) return;
        const entry = tally(open.tools, event.tool_name);
        entry.count += 1;
        if (event.agent_id !== undefined) entry.inAgents += 1;
        const path = editedPath(event);
        if (path !== undefined) open.files.add(path);
        return;
      }
      case 'PostToolUse':
        this.#joined();
        return;
      case 'PostToolUseFailure':
        this.#joined();
        if (this.#open !== undefined && event.tool_name !== undefined) {
          tally(this.#open.tools, event.tool_name).failed += 1;
        }
        return;
      case 'Stop': {
        const reply =
          typeof event.last_assistant_message === 'string'
            ? event.last_assistant_message
            : undefined;
        const ending: TurnEnding = hasBackgroundWork(event) ? 'background' : 'done';
        if (this.#open !== undefined) {
          this.#end(ending, reply);
          return;
        }
        // The state rule ended it a moment before (the registry can lead `Stop` by tens of milliseconds): the agent's
        // word and its reply update that record.
        const ended = this.#ended;
        if (
          ended !== undefined &&
          ended.record.ending === 'stopped' &&
          event.prompt_id !== undefined &&
          event.prompt_id === ended.open.promptId
        ) {
          this.#update(ended, { ending, ...(reply === undefined ? {} : { reply }) });
        }
        return;
      }
      case 'StopFailure':
        if (this.#open !== undefined) this.#end('failed', undefined);
        return;
      case 'SessionEnd':
        if (event.reason !== 'resume' && event.reason !== 'clear') this.exit();
        return;
      default:
        return;
    }
  }

  /** The session switched to a new, empty conversation (`/clear`, a new launch): it has cost nothing yet. */
  newConversation(conversation: string): void {
    this.#queued = [];
    this.#costs.set(conversation, 0);
  }

  /** The status line's cost for `conversation` (ADR 0011). An ended turn's spend follows it until the next opens. */
  cost(conversation: string, costUsd: number): void {
    this.#costs.set(conversation, costUsd);
    const ended = this.#ended;
    if (ended === undefined || ended.open.conversation !== conversation) return;
    const spend = this.#spend(ended.open);
    if (spend !== undefined && spend !== ended.record.spendUsd) {
      this.#update(ended, { spendUsd: spend });
    }
  }

  /** The state rule ended the turn with no word from the agent (an Esc). */
  stateEnded(): void {
    // Only a turn it ends drops the prompts queued in it: the light ends at every `Stop` too, before a queued one runs.
    if (this.#open === undefined) return;
    this.#queued = [];
    this.#end('stopped', undefined);
  }

  /** The process ended. */
  exit(): void {
    this.#queued = [];
    if (this.#open !== undefined) this.#end('exited', undefined);
  }

  /** A prompt submitted before a tool's result in its own turn joined that turn (T7-66). */
  #joined(): void {
    const open = this.#open;
    if (open !== undefined) this.#queued = this.#queued.filter((q) => q.during !== open.id);
  }

  /**
   * A prompt queued during the last turn runs now (T7-66): a turn's hook with a `prompt_id` the last turn didn't have
   * opens its turn, from when the last one ended.
   */
  #startQueued(event: TurnHook): void {
    const queued = this.#queued[0];
    if (
      queued === undefined ||
      !TURN_HOOKS.has(event.hook_event_name) ||
      event.prompt_id === undefined ||
      event.prompt_id === this.#ended?.open.promptId
    ) {
      return;
    }
    this.#queued.shift();
    this.#start(
      { ...event, prompt: queued.prompt, prompt_id: event.prompt_id },
      this.#ended?.record.endedAt,
    );
  }

  #start(event: TurnHook, startedAt = this.now()): void {
    if (event.hook_event_name === 'UserPromptSubmit') this.#queued = [];
    this.#ended = undefined;
    const open: Open = {
      id: this.newId(),
      promptId: event.prompt_id,
      startedAt,
      prompt: typeof event.prompt === 'string' ? shownPrompt(event.prompt) : '',
      from: turnFrom(typeof event.prompt === 'string' ? event.prompt : ''),
      conversation: this.conversation,
      costAtStart: this.#costs.get(this.conversation),
      tools: new Map(),
      files: new Set(),
    };
    this.#open = open;
    this.started?.(
      opened(open.id, typeof event.prompt === 'string' ? event.prompt : '', open.from),
    );
  }

  #spend(open: Open): number | undefined {
    const now = this.#costs.get(open.conversation);
    if (now === undefined || open.costAtStart === undefined) return undefined;
    return Math.max(0, Math.round((now - open.costAtStart) * 1e6) / 1e6);
  }

  #end(ending: TurnEnding, reply: string | undefined): void {
    const open = this.#open;
    if (open === undefined) return;
    this.#open = undefined;
    const spend = this.#spend(open);
    const record: TurnRecord = {
      id: open.id,
      startedAt: open.startedAt,
      endedAt: this.now(),
      prompt: open.prompt,
      ...(reply === undefined ? {} : { reply }),
      tools: counts(open.tools, false),
      calls: counts(open.tools, true),
      files: [...open.files],
      ...(spend === undefined ? {} : { spendUsd: spend }),
      ending,
      ...open.from, // 7.1
    };
    this.#ended = { open, record };
    this.report(record);
  }

  #update(ended: Ended, change: Partial<TurnRecord>): void {
    ended.record = { ...ended.record, ...change };
    this.report(ended.record);
  }
}
