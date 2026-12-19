/**
 * `pnpm e1 checks` (sprint 2.7): every Claude Code behaviour Canopy depends on beyond E1's transitions, each measured
 * once in a sprint's trial, re-checked against the real `claude`.
 *
 * A **scenario** (`checks-run.ts`) drives one or more short sessions and records hooks, registry reads, status line
 * reports and **marks** (when the harness acted, which ids and pids it used). A **check** scores a scenario's
 * recording. Scoring is pure, so a saved run can be re-scored (`pnpm e1 analyze <run dir>`) and every check is
 * unit-tested against recordings cut from a real run.
 */
// Sprint 2.12: the adapter's own reading of a publish, as `state.ts` is its own rule. It has no imports either.
import { publishedArtifact } from '../../../src/main/agents/claude/artifacts.ts';
// T2-29: what a `SessionStart` says of the conversation, as the adapter reads it. No imports either.
import { conversationStart } from '../../../src/main/agents/claude/conversation.ts';
// Sprint 5.12: the path an edit names, as the adapter reads it for the ownership warning. A type import only.
import { editedPath } from '../../../src/main/agents/claude/edits.ts';
// Sprint 7.1: Fly's reading of a dialog, a task and a turn's start, as the adapter reads them. Type imports only.
import { flyDialog, flyEvent, turnFrom } from '../../../src/main/agents/claude/fly.ts';
// T7-21: the running tools as the adapter follows them, its `shared/fly` import through `resolve-ts.ts`.
import { RunningTools } from '../../../src/main/agents/claude/running.ts';
import type { FlyRunningCall } from '../../../src/shared/fly.ts';
import type { ReceivedEvent, ReceivedStatus } from './listener.ts';
import type { RegistryRecord } from './registry.ts';
import {
  advance,
  fromSubagent,
  hasBackgroundWork as hasRunning,
  HELD_IDLE_MS,
  heldIdleEndsTurn,
  INITIAL_RULE_STATE,
  isArtifactWatch,
  isUserPrompt,
  toolCall,
  type HookPayload,
  type RuleState,
  type Signal,
  type SignalState,
} from './state.ts';
// Sprint 5.8: Canopy's own reading of `gh` and `glab`, run directly with Node's type stripping (its other imports are
// types only).
import {
  namedIssueFrom,
  parseIssues,
  problemFrom,
  type RunResult,
} from '../../../src/main/issues/cli.ts';
import type { IssueRemote } from '../../../src/main/issues/remote.ts';
import { mergeArgs, openArgs, readyArgs, viewArgs } from '../../../src/main/issues/merge.ts'; // sprint 7.4

export const SCENARIOS = [
  'resume',
  'switch',
  'statusline',
  'background',
  'dialogs',
  'flags',
  // Sprint 1.6.
  'background-agent',
  'esc-early',
  // Sprint 2.9: what Claude's prompt makes of a dropped path.
  'paste',
  // Sprint 2.11: the status line's `pr`, and where a session compacts on its own.
  'pr',
  'autocompact',
  // Sprint 5.8: what `gh` and `glab` print for a repo's issues. No `claude` and no tokens.
  'issues',
  // Sprint 5.3: the workflow plugin, loaded with --plugin-dir.
  'plugin-loads',
  'plugin-survives',
  // Sprint 5.2: when typed text reaches the input, for a prompt started from the plan.
  'ready',
  // Sprint 2.12: a published artifact, and the watch it arms. Live only when asked (`LIVE_ONLY`).
  'artifact',
  // Sprint 5.4: the session API, passed with --mcp-config, and a session's name and inbox.
  'session-api',
  'session-name',
  // T2-26: which `env` a session runs with, from its settings files and its launch environment. No prompt.
  'settings-env',
  // Sprint 5.6: messages posted to a session's inbox, as the adapter posts them.
  'inbox-post',
  // Sprint 5.14: a subagent's report in a session a message started, submitted as a prompt the user didn't type.
  'subagent-handback',
  // Sprint 5.12: the file each edit tool names at its `PreToolUse`, for the ownership warning.
  'edit-paths',
  // Sprint 5.21: an ask's first command as `claude`'s own prompt argument, after a `--`.
  'prompt-argument',
  // T1-18: the folder-trust prompt, read from the output for *needs you*. No prompt.
  'trust',
  // Sprint 7.3: Canopy's own session, in a folder of its own that isn't a git repo, resumed after a restart.
  'canopy',
  // T5-66: whether `gh`, run with Canopy's environment, records telemetry. No `claude`, no login, no tokens.
  'gh-telemetry',
  // Sprint 7.4 (P7): the flags and fields a full-auto lead's `merge` passes `gh` and `glab`, from their help. No login.
  'gh-merge',
  // Sprint 7.4 (P1 (b), P5): a lead in auto mode answers Canopy's notice of a worker's dialog with `propose`. One turn.
  'lead-propose',
  // T5-96: a session's tool list once the session API's tools change, live and across a resume.
  'tools-changed',
  // Sprint 7.5: the permission mode a repo's sessions start in, read from the footer. No prompt, no tokens.
  'permission-mode',
  // Sprint 7.1: what Fly's cards and feed read, from a permission prompt, a question and the task tools' hooks.
  'fly-dialogs',
  // T7-6: a plan approval, its plan file saved in the session's folder by `plansDirectory` in its own `--settings`;
  // in *Manual* put in plan mode with Shift+Tab, as `fly-approve`'s (T7-29).
  'fly-plan',
  // Sprint 7.2: Fly's answers, the shipped way: the answering hook, Canopy's listener, the adapter's replies and send.
  'fly-answer',
  // T5-116: the ask line, appended to the system prompt with `--append-system-prompt`. Four short turns.
  'ask-line',
  // Sprint 7.8: Claude's redraw after a resize, as Fly's live terminal makes one. One short turn.
  'resize-redraw',
  // T7-26: a plan approved from Fly in a session started in *Manual*, then the plan's write and another. Four turns.
  'fly-approve',
  // T7-21: the tool a turn runs now, from its `PreToolUse` and `PostToolUse`: in a row, at once, in a subagent. Three turns.
  'running-tool',
  // T5-140: which local settings a session in a linked worktree reads, and where its *don't ask again* goes. One turn.
  'worktree-rules',
  // T5-143 (T5-67): a first command typed in pieces after a failed or skipped setup, read from the input box. No tokens.
  'prompt-typed',
  // T7-66: a prompt typed while a turn runs, queued by Claude Code and run after it. Two short turns.
  'queued-prompt',
] as const;
export type Scenario = (typeof SCENARIOS)[number];

/**
 * Scenarios a plain `pnpm e1 checks` leaves out, run only with `--live-artifacts` or when `--only` names them; their
 * checks replay a saved run's fixture always. `artifact` publishes a real private artifact on the user's account
 * (maintainer, 2026-12-09, sprint 2.12).
 */
export const LIVE_ONLY: ReadonlySet<Scenario> = new Set<Scenario>(['artifact']);

/**
 * What the `settings-env` scenario sets where (T2-26): the launch environment, and the `env` of the folder's project
 * and local settings. The local file's override is a number, as a user may write it.
 */
export const SETTINGS_ENV = {
  launch: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '90', E1_ENV_PROJECT_OVER_LAUNCH: 'launch' },
  project: {
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '70',
    E1_ENV_PROJECT_OVER_LAUNCH: 'project',
    E1_ENV_PROJECT_ONLY: 'project',
  },
  local: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: 55, E1_ENV_LOCAL_ONLY: 'local' },
} as const;

/** The variables `settings-env` reads back, each marked `env.<name>`. */
export const SETTINGS_ENV_NAMES = [
  'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE',
  'E1_ENV_PROJECT_OVER_LAUNCH',
  'E1_ENV_PROJECT_ONLY',
  'E1_ENV_LOCAL_ONLY',
] as const;

/**
 * T5-96: the `tools-changed` probe tool's one parameter at each step: as first loaded, after
 * `notifications/tools/list_changed`, after the resume.
 */
export const PROBE_PARAMS = ['alpha', 'bravo', 'charlie'] as const;

/** The `artifact` scenario's probe's title, so a leftover is easy to find and delete (sprint 2.12). */
export const ARTIFACT_TITLE = 'Canopy e1 probe';

export type MarkValue = number | string;

/** One line of `marks.jsonl`. */
export interface MarkRecord {
  readonly scenario: string;
  readonly key: string;
  readonly value: MarkValue;
}

/** Everything one scenario recorded. Events are the command transport's (Canopy's), from this scenario only. */
export interface ScenarioRecording {
  readonly scenario: string;
  readonly marks: ReadonlyMap<string, MarkValue>;
  readonly events: readonly ReceivedEvent[];
  readonly registry: readonly RegistryRecord[];
  readonly statuses: readonly ReceivedStatus[];
}

export type Verdict = 'PASS' | 'WARN' | 'FAIL';

export interface Assertion {
  readonly what: string;
  readonly verdict: Verdict;
  readonly measured: string;
}

export interface Check {
  readonly name: string;
  readonly scenario: Scenario;
  /** The ADR and sprint the behaviour comes from. */
  readonly source: string;
  /** Why Canopy cares, in a line. */
  readonly why: string;
  readonly score: (recording: ScenarioRecording) => Assertion[];
}

export interface CheckResult {
  readonly check: Check;
  readonly verdict: Verdict;
  readonly assertions: readonly Assertion[];
}

/** E1's criterion for a signal (the brief): within 2 s. */
export const LIMIT_MS = 2000;

/** Groups a run's files into one recording per scenario. */
export function recordings(
  marks: readonly MarkRecord[],
  events: readonly ReceivedEvent[],
  registry: readonly RegistryRecord[],
  statuses: readonly ReceivedStatus[],
): ScenarioRecording[] {
  const scenarios = [...new Set(marks.map((m) => m.scenario))];
  return scenarios.map((scenario) => ({
    scenario,
    marks: new Map(marks.filter((m) => m.scenario === scenario).map((m) => [m.key, m.value])),
    events: events
      .filter((e) => e.tag === scenario && e.transport === 'command')
      .sort((a, b) => a.at - b.at),
    registry: registry.filter((r) => r.label === scenario).sort((a, b) => a.at - b.at),
    statuses: statuses.filter((s) => s.tag === scenario).sort((a, b) => a.at - b.at),
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Helpers

/** A mark the scenario never reached: the check fails with what was missing. */
class Unreached extends Error {}

function num(rec: ScenarioRecording, key: string): number {
  const value = rec.marks.get(key);
  if (typeof value !== 'number') throw new Unreached(key);
  return value;
}

function str(rec: ScenarioRecording, key: string): string {
  const value = rec.marks.get(key);
  if (typeof value !== 'string') throw new Unreached(key);
  return value;
}

/**
 * Whether a probe skill's reply on screen is `<word> <args>`, as its text asks. On 2.1.340 Haiku sometimes keeps the
 * colon of "followed by:" (`PLUGIN-PROBE: 3`, after `/compact`; sprint 5.4 Log): the word still says which skill ran.
 */
export function probeReplied(reply: string, word: string, args: string): boolean {
  const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`${escaped(word)}:? ${escaped(args)}`).test(reply);
}

const ok = (what: string, pass: boolean, measured: string): Assertion => ({
  what,
  verdict: pass ? 'PASS' : 'FAIL',
  measured,
});

function hooks(
  rec: ScenarioRecording,
  from: number,
  to = Number.POSITIVE_INFINITY,
  pred: (p: HookPayload) => boolean = () => true,
): ReceivedEvent[] {
  return rec.events.filter((e) => e.at >= from && e.at < to && pred(e.payload));
}

const named =
  (name: string, extra: (p: HookPayload) => boolean = () => true) =>
  (p: HookPayload): boolean =>
    p.hook_event_name === name && extra(p);

/** A hook as the report shows it: name, short id, and its `source`, `reason` or `trigger`. */
export function describeHook(e: ReceivedEvent): string {
  const p = e.payload;
  const detail = p.source ?? p.reason ?? p.trigger;
  return `${p.hook_event_name}${detail === undefined ? '' : `(${detail})`} ${short(p.session_id)}`;
}

function describeHooks(list: readonly ReceivedEvent[]): string {
  return list.length === 0 ? 'none' : list.map(describeHook).join(', ');
}

export function short(id: string | undefined): string {
  return id === undefined ? '—' : id.slice(0, 8);
}

const ms = (value: number): string => `${value.toFixed(0)} ms`;

function registryOf(rec: ScenarioRecording, pid: number): RegistryRecord[] {
  return rec.registry.filter((r) => r.pid === pid);
}

/** The registry's first change from `from` to `to` for one process, at or after `since`. */
function registryChange(
  rec: ScenarioRecording,
  pid: number,
  from: string,
  to: string,
  since: number,
): RegistryRecord | undefined {
  const list = registryOf(rec, pid);
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1];
    const cur = list[i];
    if (prev === undefined || cur === undefined) continue;
    if (cur.at >= since && prev.status === from && cur.status === to) return cur;
  }
  return undefined;
}

function registryIds(rec: ScenarioRecording, pid: number, from: number, to: number): string[] {
  return [
    ...new Set(
      registryOf(rec, pid)
        .filter((r) => r.at >= from && r.at < to && r.entrySessionId !== undefined)
        .map((r) => r.entrySessionId ?? ''),
    ),
  ];
}

/** The registry entry as of `at` (the latest record at or before it). */
function registryAt(rec: ScenarioRecording, pid: number, at: number): RegistryRecord | undefined {
  return registryOf(rec, pid)
    .filter((r) => r.at <= at)
    .at(-1);
}

// ---------------------------------------------------------------------------------------------------------------
// The light, as Canopy's adapter would show it

export interface LightPoint {
  readonly at: number;
  readonly state: SignalState;
}

const POLLED = new Set<SignalState>(['working', 'background', 'needs_you']);

/**
 * Replays one conversation's hooks and its process's registry reads through Canopy's own rule (`state.ts`, via
 * `advance`), polling the registry as the adapter does (`src/main/agents/claude/index.ts`): only while the state is
 * *working*, *background* or *needs you*; the first read after polling starts is a baseline, and only a change from
 * the last read is a signal, except an `idle` that has held for `HELD_IDLE_MS` after the last hook (T1-6, sprint 1.6).
 * The recording holds only the registry's changes, so that one is replayed at its deadline. Registry entries for
 * another conversation are ignored, as the adapter ignores them.
 */
export function replayLight(
  events: readonly ReceivedEvent[],
  registry: readonly RegistryRecord[],
  sessionId: string,
  pid: number,
): LightPoint[] {
  type Item =
    | { at: number; kind: 'hook'; payload: HookPayload }
    | { at: number; kind: 'registry'; status: string };
  const items: Item[] = [
    ...events
      .filter((e) => e.payload.session_id === sessionId)
      .map((e): Item => ({ at: e.at, kind: 'hook', payload: e.payload })),
    ...registry
      .filter((r) => r.pid === pid && r.entrySessionId === sessionId)
      .map((r): Item => ({ at: r.at, kind: 'registry', status: r.status })),
  ].sort((a, b) => a.at - b.at);

  const points: LightPoint[] = [];
  // One object, so the helper's changes are seen by the loop (and by the type checker).
  const light: {
    rule: RuleState;
    polling: boolean;
    baseline?: string;
    lastRead?: string;
    lastHookAt?: number;
  } = { rule: INITIAL_RULE_STATE, polling: false };
  const apply = (at: number, signal: Signal): void => {
    const before = light.rule.light;
    light.rule = advance(light.rule, signal);
    const next = light.rule.light;
    if (next === before) return;
    points.push({ at, state: next });
    if (!POLLED.has(next)) {
      light.polling = false;
      delete light.baseline;
    } else if (!light.polling) {
      light.polling = true;
      if (light.lastRead === undefined) delete light.baseline;
      else light.baseline = light.lastRead;
    }
  };
  /** The held `idle` of T1-6, if it ends the turn before `until`. */
  const heldIdle = (until: number): void => {
    if (!light.polling || light.lastHookAt === undefined || light.baseline === undefined) return;
    const deadline = light.lastHookAt + HELD_IDLE_MS;
    if (deadline > until) return;
    if (heldIdleEndsTurn(light.rule.light, light.baseline, deadline - light.lastHookAt)) {
      apply(deadline, { source: 'registry', status: light.baseline });
    }
  };
  for (const item of items) {
    heldIdle(item.at);
    if (item.kind === 'hook') {
      light.lastHookAt = item.at;
      apply(item.at, { source: 'hook', payload: item.payload });
      continue;
    }
    light.lastRead = item.status;
    if (!light.polling) continue;
    const previous = light.baseline;
    light.baseline = item.status;
    if (previous === undefined || previous === item.status) continue;
    apply(item.at, { source: 'registry', status: item.status, previous });
  }
  heldIdle(Number.POSITIVE_INFINITY);
  return points;
}

/** The light at `at`: the last point at or before it. */
export function lightAt(points: readonly LightPoint[], at: number): SignalState {
  return points.filter((p) => p.at <= at).at(-1)?.state ?? 'idle';
}

function describeLight(points: readonly LightPoint[], from: number, to: number): string {
  const inside = points.filter((p) => p.at > from && p.at <= to);
  const start = lightAt(points, from);
  return [`${start} at ${ms(0)}`, ...inside.map((p) => `${p.state} at ${ms(p.at - from)}`)].join(
    ' → ',
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The checks

/**
 * How far below the auto-compact window Claude Code compacts on its own: Canopy's `AUTOCOMPACT_BUFFER_TOKENS` (the
 * Claude adapter's `statusline.ts`, sprint 2.11). Copied, since plain Node can't load that file's imports; a unit
 * test keeps the two equal.
 */
export const COMPACT_BUFFER_TOKENS = 33_000;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function field(object: unknown, ...path: string[]): unknown {
  let value: unknown = object;
  for (const key of path) {
    if (typeof value !== 'object' || value === null) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function windowShape(limits: unknown, name: string): boolean {
  return (
    isNumber(field(limits, name, 'used_percentage')) && isNumber(field(limits, name, 'resets_at'))
  );
}

export const CHECKS: readonly Check[] = [
  {
    name: 'resume-keeps-id',
    scenario: 'resume',
    source: 'ADR 0010, sprint 1.5',
    why: 'A reopened session must keep its id, or its hooks no longer reach its row.',
    score: (rec) => {
      const id = str(rec, 'idA');
      const pidB = num(rec, 'pidB');
      const from = num(rec, 'resumeAt');
      const to = num(rec, 'secondAt');
      const starts = hooks(rec, from, to, named('SessionStart'));
      const all = hooks(rec, from, to);
      const prompt = hooks(rec, from, to, named('UserPromptSubmit'));
      const ids = registryIds(rec, pidB, from, to);
      return [
        ok(
          '`--resume <id>` sends `SessionStart` with `source: resume` and that id',
          starts.some((e) => e.payload.source === 'resume' && e.payload.session_id === id),
          describeHooks(starts),
        ),
        ok(
          "the resumed session's hooks all carry the id, a prompt's included",
          prompt.length > 0 && all.every((e) => e.payload.session_id === id),
          `ids ${[...new Set(all.map((e) => short(e.payload.session_id)))].join(', ') || 'none'}, ${String(prompt.length)} prompt(s); expected ${short(id)}`,
        ),
        ok(
          "the registry entry's `sessionId` is the id",
          ids.length === 1 && ids[0] === id,
          `ids ${ids.map(short).join(', ') || 'none'}`,
        ),
      ];
    },
  },
  {
    name: 'resume-twice',
    scenario: 'resume',
    source: 'ADR 0010, sprint 1.5',
    why: 'Claude Code allows a second resume, so Canopy refuses it itself, finding the first in the registry by `sessionId`.',
    score: (rec) => {
      const id = str(rec, 'idA');
      const at = num(rec, 'bothAt');
      const b = registryAt(rec, num(rec, 'pidB'), at);
      const c = registryAt(rec, num(rec, 'pidC'), at);
      return [
        ok(
          'a second `--resume <id>` while the first runs reaches a ready prompt and keeps running',
          rec.marks.has('cReadyAt') && rec.marks.get('cRunning') === 'yes',
          `ready: ${rec.marks.has('cReadyAt') ? 'yes' : 'no'}, running: ${String(rec.marks.get('cRunning') ?? 'no')}`,
        ),
        ok(
          'both registry entries carry the same `sessionId`',
          b?.entrySessionId === id && c?.entrySessionId === id,
          `first ${short(b?.entrySessionId)}, second ${short(c?.entrySessionId)}; expected ${short(id)}`,
        ),
      ];
    },
  },
  {
    name: 'resume-unknown-id',
    scenario: 'resume',
    source: 'ADR 0010, sprint 1.5',
    why: 'A reopen whose conversation is gone shows as *exited* with code 1, from what `claude` itself does.',
    score: (rec) => {
      const id = str(rec, 'unknownId');
      const from = num(rec, 'unknownAt');
      const code = rec.marks.get('unknownExitCode');
      const mine = hooks(rec, from, Number.POSITIVE_INFINITY, (p) => p.session_id === id);
      return [
        ok('it exits with code 1', code === 1, `exit code ${String(code ?? 'none')}`),
        ok(
          'it sends `SessionEnd` and no `SessionStart`',
          mine.some((e) => e.payload.hook_event_name === 'SessionEnd') &&
            !mine.some((e) => e.payload.hook_event_name === 'SessionStart'),
          describeHooks(mine),
        ),
      ];
    },
  },
  {
    name: 'resume-clear-before-prompt',
    scenario: 'resume',
    source: 'T2-29',
    why: 'A reopened session that `/clear`s before any prompt holds a conversation with no turn: its light goes from *seen* to *idle* on the start the adapter reports.',
    score: (rec) => {
      const id = str(rec, 'idA');
      const resumes = hooks(
        rec,
        num(rec, 'resumeAt'),
        num(rec, 'clearAt'),
        named('SessionStart', (p) => p.source === 'resume'),
      );
      const inWindow = hooks(rec, num(rec, 'clearAt'), num(rec, 'clearedAt'));
      const start = inWindow.find((e) =>
        named('SessionStart', (p) => p.source === 'clear')(e.payload),
      );
      return [
        ok(
          '`/clear` in a `--resume`d session before any prompt sends `SessionStart` with `source: clear` and a new id',
          start !== undefined && start.payload.session_id !== id,
          `${describeHooks(inWindow)}; resumed ${short(id)}`,
        ),
        ok(
          "the adapter's `conversationStart` reads both `--resume`s' `SessionStart` as `resumed` and the `/clear`'s as `new`",
          resumes.length === 2 &&
            resumes.every((e) => conversationStart(e.payload.source) === 'resumed') &&
            conversationStart(start?.payload.source) === 'new',
          `${describeHooks(resumes)}; /clear: ${conversationStart(start?.payload.source) ?? 'nothing'}`,
        ),
      ];
    },
  },
  {
    name: 'compact-keeps-id',
    scenario: 'switch',
    source: 'ADR 0003 (2.1 amendment), sprint 2.7',
    why: '`/compact` must not look like a switch or an exit; while it runs the light shows *working* (P8).',
    score: (rec) => {
      const id = str(rec, 'idY');
      const pid = num(rec, 'pidB');
      const from = num(rec, 'compactAt');
      const to = num(rec, 'resumeAt');
      const inWindow = hooks(rec, from, to);
      const pre = inWindow.find((e) =>
        named('PreCompact', (p) => p.trigger === 'manual')(e.payload),
      );
      const start = inWindow.find((e) =>
        named('SessionStart', (p) => p.source === 'compact')(e.payload),
      );
      const ids = registryIds(rec, pid, from, to);
      const light = replayLight(rec.events, rec.registry, id, pid);
      const assertions = [
        ok(
          '`PreCompact` (manual), then `SessionStart` with `source: compact`, both with the same id; no `SessionEnd`',
          pre !== undefined &&
            start !== undefined &&
            pre.at <= start.at &&
            inWindow.every((e) => e.payload.session_id === id) &&
            !inWindow.some((e) => e.payload.hook_event_name === 'SessionEnd'),
          `${describeHooks(inWindow)}; expected ${short(id)}`,
        ),
        ok(
          "the registry entry's `sessionId` stays the same",
          ids.length === 1 && ids[0] === id,
          `ids ${ids.map(short).join(', ') || 'none'}`,
        ),
      ];
      if (pre !== undefined && start !== undefined) {
        assertions.push(
          ok(
            "Canopy's light: *working* within 2 s of `PreCompact`, and not after 2 s past the compaction's end",
            light.some(
              (p) => p.state === 'working' && p.at >= pre.at && p.at <= pre.at + LIMIT_MS,
            ) && lightAt(light, start.at + LIMIT_MS) !== 'working',
            describeLight(light, from, start.at + LIMIT_MS),
          ),
        );
      }
      return assertions;
    },
  },
  {
    name: 'resume-in-session',
    scenario: 'switch',
    source: 'ADR 0003 (2.1 amendment), sprint 2.1',
    why: 'Canopy follows a session through `/resume` by its `SessionEnd` and `SessionStart`, and reopens what it holds.',
    score: (rec) => {
      const x = str(rec, 'idX');
      const y = str(rec, 'idY');
      const pid = num(rec, 'pidB');
      const from = num(rec, 'resumeAt');
      const to = num(rec, 'clearAt');
      const inWindow = hooks(rec, from, to);
      const end = inWindow.find((e) =>
        named('SessionEnd', (p) => p.reason === 'resume' && p.session_id === y)(e.payload),
      );
      const start = inWindow.find((e) =>
        named('SessionStart', (p) => p.source === 'resume' && p.session_id === x)(e.payload),
      );
      const ids = registryIds(rec, pid, from, to);
      return [
        ok(
          '`SessionEnd` (`reason: resume`) for the old id and `SessionStart` (`source: resume`) with the resumed id, in either order (hooks are async)',
          end !== undefined && start !== undefined,
          `${describeHooks(inWindow)}; old ${short(y)}, resumed ${short(x)}`,
        ),
        ok(
          "the registry entry's `sessionId` follows to the resumed id",
          ids.at(-1) === x,
          `ids ${ids.map(short).join(' → ') || 'none'}`,
        ),
      ];
    },
  },
  {
    name: 'clear-switches',
    scenario: 'switch',
    source: 'ADR 0003 (2.1 amendment), sprint 2.1',
    why: 'Canopy follows a session through `/clear` to its new conversation, and a later exit still ends it.',
    score: (rec) => {
      const x = str(rec, 'idX');
      const y = str(rec, 'idY');
      const pid = num(rec, 'pidB');
      const from = num(rec, 'clearAt');
      const exitAt = num(rec, 'exitAt');
      const inWindow = hooks(rec, from, exitAt);
      const end = inWindow.find((e) =>
        named('SessionEnd', (p) => p.reason === 'clear' && p.session_id === x)(e.payload),
      );
      const start = inWindow.find((e) =>
        named('SessionStart', (p) => p.source === 'clear')(e.payload),
      );
      const z = start?.payload.session_id;
      const fresh = z !== undefined && z !== x && z !== y;
      const ids = registryIds(rec, pid, from, exitAt);
      const prompts = hooks(rec, num(rec, 'zPromptAt'), exitAt, named('UserPromptSubmit'));
      const exits = hooks(rec, exitAt, Number.POSITIVE_INFINITY, named('SessionEnd'));
      return [
        ok(
          '`SessionEnd` (`reason: clear`) for the old id and `SessionStart` (`source: clear`) with a new id, in either order (hooks are async)',
          end !== undefined && start !== undefined && fresh,
          `${describeHooks(inWindow)}; old ${short(x)}`,
        ),
        ok(
          "the registry entry's `sessionId` and the next prompt carry the new id",
          fresh &&
            ids.at(-1) === z &&
            prompts.length > 0 &&
            prompts.every((e) => e.payload.session_id === z),
          `registry ${ids.map(short).join(' → ') || 'none'}; prompt ${describeHooks(prompts)}`,
        ),
        ok(
          '`/exit` then sends `SessionEnd` with the new id and a reason other than `resume` or `clear`',
          exits.some(
            (e) =>
              e.payload.session_id === z &&
              e.payload.reason !== 'resume' &&
              e.payload.reason !== 'clear',
          ),
          describeHooks(exits),
        ),
      ];
    },
  },
  {
    name: 'statusline-shape',
    scenario: 'statusline',
    source: 'ADR 0011, sprint 2.1',
    why: "Canopy's context and cost bars and the plan's limits are read from these fields.",
    score: (rec) => {
      const promptAt = num(rec, 'promptAt');
      const stopAt = num(rec, 'stopAt');
      const before = rec.statuses.filter((s) => s.at < promptAt);
      const contextOf = (s: ReceivedStatus) => field(s.status, 'context_window', 'used_percentage');
      const costOf = (s: ReceivedStatus) => field(s.status, 'cost', 'total_cost_usd');
      // A report can come mid-turn with a cost but no context yet (sprint 2.7 Log): the one Canopy relies on is the
      // first after the reply with both.
      const replied = rec.statuses.find(
        (s) =>
          s.at >= stopAt - 500 &&
          isNumber(contextOf(s)) &&
          isNumber(costOf(s)) &&
          (costOf(s) as number) > 0,
      );
      // The plan's limits don't wait for the context: read them from the same report, or the latest after the prompt.
      const reply = (replied ?? rec.statuses.filter((s) => s.at >= promptAt).at(-1))?.status;
      const limits = field(reply, 'rate_limits');
      const assertions: Assertion[] = [
        ok(
          'before the first reply: cost 0 and `context_window.used_percentage` null, so no bar shows yet',
          before.length > 0 && before.every((s) => costOf(s) === 0 && contextOf(s) === null),
          before.length === 0
            ? 'no report before the prompt'
            : before
                .map(
                  (s) =>
                    `cost ${String(costOf(s))}, context ${String(contextOf(s))}, rate_limits ${field(s.status, 'rate_limits') === undefined ? 'absent' : 'present'}`,
                )
                .join('; '),
        ),
        ok(
          "within 2 s of the reply's `Stop`: `used_percentage` a number and a cost above 0",
          replied !== undefined && replied.at - stopAt <= LIMIT_MS,
          replied === undefined
            ? `no such report; after the prompt: ${
                rec.statuses
                  .filter((s) => s.at >= promptAt)
                  .map((s) => `context ${String(contextOf(s))} cost ${String(costOf(s))}`)
                  .join('; ') || 'none'
              }`
            : `after ${ms(replied.at - stopAt)}: context ${String(contextOf(replied))}, cost ${String(costOf(replied))}`,
        ),
      ];
      if (reply !== undefined && limits === undefined) {
        assertions.push({
          what: '`rate_limits.five_hour` and `seven_day`, each with `used_percentage` and `resets_at`',
          verdict: 'WARN',
          measured: 'absent: sent only to Pro, Max and Ultra subscribers',
        });
      } else {
        assertions.push(
          ok(
            '`rate_limits.five_hour` and `seven_day`, each with `used_percentage` and `resets_at`',
            windowShape(limits, 'five_hour') && windowShape(limits, 'seven_day'),
            reply === undefined ? 'no report' : JSON.stringify(limits),
          ),
        );
      }
      return assertions;
    },
  },
  {
    name: 'statusline-replaces',
    scenario: 'statusline',
    source: 'ADR 0011, sprint 2.1',
    why: "Canopy's status line replaces the user's, so it runs theirs itself; if both ran, theirs would run twice.",
    score: (rec) => [
      ok(
        "the folder's own `statusLine` never runs; the one from `--settings` does",
        rec.marks.get('folderStatusLineRan') === 'no' && rec.statuses.length > 0,
        `folder's ran: ${String(rec.marks.get('folderStatusLineRan') ?? 'unknown')}, reports from --settings: ${String(rec.statuses.length)}`,
      ),
    ],
  },
  {
    name: 'statusline-refresh',
    scenario: 'statusline',
    source: 'ADR 0011 (2.1 amendment), sprint 2.1',
    why: 'An idle session re-sends stale limits; Canopy keeps the freshest report instead of the latest.',
    score: (rec) => {
      const stopAt = num(rec, 'stopAt');
      const until = num(rec, 'idleUntil');
      const settled = rec.statuses.filter((s) => s.at < stopAt + 1000).at(-1);
      const idle = rec.statuses.filter((s) => s.at >= stopAt + 1000 && s.at <= until);
      const same = (path: string[]) =>
        idle.every(
          (s) =>
            JSON.stringify(field(s.status, ...path)) ===
            JSON.stringify(field(settled?.status, ...path)),
        );
      const assertions = [
        ok(
          'with `refreshInterval: 5`, an idle session reports again at least twice in 15 s',
          idle.length >= 2,
          `${String(idle.length)} report(s) while idle`,
        ),
        ok(
          'each repeats its context and cost unchanged',
          idle.length > 0 &&
            same(['context_window', 'used_percentage']) &&
            same(['cost', 'total_cost_usd']),
          `context ${idle.map((s) => String(field(s.status, 'context_window', 'used_percentage'))).join(', ') || '—'}`,
        ),
      ];
      const limits = field(settled?.status, 'rate_limits');
      if (limits === undefined) {
        assertions.push({
          what: 'each repeats its `rate_limits` unchanged',
          verdict: 'WARN',
          measured: 'no `rate_limits`: sent only to subscribers',
        });
      } else {
        assertions.push(
          ok(
            'each repeats its `rate_limits` unchanged',
            idle.length > 0 && same(['rate_limits']),
            `five_hour ${idle.map((s) => String(field(s.status, 'rate_limits', 'five_hour', 'used_percentage'))).join(', ') || '—'}`,
          ),
        );
      }
      return assertions;
    },
  },
  {
    name: 'statusline-windows',
    scenario: 'statusline',
    source: 'T2-32, #55',
    why: 'A Usage credits bar waits for Claude Code to report credits; a window the reference doesn’t name may be them.',
    score: (rec) => {
      const what =
        '`rate_limits` holds no window besides `five_hour`, `seven_day` and `spend_limit` (status line reference, read 2026-12-10)';
      const windows = new Set<string>();
      for (const s of rec.statuses) {
        const limits = field(s.status, 'rate_limits');
        if (typeof limits === 'object' && limits !== null) {
          for (const key of Object.keys(limits)) windows.add(key);
        }
      }
      if (windows.size === 0) {
        return [{ what, verdict: 'WARN', measured: 'no `rate_limits`: sent only to subscribers' }];
      }
      const known = new Set(['five_hour', 'seven_day', 'spend_limit']);
      const unknown = [...windows].filter((w) => !known.has(w));
      // A new window is a WARN to read, not a failure: Canopy shows only the windows it knows, so nothing breaks.
      return [
        {
          what,
          verdict: unknown.length === 0 ? 'PASS' : 'WARN',
          measured:
            unknown.length === 0
              ? [...windows].join(', ')
              : `new: ${unknown.join(', ')}; read the run's statusline.jsonl, and #55 if it's usage credits`,
        },
      ];
    },
  },
  {
    name: 'statusline-cost-switch',
    scenario: 'switch',
    source: 'ADR 0017, sprint 2.8',
    why: "Canopy's Usage adds each report's increase in cost, per conversation, so it must know when the counter drops or jumps.",
    score: (rec) => {
      const x = str(rec, 'idX');
      const y = str(rec, 'idY');
      const compactAt = num(rec, 'compactAt');
      const resumeAt = num(rec, 'resumeAt');
      const clearAt = num(rec, 'clearAt');
      const exitAt = num(rec, 'exitAt');
      const reports = (id: string, from: number, to: number) =>
        rec.statuses.filter(
          (s) => s.at >= from && s.at < to && field(s.status, 'session_id') === id,
        );
      const costOf = (s: ReceivedStatus | undefined) => field(s?.status, 'cost', 'total_cost_usd');
      const costs = (list: readonly ReceivedStatus[]) =>
        list.map((s) => String(costOf(s))).join(', ') || 'none';
      const yBefore = costOf(reports(y, 0, compactAt).at(-1));
      const yAfter = reports(y, compactAt, resumeAt);
      const xBefore = costOf(reports(x, 0, compactAt).at(-1));
      const xResumed = costOf(reports(x, resumeAt, clearAt)[0]);
      const cleared = rec.statuses.find(
        (s) =>
          s.at >= clearAt &&
          s.at < exitAt &&
          field(s.status, 'session_id') !== x &&
          field(s.status, 'session_id') !== y,
      );
      // T2-18: x's report of its turn's full cost comes 0.3–0.6 s after its `Stop`. When x's `/exit` beat it, the last
      // report seen is from mid-turn and `/resume` rightly reports more: the run raced, Claude Code didn't change.
      const xStopAt = hooks(
        rec,
        0,
        compactAt,
        named('Stop', (p) => p.session_id === x),
      ).at(-1)?.at;
      const xLastAt = reports(x, 0, compactAt).at(-1)?.at;
      const xLost = xStopAt !== undefined && xLastAt !== undefined && xLastAt < xStopAt;
      const resumeMeasured = `${short(x)} last ${String(xBefore)}, on resume ${String(xResumed)} (from ${String(costOf(reports(y, 0, resumeAt).at(-1)))} under ${short(y)})`;
      return [
        ok(
          '`/compact` keeps the id and its cost never drops below the last before it',
          isNumber(yBefore) &&
            yAfter.length > 0 &&
            yAfter.every((s) => isNumber(costOf(s)) && (costOf(s) as number) >= yBefore),
          `before ${String(yBefore)}; after ${costs(yAfter)}`,
        ),
        xLost && isNumber(xBefore) && isNumber(xResumed) && xResumed >= xBefore
          ? {
              what: "`/resume <id>` reports that conversation's own total, as it last reported it",
              verdict: 'WARN',
              measured: `${resumeMeasured}; its last report after \`Stop\` was lost to \`/exit\`, so its total wasn't seen`,
            }
          : ok(
              "`/resume <id>` reports that conversation's own total, as it last reported it",
              isNumber(xBefore) && xBefore > 0 && xResumed === xBefore,
              resumeMeasured,
            ),
        ok(
          '`/clear` reports 0 under the new id',
          cleared !== undefined && costOf(cleared) === 0,
          cleared === undefined
            ? 'no report under a new id'
            : `${short(field(cleared.status, 'session_id') as string)}: ${String(costOf(cleared))}`,
        ),
      ];
    },
  },
  {
    name: 'statusline-cost-resume',
    scenario: 'resume',
    source: 'ADR 0017, sprint 2.8',
    why: "A reopened session's cost starts from its conversation's total, not 0, so Canopy counts only what it adds.",
    score: (rec) => {
      const id = str(rec, 'idA');
      const resumeAt = num(rec, 'resumeAt');
      const secondAt = num(rec, 'secondAt');
      const costOf = (s: ReceivedStatus | undefined) => field(s?.status, 'cost', 'total_cost_usd');
      const mine = rec.statuses.filter((s) => field(s.status, 'session_id') === id);
      const last = costOf(mine.filter((s) => s.at < resumeAt).at(-1));
      const first = costOf(mine.find((s) => s.at >= resumeAt && s.at < secondAt));
      return [
        ok(
          "`--resume <id>` first reports at least the conversation's last cost, not 0",
          isNumber(last) && last > 0 && isNumber(first) && first >= last,
          `last before ${String(last)}, first after ${String(first)}`,
        ),
      ];
    },
  },
  {
    name: 'background',
    scenario: 'background',
    source: 'ADR 0003 (1.2 amendment), sprint 1.2',
    why: 'The *background* light: a turn that ended with work still running that will wake Claude.',
    score: (rec) => {
      const id = str(rec, 'id');
      const pid = num(rec, 'pid');
      const stop1At = num(rec, 'stop1At');
      const wakeAt = num(rec, 'wakeAt');
      const stop2At = num(rec, 'stop2At');
      const stop1 = hooks(rec, stop1At, stop1At + 1, named('Stop'))[0];
      const stop2 = hooks(rec, stop2At, stop2At + 1, named('Stop'))[0];
      const wake = hooks(rec, wakeAt, wakeAt + 1, named('UserPromptSubmit'))[0];
      const tasks = (e: ReceivedEvent | undefined) =>
        JSON.stringify(e?.payload.background_tasks ?? []);
      const shell = registryOf(rec, pid).some(
        (r) => r.status === 'shell' && r.at >= stop1At - 500 && r.at <= wakeAt,
      );
      const light = replayLight(rec.events, rec.registry, id, pid);
      return [
        ok(
          "the turn's `Stop` lists the running shell in `background_tasks`",
          stop1 !== undefined && hasRunning(stop1.payload),
          tasks(stop1),
        ),
        ok(
          'the registry says `shell` while it runs',
          shell,
          registryOf(rec, pid)
            .filter((r) => r.at >= stop1At - 500 && r.at <= wakeAt)
            .map((r) => r.status)
            .join(' → ') || 'no reads',
        ),
        ok(
          'when it ends, a `UserPromptSubmit` whose prompt is a `<task-notification>`; the next `Stop` lists nothing running',
          wake !== undefined &&
            (wake.payload.prompt ?? '').trimStart().startsWith('<task-notification>') &&
            stop2 !== undefined &&
            !hasRunning(stop2.payload),
          `prompt ${JSON.stringify((wake?.payload.prompt ?? '').slice(0, 40))}, next Stop ${tasks(stop2)}`,
        ),
        ok(
          "Canopy's light: *background* after the first `Stop`, *finished* after the second",
          lightAt(light, stop1At + LIMIT_MS) === 'background' &&
            lightAt(light, stop2At + LIMIT_MS) === 'turn_ended',
          describeLight(light, stop1At, stop2At + LIMIT_MS),
        ),
      ];
    },
  },
  {
    name: 'esc-on-dialog',
    scenario: 'dialogs',
    source: 'ADR 0003 (1.2 amendment), sprint 1.2',
    why: 'Esc on a question or a permission prompt fires no hook; only the registry ends *needs you*.',
    score: (rec) => {
      const id = str(rec, 'id');
      const pid = num(rec, 'pid');
      const light = replayLight(rec.events, rec.registry, id, pid);
      return (
        [
          ['a permission prompt', 'esc1At'],
          ['a question', 'esc2At'],
        ] as const
      ).flatMap(([dialog, key]) => {
        const escAt = num(rec, key);
        const fired = hooks(rec, escAt, escAt + LIMIT_MS + 500);
        const change = registryChange(rec, pid, 'waiting', 'idle', escAt - 100);
        return [
          ok(`Esc on ${dialog} fires no hook`, fired.length === 0, describeHooks(fired)),
          ok(
            `the registry goes \`waiting\` → \`idle\` within 2 s`,
            change !== undefined && change.at - escAt <= LIMIT_MS,
            change === undefined ? 'no such change' : `after ${ms(change.at - escAt)}`,
          ),
          ok(
            "Canopy's light: *needs you* before Esc, not 2 s after",
            lightAt(light, escAt - 1) === 'needs_you' &&
              lightAt(light, escAt + LIMIT_MS) !== 'needs_you',
            describeLight(light, escAt - 1, escAt + LIMIT_MS),
          ),
        ];
      });
    },
  },
  {
    name: 'approved-slow-tool',
    scenario: 'dialogs',
    source: 'ADR 0003 (2.4 amendment), sprint 2.4, T1-8',
    why: 'An approved slow tool fires no hook until it ends; the registry turns *needs you* back to *working*.',
    score: (rec) => {
      const id = str(rec, 'id');
      const pid = num(rec, 'pid');
      const approveAt = num(rec, 'approveAt');
      const change = registryChange(rec, pid, 'waiting', 'busy', approveAt - 100);
      const post = hooks(rec, approveAt, Number.POSITIVE_INFINITY, named('PostToolUse'))[0];
      const light = replayLight(rec.events, rec.registry, id, pid);
      return [
        ok(
          'approving a 10 s command turns the registry `waiting` → `busy` within 2 s',
          change !== undefined && change.at - approveAt <= LIMIT_MS,
          change === undefined ? 'no such change' : `after ${ms(change.at - approveAt)}`,
        ),
        ok(
          '`PostToolUse` arrives only when the command ends (8 s or more after the approval)',
          post !== undefined && post.at - approveAt >= 8000,
          post === undefined ? 'none' : `after ${ms(post.at - approveAt)}`,
        ),
        ok(
          "Canopy's light: *needs you* before the approval, *working* 2 s after",
          lightAt(light, approveAt - 1) === 'needs_you' &&
            lightAt(light, approveAt + LIMIT_MS) === 'working',
          describeLight(light, approveAt - 1, approveAt + LIMIT_MS),
        ),
      ];
    },
  },
  {
    name: 'flags-and-hooks',
    scenario: 'flags',
    source: 'sprint 2.4, `src/main/agents/claude/args.ts`',
    why: "Settings refuses `--bare` and `--safe-mode` because they skip Canopy's hooks, and allows the others.",
    score: (rec) =>
      (
        [
          ['--bare', false],
          ['--safe-mode', false],
          ['--restricted', true],
          ['--setting-sources', true],
        ] as const
      ).map(([flag, expected]) => {
        const id = str(rec, `id:${flag}`);
        const started = hooks(
          rec,
          num(rec, `start:${flag}`),
          num(rec, `end:${flag}`),
          named('SessionStart', (p) => p.session_id === id),
        );
        const ran = rec.registry.some((r) => r.entrySessionId === id);
        return ok(
          `\`${flag}\`: it starts (a registry entry with its id), and ${expected ? 'a `SessionStart` arrives' : 'no `SessionStart` arrives'}`,
          ran && rec.marks.get(`ready:${flag}`) !== 'no' && started.length > 0 === expected,
          `${ran ? 'started' : 'never started'}, ${started.length > 0 ? 'SessionStart received' : 'no SessionStart'}${rec.marks.get(`ready:${flag}`) === 'no' ? ', no ready prompt seen' : ''}`,
        );
      }),
  },
  // Sprint 1.6: a background agent (T1-9) and an Esc before the adapter's first registry read (T1-6).
  {
    name: 'background-agent',
    scenario: 'background-agent',
    source: 'ADR 0003 (1.6 amendment), sprint 1.6, T1-9',
    why: "A background agent's own hooks reach the session; the light stays *background* through them, and after its prompt.",
    score: (rec) => {
      const id = str(rec, 'id');
      const pid = num(rec, 'pid');
      const stop1At = num(rec, 'stop1At');
      const permAt = num(rec, 'permAt');
      const approveAt = num(rec, 'approveAt');
      const wakeAt = num(rec, 'wakeAt');
      const stop2At = num(rec, 'stop2At');
      const stop1 = hooks(rec, stop1At, stop1At + 1, named('Stop'))[0];
      const stop2 = hooks(rec, stop2At, stop2At + 1, named('Stop'))[0];
      const wake = hooks(rec, wakeAt, wakeAt + 1, named('UserPromptSubmit'))[0];
      const perm = hooks(rec, permAt, permAt + 1, named('PermissionRequest'))[0];
      const tools = hooks(rec, stop1At, wakeAt, (p) =>
        ['PreToolUse', 'PostToolUse', 'PostToolUseFailure'].includes(p.hook_event_name),
      );
      const typed = (e: ReceivedEvent): boolean => {
        const type = (e.payload as unknown as Record<string, unknown>)['agent_type'];
        return fromSubagent(e.payload) && typeof type === 'string' && type !== '';
      };
      const agents = (stop1?.payload.background_tasks ?? []).filter(
        (t) => t.type === 'subagent' && t.status === 'running',
      );
      const reads = registryOf(rec, pid).filter((r) => r.at > stop1At && r.at < permAt);
      const light = replayLight(rec.events, rec.registry, id, pid);
      return [
        ok(
          "the turn's `Stop` lists the agent in `background_tasks`, `type: subagent`, `running`",
          agents.length > 0,
          JSON.stringify(stop1?.payload.background_tasks ?? []),
        ),
        ok(
          "the agent's tool hooks after it carry `agent_id` and `agent_type`",
          tools.length > 0 && tools.every(typed),
          `${String(tools.filter(typed).length)} of ${String(tools.length)} (${describeHooks(tools)})`,
        ),
        ok(
          "the agent's `PermissionRequest` carries `agent_id` and `agent_type`",
          perm !== undefined && typed(perm),
          perm === undefined ? 'none' : `agent_id ${String(perm.payload.agent_id)}`,
        ),
        ok(
          'the registry never goes `idle` while the agent runs, before its prompt',
          !reads.some((r) => r.status === 'idle'),
          [registryAt(rec, pid, stop1At)?.status ?? '—', ...reads.map((r) => r.status)].join(' → '),
        ),
        ok(
          'when it ends, a `<task-notification>` wakes the session; the next `Stop` lists nothing running',
          wake !== undefined &&
            (wake.payload.prompt ?? '').trimStart().startsWith('<task-notification>') &&
            stop2 !== undefined &&
            !hasRunning(stop2.payload),
          `prompt ${JSON.stringify((wake?.payload.prompt ?? '').slice(0, 40))}, next Stop ${JSON.stringify(stop2?.payload.background_tasks ?? [])}`,
        ),
        ok(
          "Canopy's light: *background* through the agent's tool hooks, *needs you* at its prompt, *background* 2 s after the approval, *finished* after the second `Stop`",
          lightAt(light, permAt - 1) === 'background' &&
            lightAt(light, approveAt - 1) === 'needs_you' &&
            lightAt(light, approveAt + LIMIT_MS) === 'background' &&
            lightAt(light, stop2At + LIMIT_MS) === 'turn_ended',
          describeLight(light, stop1At, stop2At + LIMIT_MS),
        ),
      ];
    },
  },
  {
    name: 'esc-early',
    scenario: 'esc-early',
    source: 'ADR 0003 (1.6 amendment), sprint 1.6, T1-6',
    why: "Esc right after Enter: the registry is `idle` again before the adapter's first read, and no hook ends the turn.",
    score: (rec) => {
      const id = str(rec, 'id');
      const pid = num(rec, 'pid');
      const enterAt = num(rec, 'enterAt');
      const escAt = num(rec, 'escAt');
      const after = hooks(rec, enterAt, escAt + 4000);
      const prompt = after.find((e) => e.payload.hook_event_name === 'UserPromptSubmit');
      const stops = after.filter((e) => e.payload.hook_event_name === 'Stop');
      const light = replayLight(rec.events, rec.registry, id, pid);
      const statusAt = (at: number): string => registryAt(rec, pid, at)?.status ?? '—';
      const reads = registryOf(rec, pid).filter((r) => r.at >= enterAt && r.at <= escAt + 500);
      return [
        ok('Esc 20 ms after Enter: no `Stop`', stops.length === 0, describeHooks(after)),
        ok(
          'the registry reads `idle` 0.5 s after the Esc',
          statusAt(escAt + 500) === 'idle',
          [statusAt(enterAt), ...reads.map((r) => `${r.status} at ${ms(r.at - escAt)}`)].join(
            ' → ',
          ),
        ),
        {
          what: "the registry already reads `idle` when the prompt's hook arrives (T1-6's case: the adapter's first read, made then, is its baseline, and no change follows)",
          // A race: when it doesn't happen, the light check below doesn't test T1-6's case, but still holds.
          verdict: prompt !== undefined && statusAt(prompt.at) === 'idle' ? 'PASS' : 'WARN',
          measured:
            prompt === undefined
              ? 'no prompt hook'
              : `\`${statusAt(prompt.at)}\` at the hook, ${ms(prompt.at - escAt)} after the Esc`,
        },
        ok(
          `Canopy's light: not *working* ${ms(HELD_IDLE_MS + 500)} after the Esc`,
          lightAt(light, escAt + HELD_IDLE_MS + 500) !== 'working',
          describeLight(light, enterAt, escAt + HELD_IDLE_MS + 500),
        ),
      ];
    },
  },
  // Sprint 2.9: a drop on a terminal is typed as a paste.
  {
    name: 'drop-paste',
    scenario: 'paste',
    source: 'sprint 2.9 (P1, P6), ADR 0019',
    why: 'A file dropped on Claude’s tab is pasted, so an image becomes an image, as in Terminal; a typed path would stay text.',
    score: (rec) => {
      const pasted = str(rec, 'pastedImage');
      const typed = str(rec, 'typedImage');
      const escaped = str(rec, 'pastedEscaped');
      return [
        ok(
          'an image path, bracketed-pasted, becomes `[Image #N]`',
          /\[Image #\d+\]/.test(pasted),
          pasted,
        ),
        ok(
          'the same path typed stays text',
          typed.includes('dot.png') && !typed.includes('[Image'),
          typed,
        ),
        ok(
          'a pasted path with an escaped space shows as pasted',
          escaped.includes('notes\\ dir/a\\ file.md'),
          escaped,
        ),
      ];
    },
  },
  // T1-10: a permission prompt's `PreToolUse` can arrive after its `PermissionRequest`.
  {
    name: 'permission-order',
    scenario: 'dialogs',
    source: 'ADR 0003 (T1-10 amendment), T1-10',
    why: "Hooks are async: a prompt's `PreToolUse` can arrive after its `PermissionRequest`, and must not end *needs you*.",
    score: (rec) => {
      const id = str(rec, 'id');
      const pid = num(rec, 'pid');
      const answers = [num(rec, 'esc1At'), num(rec, 'esc2At'), num(rec, 'approveAt')];
      const light = replayLight(rec.events, rec.registry, id, pid);
      const own = (p: HookPayload): boolean => p.session_id === id;
      const prompts = hooks(rec, 0, Number.POSITIVE_INFINITY, named('PermissionRequest', own));
      const pairs = prompts.map((asked) => {
        const pre = hooks(
          rec,
          asked.at - LIMIT_MS,
          asked.at + LIMIT_MS,
          named('PreToolUse', own),
        ).find((e) => toolCall(e.payload) === toolCall(asked.payload));
        const answerAt = answers.find((at) => at > asked.at) ?? Number.POSITIVE_INFINITY;
        return { asked, pre, answerAt };
      });
      const late = pairs.filter((p) => p.pre !== undefined && p.pre.at > p.asked.at);
      const order = pairs
        .map(({ asked, pre }) =>
          pre === undefined
            ? `${asked.payload.tool_name ?? '?'}: no PreToolUse`
            : `${asked.payload.tool_name ?? '?'}: PreToolUse ${ms(Math.abs(pre.at - asked.at))} ${pre.at > asked.at ? 'after' : 'before'}`,
        )
        .join(', ');
      return [
        ok(
          'each `PermissionRequest` names its `PreToolUse`’s tool call (`tool_name` and `tool_input`; it carries no `tool_use_id`)',
          prompts.length > 0 && pairs.every((p) => p.pre !== undefined),
          `${String(prompts.length)} prompt(s); ${order || 'none'}`,
        ),
        {
          what: "a prompt's `PreToolUse` arrived after its `PermissionRequest` (T1-10's case)",
          // A race: when it doesn't happen, the light check below doesn't test T1-10's case, but still holds.
          verdict: late.length > 0 ? 'PASS' : 'WARN',
          measured: order || 'no prompts',
        },
        ok(
          "Canopy's light: *needs you* from each prompt until it's answered",
          pairs.every(
            ({ asked, answerAt }) =>
              lightAt(light, asked.at) === 'needs_you' &&
              light.every((p) => p.at < asked.at || p.at >= answerAt || p.state === 'needs_you'),
          ),
          pairs
            .map(({ asked, answerAt }) =>
              describeLight(light, asked.at, Math.min(answerAt - 1, asked.at + 20_000)),
            )
            .join('; '),
        ),
      ];
    },
  },
  // Sprint 2.11: the session card's PR badge and its compaction tick.
  {
    name: 'statusline-pr',
    scenario: 'pr',
    source: 'ADR 0011 (2.11 amendment), sprint 2.11',
    why: "A session card's PR badge is the status line's `pr`, and a click opens its `url`.",
    score: (rec) => {
      const gh = str(rec, 'ghPr');
      const promptAt = num(rec, 'promptAt');
      const readyAt = num(rec, 'readyAt');
      const compare = "`gh pr view` finds the branch's open PR, to compare with";
      if (gh.startsWith('none')) return [{ what: compare, verdict: 'WARN', measured: gh }];
      const want = JSON.parse(gh) as {
        number: number;
        url: string;
        state: string;
        isDraft: boolean;
        reviewDecision: string;
      };
      if (want.state !== 'OPEN') {
        return [
          { what: compare, verdict: 'WARN', measured: `#${String(want.number)} is ${want.state}` },
        ];
      }
      const prOf = (s: ReceivedStatus) => field(s.status, 'pr');
      const first = rec.statuses.find((s) => prOf(s) !== undefined);
      const shown = first === undefined ? undefined : prOf(first);
      const review = want.isDraft
        ? 'draft'
        : want.reviewDecision === 'APPROVED'
          ? 'approved'
          : want.reviewDecision === 'CHANGES_REQUESTED'
            ? 'changes_requested'
            : 'pending';
      const later = first === undefined ? [] : rec.statuses.filter((s) => s.at >= first.at);
      const kept = later.filter((s) => JSON.stringify(prOf(s)) === JSON.stringify(shown));
      return [
        ok(
          'before the first prompt, a report carries `pr.number` and `pr.url` as `gh pr view` gives them',
          first !== undefined &&
            first.at < promptAt &&
            field(shown, 'number') === want.number &&
            field(shown, 'url') === want.url,
          first === undefined
            ? `no \`pr\` in ${String(rec.statuses.length)} report(s); gh: #${String(want.number)}`
            : `${ms(first.at - readyAt)} after ready: #${String(field(shown, 'number'))} ${String(field(shown, 'url'))}`,
        ),
        {
          what: "`pr.review_state` is gh's: `draft`, or its review decision (`pending`, `approved`, `changes_requested`)",
          // Only `draft` has been measured (the opening trial); another state's name is a WARN, since the badge then
          // shows no colour rather than a wrong one.
          verdict: field(shown, 'review_state') === review ? 'PASS' : 'WARN',
          measured: `status line ${String(field(shown, 'review_state'))}, gh ${review}`,
        },
        ok(
          'every report from then on carries the same `pr`, through the reply',
          first !== undefined && kept.length === later.length,
          `${String(kept.length)} of ${String(later.length)} report(s)`,
        ),
      ];
    },
  },
  {
    name: 'autocompact-point',
    scenario: 'autocompact',
    source: 'ADR 0011 (2.11 amendment), sprint 2.11',
    why: "The card's tick is where Claude Code compacts on its own, derived from each report: the window less a buffer.",
    score: (rec) => {
      const set = num(rec, 'window');
      const turn = num(rec, 'compactTurn');
      const compact = rec.events.find(
        (e) => e.payload.hook_event_name === 'PreCompact' && e.payload.trigger === 'auto',
      );
      const tokensOf = (s: ReceivedStatus) =>
        field(s.status, 'context_window', 'total_input_tokens');
      const usedOf = (s: ReceivedStatus) => field(s.status, 'context_window', 'used_percentage');
      const counted = (s: ReceivedStatus) =>
        isNumber(tokensOf(s)) && isNumber(usedOf(s)) && (usedOf(s) as number) > 0;
      const before = rec.statuses.filter(
        (s) => compact !== undefined && s.at < compact.at && counted(s),
      );
      const after = rec.statuses.filter((s) => compact !== undefined && s.at > compact.at);
      const last = before.at(-1);
      const tokens = last === undefined ? 0 : (tokensOf(last) as number);
      const used = last === undefined ? 0 : (usedOf(last) as number);
      const window = last === undefined ? 0 : (tokens * 100) / used;
      const tick = ((window - COMPACT_BUFFER_TOKENS) * 100) / window;
      // One turn's growth: the most the context grew between two reports (a filler file read).
      const growth = before.reduce(
        (most, s, i) =>
          i === 0
            ? most
            : Math.max(
                most,
                (tokensOf(s) as number) - (tokensOf(before[i - 1] as ReceivedStatus) as number),
              ),
        0,
      );
      const zero = after.findIndex((s) => usedOf(s) === 0);
      const next = zero < 0 ? undefined : after.slice(zero + 1).find(counted);
      return [
        ok(
          '`total_input_tokens` × 100 / `used_percentage` is the auto-compact window set (within 2%)',
          last !== undefined && Math.abs(window - set) <= set * 0.02,
          last === undefined
            ? 'no report with a % before `PreCompact`'
            : `${window.toFixed(0)} from ${String(tokens)} at ${String(used)}%; set ${String(set)}`,
        ),
        ok(
          `it compacts on its own in the turn that reaches the tick, ${String(COMPACT_BUFFER_TOKENS / 1000)}k below that window: the last % before \`PreCompact\` is under it, within one turn's growth`,
          compact !== undefined &&
            last !== undefined &&
            tokens <= window - COMPACT_BUFFER_TOKENS + 1000 &&
            tokens + growth >= window - COMPACT_BUFFER_TOKENS - 1000,
          compact === undefined
            ? `no \`PreCompact\` with \`trigger: auto\` in ${String(turn)} turn(s)`
            : `turn ${String(turn)}: last ${String(used)}% (${String(tokens)} tokens), tick ${tick.toFixed(1)}%, a turn adds up to ${String(growth)}`,
        ),
        ok(
          'after it, a report at 0, then the context grows again from under the tick',
          next !== undefined && (usedOf(next) as number) < tick,
          after.map((s) => `${String(usedOf(s))}%`).join(', ') || 'no report after it',
        ),
      ];
    },
  },
  // Sprint 5.3: the workflow plugin, loaded with --plugin-dir.
  // Sprint 5.8: issues in Plans, read through `gh` and `glab` (ADR 0020).
  {
    name: 'issues-cli',
    scenario: 'issues',
    source: 'ADR 0020, sprint 5.8',
    why: 'Plans lists a repo’s issues, and says why it can’t, from what `gh` and `glab` print.',
    score: (rec) => issuesCliAssertions(rec),
  },
  // T5-66: `gh` sends telemetry unless `GH_TELEMETRY` is off (on by default in 2.106; T5-56).
  {
    name: 'gh-telemetry-off',
    scenario: 'gh-telemetry',
    source: 'ADR 0020, T5-56, T5-66, T5-97',
    why: 'Canopy runs the user’s `gh` with telemetry off, so nothing leaves the machine that the user didn’t ask for.',
    score: (rec) => ghTelemetryAssertions(rec),
  },
  // Sprint 7.4 (P7): a full-auto lead's `merge`, through the user's `gh` or `glab`.
  {
    name: 'gh-merge-flags',
    scenario: 'gh-merge',
    source: 'ADR 0027, sprint 7.4 (P1 (a), P7)',
    why: "A full-auto lead's `merge` lists, readies, merges and reads a pull request with fixed flags and JSON fields: each must still be one the CLI takes.",
    score: (rec) => ghMergeAssertions(rec),
  },
  // Sprint 7.4 (P1 (b), P5): the lead's `propose`, on the allow list, in auto mode.
  {
    name: 'lead-propose',
    scenario: 'lead-propose',
    source: 'ADR 0027, sprint 7.4 (P1 (b), P5)',
    why: "A full-auto lead answers Canopy's notice of a worker's dialog with `propose`, on its own, in auto mode: no prompt, no classifier stop.",
    score: (rec) => leadProposeAssertions(rec),
  },
  {
    name: 'plugin-loads',
    scenario: 'plugin-loads',
    source: 'sprint 5.3 (P1, P6), ADRs 0003 and 0015',
    why: "A repo's *Workflow plugin* passes --plugin-dir: it must load unasked, beside the user's own plugins and MCP servers, and 5.2 types its commands with the plugin's prefix.",
    score: (rec) => {
      const skillsWithout = num(rec, 'skillsWithout');
      const skillsWith = num(rec, 'skillsWith');
      const added = num(rec, 'pluginSkills');
      const serversWithout = num(rec, 'serversWithout');
      const serversWith = num(rec, 'serversWith');
      const canopy = num(rec, 'canopySkills');
      // Sprint 5.9: as many as the plugin ships (a run before 5.9 recorded none, and shipped eight).
      const shipped = rec.marks.get('canopyShipped');
      const expected = typeof shipped === 'number' ? shipped : 8;
      const launch = str(rec, 'launchScreen');
      const bareSolo = str(rec, 'bareSolo');
      const prefixedSolo = str(rec, 'prefixedSolo');
      const bareClash = str(rec, 'bareClash');
      const prefixedClash = str(rec, 'prefixedClash');
      return [
        ok('the session starts with no prompt of the plugin’s own', launch === 'ready', launch),
        ok(
          "Canopy's skills are all listed as `canopy:<name>`",
          canopy === expected,
          `${String(canopy)} listed of ${String(expected)}`,
        ),
        ok(
          "the user's own skills still load: the plugins' skills are added to them",
          skillsWith === skillsWithout + added,
          `${String(skillsWithout)} skills without, ${String(skillsWith)} with (${String(added)} from the plugins)`,
        ),
        ok(
          "the user's MCP servers still load",
          serversWith === serversWithout && serversWith >= 0,
          `${String(serversWithout)} servers without, ${String(serversWith)} with`,
        ),
        ok(
          'a prefixed command with arguments runs the plugin’s',
          probeReplied(prefixedSolo, 'PLUGIN-SOLO', '9.8'),
          prefixedSolo,
        ),
        // A bare skill name with arguments reached the plugin's skill when the repo had nothing of that name (2.1.339;
        // a plugin's `commands/` file didn't). Nothing relies on it, since 5.2 types the prefixed form: a change is a
        // WARN, to read, not a failure.
        {
          what: 'a bare skill name with arguments, which only the plugin has, runs the plugin’s',
          verdict: probeReplied(bareSolo, 'PLUGIN-SOLO', '9.9') ? 'PASS' : 'WARN',
          measured: bareSolo,
        },
        ok(
          "a bare command the repo also has runs the repo's own",
          probeReplied(bareClash, 'REPO-PROBE', '9.9'),
          bareClash,
        ),
        ok(
          "the prefixed one runs the plugin's",
          probeReplied(prefixedClash, 'PLUGIN-PROBE', '9.7'),
          prefixedClash,
        ),
      ];
    },
  },
  // Sprint 5.2: the adapter's ready signal, on which main types a prompt started from the plan.
  {
    name: 'ready-after-trust',
    scenario: 'ready',
    source: 'sprint 5.2 (P4, P5), ADR 0003',
    why: 'Canopy types a sprint’s or task’s prompt when the registry entry first appears: keys sent earlier, into the folder-trust prompt, are lost.',
    score: (rec) => {
      const freshPid = num(rec, 'freshPid');
      const freshEnd = num(rec, 'freshEndAt');
      const shown = str(rec, 'freshTrust');
      const afterTyping = str(rec, 'freshAfterTyping');
      const freshStatuses = [
        ...new Set(
          registryOf(rec, freshPid)
            .filter((r) => r.at <= freshEnd)
            .map((r) => r.status),
        ),
      ];
      const typedAt = num(rec, 'typedAt');
      const inputBoxAt = num(rec, 'inputBoxAt');
      const promptLine = str(rec, 'promptLine');
      const text = 'Work on a test of when text lands';
      return [
        // A fresh folder that showed no prompt didn't test the case: something above it is trusted.
        shown === 'prompt'
          ? ok('a fresh folder shows the folder-trust prompt', true, 'shown')
          : {
              what: 'a fresh folder shows the folder-trust prompt',
              verdict: 'WARN',
              measured: 'not shown: a folder above the temporary folder may be trusted',
            },
        ok(
          'its registry entry stays missing while the prompt shows',
          freshStatuses.length > 0 && freshStatuses.every((st) => st === 'missing'),
          freshStatuses.join(', ') || 'no reads',
        ),
        ok(
          'text typed into the prompt is dropped, leaving it shown',
          afterTyping === 'trust prompt still shown',
          afterTyping,
        ),
        ok(
          'in a trusted folder the entry appears once the input box is drawn, not before',
          typedAt >= inputBoxAt,
          `entry ${ms(typedAt - inputBoxAt)} after the input box`,
        ),
        ok(
          'text typed on its first status lands in the input box',
          promptLine.includes(text),
          promptLine,
        ),
      ];
    },
  },
  {
    name: 'plugin-survives',
    scenario: 'plugin-survives',
    source: 'sprint 5.3 (P1, P6), ADR 0003',
    why: 'A session keeps the workflow through the in-session commands that change it, and a reopen passes the plugin again.',
    score: (rec) =>
      (
        [
          ['at the start', 'start', 1],
          ['after `/clear`', 'clear', 2],
          ['after `/compact`', 'compact', 3],
          ['after `/resume <id>`', 'resume', 4],
          ['after a relaunch with `--resume`', 'relaunch', 5],
        ] as const
      ).map(([when, key, n]) => {
        const reply = str(rec, key);
        return ok(
          `a plugin command runs ${when}`,
          probeReplied(reply, 'PLUGIN-PROBE', String(n)),
          reply,
        );
      }),
  },
  // Sprint 2.12: a published artifact's link, and the watch it arms. Live only with `--live-artifacts`.
  {
    name: 'artifact-watch',
    scenario: 'artifact',
    source: 'ADR 0003 (2.12 amendment), sprint 2.12',
    why: "The card's artifact badge, and a watch that isn't lit as *background*.",
    score: (rec) => {
      const id = str(rec, 'id');
      const pid = num(rec, 'pid');
      const publishAt = num(rec, 'publishAt');
      const stop1At = num(rec, 'stop1At');
      const stop2At = num(rec, 'stop2At');
      const stop4At = num(rec, 'stop4At');
      const publish = hooks(rec, publishAt, publishAt + 1, named('PostToolUse'))[0];
      const artifact =
        publish === undefined
          ? undefined
          : publishedArtifact(publish.payload as unknown as Record<string, unknown>);
      const tasksOf = (e: ReceivedEvent): object[] =>
        (Array.isArray(e.payload.background_tasks) ? e.payload.background_tasks : []).filter(
          (t): t is object => typeof t === 'object',
        );
      const stops = hooks(rec, publishAt, Number.POSITIVE_INFINITY, named('Stop'));
      const stop2 = hooks(rec, stop2At, stop2At + 1, named('Stop'))[0];
      const watchOnly = stops.filter(
        (e) => tasksOf(e).length > 0 && tasksOf(e).every((t) => isArtifactWatch(t)),
      );
      // The race that stuck the light (sprint 2.12 Log): the registry's `idle` just before a Stop listing only the
      // watch, so a read in the gap ended the turn and the Stop then set background.
      const idleFirst = watchOnly.filter((e) => {
        const before = registryOf(rec, pid)
          .filter((r) => r.at <= e.at)
          .at(-1);
        return before?.status === 'idle' && e.at - before.at < 500;
      });
      const light = replayLight(rec.events, rec.registry, id, pid);
      return [
        ok(
          "the publish's `PostToolUse` carries an `https` link and the title, as the adapter reads them",
          artifact !== undefined &&
            artifact.url.startsWith('https://') &&
            artifact.title === ARTIFACT_TITLE,
          artifact === undefined
            ? `${publish?.payload.tool_name ?? 'no PostToolUse'}: nothing read`
            : `${publish?.payload.tool_name ?? ''}: ${artifact.title}, ${artifact.url}`,
        ),
        ok(
          'every later `Stop` lists the watch as a `monitor` with no `command` and its description',
          stops.length > 0 && stops.every((e) => tasksOf(e).some((t) => isArtifactWatch(t))),
          `${String(stops.filter((e) => tasksOf(e).some((t) => isArtifactWatch(t))).length)}/${String(stops.length)} Stops`,
        ),
        ok(
          'a real `Monitor` beside it is still background work',
          stop2 !== undefined &&
            tasksOf(stop2).some((t) => !isArtifactWatch(t)) &&
            hasRunning(stop2.payload),
          JSON.stringify(
            stop2 === undefined
              ? 'no Stop'
              : tasksOf(stop2).map((t) => ({
                  ...(t as Record<string, unknown>),
                  watch: isArtifactWatch(t),
                })),
          ),
        ),
        ok(
          "Canopy's light: *finished* with only the watch, *background* with the monitor, *finished* once it ends",
          lightAt(light, stop1At + LIMIT_MS) === 'turn_ended' &&
            lightAt(light, stop2At) === 'background' &&
            lightAt(light, stop4At + LIMIT_MS) === 'turn_ended',
          describeLight(light, stop1At - LIMIT_MS, stop4At + LIMIT_MS),
        ),
        {
          what: "the registry's `idle` came just before a `Stop` listing only the watch (the race the rule covers)",
          verdict: idleFirst.length > 0 ? 'PASS' : 'WARN',
          measured: `${String(idleFirst.length)} of ${String(watchOnly.length)} such Stops`,
        },
      ];
    },
  },

  // Sprint 5.4: the session API, passed with --mcp-config, and a session's name and inbox.
  {
    name: 'session-api',
    scenario: 'session-api',
    source: 'sprint 5.4 (P1, P4), ADRs 0003 and 0021',
    why: 'Every session Canopy starts reads the others through its MCP server, unasked and with no prompt.',
    score: (rec) => {
      const launch = str(rec, 'launchScreen');
      const hello = str(rec, 'hello');
      const methods = str(rec, 'methods');
      const branch = str(rec, 'branch');
      const reply = str(rec, 'reply');
      const typedAt = num(rec, 'typedAt');
      const stopAt = num(rec, 'stopAt');
      const turn = hooks(rec, typedAt, stopAt + 1);
      const tools = turn
        .filter((e) => e.payload.hook_event_name === 'PreToolUse')
        .map((e) => String(e.payload.tool_name));
      const asked = turn.filter((e) => e.payload.hook_event_name === 'PermissionRequest');
      const call = turn.find(
        (e) =>
          e.payload.hook_event_name === 'PreToolUse' &&
          e.payload.tool_name === 'mcp__canopy__sessions',
      );
      const server = (call?.payload as Record<string, unknown> | undefined)?.['mcp_server'];
      return [
        ok('the session starts with no prompt of the server’s own', launch === 'ready', launch),
        ok(
          'the bridge starts with the session’s environment: its first line names the session and its secret',
          hello === 'ok',
          hello,
        ),
        ok(
          'Claude Code initializes the server and lists its tools',
          /initialize/.test(methods) && /tools\/list/.test(methods),
          methods,
        ),
        ok(
          'the read runs as `mcp__canopy__sessions` and reaches the server',
          call !== undefined && /tools\/call sessions/.test(methods),
          `tools: ${tools.join(', ') || 'none'}; mcp_server: ${JSON.stringify(server ?? null)}`,
        ),
        ok(
          'the allow rule in `--settings` lets it run with no permission prompt',
          asked.length === 0,
          asked.length === 0
            ? 'no PermissionRequest'
            : asked.map((e) => String(e.payload.tool_name)).join(', '),
        ),
        ok('the answer reaches Claude: the reply names the branch', reply.includes(branch), reply),
      ];
    },
  },
  {
    name: 'session-name',
    scenario: 'session-name',
    source: 'sprint 5.4 (P1, P5, P6), ADR 0021',
    why: "A plan item's session is named with -n, and Canopy learns each session's inbox at its `SessionStart`.",
    score: (rec) => {
      const name = str(rec, 'statusName');
      const peer = str(rec, 'statusPeer');
      const session = str(rec, 'reportSession');
      const event = str(rec, 'reportEvent');
      const inbox = str(rec, 'inbox');
      const reportAt = num(rec, 'reportAt');
      const startAt = num(rec, 'sessionStartAt');
      return [
        ok('`/status` shows the name `-n` gave', name.includes('canopy-e1-probe'), name),
        ok(
          "`SessionStart`'s own forwarder sends valid JSON with Canopy's id for the session",
          session === 'ok' && event === 'SessionStart',
          `${session}, ${event}`,
        ),
        ok(
          'it reports the inbox, an absolute path the forwarder passes',
          /^\/[A-Za-z0-9/._-]+$/.test(inbox),
          inbox === '' ? 'empty' : inbox,
        ),
        ok(
          'the inbox is the session’s own peer address in `/status`',
          inbox !== '' && peer.includes(inbox),
          peer,
        ),
        ok(
          `known within ${String(LIMIT_MS)} ms of the session's first hook`,
          reportAt - startAt <= LIMIT_MS,
          `${String(Math.round(reportAt - startAt))} ms`,
        ),
      ];
    },
  },
  {
    name: 'settings-env',
    scenario: 'settings-env',
    source: 'ADR 0011 (T2-26 amendment), T2-26',
    why: "Canopy reads `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` from the settings files' `env` before its own environment, in Claude Code's order.",
    score: (rec) => {
      const seen = (name: (typeof SETTINGS_ENV_NAMES)[number]) => str(rec, `env.${name}`);
      return [
        ok(
          "the session's status line ran and wrote the environment it got",
          str(rec, 'dumped') === 'yes',
          str(rec, 'dumped'),
        ),
        ok(
          "a settings file's `env` beats the launch environment",
          seen('E1_ENV_PROJECT_OVER_LAUNCH') === 'project',
          seen('E1_ENV_PROJECT_OVER_LAUNCH'),
        ),
        ok(
          "the folder's local settings beat its project settings, a number taken as its string",
          seen('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE') === '55',
          seen('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'),
        ),
        ok(
          'the files merge key by key: a key only one of them sets is kept',
          seen('E1_ENV_PROJECT_ONLY') === 'project' && seen('E1_ENV_LOCAL_ONLY') === 'local',
          `${seen('E1_ENV_PROJECT_ONLY')}, ${seen('E1_ENV_LOCAL_ONLY')}`,
        ),
      ];
    },
  },
  // Sprint 5.6: messages posted to a session's inbox.
  {
    name: 'inbox-post',
    scenario: 'inbox-post',
    source: 'sprint 5.6 (P1, P4, P10), ADR 0022',
    why: "Canopy delivers sessions' messages by posting to Claude Code's inbox, in a shape the docs don't give.",
    score: (rec) => scoreInbox(rec),
  },
  // Sprint 5.12: the file an edit names at its `PreToolUse`.
  {
    name: 'edit-paths',
    scenario: 'edit-paths',
    source: 'sprint 5.12 (P2)',
    why: "Canopy warns a session that edits a file another branch's `touches` lists, from the path its `PreToolUse` names.",
    score: (rec) => {
      const turn = hooks(rec, num(rec, 'typedAt'), num(rec, 'stopAt') + 1);
      const pre = turn.filter((e) => e.payload.hook_event_name === 'PreToolUse');
      const named = (tool: string, file: string): Assertion => {
        const calls = pre.filter((e) => e.payload.tool_name === tool);
        const paths = calls.map((e) => editedPath(e.payload));
        const post = turn.find(
          (e) => e.payload.hook_event_name === 'PostToolUse' && e.payload.tool_name === tool,
        );
        const first = calls[0];
        return ok(
          `\`${tool}\`'s \`PreToolUse\` names the absolute path of \`${file}\`, before its \`PostToolUse\``,
          paths.some((p) => p?.endsWith(`/${file}`) === true) &&
            first !== undefined &&
            post !== undefined &&
            first.at <= post.at,
          calls.length === 0
            ? `no ${tool} call`
            : `${JSON.stringify(paths[0] ?? null)}${
                first !== undefined && post !== undefined
                  ? `, ${ms(post.at - first.at)} before PostToolUse`
                  : ''
              }`,
        );
      };
      const tools = [...new Set(pre.map((e) => String(e.payload.tool_name)))];
      return [
        named('Write', 'e1-edit.txt'),
        named('Edit', 'e1-edit.txt'),
        named('NotebookEdit', 'e1-edit.ipynb'),
        ok(
          'no other tool edited the files (no `MultiEdit`, no `Bash`)',
          tools.every((t) => ['Write', 'Edit', 'NotebookEdit', 'Read', 'ToolSearch'].includes(t)),
          tools.join(', '),
        ),
      ];
    },
  },
  // Sprint 5.19: what a turn's record reads, from the same turn as `edit-paths`.
  {
    name: 'turn-fields',
    scenario: 'edit-paths',
    source: 'sprint 5.19 (P2, P8), ADR 0025',
    why: "*Activity*'s turn records come from the hooks alone: one `prompt_id` per turn, and the reply on `Stop`.",
    score: (rec) => {
      const turn = hooks(rec, num(rec, 'typedAt'), num(rec, 'stopAt') + 1);
      const field = (e: ReceivedEvent | undefined, key: string): unknown =>
        e === undefined ? undefined : (e.payload as unknown as Record<string, unknown>)[key];
      const prompt = turn.find((e) => e.payload.hook_event_name === 'UserPromptSubmit');
      const stop = turn.find((e) => e.payload.hook_event_name === 'Stop');
      const inTurn = turn.filter((e) => prompt !== undefined && e.at >= prompt.at);
      const ids = [...new Set(inTurn.map((e) => field(e, 'prompt_id')))];
      const reply = field(stop, 'last_assistant_message');
      const tools = (event: string) =>
        turn
          .filter((e) => e.payload.hook_event_name === event)
          .map((e) => String(e.payload.tool_name))
          .sort()
          .join(', ');
      return [
        ok(
          'every hook from `UserPromptSubmit` to `Stop` carries one `prompt_id`',
          prompt !== undefined &&
            stop !== undefined &&
            ids.length === 1 &&
            typeof ids[0] === 'string' &&
            ids[0] !== '',
          `${String(inTurn.length)} hooks, ${String(ids.length)} id(s)${
            ids.includes(undefined) ? ', one with none' : ''
          }`,
        ),
        ok(
          "`Stop`'s `last_assistant_message` is the reply (the word done)",
          typeof reply === 'string' && reply.trim().toLowerCase().replace(/\.$/, '') === 'done',
          stop === undefined ? 'no Stop' : JSON.stringify(reply ?? null),
        ),
        ok(
          "each tool's `PreToolUse` has its `PostToolUse` in the turn (the record's tool counts)",
          tools('PreToolUse') !== '' && tools('PreToolUse') === tools('PostToolUse'),
          tools('PreToolUse'),
        ),
      ];
    },
  },
  // Sprint 5.14: a subagent's report, as a prompt Claude Code submits itself.
  {
    name: 'subagent-handback',
    scenario: 'subagent-handback',
    source: 'sprint 5.14 (P1, P3)',
    why: "A session's label comes only from the user's own prompt; a subagent's hand-back labelled two sessions.",
    score: (rec) => {
      // Every prompt from the post on is one the session submitted itself: the message, then the agent's.
      const prompts = hooks(
        rec,
        num(rec, 'postAt'),
        num(rec, 'endAt'),
        named('UserPromptSubmit'),
      ).map((e) => e.payload.prompt ?? '');
      const handback = prompts.find((p) => p.trimStart().startsWith('<agent-message from="'));
      const typed = prompts.filter((p) => isUserPrompt(p));
      const starts = JSON.stringify(prompts.map((p) => p.trimStart().slice(0, 32)));
      return [
        {
          what: 'the subagent\'s report reaches the session as a `UserPromptSubmit` starting `<agent-message from="…">`',
          // WARN, not FAIL: the run didn't meet the form (a model or rollout that sends the notification only).
          verdict: handback === undefined ? 'WARN' : 'PASS',
          measured: starts,
        },
        ok(
          'every prompt the session submitted itself is one `isUserPrompt` skips, so none labels it',
          prompts.length > 0 && typed.length === 0,
          typed.length === 0
            ? `${String(prompts.length)} skipped`
            : JSON.stringify(typed.map((p) => p.slice(0, 40))),
        ),
      ];
    },
  },
  // Sprint 5.21 (P1, P8): the first command as `claude`'s own prompt argument, last after a `--`, nothing typed.
  {
    name: 'prompt-argument',
    scenario: 'prompt-argument',
    source: 'sprint 5.21 (P1, P6, P8), T5-50',
    why: "An ask's first command is `claude`'s own prompt argument: behind the user's extra arguments and a `--`, it must start exactly one turn with the whole prompt, a plugin skill's command run as the user's own.",
    score: (rec) => [
      ...[...PROMPT_ARGUMENT_SKILLS, 'plain'].flatMap((form) => promptArgumentForm(rec, form)),
      ...PROMPT_ARGUMENT_SKILLS.map((form, i) => {
        const reply = str(rec, `${form}.reply`);
        return ok(
          `${form}: the plugin's skill runs with its arguments`,
          reply.includes(`PLUGIN-PROBE T1-${String(i + 1)}`),
          reply,
        );
      }),
    ],
  },
  // T1-18: the folder-trust prompt lights *needs you*, read from the output by the adapter's own `trust.ts`.
  {
    name: 'trust-needs-you',
    scenario: 'trust',
    source: 'T1-18, ADR 0003 (amended 2026-12-13)',
    why: "Canopy lights *needs you* while Claude Code's folder-trust prompt shows, from its words in the output: nothing else says so, and should they change, the light stays *idle* with Claude waiting on the user.",
    score: (rec) => {
      const shown = str(rec, 'freshTrust');
      const launchAt = num(rec, 'freshLaunchAt');
      const holdEnd = num(rec, 'freshHoldEndAt');
      const wordsAt = num(rec, 'freshWordsAt');
      const shownAt = num(rec, 'freshShownAt');
      const freshPid = num(rec, 'freshPid');
      const freshStatuses = [
        ...new Set(
          registryOf(rec, freshPid)
            .filter((r) => r.at <= holdEnd)
            .map((r) => r.status),
        ),
      ];
      const exitAt = num(rec, 'freshExitAt');
      const answerAt = num(rec, 'freshAnswerAt');
      const trustedLaunch = num(rec, 'trustedLaunchAt');
      const whileShown = hooks(rec, launchAt, exitAt >= 0 ? exitAt + 500 : holdEnd);
      const trustedPid = num(rec, 'trustedPid');
      const entry = registryOf(rec, trustedPid).find(
        (r) => r.at >= trustedLaunch && r.status !== 'missing',
      );
      const startAt = num(rec, 'trustedStartAt');
      return [
        // A fresh repo that showed no prompt didn't test the case.
        shown === 'prompt'
          ? ok(
              'a fresh repo shows the folder-trust prompt',
              true,
              `shown ${ms(shownAt - launchAt)} after the start`,
            )
          : {
              what: 'a fresh repo shows the folder-trust prompt',
              verdict: 'WARN',
              measured: 'not shown',
            },
        ok(
          "the adapter's `showsTrustPrompt` finds its words in the output",
          wordsAt >= 0,
          wordsAt >= 0 ? `${ms(wordsAt - launchAt)} after the start` : 'not found',
        ),
        ok(
          'no hook comes while it shows, nor once No, exit ends it',
          whileShown.length === 0,
          describeHooks(whileShown),
        ),
        ok(
          'its registry entry stays missing while it shows',
          freshStatuses.length > 0 && freshStatuses.every((st) => st === 'missing'),
          freshStatuses.join(', ') || 'no reads',
        ),
        ok(
          'No, exit ends the process, saying the folder isn’t trusted',
          exitAt >= 0 && str(rec, 'freshExitWords') === 'yes',
          exitAt >= 0
            ? `exit ${String(num(rec, 'freshExitCode'))} ${ms(exitAt - answerAt)} after Enter`
            : 'still running',
        ),
        ok(
          'in a trusted folder the words don’t show before its SessionStart',
          str(rec, 'trustedWords') === 'no',
          str(rec, 'trustedWords') === 'no' ? 'not shown' : 'shown',
        ),
        ok(
          'in a trusted folder the registry entry and SessionStart come at its start',
          entry !== undefined,
          entry === undefined
            ? 'no entry'
            : `entry ${entry.status} at ${ms(entry.at - trustedLaunch)}, SessionStart at ${ms(startAt - trustedLaunch)}`,
        ),
      ];
    },
  },
  // Sprint 7.3 (P1, P2): Canopy's own session, in `<app data>/canopy-session/`, a folder that isn't a git repo.
  {
    name: 'canopy-folder',
    scenario: 'canopy',
    source: 'sprint 7.3 (P1, P2), ADRs 0003, 0008',
    why: "Canopy starts its own session in a folder of its own that isn't a git repo: a first start there may meet the folder-trust prompt, which the user answers once on its card, and the adapter's ready signal must wait for it; a later start meets none.",
    score: (rec) => {
      const first = str(rec, 'firstTrust');
      const firstAt = num(rec, 'firstAt');
      const holdEnd = num(rec, 'firstHoldEndAt');
      const firstStatuses = [
        ...new Set(
          registryOf(rec, num(rec, 'pidA'))
            .filter((r) => r.at >= firstAt && r.at <= holdEnd)
            .map((r) => r.status),
        ),
      ];
      const second = str(rec, 'secondTrust');
      const resumeAt = num(rec, 'resumeAt');
      const entry = registryOf(rec, num(rec, 'pidB')).find(
        (r) => r.at >= resumeAt && r.status !== 'missing',
      );
      return [
        // The stable folder is trusted on the scenario's first run, and meets no prompt after: the fresh folder's
        // case is `ready-after-trust`'s on every run.
        first === 'prompt'
          ? ok(
              "while the first start's folder-trust prompt shows, its registry entry stays missing, so the ready signal waits",
              firstStatuses.length > 0 && firstStatuses.every((st) => st === 'missing'),
              firstStatuses.join(', ') || 'no reads',
            )
          : ok(
              'the first start meets no folder-trust prompt: the folder was trusted on an earlier run',
              first === 'no prompt',
              first,
            ),
        ok(
          'a later start in the same folder meets no folder-trust prompt',
          second === 'no prompt',
          second,
        ),
        ok(
          "a later start's registry entry appears, the adapter's ready signal",
          entry !== undefined,
          entry === undefined
            ? 'no entry'
            : `${entry.status} ${ms(entry.at - resumeAt)} after the start`,
        ),
      ];
    },
  },
  {
    name: 'canopy-resume',
    scenario: 'canopy',
    source: 'sprint 7.3 (P1, P2), ADR 0010',
    why: 'After a quit and relaunch Canopy resumes its own session with `--resume <id>` in its folder, and the user expects the same conversation, not a new one.',
    score: (rec) => {
      const id = str(rec, 'idA');
      const resumeAt = num(rec, 'resumeAt');
      const starts = hooks(rec, resumeAt, Number.POSITIVE_INFINITY, named('SessionStart'));
      const recalled = str(rec, 'recalled');
      return [
        ok(
          '`--resume <id>` sends `SessionStart` with `source: resume` and that id',
          starts.some((e) => e.payload.source === 'resume' && e.payload.session_id === id),
          `${describeHooks(starts)}; id ${short(id)}`,
        ),
        ok(
          'the resumed conversation recalls a word said before the quit',
          recalled.toUpperCase().includes(CANOPY_WORD),
          recalled.slice(0, 80),
        ),
      ];
    },
  },

  // T5-96: a session's tool list once the session API's tools change, live and across a resume.
  {
    name: 'tools-changed',
    scenario: 'tools-changed',
    source: 'T5-96 (its trial on 2.1.346), T5-86',
    why: "A session started before Canopy's tools changed calls them from its first copy of their schemas, so a refusal names the tool's parameters now (`protocol.ts`); were the copy refreshed, `notifications/tools/list_changed` would be the fix instead.",
    score: (rec) => {
      const [first, live, resumed] = ['reply1', 'reply2', 'reply3'].map((k) =>
        str(rec, k).toLowerCase(),
      );
      const methods1 = str(rec, 'methods1');
      const methods2 = str(rec, 'methods2');
      const recordedLive = str(rec, 'recordedLive');
      const recordedResumed = str(rec, 'recordedResumed');
      return [
        ok(
          "both starts' bridges name the session; each connection initializes and lists the tools",
          str(rec, 'hellos') === 'ok, ok' &&
            [methods1, methods2].every((m) => /initialize/.test(m) && /tools\/list/.test(m)),
          `${str(rec, 'hellos')}; first: ${methods1}; resumed: ${methods2}`,
        ),
        ok(
          `the session loads the probe as first listed (\`${PROBE_PARAMS[0]}\`)`,
          first?.includes(PROBE_PARAMS[0]) === true,
          first ?? '',
        ),
        ok(
          'on `notifications/tools/list_changed` Claude Code lists the tools again',
          str(rec, 'relisted') === 'yes' && (methods1.match(/tools\/list/g)?.length ?? 0) >= 2,
          `relisted: ${str(rec, 'relisted')}; ${methods1}`,
        ),
        ok(
          `after it, a new ToolSearch still gives the first schema (\`${PROBE_PARAMS[0]}\`), and records none`,
          live?.includes(PROBE_PARAMS[0]) === true && recordedLive === PROBE_PARAMS[0],
          `reply: ${live ?? ''}; recorded: ${recordedLive}`,
        ),
        ok(
          `after a \`--resume\` on new tools, still the first schema (\`${PROBE_PARAMS[0]}\`), and none recorded`,
          resumed?.includes(PROBE_PARAMS[0]) === true && recordedResumed === PROBE_PARAMS[0],
          `reply: ${resumed ?? ''}; recorded: ${recordedResumed}`,
        ),
      ];
    },
  },

  // Sprint 7.5 (P2, P4): the permission mode a repo's sessions start in, passed with `--permission-mode`.
  {
    name: 'permission-mode',
    scenario: 'permission-mode',
    source: 'sprint 7.5 (P2, P4), `src/main/agents/claude/args.ts`, ADR 0015',
    why: "A repo's sessions start in its permission mode, passed after the user's extra arguments: each offered mode must start in that mode, the last of two flags must win, an unknown one must not start, and nothing may be saved to `~/.claude.json`.",
    score: scorePermissionMode,
  },
  // T5-116: the ask line, appended to the system prompt as the adapter passes it.
  {
    name: 'ask-line',
    scenario: 'ask-line',
    source: 'T5-116, `src/main/agents/claude/args.ts`, ADR 0015',
    why: "A repo's sessions get Canopy's ask line, so a question with a few answers comes as `AskUserQuestion`, which Fly answers with a key: the line must turn such a question into the tool, leave an open one in text, keep a repo's own appended prompt, and save nothing to `~/.claude.json`.",
    score: scoreAskLine,
  },
  // Sprint 7.8: Claude's redraw after a resize, as Fly's HUD lends a session's terminal and gives it back.
  {
    name: 'resize-redraw',
    scenario: 'resize-redraw',
    source: 'sprint 7.8 (P1, P8), `src/renderer/src/terminal.ts`',
    why: "Fly's HUD lends a session's own terminal to its centre and back, which resizes it each way: at rest Claude must redraw within 150 ms and its input box read after, and the transcript must keep every line of a reply. While Claude streams, a resize drops lines from the screen, as a window resize does: P1 measured at most two a round trip, and the sprint shipped with that, so more is a FAIL.",
    score: scoreResizeRedraw,
  },
  // Sprint 7.1 (P12): what Fly's cards and feed read, with the adapter's own reading (`fly.ts`, types only).
  {
    name: 'fly-permission',
    scenario: 'fly-dialogs',
    source: 'sprint 7.1 (P2, P3, P12), ADR 0003',
    why: "Fly's permission card shows the tool, its whole input and Claude's suggestions, read from `PermissionRequest`.",
    score: (rec) => {
      const turn = hooks(rec, num(rec, 'bashAt'), num(rec, 'bashStopAt') + 1);
      const request = turn.find(
        (e) => e.payload.hook_event_name === 'PermissionRequest' && e.payload.tool_name === 'Bash',
      );
      const pre = turn.find(
        (e) => e.payload.hook_event_name === 'PreToolUse' && e.payload.tool_name === 'Bash',
      );
      const dialog = request === undefined ? undefined : flyDialog(payloadOf(request));
      const suggestions =
        request === undefined ? undefined : payloadOf(request)['permission_suggestions'];
      return [
        {
          what: "the `touch` asks: a `PermissionRequest` for Bash (none when the user's own settings allow it)",
          verdict: request === undefined ? 'WARN' : 'PASS',
          measured: request === undefined ? 'no PermissionRequest' : 'asked',
        },
        ok(
          "the adapter reads it as a permission card with the command in its input, as its `PreToolUse`'s",
          request === undefined ||
            (dialog?.kind === 'permission' &&
              dialog.tool === 'Bash' &&
              dialog.input.includes('touch e1-fly.txt') &&
              pre !== undefined &&
              toolCall(pre.payload) === toolCall(request.payload)),
          dialog === undefined ? 'no dialog' : JSON.stringify(dialog).slice(0, 120),
        ),
        {
          what: 'it carries `permission_suggestions`, an array, which the card words',
          verdict: request === undefined ? 'WARN' : Array.isArray(suggestions) ? 'PASS' : 'FAIL',
          measured: JSON.stringify(suggestions ?? null).slice(0, 160),
        },
      ];
    },
  },
  {
    name: 'fly-question',
    scenario: 'fly-dialogs',
    source: 'sprint 7.1 (P2, P3, P12)',
    why: "Fly's question card shows every question, header and option, read from `AskUserQuestion`'s `PermissionRequest`.",
    score: (rec) => {
      const turn = hooks(rec, num(rec, 'questionAt'), num(rec, 'questionStopAt') + 1);
      const read = (event: string) => {
        const e = turn.find(
          (h) => h.payload.hook_event_name === event && h.payload.tool_name === 'AskUserQuestion',
        );
        return e === undefined ? undefined : flyDialog(payloadOf(e));
      };
      const request = read('PermissionRequest');
      const pre = read('PreToolUse');
      const q = request?.kind === 'question' ? request.questions[0] : undefined;
      return [
        ok(
          'the adapter reads the `PermissionRequest` as a question with its header, options and descriptions',
          q !== undefined &&
            q.question.length > 0 &&
            q.options.length >= 2 &&
            q.options.every((o) => o.label.length > 0) &&
            typeof q.multiSelect === 'boolean',
          request === undefined ? 'no question read' : JSON.stringify(request).slice(0, 160),
        ),
        ok(
          'its `PreToolUse` carries the same questions',
          pre !== undefined && JSON.stringify(pre) === JSON.stringify(request),
          pre === undefined ? 'no PreToolUse read' : 'read',
        ),
        ok(
          "the question shows on screen while the hook is out (2.1.346's lower-case footer)",
          str(rec, 'questionShown') === 'yes',
          str(rec, 'questionShown'),
        ),
      ];
    },
  },
  {
    name: 'fly-answers',
    scenario: 'fly-dialogs',
    source: 'sprint 7.7 (P12)',
    why: "Fly's detail shows what the user answered in a turn, read from `AskUserQuestion`'s `PostToolUse` `tool_response.answers`, an object keyed by each question's text.",
    score: (rec) => {
      const turn = hooks(rec, num(rec, 'questionAt'), num(rec, 'questionStopAt') + 1);
      const post = turn.find(
        (h) =>
          h.payload.hook_event_name === 'PostToolUse' && h.payload.tool_name === 'AskUserQuestion',
      );
      const payload = post === undefined ? undefined : payloadOf(post);
      const response = payload?.['tool_response'];
      const answers =
        typeof response === 'object' && response !== null
          ? (response as Record<string, unknown>)['answers']
          : undefined;
      const event = payload === undefined ? undefined : flyEvent(payload);
      return [
        ok(
          'its `PostToolUse` carries `tool_response.answers`, an object of strings keyed by question',
          typeof answers === 'object' &&
            answers !== null &&
            !Array.isArray(answers) &&
            Object.values(answers).length > 0 &&
            Object.values(answers).every((v) => typeof v === 'string'),
          post === undefined ? 'no PostToolUse' : JSON.stringify(answers ?? null).slice(0, 160),
        ),
        ok(
          'the adapter reads the asked question with the option picked',
          event?.type === 'answers' &&
            event.answers.some((a) => a.question === 'Which colour?' && a.answer.length > 0),
          JSON.stringify(event ?? null).slice(0, 160),
        ),
      ];
    },
  },
  {
    name: 'fly-tasks',
    scenario: 'fly-dialogs',
    source: 'sprint 7.1 (P2 (e), P3, P10, P12), ADR 0003',
    why: "Fly's feed lists each task Claude makes and finishes, from `TaskCreated` and `TaskCompleted`, sent only with CLAUDE_CODE_ENABLE_TODO_TOOLS=1.",
    score: (rec) => {
      const turn = hooks(rec, num(rec, 'tasksAt'), num(rec, 'tasksStopAt') + 1);
      const events = turn.flatMap((e) => {
        const event = flyEvent(payloadOf(e));
        return event?.type === 'task' ? [event] : [];
      });
      return [
        ok(
          'with the variable set, a task made and then done reach the adapter, each with its subject',
          events.length >= 2 &&
            events[0]?.done === false &&
            events.some((e) => e.done && e.subject === events[0]?.subject),
          JSON.stringify(events),
        ),
      ];
    },
  },
  {
    name: 'fly-plan',
    scenario: 'fly-plan',
    source: 'sprint 7.1 (P2 (d)), T7-6, T7-29, ADR 0003',
    why: "Fly's plan card shows the plan from `ExitPlanMode`'s `PermissionRequest`; the check's own plan file stays in its folder, never the user's `~/.claude/plans/`.",
    score: (rec) => {
      const turn = hooks(rec, num(rec, 'planAt'), num(rec, 'planStopAt') + 1);
      // Fly reads a plan from its `PermissionRequest` alone; its `PreToolUse` carries the same input.
      const event = turn.find(
        (h) =>
          h.payload.hook_event_name === 'PermissionRequest' &&
          h.payload.tool_name === 'ExitPlanMode',
      );
      const request = event === undefined ? undefined : flyDialog(payloadOf(event));
      const stop = turn.filter((e) => e.payload.hook_event_name === 'Stop').at(-1);
      const mode = stop === undefined ? undefined : payloadOf(stop)['permission_mode'];
      const userPlans = num(rec, 'userPlansAdded');
      const keys = JSON.parse(str(rec, 'keysAdded')) as string[];
      return [
        manualToPlan(rec, 'footers'),
        ok(
          'the adapter reads the `PermissionRequest` as a plan card with its text',
          request?.kind === 'plan' && request.plan.trim().length > 0,
          request === undefined ? 'no plan read' : JSON.stringify(request).slice(0, 160),
        ),
        ok(
          'the approval shows on screen while the hook is out (2.1.346\'s "Would you like to proceed?")',
          str(rec, 'planShown') === 'yes',
          str(rec, 'planShown'),
        ),
        ok(
          "the plan file is saved in the session's folder, as its `--settings`' `plansDirectory` names",
          str(rec, 'planFile') === 'in the folder' && num(rec, 'folderPlans') >= 1,
          `${str(rec, 'planFile')}, ${String(num(rec, 'folderPlans'))} file(s) there`,
        ),
        ok(
          "nothing is saved to the user's `~/.claude/plans/` or as a new key of `~/.claude.json`",
          userPlans === 0 && keys.length === 0,
          `${String(userPlans)} plan file(s) added; keys added: ${keys.length === 0 ? 'none' : keys.join(', ')}`,
        ),
        ok(
          'approving on its first choice ends plan mode: the turn ends in another mode',
          typeof mode === 'string' && mode !== 'plan',
          `Stop's permission_mode ${JSON.stringify(mode ?? null)}`,
        ),
      ];
    },
  },
  // Sprint 7.2 (P10): Fly's answers, each sent the shipped way and read back from what Claude Code did with it.
  {
    name: 'fly-send',
    scenario: 'fly-answer',
    source: 'sprint 7.2 (P1 (a), P7), `src/main/agents/claude/typing.ts`',
    why: "A card's prompt is typed in pieces and sent with Enter, confirmed by its `UserPromptSubmit` within 2 s, once and exactly as typed.",
    score: (rec) => {
      const sends = JSON.parse(str(rec, 'sends')) as { outcome: string; exact: boolean }[];
      return [
        ok(
          'every prompt sent from a card was submitted, and reached Claude exactly',
          sends.length >= 3 && sends.every((s) => s.outcome === 'sent' && s.exact),
          JSON.stringify(sends),
        ),
      ];
    },
  },
  {
    name: 'fly-answer-permission',
    scenario: 'fly-answer',
    source: 'sprint 7.2 (P1 (b), P3, P4), ADR 0026',
    why: 'Fly allows a permission through the answering hook, with a rule Claude offered for this session only: the tool runs, and no settings file is written.',
    score: (rec) => {
      const replied = num(rec, 'bashRepliedAt');
      const post = hooks(
        rec,
        replied,
        num(rec, 'bashStopAt') + 1,
        (p) => p.hook_event_name === 'PostToolUse' && p.tool_name === 'Bash',
      )[0];
      const choice = str(rec, 'bashChoice');
      return [
        ok(
          "the hook sent its request with the session's secret, and its reply ran the `touch` (`PostToolUse`)",
          str(rec, 'secretSent') === 'yes' && post !== undefined && str(rec, 'file1') === 'made',
          `secret ${str(rec, 'secretSent')}; ${post === undefined ? 'no PostToolUse' : `PostToolUse ${String(Math.round(post.at - replied))} ms after the reply`}; file ${str(rec, 'file1')}`,
        ),
        {
          what: 'a rule Claude offered was applied for the session (none offered is a WARN)',
          verdict: choice === 'allow' ? 'WARN' : 'PASS',
          measured: `${choice}; offered ${str(rec, 'suggestionTypes')}`,
        },
        ok(
          "nothing was written to the folder's settings files or as a new key of `~/.claude.json`",
          str(rec, 'settingsChanged') === 'no' && str(rec, 'keysAdded') === '[]',
          `settings changed: ${str(rec, 'settingsChanged')}; keys added: ${str(rec, 'keysAdded')}`,
        ),
      ];
    },
  },
  {
    name: 'fly-answer-question',
    scenario: 'fly-answer',
    source: 'sprint 7.2 (P1 (d), P5)',
    why: "Fly answers a question through the answering hook, a pick and typed text in one answer, and Claude gets it as the terminal's own answer.",
    score: (rec) => {
      const replied = num(rec, 'questionRepliedAt');
      const post = hooks(
        rec,
        replied,
        num(rec, 'questionStopAt') + 1,
        (p) => p.hook_event_name === 'PostToolUse' && p.tool_name === 'AskUserQuestion',
      )[0];
      const response = post === undefined ? undefined : payloadOf(post)['tool_response'];
      const answers =
        typeof response === 'object' && response !== null
          ? (response as Record<string, unknown>)['answers']
          : undefined;
      return [
        ok(
          'its `PostToolUse` carries the answer: "Blue, a little darker" for "Which colour?"',
          typeof answers === 'object' &&
            answers !== null &&
            (answers as Record<string, unknown>)['Which colour?'] === 'Blue, a little darker',
          JSON.stringify(answers ?? null).slice(0, 160),
        ),
      ];
    },
  },
  {
    name: 'fly-answer-plan',
    scenario: 'fly-answer',
    source: 'sprint 7.2 (P1 (c), P6), T7-29',
    why: "Fly's *Keep planning* sends the plan back with the user's words, and *Approve, and accept edits* ends plan mode in `acceptEdits` for the session, so the plan's edit runs with no request.",
    score: (rec) => {
      const stop = hooks(
        rec,
        num(rec, 'approvedAt'),
        num(rec, 'planStopAt') + 1,
        (p) => p.hook_event_name === 'Stop',
      ).at(-1);
      const mode = stop === undefined ? undefined : payloadOf(stop)['permission_mode'];
      const asked = JSON.parse(str(rec, 'askedAfterApproval')) as string[];
      return [
        manualToPlan(rec, 'footersB'),
        ok(
          'the feedback brought a new plan, which took it in',
          str(rec, 'replanHasFeedback') === 'yes',
          `plan asked again ${String(Math.round(num(rec, 'replanAt') - num(rec, 'feedbackAt')))} ms after the feedback; it has the step: ${str(rec, 'replanHasFeedback')}`,
        ),
        ok(
          'approved with edits accepted: the turn ends in `acceptEdits`, the file written with no request',
          mode === 'acceptEdits' && str(rec, 'planFileMade') === 'made' && asked.length === 0,
          `Stop's permission_mode ${JSON.stringify(mode ?? null)}; file ${str(rec, 'planFileMade')}; asked after: ${JSON.stringify(asked)}`,
        ),
        ok(
          "no plan was saved to the user's `~/.claude/plans/`",
          num(rec, 'userPlansAdded') === 0,
          `${String(num(rec, 'userPlansAdded'))} added`,
        ),
      ];
    },
  },
  {
    name: 'fly-hook-cost',
    scenario: 'fly-answer',
    source: 'sprint 7.2 (P3, P12)',
    why: 'A waiting answering hook may wait a day: over a minute it must stay open, few processes, and near no CPU; every hook is closed by the end.',
    score: (rec) => {
      const count = num(rec, 'hookProcesses');
      const cpu = num(rec, 'hookCpuMs');
      return [
        ok(
          'after a minute the hook still waits',
          str(rec, 'hookStillWaiting') === 'yes',
          str(rec, 'hookStillWaiting'),
        ),
        ok(
          'it runs at most 6 processes, which used under 200 ms of CPU in the minute',
          count > 0 && count <= 6 && cpu < 200,
          `${String(count)} processes, ${String(cpu)} ms of CPU, ${String(num(rec, 'hookRssKb'))} KB resident`,
        ),
        ok(
          'no answering hook is left open once the sessions exit',
          num(rec, 'heldLeftOpen') === 0,
          `${String(num(rec, 'heldLeftOpen'))} left open`,
        ),
      ];
    },
  },
  {
    name: 'fly-message-turn',
    scenario: 'inbox-post',
    source: 'sprint 7.1 (P2 (f), P3, P12)',
    why: "A turn a message started makes no *turn ended* card and is marked with its sender in Fly's feed.",
    score: (rec) => {
      const idle = promptWith(rec, 'INBOX-IDLE', num(rec, 'idlePostAt'));
      const from = turnFrom(idle?.payload.prompt ?? '');
      return [
        ok(
          "the adapter reads the posted turn's prompt as a message from its sender",
          from.from === 'message' && from.sender === 'canopy-e1-sender',
          idle === undefined ? 'no prompt' : JSON.stringify(from),
        ),
      ];
    },
  },
  // T7-26: a plan approved from Fly in a session started in *Manual* and put in plan mode with Shift+Tab.
  {
    name: 'fly-approve-plain',
    scenario: 'fly-approve',
    source: 'T7-26 (T4-47 step 18), ADR 0026',
    why: "Fly's plain *Approve* leaves the session asking before each edit, as the terminal's *Yes, manually approve edits* does; only *Approve, and accept edits* writes with no request. No answer widens a session's mode.",
    score: (rec) => flyApproveScore(rec, 'approve'),
  },
  {
    name: 'fly-approve-edits',
    scenario: 'fly-approve',
    source: 'T7-26, sprint 7.2 (P6)',
    why: "Fly's *Approve, and accept edits* ends plan mode in `acceptEdits` for the session: the plan's write and the next one run with no request. Nothing of the user's is written.",
    score: (rec) => [
      ...flyApproveScore(rec, 'edits'),
      ok(
        "nothing was written to the folder's settings files, as a new key of `~/.claude.json` or in `~/.claude/plans/`, and no answering hook was left open",
        str(rec, 'settingsChanged') === 'no' &&
          str(rec, 'keysAdded') === '[]' &&
          num(rec, 'userPlansAdded') === 0 &&
          num(rec, 'heldLeftOpen') === 0,
        `settings changed: ${str(rec, 'settingsChanged')}; keys added: ${str(rec, 'keysAdded')}; plans added: ${String(num(rec, 'userPlansAdded'))}; left open: ${String(num(rec, 'heldLeftOpen'))}`,
      ),
    ],
  },
  // T7-21: the tool a session runs now, for Fly's pop-out band and the HUD's head.
  {
    name: 'running-tool',
    scenario: 'running-tool',
    source: 'T7-21 (#226), ADR 0003',
    why: "Fly shows the tool a turn runs now from its `PreToolUse` to its `PostToolUse`, paired by `tool_use_id`: a Bash command, a path, calls at once and a subagent's.",
    score: (rec) => scoreRunningTool(rec),
  },
  // T5-140: a new worktree gets no copy of the local settings, and removal takes a stale one as stale.
  {
    name: 'worktree-rules',
    scenario: 'worktree-rules',
    source: 'T5-140 (T4-61 step 24), ADRs 0009 and 0005',
    why: "A worktree Canopy makes gets no copy of `.claude/settings.local.json`: in a linked worktree Claude Code reads the repo folder's beside the worktree's own, and saves a *don't ask again* rule in the repo folder's, so a copy only goes stale.",
    score: (rec) => [
      ok(
        "`/permissions` in the worktree lists the repo folder's local rule and the worktree's own",
        str(rec, 'listsRepo') === 'yes' && str(rec, 'listsCopy') === 'yes',
        `the repo folder's: ${str(rec, 'listsRepo')}; the worktree's: ${str(rec, 'listsCopy')}`,
      ),
      ok(
        "a Bash prompt offers *don't ask again*, and its rule is saved in the repo folder's file, the worktree's unchanged",
        str(rec, 'option') !== '' &&
          str(rec, 'ruleIn') === 'repo' &&
          str(rec, 'copyChanged') === 'no' &&
          str(rec, 'tagMade') === 'yes',
        `option ${JSON.stringify(str(rec, 'option'))}; rule saved in: ${str(rec, 'ruleIn')}; the worktree's changed: ${str(rec, 'copyChanged')}; command ran: ${str(rec, 'tagMade')}`,
      ),
      ok(
        'no new key in `~/.claude.json`',
        str(rec, 'keysAdded') === '[]',
        `keys added: ${str(rec, 'keysAdded')}`,
      ),
    ],
  },
  // T5-143 (T5-67): a first command typed, not sent, when its setup script failed or was skipped (sprint 5.21, P3).
  {
    name: 'prompt-typed',
    scenario: 'prompt-typed',
    source: 'T5-143, T5-67, sprint 5.21 (P3), sprint 5.17 (P1)',
    why: "When a worktree's setup script fails or is skipped, an ask's first command is typed into Claude's input for the user to send: typed in 128-character pieces, an 8 KiB prompt must show whole as the user's own text, never as a paste, and nothing may submit it.",
    score: scorePromptTyped,
  },
  // T7-66 (T4-89's walk, step E1): a prompt typed while a turn runs, for *Activity*'s turn rows (`turns.ts`).
  {
    name: 'queued-prompt',
    scenario: 'queued-prompt',
    source: 'T7-66, sprint 5.19 (P2), ADR 0025',
    why: "*Activity*'s turns come from the hooks alone: a prompt typed during a tool call joins that turn, and one typed while it only replies runs after it, with a `Stop` of its own and no `UserPromptSubmit` of its own.",
    score: scoreQueuedPrompt,
  },
];

/**
 * `queued-prompt` (T7-66): the hooks of a prompt typed during a turn's tool call, then during a turn's reply. A run that
 * typed it too late (the tool done, or the reply), so it wasn't queued, is a WARN: the race wasn't met.
 */
function scoreQueuedPrompt(rec: ScenarioRecording): Assertion[] {
  const id = (e: ReceivedEvent | undefined): unknown =>
    (e?.payload as { prompt_id?: unknown } | undefined)?.prompt_id;
  const reply = (e: ReceivedEvent | undefined): string => {
    const message = (e?.payload as { last_assistant_message?: unknown } | undefined)
      ?.last_assistant_message;
    return typeof message === 'string' ? message : '';
  };
  const ids = (list: readonly (ReceivedEvent | undefined)[]) =>
    list.map((e) => short(e === undefined ? undefined : String(id(e)))).join(', ');
  /** The race met or not: an assertion of a part whose prompt wasn't queued is a WARN. */
  const graded = (met: boolean, what: string, pass: boolean, measured: string): Assertion =>
    met ? ok(what, pass, measured) : { what, verdict: 'WARN', measured: `not queued; ${measured}` };
  const part = (from: number, to: number, word: string) => {
    const all = hooks(rec, from, to);
    const prompts = all.filter((e) => e.payload.hook_event_name === 'UserPromptSubmit');
    const stops = all.filter((e) => e.payload.hook_event_name === 'Stop');
    return {
      turn: prompts[0],
      queued: prompts.find((e) => (e.payload.prompt ?? '').startsWith('After that')),
      stops,
      posts: all.filter((e) => e.payload.hook_event_name === 'PostToolUse'),
      answered: (e: ReceivedEvent | undefined) => new RegExp(`\\b${word}\\b`, 'i').test(reply(e)),
      replied: `${String(stops.length)} Stop(s), ids ${ids(stops)}, last reply ${JSON.stringify(reply(stops.at(-1)).slice(0, 20))}`,
    };
  };

  // During a tool call: queued when its submit came before the tool's result.
  const tool = part(num(rec, 'tool.typedAt'), num(rec, 'reply.typedAt'), 'two');
  const toolPost = tool.posts[0];
  const toolMet =
    tool.queued !== undefined && toolPost !== undefined && tool.queued.at < toolPost.at;
  // During a reply: queued when its submit came before the turn's `Stop`.
  const text = part(num(rec, 'reply.typedAt'), num(rec, 'endAt'), 'three');
  const [first, second] = text.stops;
  const textMet = text.queued !== undefined && first !== undefined && text.queued.at < first.at;
  const between =
    first === undefined || second === undefined
      ? []
      : hooks(rec, first.at + 1, second.at, named('UserPromptSubmit'));
  return [
    graded(
      toolMet,
      "during a tool call: the typed prompt is submitted at once, with the running turn's `prompt_id`, before the tool's `PostToolUse`",
      id(tool.queued) === id(tool.turn),
      `submit ids ${ids([tool.turn, tool.queued])}`,
    ),
    graded(
      toolMet,
      "…and joins that turn: its one `Stop`, with the turn's `prompt_id`, answers it",
      tool.stops.length === 1 &&
        id(tool.stops[0]) === id(tool.turn) &&
        tool.answered(tool.stops[0]),
      tool.replied,
    ),
    graded(
      textMet,
      "during a reply with no tools: the typed prompt is submitted at once, with the running turn's `prompt_id`",
      id(text.queued) === id(text.turn) && text.posts.length === 0,
      `submit ids ${ids([text.turn, text.queued])}, ${String(text.posts.length)} tool result(s)`,
    ),
    graded(
      textMet,
      "…and runs after it: the turn's `Stop`, then a `Stop` with a `prompt_id` of its own and no `UserPromptSubmit` before it, answering it",
      text.stops.length === 2 &&
        id(first) === id(text.turn) &&
        id(second) !== undefined &&
        id(second) !== id(text.turn) &&
        between.length === 0 &&
        text.answered(second),
      `${text.replied}; ${String(between.length)} submit(s) between`,
    ),
  ];
}

/**
 * `prompt-typed` (T5-143): the typed form shows whole, as text, unsent. The same prompt in one write must still be
 * taken as a paste, or the typed form's pass shows nothing about pieces: a WARN to read, as the measured race wasn't
 * met.
 */
function scorePromptTyped(rec: ScenarioRecording): Assertion[] {
  const pasted = str(rec, 'atOnce.pasted');
  return [
    ok(
      'typed: the 8 KiB prompt typed in pieces is not taken as a paste',
      str(rec, 'typed.pasted') === 'no',
      str(rec, 'typed.pasted') === 'no'
        ? 'no paste chip'
        : 'a `[Pasted text` chip in the input box',
    ),
    ok(
      'typed: the whole prompt shows in the input box, head to tail',
      str(rec, 'typed.shown') === 'whole',
      str(rec, 'typed.shown'),
    ),
    ok(
      'typed and at once: nothing submits the prompt (no Enter, no tokens)',
      num(rec, 'typed.prompts') === 0 && num(rec, 'atOnce.prompts') === 0,
      `${String(num(rec, 'typed.prompts'))} and ${String(num(rec, 'atOnce.prompts'))} UserPromptSubmit`,
    ),
    {
      what: 'at once: the same prompt in one write is taken as a paste, so pieces are what keep it text',
      verdict: pasted === 'yes' ? 'PASS' : 'WARN',
      measured:
        pasted === 'yes'
          ? 'a `[Pasted text` chip in the input box'
          : `no paste chip (${str(rec, 'atOnce.shown')}): one write no longer pastes, so the typed form's pass shows nothing about pieces`,
    },
  ];
}

/**
 * Plan mode reached as a *Manual* repo's session reaches it (T7-29): launched in `manual`, the footer saying so, then
 * Shift+Tab until it says plan mode. `--permission-mode plan`, a path Canopy never launches, fails it.
 */
function manualToPlan(rec: ScenarioRecording, key: string): Assertion {
  const footers = JSON.parse(str(rec, key)) as string[];
  return ok(
    'the session started in *Manual* and was put in plan mode with Shift+Tab, as the user does',
    /manual mode on/i.test(footers[0] ?? '') && /plan mode on/i.test(footers.at(-1) ?? ''),
    footers.map((f) => f.split('·')[0]?.trim() ?? '').join(' → '),
  );
}

/**
 * One `fly-approve` launch (T7-26): the mode the plan's approval left, from the `PostToolUse` of `ExitPlanMode` and the
 * turn's `Stop`, and whether the plan's write and the next one asked. `approve` must end in `default` and ask twice,
 * `edits` in `acceptEdits` and ask never. Plan mode reached through *accept edits* is the case: a WARN when it wasn't.
 */
function flyApproveScore(rec: ScenarioRecording, label: 'approve' | 'edits'): Assertion[] {
  const id = str(rec, `${label}:id`);
  const ofSession = (name: string, tool?: string) => (p: HookPayload) =>
    p.session_id === id &&
    p.hook_event_name === name &&
    (tool === undefined || p.tool_name === tool);
  const approvedAt = num(rec, `${label}:approvedAt`);
  const exit = hooks(rec, approvedAt, undefined, ofSession('PostToolUse', 'ExitPlanMode'))[0];
  const stop = hooks(rec, approvedAt, num(rec, `${label}:planStopAt`) + 1, ofSession('Stop')).at(
    -1,
  );
  const modeOf = (e: ReceivedEvent | undefined) =>
    e === undefined ? undefined : payloadOf(e)['permission_mode'];
  const footers = JSON.parse(str(rec, `${label}:footers`)) as string[];
  const throughEdits = footers.some((f) => /accept edits on/i.test(f));
  const asked1 = JSON.parse(str(rec, `${label}:asked1`)) as string[];
  const asked2 = JSON.parse(str(rec, `${label}:asked2`)) as string[];
  const mode = label === 'approve' ? 'default' : 'acceptEdits';
  const asks = label === 'approve';
  const made = str(rec, `${label}:file1`) === 'made' && str(rec, `${label}:file2`) === 'made';
  return [
    {
      what: 'plan mode was reached through *accept edits*, the mode an `allow` with no mode returns to',
      verdict: throughEdits ? 'PASS' : 'WARN',
      measured: footers.map((f) => f.split('·')[0]?.trim() ?? '').join(' → '),
    },
    ok(
      `the approval ends plan mode in \`${mode}\`, through the turn's \`Stop\``,
      modeOf(exit) === mode && modeOf(stop) === mode,
      `ExitPlanMode's PostToolUse ${JSON.stringify(modeOf(exit) ?? null)}; Stop ${JSON.stringify(modeOf(stop) ?? null)}`,
    ),
    ok(
      asks
        ? "the plan's write asked, and so did the next one, each then allowed"
        : "the plan's write and the next one ran with no request",
      made && (asks ? asked1.length > 0 && asked2.length > 0 : asked1.length + asked2.length === 0),
      `asked: ${JSON.stringify(asked1)} then ${JSON.stringify(asked2)}; files ${str(rec, `${label}:file1`)}, ${str(rec, `${label}:file2`)}`,
    ),
  ];
}

/** The word `canopy` asks its session to remember before a quit, and to recall after `--resume` (sprint 7.3). */
export const CANOPY_WORD = 'PINECONE';

/** A prompt argument's turn (sprint 5.21): started with nothing typed, once, with the whole prompt. */
function promptArgumentForm(rec: ScenarioRecording, form: string): Assertion[] {
  if (str(rec, `${form}.submitted`) !== 'yes')
    return [ok(`${form}: the prompt argument starts a turn`, false, str(rec, `${form}.line`))];
  const prompts = num(rec, `${form}.prompts`);
  return [
    ok(`${form}: the prompt argument starts a turn`, true, str(rec, `${form}.order`)),
    ok(`${form}: exactly one turn starts`, prompts === 1, `${String(prompts)} UserPromptSubmit`),
    ok(
      `${form}: the prompt arrives whole`,
      str(rec, `${form}.whole`) === 'whole',
      str(rec, `${form}.whole`),
    ),
  ];
}

/** The three plugin commands `prompt-argument` passes at once, as one `start_sessions` ask's (sprint 5.21). */
export const PROMPT_ARGUMENT_SKILLS = ['skill-1', 'skill-2', 'skill-3'] as const;

/** The probe's words (`inbox-post` in checks-run.ts), and how long an idle session may take (sessions brief). */
const INBOX_IDLE_MS = 5000;

/** A hook's payload as the adapter's readers take it. */
function payloadOf(event: ReceivedEvent): Readonly<Record<string, unknown>> {
  return event.payload as unknown as Readonly<Record<string, unknown>>;
}

/** The `UserPromptSubmit` a post's word arrived in, if any. */
function promptWith(rec: ScenarioRecording, word: string, from = 0): ReceivedEvent | undefined {
  return hooks(
    rec,
    from,
    Number.POSITIVE_INFINITY,
    named('UserPromptSubmit', (p) => (p.prompt ?? '').includes(word)),
  )[0];
}

function scoreInbox(rec: ScenarioRecording): Assertion[] {
  const idleAt = num(rec, 'idlePostAt');
  const idle = promptWith(rec, 'INBOX-IDLE', idleAt);
  const preview = str(rec, 'idlePreview');
  const busyAt = num(rec, 'busyPostAt');
  const busyStop = num(rec, 'busyStopAt');
  const busy = promptWith(rec, 'INBOX-BUSY', busyAt);
  const promptAt = num(rec, 'promptPostAt');
  const answeredAt = num(rec, 'answeredAt');
  const held = promptWith(rec, 'INBOX-PROMPT', promptAt);
  const wrapper = '<cross-session-message from="canopy" from-name="canopy-e1-sender"';
  return [
    ok(
      `posted to an idle session, it starts a turn within ${String(INBOX_IDLE_MS)} ms`,
      idle !== undefined && idle.at - idleAt <= INBOX_IDLE_MS,
      idle === undefined ? 'no UserPromptSubmit: the post was dropped' : ms(idle.at - idleAt),
    ),
    ok(
      "the turn's prompt is the message in Canopy's wrapper, unchanged",
      (idle?.payload.prompt ?? '').startsWith(wrapper),
      idle === undefined ? 'no prompt' : (idle.payload.prompt ?? '').slice(0, 90),
    ),
    ok(
      'the screen shows it as a message from the sender, not as typed',
      preview.includes('Message from @canopy-e1-sender'),
      preview,
    ),
    ok(
      'posted to a busy session, it is read before the turn ends',
      busy !== undefined && busy.at <= busyStop,
      busy === undefined
        ? 'no UserPromptSubmit'
        : `${ms(busy.at - busyAt)} after the post, ${ms(busyStop - busy.at)} before Stop`,
    ),
    ok(
      'posted while a permission prompt waits, it is held until the user answers',
      held !== undefined && held.at >= answeredAt,
      held === undefined
        ? 'never handed over'
        : held.at < answeredAt
          ? `handed over ${ms(answeredAt - held.at)} before the answer`
          : `${ms(held.at - answeredAt)} after the answer`,
    ),
  ];
}

/** Scores every check whose scenario was recorded. */
export function scoreChecks(recs: readonly ScenarioRecording[]): CheckResult[] {
  const results: CheckResult[] = [];
  for (const check of CHECKS) {
    const rec = recs.find((r) => r.scenario === check.scenario);
    if (rec === undefined) continue;
    let assertions: Assertion[];
    try {
      assertions = check.score(rec);
    } catch (error) {
      if (!(error instanceof Unreached)) throw error;
      const failed = rec.marks.get('error');
      assertions = [
        {
          what: 'the scenario reached this check',
          verdict: 'FAIL',
          measured: `never reached \`${error.message}\`${typeof failed === 'string' ? `: ${failed.split('\n')[0] ?? ''}` : ''}`,
        },
      ];
    }
    const verdict: Verdict = assertions.some((a) => a.verdict === 'FAIL')
      ? 'FAIL'
      : assertions.some((a) => a.verdict === 'WARN')
        ? 'WARN'
        : 'PASS';
    results.push({ check, verdict, assertions });
  }
  return results;
}

// Sprint 5.8: scoring `issues-cli`. Each mark is a run's `{ status, stdout, stderr }`, or `missing` when the CLI
// isn't installed, which is a WARN: the check can't say anything then.

export const GITHUB: IssueRemote = {
  host: 'github.com',
  path: 'cli/cli',
  cli: 'gh',
  repoUrl: 'https://github.com/cli/cli',
};
const GITLAB: IssueRemote = {
  host: 'gitlab.com',
  path: 'gitlab-org/cli',
  cli: 'glab',
  repoUrl: 'https://gitlab.com/gitlab-org/cli',
};

function runMark(rec: ScenarioRecording, key: string): RunResult | 'missing' {
  const raw = str(rec, key);
  if (raw === 'missing') return 'missing';
  const r = JSON.parse(raw) as { status: number | null; stdout: string; stderr: string };
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function issuesCliAssertions(rec: ScenarioRecording): Assertion[] {
  const out: Assertion[] = [];
  const each = (
    key: string,
    what: string,
    test: (r: RunResult) => { pass: boolean; measured: string; warn?: boolean },
  ) => {
    const r = runMark(rec, key);
    if (r === 'missing') {
      out.push({ what, verdict: 'WARN', measured: 'the CLI isn’t installed' });
      return;
    }
    const { pass, measured, warn } = test(r);
    out.push(warn === true ? { what, verdict: 'WARN', measured } : ok(what, pass, measured));
  };
  each('ghList', '`gh issue list --json …` parses as issues, each with its fields', (r) => {
    // Run with the user's own login: logged out, there's nothing to parse, which says nothing about `gh`.
    if (r.code !== 0 && problemFrom(GITHUB, r, 'darwin').kind === 'logged-out')
      return { pass: false, warn: true, measured: '`gh` isn’t logged in to github.com here' };
    const issues = r.code === 0 ? parseIssues(r.stdout, GITHUB) : undefined;
    const raw = r.code === 0 ? (JSON.parse(r.stdout) as unknown[]) : [];
    return {
      pass: issues !== undefined && issues.length > 0 && issues.length === raw.length,
      measured: `exit ${String(r.code)}, ${String(issues?.length ?? 0)} of ${String(raw.length)} read`,
    };
  });
  each('ghLoggedOut', '`gh` with no login reads as logged out', (r) => {
    const p = problemFrom(GITHUB, r, 'darwin');
    return { pass: p.kind === 'logged-out', measured: `exit ${String(r.code)}: ${p.kind}` };
  });
  each('ghBadToken', '`gh` with a refused token reads as logged out', (r) => {
    const p = problemFrom(GITHUB, r, 'darwin');
    return { pass: p.kind === 'logged-out', measured: `exit ${String(r.code)}: ${p.kind}` };
  });
  each('ghOffline', '`gh` with its host unreachable reads as offline', (r) => {
    const p = problemFrom(GITHUB, r, 'darwin');
    return { pass: p.kind === 'offline', measured: `exit ${String(r.code)}: ${p.kind}` };
  });
  const named: [string, string, (s: string) => boolean][] = [
    ['ghViewClosed', '`gh issue view` of a closed issue reads as closed', (s) => s === 'closed'],
    [
      'ghViewPull',
      '`gh issue view` of a pull request’s number reads as a pull request',
      (s) => s === 'pull-request',
    ],
    [
      'ghViewMissing',
      '`gh issue view` of a number that is neither reads as not found',
      (s) => s === 'not-found',
    ],
  ];
  for (const [key, what, want] of named) {
    const r = runMark(rec, key);
    if (r === 'missing') {
      out.push({ what, verdict: 'WARN', measured: 'gh isn’t installed' });
      continue;
    }
    const read = namedIssueFrom(GITHUB, num(rec, `${key}Number`), r, 'darwin');
    const state = read.kind === 'ok' ? read.issue.state : read.problem.kind;
    out.push(ok(what, want(state), `exit ${String(r.code)}: ${state}`));
  }
  each(
    'glabList',
    '`glab issue list --output json` parses as issues, each with its fields',
    (r) => {
      const issues = r.code === 0 ? parseIssues(r.stdout, GITLAB) : undefined;
      const raw = r.code === 0 ? (JSON.parse(r.stdout) as unknown[]) : [];
      return {
        pass: issues !== undefined && issues.length > 0 && issues.length === raw.length,
        measured: `exit ${String(r.code)}, ${String(issues?.length ?? 0)} of ${String(raw.length)} read`,
      };
    },
  );
  each(
    'glabPageCap',
    '`glab issue list --per-page 250` still gives at most 100, as paging assumes',
    (r) => {
      const n = r.code === 0 ? (JSON.parse(r.stdout) as unknown[]).length : -1;
      return { pass: n === 100, measured: `${String(n)} issue(s)` };
    },
  );
  each('glabBadToken', '`glab` with a refused token reads as logged out', (r) => {
    const p = problemFrom(GITLAB, r, 'darwin');
    return { pass: p.kind === 'logged-out', measured: `exit ${String(r.code)}: ${p.kind}` };
  });
  each('glabOffline', '`glab` with its host unreachable reads as offline', (r) => {
    const p = problemFrom(GITLAB, r, 'darwin');
    return { pass: p.kind === 'offline', measured: `exit ${String(r.code)}: ${p.kind}` };
  });
  each(
    'glabQuiet',
    '`GLAB_CHECK_UPDATE=false` keeps `glab` from checking for a new version',
    (r) => {
      return {
        pass: !/update available|new version/i.test(r.stderr),
        measured: r.stderr.trim().slice(0, 120) || 'nothing on stderr',
      };
    },
  );
  return out;
}

// T5-66: scoring `gh-telemetry-off`. `GH_TELEMETRY=log` makes `gh` print, on stderr, what it would send instead of
// sending it (`gh help environment`, 2.106.1): `Telemetry payload:` and a JSON object of `events`, each with its
// `dimensions.command`, or `Telemetry payload: none` for a command that records no event (`gh --version`, trial
// 2026-12-13). Its absence is what telemetry turned off looks like, so the log run without Canopy's environment is
// what shows the variable still works.

/** The marker `GH_TELEMETRY=log` prints before its payload. */
export const TELEMETRY_MARKER = 'Telemetry payload:';

/**
 * The commands of the events a `GH_TELEMETRY=log` run would have sent: `[]` for `Telemetry payload: none`, undefined
 * when it printed no payload at all. A payload that doesn't parse reads as one event, `(unreadable payload)`.
 */
export function telemetryCommands(stderr: string): string[] | undefined {
  const at = stderr.indexOf(TELEMETRY_MARKER);
  if (at < 0) return undefined;
  const rest = stderr.slice(at + TELEMETRY_MARKER.length).trimStart();
  if (rest.startsWith('none')) return [];
  try {
    const payload = JSON.parse(rest.slice(rest.indexOf('{'), rest.lastIndexOf('}') + 1)) as unknown;
    const events = field(payload, 'events');
    if (!Array.isArray(events)) return ['(unreadable payload)'];
    return events.map((e) => {
      const command = field(e, 'dimensions', 'command');
      return typeof command === 'string' ? command : '(an event with no command)';
    });
  } catch {
    return ['(unreadable payload)'];
  }
}

function describeTelemetry(commands: readonly string[] | undefined): string {
  if (commands === undefined) return 'no payload printed';
  return commands.length === 0 ? '`Telemetry payload: none`' : `events: ${commands.join(', ')}`;
}

function ghTelemetryAssertions(rec: ScenarioRecording): Assertion[] {
  const logged = runMark(rec, 'logOnly');
  if (logged === 'missing')
    return [{ what: '`gh` is installed', verdict: 'WARN', measured: 'gh isn’t installed' }];
  const out: Assertion[] = [];
  const list = '`gh issue list` with Canopy’s arguments';
  const seen = telemetryCommands(logged.stderr);
  const detects = seen?.includes('gh issue list') === true;
  out.push(
    ok(
      `with \`GH_TELEMETRY=log\` alone, ${list} prints the event it would send, so \`gh\` still reads the variable`,
      detects,
      `exit ${String(logged.code)}, ${describeTelemetry(seen)}`,
    ),
  );
  const canopy = runMark(rec, 'canopyEnv');
  if (canopy !== 'missing') {
    const what = `with Canopy’s environment (\`cliEnv\`) over \`GH_TELEMETRY=log\`, ${list} prints no payload`;
    const got = telemetryCommands(canopy.stderr);
    const measured = `\`GH_TELEMETRY=${str(rec, 'canopyTelemetry')}\`, exit ${String(canopy.code)}, ${describeTelemetry(got)}`;
    // Without the log run's payload, no payload here says nothing: the off switch and a renamed variable look alike.
    out.push(
      detects || got !== undefined
        ? ok(what, got === undefined, measured)
        : {
            what,
            verdict: 'WARN',
            measured: `${measured}; can’t tell, as the log run printed none either`,
          },
    );
  }
  const version = runMark(rec, 'versionLog');
  if (version !== 'missing') {
    const got = telemetryCommands(version.stderr);
    // Canopy's first-run check runs `gh --version` with `cliEnv` (T5-97), measured below: an event here is a note.
    out.push({
      what: '`gh --version`, the first-run check, records no event',
      verdict: got === undefined || got.length === 0 ? 'PASS' : 'WARN',
      measured: describeTelemetry(got),
    });
    const shipped = runMark(rec, 'versionCanopy');
    if (shipped !== 'missing') {
      const sent = telemetryCommands(shipped.stderr);
      out.push(
        ok(
          'with `cliEnv` over `GH_TELEMETRY=log`, as the first-run check runs it, `gh --version` prints no payload',
          sent === undefined,
          `exit ${String(shipped.code)}, ${describeTelemetry(sent)}`,
        ),
      );
    }
  }
  const connections = JSON.parse(str(rec, 'connections')) as string[];
  out.push(
    ok(
      'no run reached for the network (a local proxy that refuses everything saw no connection)',
      connections.length === 0,
      connections.length === 0 ? 'none' : connections.join('; '),
    ),
  );
  return out;
}

/** `checks.md`. */
export function renderChecks(results: readonly CheckResult[], header: string): string {
  const lines = [
    header,
    '',
    '| Check | Verdict | Source | Why Canopy cares |',
    '|---|---|---|---|',
    ...results.map(
      (r) => `| \`${r.check.name}\` | ${r.verdict} | ${r.check.source} | ${r.check.why} |`,
    ),
    '',
  ];
  for (const r of results) {
    lines.push(`## \`${r.check.name}\` — ${r.verdict}`, '');
    for (const a of r.assertions) lines.push(`- ${a.verdict}: ${a.what}. Measured: ${a.measured}.`);
    lines.push('');
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.5 (P4): the permission mode, from the footer each launch showed.

/** What each launch's footer says, as Claude Code 2.1.346 shows it (the sprint's opening trial). */
export const PERMISSION_MODE_FOOTERS: Readonly<Record<string, RegExp>> = {
  manual: /manual mode on/,
  acceptEdits: /accept edits on/,
  auto: /auto mode on/,
  // Given twice, `auto` then `acceptEdits`: the last wins, as Canopy's place after the extra arguments relies on.
  twice: /accept edits on/,
};

function scorePermissionMode(rec: ScenarioRecording): Assertion[] {
  const out: Assertion[] = Object.entries(PERMISSION_MODE_FOOTERS).map(([label, footer]) => {
    const seen = str(rec, `footer:${label}`);
    return ok(
      label === 'twice'
        ? '`--permission-mode auto --permission-mode acceptEdits` starts in the last one'
        : `\`--permission-mode ${label}\` starts in that mode`,
      footer.test(seen),
      `footer "${seen}"`,
    );
  });
  out.push({
    what: "with no flag, the session starts in the user's own default (shown, not checked)",
    verdict: 'PASS',
    measured: `footer "${str(rec, 'footer:none')}"`,
  });
  const exit = num(rec, 'bogusExit');
  out.push(
    ok(
      'an unknown mode makes `claude` exit with an error, so Canopy passes only one it checked',
      exit !== 0 && /invalid/.test(str(rec, 'bogusScreen')),
      `exit ${String(exit)}: ${str(rec, 'bogusScreen').slice(0, 160)}`,
    ),
  );
  const added = JSON.parse(str(rec, 'keysAdded')) as string[];
  const count = num(rec, 'keyCount');
  out.push(
    ok(
      'no launch added a key to `~/.claude.json`',
      count > 0 && added.length === 0,
      added.length === 0 ? `${String(count)} keys, none added` : `added: ${added.join(', ')}`,
    ),
  );
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// T5-116: the ask line, from each launch's first turn.

function scoreAskLine(rec: ScenarioRecording): Assertion[] {
  const asked = (label: string) => str(rec, `asked:${label}`);
  // A turn marks its options only when it asked with the tool, and its reply only once it ended.
  const optional = (key: string) => {
    const value = rec.marks.get(key);
    return typeof value === 'string' ? value : '';
  };
  const reply = (label: string) => optional(`reply:${label}`);
  const options = (label: string) => optional(`options:${label}`);
  const out: Assertion[] = [
    // What the line changes: a WARN when Claude asked with the tool without it too, as the task's first prompt did.
    {
      what: 'without the line, the same question comes in text',
      verdict: asked('none') === 'text' ? 'PASS' : 'WARN',
      measured: `${asked('none')}: ${asked('none') === 'tool' ? options('none') : reply('none')}`,
    },
    ok(
      'with the line, a question with a few answers comes as `AskUserQuestion`',
      asked('line') === 'tool',
      `${asked('line')}: ${asked('line') === 'tool' ? options('line') : reply('line')}`,
    ),
    ok(
      'with the line, an open question stays in text',
      asked('open') === 'text',
      `${asked('open')}: ${asked('open') === 'tool' ? options('open') : reply('open')}`,
    ),
    ok(
      "beside a repo's own `--add-dir` and `--append-system-prompt`, the line still makes the question `AskUserQuestion`",
      asked('extra') === 'tool',
      `${asked('extra')}: ${options('extra')}`,
    ),
    ok(
      "and the repo's own appended prompt still holds: the reply ends with its word",
      /KIWI\W*$/.test(reply('extra')),
      `reply "${reply('extra')}"`,
    ),
  ];
  const added = JSON.parse(str(rec, 'keysAdded')) as string[];
  const count = num(rec, 'keyCount');
  out.push(
    ok(
      'no launch added a key to `~/.claude.json`',
      count > 0 && added.length === 0,
      added.length === 0 ? `${String(count)} keys, none added` : `added: ${added.join(', ')}`,
    ),
  );
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.8: Claude's redraw after a resize, at rest and while a turn streams.

/** The most a redraw may take after a resize, each way (the brief's C5). */
export const RESIZE_REDRAW_MS = 150;

/** The most lines a round trip lost from the screen while Claude streamed, as P1 measured (8 in 7; 4 in 5 here). */
export const RESIZE_LOST_PER_TRIP = 2;

function scoreResizeRedraw(rec: ScenarioRecording): Assertion[] {
  const failure = rec.marks.get('failed');
  if (typeof failure === 'string') return [ok('the scenario ran', false, failure)];
  const redraws = JSON.parse(str(rec, 'restRedrawMs')) as (number | null)[];
  const slowest = redraws.reduce<number>((most, ms) => Math.max(most, ms ?? Infinity), 0);
  const readable = num(rec, 'restReadable');
  const trips = num(rec, 'streamTrips');
  const replied = num(rec, 'replyCount');
  const lost = JSON.parse(str(rec, 'lost')) as number[];
  const added = JSON.parse(str(rec, 'keysAdded')) as string[];
  const count = num(rec, 'keyCount');
  return [
    ok(
      `at rest, Claude redraws within ${String(RESIZE_REDRAW_MS)} ms of each of 20 resizes`,
      redraws.length === 20 && slowest <= RESIZE_REDRAW_MS,
      `${String(redraws.length)} resizes, the slowest ${redraws.includes(null) ? 'never redrew' : `${String(slowest)} ms`}`,
    ),
    ok(
      'and its input box reads after every one',
      readable === redraws.length,
      `${String(readable)} of ${String(redraws.length)}`,
    ),
    ok(
      'the transcript keeps every line of the reply',
      replied === 300,
      `${String(replied)} of 300 lines`,
    ),
    // A check of a race asserts that it happened: the resizes must come while the reply streams.
    {
      what: 'the resizes came while the reply streamed',
      verdict: trips >= 3 ? 'PASS' : 'WARN',
      measured: `${String(trips)} round trips before its Stop`,
    },
    ok(
      `while it streams, the terminal loses at most ${String(RESIZE_LOST_PER_TRIP)} lines a round trip`,
      lost.length <= RESIZE_LOST_PER_TRIP * trips,
      lost.length === 0
        ? `all ${String(replied)} held`
        : `${String(lost.length)} lost in ${String(trips)} (${lost.slice(0, 12).join(', ')}${lost.length > 12 ? ', …' : ''})`,
    ),
    ok(
      'the launch added no key to `~/.claude.json`',
      count > 0 && added.length === 0,
      added.length === 0 ? `${String(count)} keys, none added` : `added: ${added.join(', ')}`,
    ),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-21: the tool a turn runs now, replayed through the adapter's own `RunningTools` in the order the hooks arrived.

/** What the adapter's running tools showed over one turn's hooks: every list it reported, and what was left. */
function replayRunning(turn: readonly ReceivedEvent[]): {
  readonly shown: readonly (readonly FlyRunningCall[])[];
  readonly left: readonly FlyRunningCall[];
} {
  const shown: (readonly FlyRunningCall[])[] = [];
  const running = new RunningTools((calls) => shown.push(calls));
  running.open();
  for (const e of turn) {
    if (e.payload.hook_event_name === 'Stop') break;
    running.hook(e.payload);
  }
  return { shown, left: shown.at(-1) ?? [] };
}

function scoreRunningTool(rec: ScenarioRecording): Assertion[] {
  const failure = rec.marks.get('failed');
  if (typeof failure === 'string') return [ok('the scenario ran', false, failure)];
  const turnOf = (n: number) =>
    hooks(rec, num(rec, `turn${String(n)}At`), num(rec, `turn${String(n)}StopAt`) + 1);
  const turns = [turnOf(1), turnOf(2), turnOf(3)];
  const calls = turns.flat().filter((e) => /^(Pre|Post)ToolUse/.test(e.payload.hook_event_name));
  const idOf = (e: ReceivedEvent) => payloadOf(e)['tool_use_id'];
  const preIds = new Set(
    calls.filter((e) => e.payload.hook_event_name === 'PreToolUse').map((e) => idOf(e)),
  );
  const unpaired = calls.filter(
    (e) => e.payload.hook_event_name !== 'PreToolUse' && !preIds.has(idOf(e)),
  );
  const [one, two, three] = turns.map((t) => replayRunning(t));
  const seen = (r: typeof one) => r?.shown.flat() ?? [];
  const command = seen(one).find((c) => c.tool === 'Bash')?.command;
  const path = seen(one).find((c) => c.tool === 'Read')?.path;
  const most = Math.max(
    0,
    ...(two?.shown.map((l) => l.filter((c) => c.tool === 'Bash').length) ?? []),
  );
  const agentCalls = turns[2]?.filter((e) => typeof e.payload.agent_id === 'string') ?? [];
  const agentShown = seen(three).filter((c) => c.agent === true);
  // A background subagent's call can start in the turn and outlive its Stop (2.1.351): the turn's end clears it.
  const left = [one, two, three].map(
    (r) =>
      r?.left
        .filter((c) => c.agent !== true)
        .map((c) => c.tool)
        .join('+') || '-',
  );
  const background = rec.marks.get('agentInBackground');
  return [
    ok(
      'every `PreToolUse` and `PostToolUse` carries its `tool_use_id`, and each `PostToolUse` pairs with a `PreToolUse` by it',
      calls.length > 0 && calls.every((e) => typeof idOf(e) === 'string') && unpaired.length === 0,
      `${String(calls.length)} hooks, ${String(calls.filter((e) => typeof idOf(e) !== 'string').length)} without an id, ${String(unpaired.length)} unpaired`,
    ),
    ok(
      "the adapter shows a Bash call's command and a Read's absolute path while each runs",
      command === 'sleep 2 && echo e1-running' && path?.endsWith('/e1-running.txt') === true,
      `${JSON.stringify(command ?? null)}, ${JSON.stringify(path ?? null)}`,
    ),
    // A check of a race asserts that it happened: the two calls must have run at once.
    {
      what: 'two Bash calls made at once show together',
      verdict: most >= 2 ? 'PASS' : 'WARN',
      measured: `at most ${String(most)} at once`,
    },
    ok(
      "a subagent's calls carry `agent_id` inside the open turn, and show marked as a subagent's",
      agentCalls.length > 0 && agentShown.some((c) => c.tool === 'Bash'),
      `${String(agentCalls.length)} hooks with agent_id; shown: ${agentShown.map((c) => c.tool).join(', ') || 'none'}; the agent ran ${background === 'yes' ? 'in the background' : 'in the foreground'}`,
    ),
    ok(
      "each of the session's own calls' `PostToolUse` came before its turn's `Stop`: nothing of its own was left running",
      left.every((l) => l === '-'),
      `left at each Stop: ${left.join(', ')}`,
    ),
  ];
}

// Sprint 7.4 (P7): scoring `gh-merge-flags`. Each mark is a help's or a field list's `{ status, stdout, stderr }`, or
// `missing`. A flag is taken when the help names it as a word (`-R, --repo` in gh's; `-R --repo` in glab's); a field
// when `gh`'s list for `--json` with none names it on a line of its own (gh 2.106.1, 2026-12-17).

/** The subcommands `merge` runs, per CLI, each read with `--help`. */
export const MERGE_COMMANDS = {
  gh: ['pr list', 'pr ready', 'pr merge', 'pr view'],
  glab: ['mr list', 'mr update', 'mr merge', 'mr view'],
} as const;

/** The flags of an argument list: each word that starts with `-`, without its `=value`. */
export function flagsOf(args: readonly string[]): string[] {
  return args.filter((a) => a.startsWith('-')).map((a) => a.split('=')[0] ?? a);
}

/**
 * Whether a help text defines `flag`: on a line that starts with a flag, in its flag column, before the gap that starts
 * its description (`  -H, --head string    Filter…` in gh's, `    -r --ready    Mark…` in glab's). An example's use
 * (`gh pr list --head "typo"`) doesn't count.
 */
export function helpNames(help: string, flag: string): boolean {
  const escaped = flag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const word = new RegExp(`(^|[\\s,])${escaped}(?=[\\s,=\\[]|$)`);
  return help.split('\n').some((line) => {
    const trimmed = line.trim();
    return trimmed.startsWith('-') && word.test(trimmed.split(/\s{2,}/)[0] ?? '');
  });
}

/** The fields `gh` lists for `--json` with none: the indented words after its first line. */
export function jsonFields(text: string): string[] {
  return text
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter((l) => /^[A-Za-z]+$/.test(l));
}

function ghMergeAssertions(rec: ScenarioRecording): Assertion[] {
  const out: Assertion[] = [];
  const SHA = '0'.repeat(40);
  const argsOf = {
    gh: {
      'pr list': openArgs(GITHUB, 'b'),
      'pr ready': readyArgs(GITHUB, 1),
      'pr merge': mergeArgs(GITHUB, 1, SHA),
      'pr view': viewArgs(GITHUB, 1),
    },
    glab: {
      'mr list': openArgs(GITLAB, 'b'),
      'mr update': readyArgs(GITLAB, 1),
      'mr merge': mergeArgs(GITLAB, 1, SHA),
      'mr view': viewArgs(GITLAB, 1),
    },
  } as const;
  for (const cli of ['gh', 'glab'] as const) {
    for (const command of MERGE_COMMANDS[cli]) {
      const args = (argsOf[cli] as Record<string, readonly string[]>)[command] ?? [];
      const flags = flagsOf(args);
      const what = `\`${cli} ${command} --help\` names every flag \`merge\` passes (${flags.join(' ')})`;
      const r = runMark(rec, `${cli}Help ${command}`);
      if (r === 'missing') {
        out.push({ what, verdict: 'WARN', measured: `${cli} isn’t installed` });
        continue;
      }
      const help = `${r.stdout}\n${r.stderr}`;
      const unknown = flags.filter((f) => !helpNames(help, f));
      out.push(
        ok(
          what,
          r.code === 0 && unknown.length === 0,
          unknown.length === 0
            ? `exit ${String(r.code)}`
            : `exit ${String(r.code)}; not named: ${unknown.join(' ')}`,
        ),
      );
    }
  }
  const fieldsOf = (args: readonly string[]) => (args[args.indexOf('--json') + 1] ?? '').split(',');
  for (const [key, wanted] of [
    ['ghListFields', fieldsOf(openArgs(GITHUB, 'b'))],
    ['ghViewFields', fieldsOf(viewArgs(GITHUB, 1))],
  ] as const) {
    const what = `\`gh pr ${key === 'ghListFields' ? 'list' : 'view'} --json\` lists ${wanted.join(', ')} among its fields`;
    const r = runMark(rec, key);
    if (r === 'missing') {
      out.push({ what, verdict: 'WARN', measured: 'gh isn’t installed' });
      continue;
    }
    const fields = jsonFields(`${r.stdout}\n${r.stderr}`.trim());
    const absent = wanted.filter((f) => !fields.includes(f));
    out.push(
      ok(
        what,
        absent.length === 0 && fields.length > 0,
        fields.length === 0
          ? 'no field list printed'
          : absent.length === 0
            ? `${String(fields.length)} fields`
            : `absent: ${absent.join(', ')}`,
      ),
    );
  }
  const connections = JSON.parse(str(rec, 'connections')) as string[];
  out.push(
    ok(
      'reading them makes no connection',
      connections.length === 0,
      connections.length === 0 ? 'none' : connections.join('; '),
    ),
  );
  return out;
}

// Sprint 7.4 (P1 (b), P5): scoring `lead-propose`. `proposeCalls` holds each `propose` call's arguments as the stand-in
// got them; the session's hooks show whether Claude Code asked for it.

function leadProposeAssertions(rec: ScenarioRecording): Assertion[] {
  const out: Assertion[] = [];
  out.push(
    ok(
      "Canopy's notice, posted to the lead's inbox, starts a turn",
      str(rec, 'noticeTurn') === 'started',
      `${str(rec, 'noticeTurn')} (the notice ${String(num(rec, 'noticeBytes'))} bytes)`,
    ),
  );
  const calls = JSON.parse(str(rec, 'proposeCalls')) as Record<string, unknown>[];
  const call = calls[0];
  const choice = call?.['choice'] as Record<string, unknown> | undefined;
  const reason = call?.['reason'];
  const pass = call?.['pass'] === true;
  const shaped =
    call !== undefined &&
    call['request'] === 'r1' &&
    (pass ||
      (['allow', 'deny', 'rule'].includes(String(choice?.['kind'])) &&
        typeof reason === 'string' &&
        reason.trim() !== '' &&
        Array.from(reason).length <= 200 &&
        !reason.includes('\n')));
  const length = typeof reason === 'string' ? String(Array.from(reason).length) : 'no';
  out.push(
    ok(
      "it calls `propose` once, with the notice's request and one of its choices and a one-line reason (or `pass`)",
      calls.length === 1 && shaped,
      calls.length === 0
        ? 'no call'
        : `${String(calls.length)} call(s); ${pass ? 'pass' : `choice ${JSON.stringify(choice)}, reason of ${length} characters`}`,
    ),
  );
  const asked = rec.events.filter(
    (e) =>
      (e.payload['hook_event_name'] === 'PermissionRequest' ||
        e.payload['hook_event_name'] === 'PermissionDenied') &&
      String(e.payload['tool_name']).endsWith('__propose'),
  );
  out.push(
    ok(
      'Claude Code neither asks nor stops it: `propose` is on the allow list, and the classifier never sees it',
      asked.length === 0,
      asked.length === 0
        ? 'no prompt or denial'
        : asked.map((e) => e.payload['hook_event_name']).join(', '),
    ),
  );
  const costs = rec.statuses.map((s) => field(s.status, 'cost', 'total_cost_usd')).filter(isNumber);
  const cost = costs.at(-1);
  out.push(
    cost === undefined
      ? {
          what: "the turn's cost is noted",
          verdict: 'WARN',
          measured: 'no status line with a cost',
        }
      : ok("the turn's cost is noted", true, `$${cost.toFixed(4)} for the session`),
  );
  return out;
}
