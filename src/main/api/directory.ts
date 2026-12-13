/**
 * What the session API answers about the sessions Canopy runs (sprint 5.4, P3): main tells it what it already knows
 * (where each session runs, its light, branch, label and PR) and the API reads it from here. In memory only: nothing
 * here is saved, and a session is dropped when it ends.
 *
 * Each session's inbox (P6) is kept here too, for 5.6's messages: Claude Code's messaging socket, which the session's
 * `SessionStart` hook reports. No tool returns it.
 *
 * T2-30: the light the window shows for a session at rest (*idle*, *finished*, *seen*), which only the window can tell,
 * kept with main's state it was worked out from and used only while that state holds.
 */
import type { RestingLight, SessionPullRequest, SessionState } from '../../shared/api';
import { labelFromPrompt, shownName } from '../../shared/label';
import type { PlanItemRef } from '../../shared/start';

/** What main knows about a session when it starts or reopens. */
export interface DirectoryStart {
  readonly repoPath: string;
  readonly folder: string;
  readonly branch: string | undefined;
  /** The plan item it was started from (sprint 5.2), when it was. */
  readonly item?: PlanItemRef;
  /** The name Canopy gave it with the agent (P5), when it gave one. */
  readonly name?: string;
  /** Its label, when it already has one: a reopened session's, saved from its first prompt. */
  readonly label?: string;
  /** Its *Session N* in the sidebar, as the window numbered it (sprint 5.10, P1): its name until it has a label. */
  readonly number?: number;
  /**
   * Canopy's own session (sprint 7.3, P2): it belongs to no repo, and its `repoPath` is its own folder, which no repo
   * has.
   */
  readonly canopy?: true;
}

export interface DirectoryEntry extends DirectoryStart {
  readonly id: string;
  readonly state: SessionState;
  readonly startedAt: number;
  readonly pullRequest?: SessionPullRequest & { readonly url?: string };
  /** The light the window shows for it at rest (T2-30), when the window reported one for main's state now. */
  readonly windowLight?: RestingLight;
}

/** The window's resting lights that fit each of main's states (T2-30): the window splits these two, never the others. */
const RESTING: Partial<Readonly<Record<SessionState, readonly RestingLight[]>>> = {
  idle: ['idle', 'seen'],
  turn_ended: ['finished', 'seen'],
};

interface WindowLight {
  readonly state: SessionState;
  readonly light: RestingLight;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export class SessionDirectory {
  readonly #entries = new Map<string, Mutable<DirectoryEntry>>();
  readonly #inboxes = new Map<string, string>();
  readonly #windowLights = new Map<string, WindowLight>();

  constructor(private readonly now: () => number = Date.now) {}

  started(id: string, start: DirectoryStart): void {
    this.#entries.set(id, { ...start, id, state: 'idle', startedAt: this.now() });
    this.#windowLights.delete(id);
  }

  state(id: string, state: SessionState): void {
    const entry = this.#entries.get(id);
    if (entry !== undefined) entry.state = state;
  }

  branch(id: string, branch: string | undefined): void {
    const entry = this.#entries.get(id);
    if (entry !== undefined) entry.branch = branch;
  }

  /** The session renamed itself (sprint 5.11, P5). */
  renamed(id: string, name: string): void {
    const entry = this.#entries.get(id);
    if (entry !== undefined) entry.name = name;
  }

  /** A prompt the user sent: the first labels the session, as the sidebar does. */
  prompt(id: string, text: string): void {
    const entry = this.#entries.get(id);
    if (entry === undefined || entry.label !== undefined) return;
    const label = labelFromPrompt(text);
    if (label !== undefined) entry.label = label;
  }

  /** The session's latest usage report: its PR, or none any more. */
  pullRequest(
    id: string,
    pullRequest: SessionPullRequest | undefined,
    url: string | undefined,
  ): void {
    const entry = this.#entries.get(id);
    if (entry === undefined) return;
    if (pullRequest === undefined) delete entry.pullRequest;
    else entry.pullRequest = url === undefined ? pullRequest : { ...pullRequest, url };
  }

  /**
   * The light the window shows for a session at rest (T2-30), from `state`, main's state as the window last heard it.
   * Kept only when the session runs, `state` is its state now, and the light is one the window gives that state; false
   * otherwise, so a report racing a newer state is dropped.
   */
  windowLight(id: string, state: string, light: string): boolean {
    const entry = this.#entries.get(id);
    if (entry === undefined || entry.state !== state) return false;
    const fits = RESTING[entry.state]?.find((l) => l === light);
    if (fits === undefined) return false;
    this.#windowLights.set(id, { state: entry.state, light: fits });
    return true;
  }

  /** The session's inbox, as its `SessionStart` reported it (P6). */
  inbox(id: string, path: string): void {
    if (this.#entries.has(id)) this.#inboxes.set(id, path);
  }

  inboxOf(id: string): string | undefined {
    return this.#inboxes.get(id);
  }

  ended(id: string): void {
    this.#entries.delete(id);
    this.#inboxes.delete(id);
    this.#windowLights.delete(id);
  }

  has(id: string): boolean {
    return this.#entries.has(id);
  }

  /** Every running session, oldest first. */
  list(): readonly DirectoryEntry[] {
    return [...this.#entries.values()]
      .sort((a, b) => a.startedAt - b.startedAt)
      .map((entry) => {
        // T2-30: a light the window reported for an earlier state says nothing now.
        const reported = this.#windowLights.get(entry.id);
        return reported?.state === entry.state ? { ...entry, windowLight: reported.light } : entry;
      });
  }
}

/**
 * The names the running sessions in `repoPath` are shown by, `except` the one asking: the names `rename_session`
 * refuses (sprint 5.11), and those a new or reopened session's name steps past (T5-19).
 */
export function takenNames(
  sessions: readonly DirectoryEntry[],
  repoPath: string,
  except?: string,
): string[] {
  return sessions.filter((s) => s.repoPath === repoPath && s.id !== except).map(shownName);
}

/**
 * `name`, or when a running session in the repo is shown by it already, the first of `<name>-2`, `<name>-3`… none is
 * (T5-19): two sessions in one worktree, one from a plan item's *Start* and one by hand, were both `<repo>-<item>`, and
 * a message to that name could reach neither alone.
 */
export function freeName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  for (let n = 2; ; n++) {
    const next = `${name}-${String(n)}`;
    if (!taken.includes(next)) return next;
  }
}
