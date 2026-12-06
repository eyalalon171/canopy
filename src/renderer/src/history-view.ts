/** What the *Changes* tab shows of git history (sprint 2.5), apart from React: the push status and the hover text. */
import {
  HISTORY_PAGE,
  type ChangedFile,
  type Commit,
  type CommitFile,
  type History,
  type PushStatus,
} from '../../shared/api';
import { shortRef } from './history-graph';
import { agoText } from './model';

/** The tab's push mark (P3): `↑2 ↓1`, or `↑3` for a branch not yet published; undefined when there's nothing to push or pull. */
export function pushMark(status: PushStatus | undefined): string | undefined {
  if (status?.kind !== 'branch') return undefined;
  const upstream = status.upstream;
  const parts: string[] = [];
  if (upstream.kind === 'tracking') {
    if (upstream.ahead > 0) parts.push(`↑${upstream.ahead.toLocaleString()}`);
    if (upstream.behind > 0) parts.push(`↓${upstream.behind.toLocaleString()}`);
  } else if (upstream.kind === 'none' && (upstream.unpushed ?? 0) > 0) {
    parts.push(`↑${(upstream.unpushed ?? 0).toLocaleString()}`);
  }
  return parts.length === 0 ? undefined : parts.join(' ');
}

/** The tab's tooltip for its push mark. */
export function pushTitle(status: PushStatus | undefined): string | undefined {
  if (status?.kind !== 'branch') return undefined;
  const upstream = status.upstream;
  if (upstream.kind === 'tracking') {
    return `${commits(upstream.ahead)} to push and ${commits(upstream.behind)} to pull, against ${upstream.name} as last fetched`;
  }
  if (upstream.kind === 'none' && (upstream.unpushed ?? 0) > 0) {
    return `${status.branch} isn't published: ${commits(upstream.unpushed ?? 0)} on no remote branch`;
  }
  return undefined;
}

function commits(n: number): string {
  return n === 1 ? '1 commit' : `${n.toLocaleString()} commits`;
}

export interface BranchLine {
  /** The branch, or "Detached HEAD". */
  readonly branch: string;
  /** Its upstream, when it has one. */
  readonly upstream?: string;
  /** `↑2 ↓1`, `up to date`, `not published`, `upstream gone`. */
  readonly state: string;
  readonly stateKind: 'ahead' | 'synced' | 'unpublished' | 'gone' | 'detached';
  /** "fetched 3 h ago" or "never fetched". */
  readonly fetched: string;
}

/** The branch line at the top of the pane (P3), or undefined when there's no git to show. */
export function branchLine(status: PushStatus | undefined, now: number): BranchLine | undefined {
  if (status === undefined || status.kind === 'none') return undefined;
  const fetched =
    status.fetchedAt === undefined ? 'never fetched' : `fetched ${agoText(now - status.fetchedAt)}`;
  if (status.kind === 'detached') {
    return { branch: 'Detached HEAD', state: '', stateKind: 'detached', fetched };
  }
  const upstream = status.upstream;
  switch (upstream.kind) {
    case 'tracking': {
      const mark = pushMark(status);
      return {
        branch: status.branch,
        upstream: upstream.name,
        state: mark ?? 'up to date',
        stateKind: mark === undefined ? 'synced' : 'ahead',
        fetched,
      };
    }
    case 'gone':
      return {
        branch: status.branch,
        upstream: upstream.name,
        state: 'upstream gone',
        stateKind: 'gone',
        fetched,
      };
    case 'none':
      return {
        branch: status.branch,
        state:
          (upstream.unpushed ?? 0) > 0
            ? `not published · ${pushMark(status) ?? ''}`
            : 'not published',
        stateKind: 'unpublished',
        fetched,
      };
  }
}

/** Why there's no graph, or undefined when there is one. */
export function historyMessage(history: History | undefined): string | undefined {
  if (history === undefined) return 'Reading history…';
  if (history.kind === 'listed') return undefined;
  switch (history.reason) {
    case 'not-git':
      return 'Not a git folder';
    case 'gone':
      return 'Folder gone';
    case 'unknown':
      return 'Not available for this session';
    case 'empty':
      return 'No commits yet';
  }
}

/** A commit's hover (P5): its whole message, author, date, short hash and refs. */
export function commitTitle(commit: Commit, now: number): string {
  const when = new Date(commit.time * 1000);
  const refs = commit.refs.map((r) => shortRef(r.name)).join(', ');
  return [
    commit.message,
    '',
    `${commit.author} · ${when.toLocaleString()} (${agoText(now - commit.time * 1000)})`,
    commit.hash.slice(0, 8) + (refs === '' ? '' : ` · ${refs}`),
  ].join('\n');
}

/** The marker rows' text, as VS Code's, with their counts. */
export function markerText(kind: 'incoming' | 'outgoing', status: PushStatus | undefined): string {
  const upstream = status?.kind === 'branch' ? status.upstream : undefined;
  const count =
    upstream?.kind === 'tracking'
      ? kind === 'incoming'
        ? ` ↓${upstream.behind.toLocaleString()}`
        : ` ↑${upstream.ahead.toLocaleString()}`
      : '';
  return `${kind === 'incoming' ? 'Incoming changes' : 'Outgoing changes'}${count}`;
}

/** The file whose diff the *Changes* tab shows: an uncommitted one, or one in a commit of the *Graph*. */
export type ChangesSelection =
  | { readonly kind: 'change'; readonly row: ChangedFile }
  | { readonly kind: 'commit'; readonly hash: string; readonly file: CommitFile };

/** What a session's *Changes* tab shows, kept per session across switches (P8). */
export interface ChangesViewState {
  readonly selection?: ChangesSelection;
  /** The open commits. */
  readonly expanded: readonly string[];
  /** Where the *Graph* was scrolled to. */
  readonly graphScroll: number;
  /** How many commits the *Graph* reads. */
  readonly limit: number;
}

export const NEW_CHANGES_VIEW: ChangesViewState = {
  expanded: [],
  graphScroll: 0,
  limit: HISTORY_PAGE,
};

/** Whether two selections are the same file. */
export function sameSelection(
  a: ChangesSelection | undefined,
  b: ChangesSelection | undefined,
): boolean {
  if (a === undefined || b === undefined) return false;
  if (a.kind === 'change' && b.kind === 'change') {
    return a.row.group === b.row.group && a.row.path === b.row.path;
  }
  if (a.kind === 'commit' && b.kind === 'commit') {
    return a.hash === b.hash && a.file.path === b.file.path;
  }
  return false;
}

/** What a commit's diff compares, above it: its first parent and itself, as short hashes. */
export function commitDiffHeading(
  hash: string,
  file: CommitFile,
  history: History | undefined,
): string {
  const short = hash.slice(0, 8);
  const commit =
    history?.kind === 'listed' ? history.commits.find((c) => c.hash === hash) : undefined;
  const parent = commit?.parents[0];
  const sides = parent === undefined ? `Added in ${short}` : `${parent.slice(0, 8)} ↔ ${short}`;
  const from = file.oldPath === undefined ? '' : ` · renamed from ${file.oldPath}`;
  return `${sides}${from}`;
}
