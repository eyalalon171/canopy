/**
 * The *Changes* tab (sprints 2.2 and 2.5): the branch's push status, the session's uncommitted changes grouped as
 * VS Code's Source Control shows them, the *Graph* of its history under them, and the diff of the file clicked in
 * either. The window reads the list and the history (App); this pane asks for the clicked file's sides.
 */
import { useEffect, useState } from 'react';

import {
  HISTORY_PAGE,
  type ChangedFile,
  type ChangeList,
  type FileDiff,
  type History,
  type PushStatus,
} from '../../shared/api';
import {
  diffHeading,
  diffMessage,
  groupsOf,
  letterTitle,
  listMessage,
  rowText,
  sameRow,
} from './changes-view';
import { DiffView } from './DiffView';
import { HistoryGraph } from './HistoryGraph';
import {
  branchLine,
  commitDiffHeading,
  historyMessage,
  pushTitle,
  sameSelection,
  type ChangesSelection,
  type ChangesViewState,
} from './history-view';

function ChangeRow({
  file,
  selected,
  onSelect,
}: {
  file: ChangedFile;
  selected: boolean;
  onSelect: () => void;
}) {
  const text = rowText(file);
  return (
    <li>
      <button
        type="button"
        className="change-row"
        aria-current={selected}
        title={text.title}
        onClick={onSelect}
      >
        <span className="change-name">{text.name}</span>
        {text.folder !== '' && <span className="change-folder">{text.folder}</span>}
        <span className="change-letter" data-letter={file.letter} title={letterTitle(file)}>
          {file.letter}
        </span>
      </button>
    </li>
  );
}

/** A section of the side column with a header that folds it, as VS Code's views do. */
function Section({
  title,
  count,
  open,
  onOpen,
  className,
  children,
}: {
  title: string;
  count?: string | undefined;
  open: boolean;
  onOpen: (open: boolean) => void;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`changes-section ${className}`} data-open={open} aria-label={title}>
      <button
        type="button"
        className="section-header"
        aria-expanded={open}
        onClick={() => {
          onOpen(!open);
        }}
      >
        <span className="section-arrow">{open ? '▾' : '▸'}</span>
        {title}
        {count !== undefined && <span className="change-count">{count}</span>}
      </button>
      {open && children}
    </section>
  );
}

export interface ChangesPaneProps {
  readonly sessionId: string;
  readonly list: ChangeList | undefined;
  readonly history: History | undefined;
  readonly status: PushStatus | undefined;
  /** What the pane shows, kept per session by App so it stays across switches (P8). */
  readonly view: ChangesViewState;
  readonly onView: (update: (view: ChangesViewState) => ChangesViewState) => void;
  /** Which sections are open: the same for every session. */
  readonly sections: { readonly changes: boolean; readonly graph: boolean };
  readonly onSections: (sections: { readonly changes: boolean; readonly graph: boolean }) => void;
  readonly ignoreWhitespace: boolean;
  readonly onIgnoreWhitespace: (ignore: boolean) => void;
  readonly onRefresh: () => void;
  readonly now: number;
}

export function ChangesPane({
  sessionId,
  list,
  history,
  status,
  view,
  onView,
  sections,
  onSections,
  ignoreWhitespace,
  onIgnoreWhitespace,
  onRefresh,
  now,
}: ChangesPaneProps) {
  const selection = view.selection;
  const [diff, setDiff] = useState<{ selection: ChangesSelection; diff: FileDiff }>();

  // An uncommitted file's sides are read again with each list (ADR 0013: only a row of the last list). A commit's
  // file never changes, so it's read once the history has been read.
  const historyRead = history !== undefined;
  const trigger = selection?.kind === 'change' ? list : historyRead;
  useEffect(() => {
    if (selection === undefined || trigger === undefined || trigger === false) return;
    let live = true;
    const read =
      selection.kind === 'change'
        ? window.canopy.fileDiff({
            sessionId,
            group: selection.row.group,
            path: selection.row.path,
          })
        : window.canopy.commitDiff({ sessionId, hash: selection.hash, path: selection.file.path });
    void read.then((result) => {
      if (live) setDiff({ selection, diff: result });
    });
    return () => {
      live = false;
    };
  }, [sessionId, selection, trigger]);

  const select = (next: ChangesSelection) => {
    onView((v) => ({ ...v, selection: next }));
  };
  const message = listMessage(list);
  const shown =
    diff !== undefined && sameSelection(diff.selection, selection) ? diff.diff : undefined;
  const line = branchLine(status, now);
  const changeCount = list?.kind === 'listed' ? list.files.length + list.more : undefined;
  const changeRow = selection?.kind === 'change' ? selection.row : undefined;

  return (
    <div className="changes-pane">
      <div className="changes-side">
        <div className="changes-toolbar">
          <label title="Show changes that are only in leading or trailing whitespace">
            <input
              type="checkbox"
              checked={!ignoreWhitespace}
              onChange={(event) => {
                onIgnoreWhitespace(!event.target.checked);
              }}
            />
            Show whitespace
          </label>
          <span className="spacer" />
          <button type="button" onClick={onRefresh}>
            Refresh
          </button>
        </div>
        {line !== undefined && (
          <div
            className="branch-line"
            title={[
              pushTitle(status),
              'Counted against the last fetch. Canopy never fetches: fetch in a shell or ask Claude to.',
            ]
              .filter((part) => part !== undefined)
              .join('\n')}
          >
            <span className="branch-name">{line.branch}</span>
            {line.upstream !== undefined && (
              <span className="branch-upstream">→ {line.upstream}</span>
            )}
            {line.state !== '' && (
              <span className="branch-state" data-state={line.stateKind}>
                {line.state}
              </span>
            )}
            <span className="branch-fetched">{line.fetched}</span>
          </div>
        )}
        <Section
          title="Uncommitted"
          count={changeCount === undefined ? undefined : changeCount.toLocaleString()}
          open={sections.changes}
          onOpen={(open) => {
            onSections({ ...sections, changes: open });
          }}
          className="uncommitted-section"
        >
          {message !== undefined ? (
            <p className="changes-message">{message}</p>
          ) : (
            list?.kind === 'listed' && (
              <div className="changes-list" aria-label="Changed files">
                {groupsOf(list.files).map((group) => (
                  <section key={group.group} aria-label={group.title}>
                    <h3>
                      {group.title} <span className="change-count">{group.files.length}</span>
                    </h3>
                    <ul>
                      {group.files.map((file) => (
                        <ChangeRow
                          key={file.path}
                          file={file}
                          selected={sameRow(changeRow, file)}
                          onSelect={() => {
                            select({ kind: 'change', row: file });
                          }}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
                {list.more > 0 && (
                  <p className="changes-more">{list.more.toLocaleString()} more not listed</p>
                )}
              </div>
            )
          )}
        </Section>
        <Section
          title="Graph"
          open={sections.graph}
          onOpen={(open) => {
            onSections({ ...sections, graph: open });
          }}
          className="graph-section"
        >
          {history?.kind === 'listed' ? (
            <HistoryGraph
              sessionId={sessionId}
              history={history}
              status={status}
              expanded={view.expanded}
              onToggle={(hash) => {
                onView((v) => ({
                  ...v,
                  expanded: v.expanded.includes(hash)
                    ? v.expanded.filter((h) => h !== hash)
                    : [...v.expanded, hash],
                }));
              }}
              selected={
                selection?.kind === 'commit'
                  ? { hash: selection.hash, path: selection.file.path }
                  : undefined
              }
              onSelectFile={(hash, file) => {
                select({ kind: 'commit', hash, file });
              }}
              onLoadMore={() => {
                onView((v) => ({ ...v, limit: v.limit + HISTORY_PAGE }));
              }}
              scrollTop={view.graphScroll}
              onScroll={(top) => {
                onView((v) => (v.graphScroll === top ? v : { ...v, graphScroll: top }));
              }}
              now={now}
            />
          ) : (
            <p className="changes-message">{historyMessage(history)}</p>
          )}
        </Section>
      </div>
      <div className="changes-diff">
        {selection !== undefined && (
          <div className="diff-header">
            <span className="diff-path">
              {selection.kind === 'change' ? selection.row.path : selection.file.path}
            </span>
            <span className="diff-sides">
              {selection.kind === 'change'
                ? diffHeading(selection.row)
                : commitDiffHeading(selection.hash, selection.file, history)}
            </span>
          </div>
        )}
        {selection === undefined ? (
          <p className="changes-message">Select a file to see its diff</p>
        ) : shown === undefined ? null : shown.kind === 'text' ? (
          <DiffView
            group={selection.kind === 'change' ? selection.row.group : `commit-${selection.hash}`}
            path={selection.kind === 'change' ? selection.row.path : selection.file.path}
            original={shown.original}
            modified={shown.modified}
            ignoreWhitespace={ignoreWhitespace}
          />
        ) : (
          <p className="changes-message">
            {selection.kind === 'commit' && shown.reason === 'stale'
              ? 'No longer in the history'
              : diffMessage(shown)}
          </p>
        )}
      </div>
    </div>
  );
}
