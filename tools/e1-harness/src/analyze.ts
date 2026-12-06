/**
 * Scores hook signals against screen ground truth (sprint 0.2, P3). Pure functions: the inputs are the run's
 * `events.jsonl` and `truths.jsonl`.
 */
import type { ReceivedEvent } from './listener.ts';
import type { RegistryRecord } from './registry.ts';
import { combinedState, nextState, registryState, type SignalState } from './state.ts';

/** A source of state: one hook transport, or Claude Code's session registry. */
export type Transport = ReceivedEvent['transport'] | 'registry' | 'command+registry';

/** What the light should do: reach a state, or leave one. */
export type Expectation = SignalState | `!${SignalState}`;

export type TruthKind =
  | 'working'
  | 'needs_you_permission'
  | 'needs_you_question'
  | 'clear_permission'
  | 'clear_question'
  | 'turn_ended'
  | 'interrupt'
  | 'exit';

/** One transition the harness caused, with when the screen showed it. */
export interface Truth {
  readonly label: string;
  readonly sessionId: string;
  readonly round: number;
  readonly kind: TruthKind;
  readonly expect: Expectation;
  /** When the harness acted (typed, pressed, killed). Signals are searched from here. */
  readonly actionAt: number;
  /** When the screen showed the transition: the ground truth latencies are measured from. */
  readonly truthAt: number;
  /** Signals are searched until here (the next action on this session, or a timeout). */
  readonly windowEnd: number;
  readonly detail?: string;
  /** For exits: when the process ended, as the PTY reported it. */
  readonly ptyExitAt?: number;
}

export interface StatePoint {
  readonly at: number;
  readonly state: SignalState;
}

/** The light's state over time for one session, as one transport's events drive it. */
export function stateTimeline(
  events: readonly ReceivedEvent[],
  sessionId: string,
  transport: ReceivedEvent['transport'],
): StatePoint[] {
  const points: StatePoint[] = [];
  let state: SignalState = 'idle';
  const mine = events
    .filter((e) => e.transport === transport && e.payload.session_id === sessionId)
    .sort((a, b) => a.at - b.at);
  for (const event of mine) {
    const next = nextState(state, event.payload);
    if (next !== state) points.push({ at: event.at, state: next });
    state = next;
  }
  return points;
}

export function matches(state: SignalState, expect: Expectation): boolean {
  return expect.startsWith('!') ? state !== expect.slice(1) : state === expect;
}

/** Slack for ordering: a hook may be timestamped a few ms before the action that caused it is recorded. */
const ORDER_SLACK_MS = 50;

export interface Scored {
  readonly truth: Truth;
  readonly transport: Transport;
  /** When the light first did what was expected, or undefined if it never did within the window. */
  readonly signalAt: number | undefined;
  /** signalAt − truthAt in ms; negative when the hook beat the screen. */
  readonly latencyMs: number | undefined;
  /** What produced the signal: a hook, or (for exits) the PTY reporting the process ended. */
  readonly via: 'hook' | 'pty' | undefined;
}

export function score(truth: Truth, timeline: readonly StatePoint[], transport: Transport): Scored {
  const hit = timeline.find(
    (p) =>
      p.at >= truth.actionAt - ORDER_SLACK_MS &&
      p.at <= truth.windowEnd &&
      matches(p.state, truth.expect),
  );
  // Canopy owns the PTY, so a process exit is seen directly (ADR 0003): it counts for exits whatever the hooks do.
  const viaPty = truth.ptyExitAt !== undefined && (hit === undefined || truth.ptyExitAt < hit.at);
  const signalAt = viaPty ? truth.ptyExitAt : hit?.at;
  return {
    truth,
    transport,
    signalAt,
    latencyMs: signalAt === undefined ? undefined : signalAt - truth.truthAt,
    via: signalAt === undefined ? undefined : viaPty ? 'pty' : 'hook',
  };
}

/** Whether the hooks alone signalled each exit (SessionEnd), per exit method — reported beside C4. */
export function exitHookCoverage(
  events: readonly ReceivedEvent[],
  truths: readonly Truth[],
  transport: ReceivedEvent['transport'],
): Record<string, { n: number; hooked: number }> {
  const coverage: Record<string, { n: number; hooked: number }> = {};
  for (const truth of truths.filter((t) => t.kind === 'exit')) {
    const method = truth.detail ?? 'unknown';
    const entry = (coverage[method] ??= { n: 0, hooked: 0 });
    entry.n += 1;
    const hooked = stateTimeline(events, truth.sessionId, transport).some(
      (p) =>
        p.state === 'exited' && p.at >= truth.actionAt - ORDER_SLACK_MS && p.at <= truth.windowEnd,
    );
    if (hooked) entry.hooked += 1;
  }
  return coverage;
}

export interface Summary {
  readonly n: number;
  readonly within: number;
  readonly missed: number;
  readonly rate: number;
  readonly medianMs: number | undefined;
  readonly worstMs: number | undefined;
}

export function summarize(scored: readonly Scored[], limitMs: number): Summary {
  const latencies = scored
    .map((s) => s.latencyMs)
    .filter((l): l is number => l !== undefined)
    .sort((a, b) => a - b);
  const within = latencies.filter((l) => l <= limitMs).length;
  const n = scored.length;
  return {
    n,
    within,
    missed: n - latencies.length,
    rate: n === 0 ? 0 : within / n,
    medianMs:
      latencies.length === 0 ? undefined : latencies[Math.floor((latencies.length - 1) / 2)],
    worstMs: latencies.at(-1),
  };
}

export interface Criterion {
  readonly id: string;
  readonly label: string;
  readonly kinds: readonly TruthKind[];
  readonly limitMs: number;
  /** Required share of transitions within the limit; undefined = measured only, no pass/fail. */
  readonly passRate: number | undefined;
}

/** The E1 criteria as pre-registered in the brief (and P3a, measured only). */
export const CRITERIA: readonly Criterion[] = [
  {
    id: 'C1',
    label: 'Permission prompt → needs you',
    kinds: ['needs_you_permission'],
    limitMs: 2000,
    passRate: 1,
  },
  {
    id: 'C2',
    label: 'AskUserQuestion → needs you',
    kinds: ['needs_you_question'],
    limitMs: 2000,
    passRate: 1,
  },
  {
    id: 'C3',
    label: 'Working / finished',
    kinds: ['working', 'turn_ended'],
    limitMs: 2000,
    passRate: 0.95,
  },
  {
    id: 'C4',
    label: 'No stuck lights (interrupt, exit)',
    kinds: ['interrupt', 'exit'],
    limitMs: 2000,
    passRate: 1,
  },
  {
    id: 'P3a',
    label: '"Needs you" clears after answering',
    kinds: ['clear_permission', 'clear_question'],
    limitMs: 2000,
    passRate: undefined,
  },
];

export interface CriterionResult {
  readonly criterion: Criterion;
  readonly transport: Transport;
  readonly summary: Summary;
  readonly pass: boolean | undefined;
  readonly byKind: Readonly<Record<string, Summary>>;
}

/** The light's state over time for one session, as the session registry's `status` drives it. */
export function registryTimeline(
  records: readonly RegistryRecord[],
  sessionId: string,
): StatePoint[] {
  const points: StatePoint[] = [];
  let state: SignalState | undefined;
  for (const record of records
    .filter((r) => r.sessionId === sessionId)
    .sort((a, b) => a.at - b.at)) {
    const next = registryState(record.status);
    if (next !== undefined && next !== state) points.push({ at: record.at, state: next });
    state = next ?? state;
  }
  return points;
}

/**
 * The rule chosen at the end of E1 (sprint 0.2, maintainer 2026-12-04), as Canopy runs it (`combinedState`): command
 * hooks drive the light; the registry only ends what no hook ends — a turn interrupted with Esc, and a wait the user
 * answered (sprint 2.4, T1-8). Exits come from the PTY.
 */
export function combinedTimeline(
  hooks: readonly StatePoint[],
  registry: readonly StatePoint[],
): StatePoint[] {
  const merged = [
    ...hooks.map((p) => ({ ...p, source: 'hook' as const })),
    ...registry.map((p) => ({ ...p, source: 'registry' as const })),
  ].sort((a, b) => a.at - b.at);
  const points: StatePoint[] = [];
  let state: SignalState = 'idle';
  let registryLast: SignalState | undefined;
  for (const point of merged) {
    const from = point.source === 'registry' ? registryLast : undefined;
    if (point.source === 'registry') registryLast = point.state;
    const next = combinedState(state, point.source, point.state, from);
    if (next !== state) points.push({ at: point.at, state: next });
    state = next;
  }
  return points;
}

export function evaluate(
  events: readonly ReceivedEvent[],
  truths: readonly Truth[],
  transports: readonly Transport[] = ['command', 'http'],
  registry: readonly RegistryRecord[] = [],
): CriterionResult[] {
  const results: CriterionResult[] = [];
  for (const transport of transports) {
    const timelines = new Map<string, StatePoint[]>();
    const timelineFor = (sessionId: string): StatePoint[] => {
      let timeline = timelines.get(sessionId);
      if (timeline === undefined) {
        timeline =
          transport === 'registry'
            ? registryTimeline(registry, sessionId)
            : transport === 'command+registry'
              ? combinedTimeline(
                  stateTimeline(events, sessionId, 'command'),
                  registryTimeline(registry, sessionId),
                )
              : stateTimeline(events, sessionId, transport);
        timelines.set(sessionId, timeline);
      }
      return timeline;
    };
    for (const criterion of CRITERIA) {
      const relevant = truths.filter((t) => criterion.kinds.includes(t.kind));
      const scored = relevant.map((t) => score(t, timelineFor(t.sessionId), transport));
      const summary = summarize(scored, criterion.limitMs);
      const byKind: Record<string, Summary> = {};
      for (const kind of criterion.kinds) {
        byKind[kind] = summarize(
          scored.filter((s) => s.truth.kind === kind),
          criterion.limitMs,
        );
      }
      results.push({
        criterion,
        transport,
        summary,
        pass:
          criterion.passRate === undefined || summary.n === 0
            ? undefined
            : summary.rate >= criterion.passRate,
        byKind,
      });
    }
  }
  return results;
}

function ms(value: number | undefined): string {
  return value === undefined ? '—' : `${String(Math.round(value))} ms`;
}

/** A Markdown table of the results, for the sprint Log. */
export function renderVerdict(results: readonly CriterionResult[]): string {
  const lines = [
    '| Criterion | Transport | Within 2 s | Missed | Median | Worst | Verdict |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const r of results) {
    const verdict = r.pass === undefined ? 'measured' : r.pass ? 'PASS' : 'FAIL';
    lines.push(
      `| ${r.criterion.id} ${r.criterion.label} | ${r.transport} | ${String(r.summary.within)}/${String(r.summary.n)} | ${String(r.summary.missed)} | ${ms(r.summary.medianMs)} | ${ms(r.summary.worstMs)} | ${verdict} |`,
    );
    if (Object.keys(r.byKind).length > 1) {
      for (const [kind, s] of Object.entries(r.byKind)) {
        lines.push(
          `| ↳ ${kind} | ${r.transport} | ${String(s.within)}/${String(s.n)} | ${String(s.missed)} | ${ms(s.medianMs)} | ${ms(s.worstMs)} | |`,
        );
      }
    }
  }
  return lines.join('\n');
}
