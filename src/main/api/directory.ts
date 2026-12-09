/**
 * What the session API answers about the sessions Canopy runs (sprint 5.4, P3): main tells it what it already knows
 * (where each session runs, its light, branch, label and PR) and the API reads it from here. In memory only: nothing
 * here is saved, and a session is dropped when it ends.
 *
 * Each session's inbox (P6) is kept here too, for 5.6's messages: Claude Code's messaging socket, which the session's
 * `SessionStart` hook reports. No tool returns it.
 */
import type { SessionPullRequest, SessionState } from '../../shared/api';
import { labelFromPrompt } from '../../shared/label';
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
}

export interface DirectoryEntry extends DirectoryStart {
  readonly id: string;
  readonly state: SessionState;
  readonly startedAt: number;
  readonly pullRequest?: SessionPullRequest & { readonly url?: string };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export class SessionDirectory {
  readonly #entries = new Map<string, Mutable<DirectoryEntry>>();
  readonly #inboxes = new Map<string, string>();

  constructor(private readonly now: () => number = Date.now) {}

  started(id: string, start: DirectoryStart): void {
    this.#entries.set(id, { ...start, id, state: 'idle', startedAt: this.now() });
  }

  state(id: string, state: SessionState): void {
    const entry = this.#entries.get(id);
    if (entry !== undefined) entry.state = state;
  }

  branch(id: string, branch: string | undefined): void {
    const entry = this.#entries.get(id);
    if (entry !== undefined) entry.branch = branch;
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
  }

  has(id: string): boolean {
    return this.#entries.has(id);
  }

  /** Every running session, oldest first. */
  list(): readonly DirectoryEntry[] {
    return [...this.#entries.values()].sort((a, b) => a.startedAt - b.startedAt);
  }
}
