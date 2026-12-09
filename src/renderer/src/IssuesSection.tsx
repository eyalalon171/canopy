/**
 * The *Issues* section of a repo's *Plans* (sprint 5.8, P5): every open issue of the repo's `origin`, one line each,
 * with a filter. Main reads them through the user's own `gh` or `glab`; this only shows what it sent. Issue text is
 * written by strangers in a public repo, so it's shown as plain text, never as HTML or Markdown (brief, decision 7).
 * A click opens the issue in the browser: the view names the repo and number, and main opens the page it read.
 *
 * With *Issues* off, the section is an offer to turn it on, for a repo on GitHub or gitlab.com, and nothing otherwise.
 */
import { useState } from 'react';

import type { Repo } from '../../shared/api';
import type { RepoIssues } from '../../shared/issues';
import { filterIssues, issueAge, issuesStatus } from './issues-view';

interface Props {
  readonly repo: Repo;
  /** The repo's issues as main last sent them; undefined when it lists none for the repo. */
  readonly issues: RepoIssues | undefined;
  /** Main has sent its first list. */
  readonly loaded: boolean;
  /** `origin`'s host, when *Issues* is off and Canopy offers to turn it on. */
  readonly suggestion: string | undefined;
  readonly now: number;
  readonly onTurnOn: () => void;
  readonly onRefresh: () => void;
  readonly onOpen: (number: number) => void;
}

export function IssuesSection({
  repo,
  issues,
  loaded,
  suggestion,
  now,
  onTurnOn,
  onRefresh,
  onOpen,
}: Props) {
  const [filter, setFilter] = useState('');

  if (repo.issues !== true) {
    if (suggestion === undefined) return null;
    return (
      <section className="plans-card issues-card" aria-label="Issues">
        <h3>Issues</h3>
        <p className="plans-dim issues-offer">
          This repo&apos;s <code>origin</code> is on {suggestion}. Show its open issues here, read
          with your own <code>{suggestion === 'github.com' ? 'gh' : 'glab'}</code>?{' '}
          <button type="button" onClick={onTurnOn}>
            Turn on Issues
          </button>
        </p>
      </section>
    );
  }

  if (issues === undefined)
    return (
      <section className="plans-card issues-card" aria-label="Issues">
        <h3>Issues</h3>
        <p className="plans-dim" role="status">
          {loaded
            ? 'This repo has no origin remote on a host Canopy can read issues from.'
            : 'Reading issues…'}
        </p>
      </section>
    );

  const status = issuesStatus(issues, now);
  const shown = filterIssues(issues.issues, filter);
  return (
    <section className="plans-card issues-card" aria-label="Issues">
      <div className="issues-head">
        <h3>
          Issues{' '}
          <span className="plans-count">
            {filter === ''
              ? `${String(issues.issues.length)} open`
              : `${String(shown.length)} of ${String(issues.issues.length)}`}{' '}
            on {issues.host}
          </span>
        </h3>
        <input
          type="search"
          className="issues-filter"
          placeholder="Filter"
          aria-label="Filter issues"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
          }}
        />
        <button
          type="button"
          className="issues-refresh"
          aria-label="Refresh issues"
          title="Read the issues again"
          disabled={issues.reading}
          onClick={onRefresh}
        >
          {issues.reading ? 'Reading…' : 'Refresh'}
        </button>
      </div>
      {status !== undefined && (
        <p className="issues-status" role="status">
          {status.text}
          {status.fix !== undefined && (
            <>
              {' '}
              <code>{status.fix}</code>
            </>
          )}
          {status.after !== undefined && status.after !== '' && <> {status.after}</>}
        </p>
      )}
      {shown.length > 0 && (
        <div className="issues-list">
          <table className="plans-table">
            <tbody>
              {shown.map((issue) => (
                <tr key={issue.number}>
                  <td className="plans-id">#{issue.number}</td>
                  <td>
                    <button
                      type="button"
                      className="plans-link issues-title"
                      title={issue.url}
                      onClick={() => {
                        onOpen(issue.number);
                      }}
                    >
                      {issue.title}
                    </button>
                    {issue.labels.map((label) => (
                      <span key={label} className="issues-label">
                        {label}
                      </span>
                    ))}
                  </td>
                  <td className="plans-dim issues-assignee">{issue.assignees.join(', ')}</td>
                  <td className="plans-dim issues-age">{issueAge(issue.createdAt, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {shown.length === 0 && issues.readAt !== undefined && (
        <p className="plans-dim">{filter === '' ? 'No open issues.' : 'No issue matches.'}</p>
      )}
    </section>
  );
}
