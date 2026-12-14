/**
 * A session's marks as its sidebar card shows them (moved here from `App.tsx` in sprint 7.7, for *Fly*'s overview and
 * rail, P4 and P5): the context bar with its tick and %, the pull request's badge and dot, and the artifact's badge.
 * A click on a badge asks main to open it: the window never holds its address.
 */
import type { ReviewState, SessionLink, SessionPullRequest } from '../../shared/api';
import type { UsageParts } from './model';
import { UsageBar } from './UsageBar';

/** What a context bar means (sprint 2.1, P10; sprint 2.11, P10: the tick). */
export function contextTitle(parts: UsageParts): string {
  const of = "How full the context is, as a % of Claude Code's auto-compact window.";
  return parts.compactPercent === undefined
    ? of
    : `${of} The session compacts on its own at about the tick (${String(Math.round(parts.compactPercent))}%).`;
}

/** A session's context bar with its tick and its % (sprint 2.11, P10). */
export function ContextBar({ parts }: { parts: UsageParts }) {
  if (parts.contextPercent === undefined) return null;
  return (
    <>
      <UsageBar percent={parts.contextPercent} label="Context used" point={parts.compactPercent} />
      <span className="usage-percent">{Math.round(parts.contextPercent)}%</span>
    </>
  );
}

const REVIEW_TEXT: Record<ReviewState, string> = {
  draft: 'draft',
  pending: 'review pending',
  approved: 'approved',
  changes_requested: 'changes requested',
};

/**
 * A session's open pull request, on its card's first line (sprint 2.11, P7; spike: an outline pill, a dot in the
 * review state's colour). A click asks main to open it: the window never holds its address.
 */
export function PullRequestBadge({ sessionId, pr }: { sessionId: string; pr: SessionPullRequest }) {
  const name = `${pr.kind === 'mr' ? 'Merge request !' : 'Pull request #'}${String(pr.number)}`;
  const state = pr.reviewState === undefined ? '' : `, ${REVIEW_TEXT[pr.reviewState]}`;
  return (
    <button
      type="button"
      className="pr-badge"
      data-review={pr.reviewState ?? 'unknown'}
      aria-label={`${name}${state}: open in the browser`}
      title={`${name}${state}. Click to open it in the browser.`}
      onClick={() => void window.canopy.openPullRequest(sessionId)}
    >
      {pr.kind === 'mr' ? '!' : '#'}
      {pr.number}
    </button>
  );
}

/** Sprint 1.7 (P2): the compact card's PR mark, a purple dot named in its tooltip; a click opens it, as the badge's. */
export function PullRequestDot({ sessionId, pr }: { sessionId: string; pr: SessionPullRequest }) {
  const name = `${pr.kind === 'mr' ? 'Merge request !' : 'Pull request #'}${String(pr.number)}`;
  const state = pr.reviewState === undefined ? '' : `, ${REVIEW_TEXT[pr.reviewState]}`;
  return (
    <button
      type="button"
      className="mark-dot pr-dot"
      aria-label={`${name}${state}: open in the browser`}
      title={`${name}${state}. Click to open it in the browser.`}
      onClick={() => void window.canopy.openPullRequest(sessionId)}
    />
  );
}

/**
 * The latest artifact a session published, on its card's first line beside the PR badge (sprint 2.12, P3): a page mark
 * (styles.css), its title in the tooltip. A click asks main to open it: the window never holds its address.
 */
export function ArtifactBadge({
  sessionId,
  artifact,
}: {
  sessionId: string;
  artifact: SessionLink;
}) {
  return (
    <button
      type="button"
      className="artifact-badge"
      aria-label={`Artifact ${artifact.title}: open in the browser`}
      title={`Artifact: ${artifact.title}. Click to open it in the browser.`}
      onClick={() => void window.canopy.openSessionLink(sessionId, artifact.kind)}
    />
  );
}
