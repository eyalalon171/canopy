/**
 * The open issues of every repo with *Issues* on (sprint 5.8, P2 and P4; issues brief, decisions 5 and 6), kept fresh
 * for the window while *Plans* shows:
 * - read when *Plans* opens, when the window regains focus with *Plans* showing, and every 5 minutes while it shows;
 * - read on the window's refresh button.
 * Nothing runs for a repo with *Issues* off, or with no `origin` Canopy can name. The last good list is kept in memory
 * with its time, and stays through a failed read (maintainer, 2026-12-09): nothing about issues is written to disk.
 */
import type { Issue, NamedIssue, RepoIssues } from '../../shared/issues';
import { withOptional } from '../../shared/optional';
import { readNamedIssue, readOpenIssues, type IssueDeps } from './cli';
import { originRemote, type IssueRemote } from './remote';

export const SHOWN_READ_MS = 5 * 60_000;

/** A listed repo, as the issues need it. */
export interface IssuesRepo {
  readonly path: string;
  /** Its *Issues* setting. */
  readonly issues: boolean;
}

export interface IssuesHost {
  repos(): Promise<readonly IssuesRepo[]>;
  /** The issue numbers the repo's plan names (P6): task rows' *Source* and sprints' `issues:`. */
  named(path: string): Promise<readonly number[]>;
  send(list: readonly RepoIssues[]): void;
}

export interface IssuesServiceOptions {
  readonly deps: IssueDeps;
  /** The folder's `origin`; `remote.ts`'s by default. */
  readonly origin?: (folder: string) => Promise<IssueRemote | undefined>;
  readonly now?: () => number;
}

interface Kept {
  remote: IssueRemote;
  state: RepoIssues;
  /** Each named issue that isn't open, as last read; dropped once it's in the open list again. */
  named: Map<number, NamedIssue>;
}

export class IssuesService {
  readonly #host: IssuesHost;
  readonly #deps: IssueDeps;
  readonly #origin: (folder: string) => Promise<IssueRemote | undefined>;
  readonly #now: () => number;
  readonly #kept = new Map<string, Kept>();
  #order: string[] = [];
  #shown = false;
  #focused = true;
  #timer: NodeJS.Timeout | undefined;
  /** One read at a time, so a slow host can't pile reads up. */
  #reading: Promise<void> = Promise.resolve();

  constructor(host: IssuesHost, options: IssuesServiceOptions) {
    this.#host = host;
    this.#deps = options.deps;
    this.#origin = options.origin ?? originRemote;
    this.#now = options.now ?? Date.now;
  }

  /** Every listed repo's issues as last read; reads nothing. */
  list(): RepoIssues[] {
    return this.#order.flatMap((path) => {
      const kept = this.#kept.get(path);
      return kept === undefined ? [] : [kept.state];
    });
  }

  /** One of a repo's open issues as last read (P7: *Add to plan*'s title and link). */
  issue(path: string, number: number): Issue | undefined {
    return this.#kept.get(path)?.state.issues.find((i) => i.number === number);
  }

  /** The page main read for one of a repo's issues, open or named by the plan; undefined when it has none. */
  issueUrl(path: string, number: number): string | undefined {
    const state = this.#kept.get(path)?.state;
    return (
      state?.issues.find((i) => i.number === number)?.url ??
      state?.named.find((i) => i.number === number)?.url
    );
  }

  /** Reads every repo with *Issues* on (or only `only`), sending the list as each read starts and ends. */
  refresh(only?: string): Promise<void> {
    const next = this.#reading.then(() => this.#readAll(only));
    this.#reading = next.catch(() => undefined);
    return next;
  }

  async #readAll(only: string | undefined): Promise<void> {
    const repos = (await this.#host.repos()).filter((r) => r.issues);
    const order: string[] = [];
    for (const repo of repos) {
      const remote = await this.#origin(repo.path);
      if (remote === undefined) {
        this.#kept.delete(repo.path);
        continue;
      }
      order.push(repo.path);
      const kept = this.#kept.get(repo.path);
      if (kept === undefined || kept.remote.repoUrl !== remote.repoUrl)
        this.#kept.set(repo.path, {
          remote,
          named: new Map(),
          state: {
            repo: repo.path,
            host: remote.host,
            cli: remote.cli,
            issues: [],
            truncated: false,
            reading: false,
            named: [],
          },
        });
    }
    for (const path of this.#kept.keys()) if (!order.includes(path)) this.#kept.delete(path);
    this.#order = order;
    const toRead = only === undefined ? order : order.filter((p) => p === only);
    for (const path of toRead) {
      const kept = this.#kept.get(path);
      if (kept !== undefined) await this.#read(path, kept);
    }
    if (toRead.length === 0) this.#host.send(this.list());
  }

  async #read(path: string, kept: Kept): Promise<void> {
    kept.state = { ...kept.state, reading: true };
    this.#host.send(this.list());
    const read = await readOpenIssues(kept.remote, this.#deps);
    if (read.kind === 'problem') {
      kept.state = { ...kept.state, reading: false, problem: read.problem };
      this.#host.send(this.list());
      return;
    }
    const open = new Set(read.issues.map((i) => i.number));
    for (const n of kept.named.keys()) if (open.has(n)) kept.named.delete(n);
    // An issue read as open while missing from the list (past the limit) isn't kept: it's read again next time.
    const openNow: NamedIssue[] = [];
    for (const n of await this.#host.named(path)) {
      if (open.has(n) || kept.named.has(n)) continue;
      const named = await readNamedIssue(kept.remote, n, this.#deps);
      if (named.kind !== 'ok') continue;
      if (named.issue.state === 'open') openNow.push(named.issue);
      else kept.named.set(n, named.issue);
    }
    kept.state = {
      ...withOptional(kept.state, 'problem', undefined),
      issues: read.issues,
      readAt: this.#now(),
      truncated: read.truncated,
      reading: false,
      named: [...kept.named.values(), ...openNow].sort((a, b) => a.number - b.number),
    };
    this.#host.send(this.list());
  }

  /** *Plans* opened or closed: read now and every 5 minutes while it shows and the window has focus. */
  shown(shown: boolean): void {
    const was = this.#shown;
    this.#shown = shown;
    this.#schedule(shown && !was);
  }

  /** The window gained or lost focus: with *Plans* showing, a regained focus reads now. */
  focus(focused: boolean): void {
    const was = this.#focused;
    this.#focused = focused;
    this.#schedule(focused && !was);
  }

  #schedule(readNow: boolean): void {
    if (this.#timer !== undefined) clearInterval(this.#timer);
    this.#timer = undefined;
    if (!this.#shown || !this.#focused) return;
    if (readNow) void this.refresh();
    this.#timer = setInterval(() => void this.refresh(), SHOWN_READ_MS);
  }

  stop(): void {
    if (this.#timer !== undefined) clearInterval(this.#timer);
    this.#timer = undefined;
  }
}
