/**
 * The *Changes* tab (sprint 2.2): the session's uncommitted changes, grouped as VS Code's Source Control shows them,
 * and the diff of the row clicked. The window reads the list (App); this pane asks for the clicked row's sides each
 * time the list is read again, so an open diff follows the file (P5).
 */
import { useEffect, useState } from 'react';

import type { ChangedFile, ChangeList, FileDiff } from '../../shared/api';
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

/** The clicked row, as the list showed it. */
type Row = ChangedFile;

export interface ChangesPaneProps {
  readonly sessionId: string;
  readonly list: ChangeList | undefined;
  /** The row whose diff is shown: kept per session by App, so it stays across switches. */
  readonly row: Row | undefined;
  readonly onRow: (row: Row) => void;
  readonly ignoreWhitespace: boolean;
  readonly onIgnoreWhitespace: (ignore: boolean) => void;
  readonly onRefresh: () => void;
}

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

export function ChangesPane({
  sessionId,
  list,
  row,
  onRow,
  ignoreWhitespace,
  onIgnoreWhitespace,
  onRefresh,
}: ChangesPaneProps) {
  const [diff, setDiff] = useState<{ row: Row; diff: FileDiff }>();

  // The clicked row's sides, read again with each list (ADR 0013: only a row of the last list).
  useEffect(() => {
    if (row === undefined || list === undefined) return;
    let live = true;
    void window.canopy.fileDiff({ sessionId, group: row.group, path: row.path }).then((result) => {
      if (live) setDiff({ row, diff: result });
    });
    return () => {
      live = false;
    };
  }, [sessionId, row, list]);

  const message = listMessage(list);
  const shown = diff !== undefined && sameRow(diff.row, row) ? diff.diff : undefined;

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
                        selected={sameRow(row, file)}
                        onSelect={() => {
                          onRow(file);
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
      </div>
      <div className="changes-diff">
        {row !== undefined && (
          <div className="diff-header">
            <span className="diff-path">{row.path}</span>
            <span className="diff-sides">{diffHeading(row)}</span>
          </div>
        )}
        {row === undefined ? (
          <p className="changes-message">Select a file to see its diff</p>
        ) : shown === undefined ? null : shown.kind === 'text' ? (
          <DiffView
            group={row.group}
            path={row.path}
            original={shown.original}
            modified={shown.modified}
            ignoreWhitespace={ignoreWhitespace}
          />
        ) : (
          <p className="changes-message">{diffMessage(shown)}</p>
        )}
      </div>
    </div>
  );
}
