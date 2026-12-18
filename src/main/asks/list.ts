/**
 * The asks in main (sprint 5.11, P1; ADR 0021, amended): the actions sessions asked for, each waiting for the user's
 * *Confirm* or *Decline* in the window. Nothing acts before *Confirm*: an ask holds what to do, and only `confirm` runs
 * it. The tool that made the ask has already answered; the outcome reaches the caller as a notice from Canopy.
 *
 * Kept in memory only: an ask is dropped when its caller ends, and when Canopy quits.
 *
 * Sprint 7.6 (P4): an ask a semi-auto batch's lead makes about its own batch runs at once with no *Confirm* (`run`),
 * with every row and choice on, as the user's tick at the batch's start said. Its caller is told as after a *Confirm*,
 * and it is kept a minute as *done*, for the dock, and logged.
 */
import type { Ask, AskChoice, AskKind, AskRow } from '../../shared/asks';
import { DONE_KEEP_MS, DONE_SHOWN, type BatchMode, type DoneAsk } from '../../shared/modes';

/** At most this many asks wait from one session: a session can't bury the bar. */
export const MAX_ASKS_PER_SESSION = 5;

/**
 * Sprint 7.6 (P4): how an ask came to run: the user's *Confirm*, or with none, by the mode of the lead's batch that
 * covered it. T5-154: the batch's own mode, so a full-auto batch's outcomes say full-auto (class `mode-wording`).
 */
export type AskHow = 'confirmed' | BatchMode;

/** How an outcome opens, by how its ask ran (P4): the caller reads which, and the batch's mode (T5-154). */
export function ranBy(how: AskHow = 'confirmed'): string {
  return how === 'confirmed'
    ? 'The user confirmed'
    : `Ran with no Confirm (your batch is ${how}, by the user's choice at its start)`;
}

/** T5-104: what ended a session an ask ended, for its *Activity* line ("Session ended: …"), by how the ask ran. */
export function endCause(how: AskHow = 'confirmed'): string {
  return how === 'confirmed' ? 'a confirmed ask' : `a ${how} lead's ask`;
}

/**
 * What an ask does on *Confirm*, given the ids of the choices the user left on, and since 7.6 how it came to run. It
 * answers the notice the caller gets ("Started …"), or undefined for none (e.g. the caller itself ended). A throw is
 * told to the caller as a failure.
 */
export type AskAction = (choices: ReadonlySet<string>, how?: AskHow) => Promise<string | undefined>;

export interface AskSpec {
  readonly kind: AskKind;
  readonly title: string;
  readonly details: readonly string[];
  /** Behind the ask's *Details* (sprint 5.25, P3). */
  readonly notes?: readonly string[];
  /** `start_session`'s first command (sprint 5.25, P4). */
  readonly prompt?: string;
  readonly choices?: readonly AskChoice[];
  /** A batch's rows (sprint 5.17, P3): each ticked unless the user unticks it, and its id among the choices then. */
  readonly rows?: readonly AskRow[];
  /** Sprint 5.24, P2: a long text shown under its label, folded when long. */
  readonly text?: Ask['text'];
  /** Sprint 7.6, P3: the choice shown in the amber band, with what it lets the lead do. */
  readonly band?: Ask['band'];
  readonly act: AskAction;
}

export interface AskWorld {
  now(): number;
  newId(): string;
  /** The list changed: the window gets it whole. */
  changed(asks: readonly Ask[]): void;
  /** A notice from Canopy to the caller, through the message log (sprint 5.6). */
  notify(sessionId: string, text: string): Promise<void>;
  /**
   * Sprint 7.6 (P4): an ask ran with no *Confirm*; the *done* list as it now stands, newest last, and the mode of the
   * batch that covered it (T5-154).
   */
  ran?(done: DoneAsk, all: readonly DoneAsk[], mode: BatchMode): void;
}

/** What `add` answers: the ask, or why it wasn't made. */
export type AddAnswer =
  | { readonly kind: 'asked'; readonly ask: Ask }
  | { readonly kind: 'refused'; readonly reason: string };

export class AskList {
  readonly #asks = new Map<string, { readonly ask: Ask; readonly act: AskAction }>();
  /** Sprint 7.6 (P4): the asks that ran with no *Confirm* in the last minute, newest last. */
  #done: DoneAsk[] = [];

  constructor(private readonly world: AskWorld) {}

  /** The waiting asks, oldest first. */
  list(): Ask[] {
    return [...this.#asks.values()].map((a) => a.ask);
  }

  /** A session's ask: it waits in the window, and nothing runs until the user confirms it. */
  add(caller: Ask['caller'], spec: AskSpec): AddAnswer {
    const waiting = this.list().filter((a) => a.caller.sessionId === caller.sessionId).length;
    if (waiting >= MAX_ASKS_PER_SESSION) {
      return {
        kind: 'refused',
        reason: `${String(waiting)} of your asks already wait for the user in Canopy; wait for their answer first.`,
      };
    }
    const ask = this.#make(caller, spec);
    this.#asks.set(ask.id, { ask, act: spec.act });
    this.#changed();
    return { kind: 'asked', ask };
  }

  #make(caller: Ask['caller'], spec: AskSpec): Ask {
    return {
      id: this.world.newId(),
      kind: spec.kind,
      caller,
      title: spec.title,
      details: spec.details,
      notes: spec.notes ?? [],
      ...(spec.prompt === undefined ? {} : { prompt: spec.prompt }),
      choices: spec.choices ?? [],
      rows: spec.rows ?? [],
      ...(spec.text === undefined ? {} : { text: spec.text }), // sprint 5.24, P2
      ...(spec.band === undefined ? {} : { band: spec.band }), // sprint 7.6, P3
      at: this.world.now(),
    };
  }

  /**
   * Sprint 7.6 (P4): an ask the caller's semi-auto (or full-auto) batch covers, run now with no *Confirm*: every row and choice on, as
   * the user's tick at the batch's start said, and nothing waits in the window. Its caller is told the outcome as after
   * a *Confirm*, and it is kept a minute as *done*. Resolves once it ran. `mode` the batch's that covers it (T5-154).
   */
  async run(caller: Ask['caller'], spec: AskSpec, mode: BatchMode): Promise<DoneAsk> {
    const ask = this.#make(caller, spec);
    const on = new Set([
      ...ask.choices.map((c) => c.id),
      ...ask.rows.flatMap((r) => [r.id, ...r.choices.map((c) => c.id)]),
    ]);
    let outcome: string | undefined;
    try {
      outcome = await spec.act(on, mode);
    } catch (error: unknown) {
      outcome = `${ranBy(mode)}: "${ask.title}" failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    const done: DoneAsk = {
      id: ask.id,
      sessionId: caller.sessionId,
      name: caller.name,
      repoPath: caller.repoPath,
      title: ask.title,
      outcome: outcome ?? ask.title,
      at: this.world.now(),
    };
    const now = done.at;
    this.#done = [...this.#done.filter((d) => now - d.at < DONE_KEEP_MS), done].slice(
      -DONE_SHOWN * 20,
    );
    this.world.ran?.(done, this.#done, mode);
    if (outcome !== undefined) await this.#tell(ask, outcome);
    return done;
  }

  /** Sprint 7.6 (P4): the asks that ran with no *Confirm* in the last minute, newest last. */
  done(): DoneAsk[] {
    const now = this.world.now();
    return this.#done.filter((d) => now - d.at < DONE_KEEP_MS);
  }

  /**
   * The user's *Confirm*, with the ids of the choices they left on (an id that isn't the ask's is ignored). Runs the
   * ask, then tells its caller what happened. False when no such ask waits.
   */
  async confirm(id: string, on: readonly string[]): Promise<boolean> {
    const waiting = this.#asks.get(id);
    if (waiting === undefined) return false;
    this.#asks.delete(id);
    this.#changed();
    const { ask } = waiting;
    const known = new Set([
      ...ask.choices.map((c) => c.id),
      ...ask.rows.flatMap((r) => [r.id, ...r.choices.map((c) => c.id)]),
    ]);
    const choices = new Set(on.filter((c) => known.has(c)));
    let outcome: string | undefined;
    try {
      outcome = await waiting.act(choices, 'confirmed');
    } catch (error: unknown) {
      outcome = `The user confirmed "${ask.title}", but it failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (outcome !== undefined) await this.#tell(ask, outcome);
    return true;
  }

  /** The user's *Decline*: nothing runs, and the caller is told. False when no such ask waits. */
  async decline(id: string): Promise<boolean> {
    const waiting = this.#asks.get(id);
    if (waiting === undefined) return false;
    this.#asks.delete(id);
    this.#changed();
    await this.#tell(waiting.ask, `The user declined "${waiting.ask.title}". Nothing was done.`);
    return true;
  }

  /** A session ended: its asks are dropped unanswered. */
  ended(sessionId: string): void {
    let dropped = false;
    for (const [id, { ask }] of this.#asks) {
      if (ask.caller.sessionId !== sessionId) continue;
      this.#asks.delete(id);
      dropped = true;
    }
    if (dropped) this.#changed();
  }

  #changed(): void {
    this.world.changed(this.list());
  }

  async #tell(ask: Ask, text: string): Promise<void> {
    await this.world.notify(ask.caller.sessionId, text).catch((error: unknown) => {
      console.error('Canopy: could not tell a session about its ask:', error);
    });
  }
}

/** A row of a batch's ask with what it does on *Confirm* (sprint 5.17, P3). */
export interface RowAction {
  readonly row: AskRow;
  /** Runs the row, given the choices left on and how its ask ran (T5-104): its outcome, or a throw with why it failed. */
  readonly act: (choices: ReadonlySet<string>, how?: AskHow) => Promise<string>;
}

/**
 * Runs the ticked rows of a batch in order, each on its own: one that fails doesn't stop the others. Answers the
 * caller's notice, one line per row: its outcome, *unticked by the user*, or *failed* with why.
 */
export async function actOnRows(
  title: string,
  rows: readonly RowAction[],
  choices: ReadonlySet<string>,
  how?: AskHow, // sprint 7.6, P4
): Promise<string> {
  const lines: string[] = [];
  for (const [n, { row, act }] of rows.entries()) {
    const head = `${String(n + 1)}. ${row.title}`;
    if (!choices.has(row.id)) {
      lines.push(`${head}: unticked by the user, nothing done.`);
      continue;
    }
    try {
      lines.push(`${head}: ${await act(choices, how)}`);
    } catch (error: unknown) {
      lines.push(`${head}: failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return `${ranBy(how)} "${title}":\n${lines.join('\n')}`;
}
