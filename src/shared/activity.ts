/**
 * Activity (sprint 5.19, ADR 0025): a row per turn of every session, per session-API call and per action of the
 * window's own, kept 30 days in Canopy's data. Shared by main, which builds and keeps the rows, and the window, which
 * shows them.
 */

/** How long rows are kept, in days. */
export const ACTIVITY_DAYS = 30;

/** The longest prompt or reply kept on disk, in characters, before its `…`. */
export const ACTIVITY_CLIP = 200;

/**
 * How a turn ended: `done` (the agent said it ended), `background` (it ended with work still running that will wake
 * it), `failed` (an API error or a limit ended it), `stopped` (it ended with no word from the agent, as an Esc does),
 * `exited` (the process ended mid-turn).
 */
export type TurnEnding = 'done' | 'background' | 'failed' | 'stopped' | 'exited';

/** A tool a turn used, and how often. */
export interface ToolCount {
  readonly name: string;
  readonly count: number;
  /** Calls of it that failed. */
  readonly failed?: number;
  /** Calls of it made inside the turn's subagents, counted in `count` too. */
  readonly inAgents?: number;
}

/**
 * One turn, as an adapter reports it (`SessionEvents.turn`). Reported again under the same `id` when something about
 * it is learned later (its spend, or the agent's word that it ended after the state said so): the last one counts.
 */
export interface TurnRecord {
  /** Canopy's id for the turn. */
  readonly id: string;
  readonly startedAt: number;
  readonly endedAt: number;
  /** The prompt's first line, as submitted (a message's or a notification's too). */
  readonly prompt: string;
  /** The whole last reply, when the agent gave one. */
  readonly reply?: string;
  /** The tools used, by name, the session API's left out. */
  readonly tools: readonly ToolCount[];
  /** The session API's tools called, by Canopy's name for each (`batch`, `message`). */
  readonly calls: readonly ToolCount[];
  /** The files it edited, by absolute path, each once. */
  readonly files: readonly string[];
  /** What it cost, at list price, when the agent reports a cost. */
  readonly spendUsd?: number;
  readonly ending: TurnEnding;
  /** Who started it (sprint 7.1, P3): absent in rows from before 7.1. */
  readonly from?: TurnFrom;
  /** A message's sender as the receiver shows it, when `from` is `message`. */
  readonly sender?: string;
}

/**
 * Who started a turn (sprint 7.1, P3): the user's prompt, or one the agent submitted itself, for another session's
 * message or Canopy's notice, a background task's end, or a subagent's report. Only the user's turn ends in a *turn
 * ended* card on Fly; the others end in its feed (sprint 7.1, *Decisions at planning*).
 */
export type TurnFrom = 'user' | 'message' | 'task' | 'subagent';

/** What every row carries: when, and the session and repo it is about, when it is about one. */
interface RowBase {
  readonly id: string;
  readonly at: number;
  readonly sessionId?: string;
  /** The session's name as the sidebar showed it then. */
  readonly sessionName?: string;
  /** The repo's folder, as `repos` lists it; none for Canopy's own session. */
  readonly repoPath?: string;
}

/** A turn's row. Files are relative to the session's folder; those outside it are only counted. */
export interface TurnRow extends RowBase, Omit<TurnRecord, 'id' | 'files'> {
  readonly kind: 'turn';
  readonly files: readonly string[];
  readonly filesOutside?: number;
  /** The reply was clipped to `ACTIVITY_CLIP`: `turnReply` may still have the whole one. */
  readonly replyClipped?: boolean;
}

/** A session-API call's row, as Canopy's server answered it. */
export interface CallRow extends RowBase {
  readonly kind: 'call';
  readonly tool: string;
  readonly args: unknown;
  /** The tool's result, whole (maintainer, 2026-12-14). */
  readonly result?: unknown;
  /** `refused`: no running session's secret, so no tool ran. */
  readonly outcome: 'ok' | 'error' | 'refused';
  readonly error?: string;
  readonly ms: number;
}

/** What the window did. */
export type WindowAction =
  | 'lead'
  | 'confirm'
  | 'decline'
  | 'ran'
  | 'started'
  | 'ended'
  | 'spend' // sprint 7.5, P6: a repo's spend today passed its figure (Canopy's, not the window's)
  | 'fly'; // T7-20: a Fly card's action, by key or click, and what main did

/** A row for one of the window's own actions. */
export interface WindowRow extends RowBase {
  readonly kind: 'window';
  readonly action: WindowAction;
  readonly text: string;
}

export type ActivityRow = TurnRow | CallRow | WindowRow;

/** Cuts `text` to `ACTIVITY_CLIP` characters, with `…`. */
export function clip(text: string, max = ACTIVITY_CLIP): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** A text's first line, trimmed. */
export function firstLine(text: string): string {
  const trimmed = text.trimStart();
  const end = trimmed.indexOf('\n');
  return (end < 0 ? trimmed : trimmed.slice(0, end)).trimEnd();
}
