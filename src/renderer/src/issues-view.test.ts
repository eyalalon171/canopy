import { describe, expect, it } from 'vitest';

import type { Issue, RepoIssues } from '../../shared/issues';
import { filterIssues, issueAge, issueRef, issuesStatus } from './issues-view';

const issue = (
  number: number,
  title: string,
  labels: string[] = [],
  assignees: string[] = [],
): Issue => ({
  number,
  title,
  labels,
  assignees,
  createdAt: '2026-12-01T00:00:00Z',
  url: `https://github.com/owner/repo/issues/${String(number)}`,
});

const ISSUES = [
  issue(12, 'Crash on start', ['bug'], ['someone']),
  issue(15, 'Dark mode', ['enhancement']),
  issue(120, 'Docs typo'),
];

const NOW = Date.parse('2026-12-09T12:00:00Z');

const repo = (over: Partial<RepoIssues> = {}): RepoIssues => ({
  repo: '/repos/app',
  host: 'github.com',
  cli: 'gh',
  issues: [],
  truncated: false,
  reading: false,
  named: [],
  ...over,
});

describe('filterIssues', () => {
  it('matches every word against the number, title, labels and assignees, case aside', () => {
    expect(filterIssues(ISSUES, '').map((i) => i.number)).toEqual([12, 15, 120]);
    expect(filterIssues(ISSUES, 'CRASH').map((i) => i.number)).toEqual([12]);
    expect(filterIssues(ISSUES, 'bug someone').map((i) => i.number)).toEqual([12]);
    expect(filterIssues(ISSUES, 'enhancement').map((i) => i.number)).toEqual([15]);
    expect(filterIssues(ISSUES, '#12').map((i) => i.number)).toEqual([12, 120]);
    expect(filterIssues(ISSUES, 'bug dark')).toEqual([]);
  });
});

describe('issueAge', () => {
  it('says how long ago, coarser as it grows', () => {
    expect(issueAge('2026-12-09T08:00:00Z', NOW)).toBe('today');
    expect(issueAge('2026-12-06T12:00:00Z', NOW)).toBe('3d');
    expect(issueAge('2026-11-11T12:00:00Z', NOW)).toBe('4w');
    expect(issueAge('2026-06-09T12:00:00Z', NOW)).toBe('6mo');
    expect(issueAge('2023-12-09T12:00:00Z', NOW)).toBe('3y');
    expect(issueAge('not a time', NOW)).toBe('');
  });
});

describe('issuesStatus', () => {
  it('says nothing for a fresh list, and says when it is cut short', () => {
    expect(issuesStatus(repo({ readAt: NOW }), NOW)).toBeUndefined();
    expect(issuesStatus(repo({ readAt: NOW, truncated: true }), NOW)?.text).toMatch(/newest 1,000/);
    expect(issuesStatus(repo({ reading: true }), NOW)?.text).toBe('Reading issues…');
  });

  it('names the command that fixes a missing or logged-out CLI', () => {
    expect(
      issuesStatus(repo({ problem: { kind: 'missing', cli: 'gh', fix: 'brew install gh' } }), NOW),
    ).toEqual({
      text: 'gh isn’t installed, so GitHub issues can’t be read. Install it:',
      fix: 'brew install gh',
      after: '',
    });
    expect(
      issuesStatus(
        repo({
          host: 'git.example.com',
          cli: 'glab',
          problem: {
            kind: 'logged-out',
            cli: 'glab',
            fix: 'glab auth login --hostname git.example.com',
          },
        }),
        NOW,
      ),
    ).toEqual({
      text: 'glab isn’t logged in to git.example.com. Run',
      fix: 'glab auth login --hostname git.example.com',
      after: 'in a terminal, then refresh.',
    });
  });

  it('keeps the last list’s time when offline', () => {
    const status = issuesStatus(
      repo({ readAt: NOW - 60_000, problem: { kind: 'offline', message: 'dial tcp' } }),
      NOW,
    );
    expect(status?.text).toMatch(/^Can’t reach github\.com\. Showing the list as of .+\.$/);
  });
});

describe('issueRef', () => {
  it('is open when in the list, else as main read it, else unread', () => {
    const r = repo({
      issues: [issue(12, 'Open one')],
      named: [
        { number: 3, state: 'closed', url: 'https://github.com/owner/repo/issues/3' },
        { number: 4, state: 'not-found' },
      ],
    });
    expect(issueRef(12, r)).toEqual({ number: 12, state: 'open', openable: true });
    expect(issueRef(3, r)).toEqual({ number: 3, state: 'closed', openable: true });
    expect(issueRef(4, r)).toEqual({ number: 4, state: 'not-found', openable: false });
    expect(issueRef(5, r)).toEqual({ number: 5, openable: false });
    expect(issueRef(12, undefined)).toEqual({ number: 12, openable: false });
  });
});
