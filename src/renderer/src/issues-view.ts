/**
 * What the *Issues* section in *Plans* shows (sprint 5.8, P5), worked out apart from React so it can be tested: the
 * filter, an issue's age, and the line that says why there's no fresh list.
 */
import type { Issue, IssueCli, NamedIssueState, RepoIssues } from '../../shared/issues';

/** The issues whose number, title, labels or assignees hold every word of `text`, case aside. */
export function filterIssues(issues: readonly Issue[], text: string): readonly Issue[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return issues;
  return issues.filter((issue) => {
    const hay = [`#${String(issue.number)}`, issue.title, ...issue.labels, ...issue.assignees]
      .join('\n')
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

const DAY = 86_400_000;

/** How long ago an issue was opened: `today`, `3d`, `2w`, `5mo`, `2y`; empty for a time that can't be read. */
export function issueAge(createdAt: string, now: number): string {
  const at = Date.parse(createdAt);
  if (Number.isNaN(at)) return '';
  const days = Math.floor(Math.max(0, now - at) / DAY);
  if (days < 1) return 'today';
  if (days < 14) return `${String(days)}d`;
  if (days < 60) return `${String(Math.floor(days / 7))}w`;
  if (days < 730) return `${String(Math.floor(days / 30))}mo`;
  return `${String(Math.floor(days / 365))}y`;
}

/** When a list was read: the time today, else the date and time. */
export function readTime(readAt: number, now: number): string {
  const at = new Date(readAt);
  const time = at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return new Date(now).toDateString() === at.toDateString()
    ? time
    : `${at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${time}`;
}

const SITE: Record<IssueCli, string> = { gh: 'GitHub', glab: 'GitLab' };

/** The section's state line: what's wrong, the command that fixes it when there is one, then what's shown. */
export interface IssuesStatus {
  readonly text: string;
  /** A command to run in a terminal, or a page to read, shown as code after `text`. */
  readonly fix?: string;
  /** What follows the command. */
  readonly after?: string;
}

/** The line above the list, or undefined when the last read gave a list and nothing needs saying. */
export function issuesStatus(repo: RepoIssues, now: number): IssuesStatus | undefined {
  const asOf =
    repo.readAt === undefined ? '' : ` Showing the list as of ${readTime(repo.readAt, now)}.`;
  const p = repo.problem;
  if (p === undefined) {
    if (repo.readAt === undefined)
      return { text: repo.reading ? 'Reading issues…' : 'Not read yet.' };
    return repo.truncated ? { text: 'Showing the newest 1,000 open issues.' } : undefined;
  }
  switch (p.kind) {
    case 'missing':
      return {
        text: `${p.cli} isn’t installed, so ${SITE[p.cli]} issues can’t be read. Install it:`,
        fix: p.fix,
        after: asOf.trim(),
      };
    case 'logged-out':
      return {
        text: `${p.cli} isn’t logged in to ${repo.host}. Run`,
        fix: p.fix,
        after: `in a terminal, then refresh.${asOf}`,
      };
    case 'offline':
      return { text: `Can’t reach ${repo.host}.${asOf}` };
    case 'error':
      return { text: `${repo.cli} said: ${p.message}${asOf}` };
  }
}

/** What a row shows for an issue it names (P6): its state when main has read it, and whether a click opens it. */
export interface IssueRef {
  readonly number: number;
  /** Undefined while unread, or with *Issues* off. */
  readonly state?: NamedIssueState;
  readonly openable: boolean;
}

export function issueRef(number: number, repo: RepoIssues | undefined): IssueRef {
  if (repo?.issues.some((i) => i.number === number) === true)
    return { number, state: 'open', openable: true };
  const named = repo?.named.find((i) => i.number === number);
  if (named === undefined) return { number, openable: false };
  return { number, state: named.state, openable: named.url !== undefined };
}

/** A state as a row says it. */
export const ISSUE_STATE_WORD: Record<NamedIssueState, string> = {
  open: 'open',
  closed: 'closed',
  'pull-request': 'a pull request',
  'not-found': 'not found',
};
