/**
 * A repo's open issues as Canopy reads them (sprint 5.8, issues brief): read in main through the user's own `gh` or
 * `glab`, shown in *Plans* as plain text. Shared by main, which reads, and the window, which only shows.
 */
import type { RepoPlan } from './plan';

/** The command that reads a repo's issues: GitHub's `gh` or GitLab's `glab`. */
export type IssueCli = 'gh' | 'glab';

export interface Issue {
  readonly number: number;
  /** As the host has it, written by anyone who can open an issue: shown as text, never as HTML or Markdown. */
  readonly title: string;
  readonly labels: readonly string[];
  /** Logins (GitHub) or usernames (GitLab). */
  readonly assignees: readonly string[];
  /** When it was opened, as an ISO time. */
  readonly createdAt: string;
  /** The issue's page: `https` on the repo's host. */
  readonly url: string;
}

/**
 * Why a read gave no list. None is an error dialog: each shows in the section, with the command that fixes it when
 * there is one.
 */
export type IssueProblem =
  /** The CLI isn't installed, or isn't on the PATH the user's terminal has. */
  | { readonly kind: 'missing'; readonly cli: IssueCli; readonly fix: string }
  /** The CLI has no login for the repo's host, or its login was refused. */
  | { readonly kind: 'logged-out'; readonly cli: IssueCli; readonly fix: string }
  /** The host couldn't be reached. */
  | { readonly kind: 'offline'; readonly message: string }
  /** Anything else the CLI said, in its words. */
  | { readonly kind: 'error'; readonly message: string };

/** What one issue the plan names is, when it isn't in the open list (sprint 5.8, P6). */
export type NamedIssueState = 'open' | 'closed' | 'pull-request' | 'not-found';

export interface NamedIssue {
  readonly number: number;
  readonly state: NamedIssueState;
  /** Its page, when the host has one for that number. */
  readonly url?: string;
}

/** One repo's issues, as the window gets them (sprint 5.8). Only repos with *Issues* on and an `origin` are listed. */
export interface RepoIssues {
  readonly repo: string;
  /** `origin`'s host, which picks the CLI. */
  readonly host: string;
  readonly cli: IssueCli;
  /** The last good list, kept in memory only (maintainer, 2026-12-09); empty before the first good read. */
  readonly issues: readonly Issue[];
  /** When that list was read, in ms since the epoch; absent before the first good read. */
  readonly readAt?: number;
  /** The host has more open issues than the most Canopy reads at once. */
  readonly truncated: boolean;
  /** Why the latest read gave no list; absent when it did. The last list stays meanwhile. */
  readonly problem?: IssueProblem;
  /** A read is under way. */
  readonly reading: boolean;
  /** The issues the plan names that aren't open, each read once (P6). */
  readonly named: readonly NamedIssue[];
}

/**
 * Each issue the plan names, with the ids that name it (sprint 5.8, P6): tasks by their *Source* cell, sprints by
 * their file's `issues:`, on the default branch or an open branch. A deleted row names nothing.
 */
export function namedIssues(plan: RepoPlan | undefined): ReadonlyMap<number, readonly string[]> {
  const named = new Map<number, string[]>();
  if (plan?.kind !== 'plan') return named;
  const add = (numbers: readonly number[] | undefined, id: string) => {
    for (const n of numbers ?? []) {
      const ids = named.get(n) ?? [];
      if (!ids.includes(id)) ids.push(id);
      named.set(n, ids);
    }
  };
  for (const s of plan.sprints) if (s.change !== 'deleted') add(s.row.issues, s.row.id);
  for (const t of plan.tasks) if (t.change !== 'deleted') add(t.row.issues, t.row.id);
  return named;
}
