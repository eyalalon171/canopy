/**
 * One conversation's light, live, as Canopy's adapter keeps it (`ClaudeWatcher` in `src/main/agents/claude/index.ts`):
 * the rule's state through `advance` (sprint 1.6), and the registry polled only while the light is *working*,
 * *background* or *needs you*. The first read of each polling stretch is a baseline; a change from the last read is a
 * signal with its `previous` (T1-8, sprint 2.4); an `idle` read again with no hook for `HELD_IDLE_MS` ends a turn it
 * never saw start (T1-6). `pnpm e1 watch` feeds it hooks and registry reads (T1-11).
 *
 * It holds no timer and reads no clock: the caller passes each signal's time, so tests drive it from a recording.
 */
import {
  advance,
  HELD_IDLE_MS,
  heldIdleEndsTurn,
  INITIAL_RULE_STATE,
  type HookPayload,
  type RuleState,
  type Signal,
  type SignalState,
} from './state.ts';

const POLLED = new Set<SignalState>(['working', 'background', 'needs_you']);

/** A light changed by a registry read. */
export interface RegistryChange {
  readonly state: SignalState;
  /** The status it changed from, or undefined for an `idle` that ended the turn by holding (T1-6). */
  readonly from: string | undefined;
}

export class LiveLight {
  private rule: RuleState = INITIAL_RULE_STATE;
  private polling = false;
  /** The last registry read of this polling stretch; undefined until its first read, the baseline. */
  private lastRead: string | undefined;
  /** When the last hook arrived; a held `idle` is measured from it. None yet counts as long ago, as in the adapter. */
  private lastHookAt = Number.NEGATIVE_INFINITY;

  private readonly heldIdleMs: number;

  constructor(heldIdleMs = HELD_IDLE_MS) {
    this.heldIdleMs = heldIdleMs;
  }

  get light(): SignalState {
    return this.rule.light;
  }

  /** Whether the registry is read now. Reads while it isn't change nothing. */
  get isPolling(): boolean {
    return this.polling;
  }

  /** A hook for this conversation, at `at` ms. Returns the new light if it changed. */
  hook(at: number, payload: HookPayload): SignalState | undefined {
    this.lastHookAt = at;
    return this.apply({ source: 'hook', payload });
  }

  /**
   * A read of this conversation's registry entry, at `at` ms. Returns the new light if it changed (`RegistryChange`). Only the entry's own `status` is passed: an
   * entry that now holds another conversation is not a read of this one.
   */
  read(at: number, status: string): RegistryChange | undefined {
    if (!this.polling) return undefined;
    const previous = this.lastRead;
    this.lastRead = status;
    if (previous !== undefined && status !== previous) {
      const state = this.apply({ source: 'registry', status, previous });
      return state === undefined ? undefined : { state, from: previous };
    }
    if (heldIdleEndsTurn(this.rule.light, status, at - this.lastHookAt, this.heldIdleMs)) {
      const state = this.apply({ source: 'registry', status });
      return state === undefined ? undefined : { state, from: undefined };
    }
    return undefined;
  }

  /** The process ended. Returns the new light if it changed. */
  exit(): SignalState | undefined {
    return this.apply({ source: 'exit' });
  }

  private apply(signal: Signal): SignalState | undefined {
    const before = this.rule.light;
    this.rule = advance(this.rule, signal);
    const next = this.rule.light;
    if (next === before) return undefined;
    // As the adapter: the baseline is kept across working ↔ background ↔ needs you, so the change that ends one isn't
    // mistaken for a baseline, and dropped when polling stops.
    if (!POLLED.has(next)) {
      this.polling = false;
      this.lastRead = undefined;
    } else if (!this.polling) {
      this.polling = true;
      this.lastRead = undefined;
    }
    return next;
  }
}
