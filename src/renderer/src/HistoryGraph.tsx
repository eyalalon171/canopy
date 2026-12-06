/**
 * The *Graph* in the *Changes* tab (sprint 2.5, P5–P6): the session's history with its lanes, as VS Code's *Graph*
 * lays it out. A commit opens to list its changed files; clicking one shows its diff in the pane's right side.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { CommitFile, CommitFiles, History, PushStatus } from '../../shared/api';
import { letterTitle, rowText } from './changes-view';
import {
  DOT_RADIUS,
  DOT_Y,
  LANE_WIDTH,
  layoutGraph,
  ROW_HEIGHT,
  rowShapes,
  shortRef,
  type GraphRow,
  type Lane,
  type LaneColor,
} from './history-graph';
import { commitTitle, markerText } from './history-view';
import { agoText } from './model';

/** VS Code's dark-theme graph colours: the branch, its upstream, the base, then five for other lines. */
const COLORS: Record<LaneColor, string> = {
  ref: '#3794ff',
  remote: '#b180d7',
  base: '#ea5c00',
  c1: '#ffb000',
  c2: '#dc267f',
  c3: '#994f00',
  c4: '#40b0a6',
  c5: '#b66dff',
};

/** The side column's background, which rings the dots. */
const BACKGROUND = '#252526';

function Lanes({ row }: { row: GraphRow }) {
  const shapes = rowShapes(row);
  const { x, color, kind } = shapes.dot;
  const fill = COLORS[color];
  return (
    <svg className="graph-lanes" width={shapes.width} height={ROW_HEIGHT} aria-hidden="true">
      {shapes.paths.map((path, i) => (
        <path
          key={i}
          d={path.d}
          fill="none"
          stroke={COLORS[path.color]}
          strokeWidth={1}
          strokeLinecap="round"
        />
      ))}
      {kind === 'head' ? (
        <>
          <circle cx={x} cy={DOT_Y} r={DOT_RADIUS + 3} fill={fill} />
          <circle cx={x} cy={DOT_Y} r={DOT_RADIUS - 1} fill={BACKGROUND} />
        </>
      ) : kind === 'incoming' || kind === 'outgoing' ? (
        <>
          <circle cx={x} cy={DOT_Y} r={DOT_RADIUS + 3} fill={BACKGROUND} />
          <circle
            cx={x}
            cy={DOT_Y}
            r={DOT_RADIUS + 1}
            fill="none"
            stroke={fill}
            strokeWidth={1.5}
            strokeDasharray="4,2"
          />
        </>
      ) : kind === 'merge' ? (
        <>
          <circle
            cx={x}
            cy={DOT_Y}
            r={DOT_RADIUS + 2}
            fill={fill}
            stroke={BACKGROUND}
            strokeWidth={2}
          />
          <circle
            cx={x}
            cy={DOT_Y}
            r={DOT_RADIUS - 1}
            fill={fill}
            stroke={BACKGROUND}
            strokeWidth={2}
          />
        </>
      ) : (
        <circle
          cx={x}
          cy={DOT_Y}
          r={DOT_RADIUS + 1}
          fill={fill}
          stroke={BACKGROUND}
          strokeWidth={2}
        />
      )}
    </svg>
  );
}

/** The lanes carrying on beside an open commit's files, as VS Code draws them. */
function PassingLanes({ lanes }: { lanes: readonly Lane[] }) {
  const width = LANE_WIDTH * (lanes.length + 1);
  return (
    <svg className="graph-lanes" width={width} height={ROW_HEIGHT} aria-hidden="true">
      {lanes.map((lane, i) => (
        <path
          key={i}
          d={`M ${String(LANE_WIDTH * (i + 1))} 0 V ${String(ROW_HEIGHT)}`}
          stroke={COLORS[lane.color]}
          strokeWidth={1}
        />
      ))}
    </svg>
  );
}

export interface HistoryGraphProps {
  readonly sessionId: string;
  readonly history: Extract<History, { kind: 'listed' }>;
  readonly status: PushStatus | undefined;
  /** The open commits, newest opened last. */
  readonly expanded: readonly string[];
  readonly onToggle: (hash: string) => void;
  /** The commit file whose diff is shown. */
  readonly selected: { readonly hash: string; readonly path: string } | undefined;
  readonly onSelectFile: (hash: string, file: CommitFile) => void;
  readonly onLoadMore: () => void;
  /** Where the list was scrolled to, kept by App across switches (P8). */
  readonly scrollTop: number;
  readonly onScroll: (top: number) => void;
  readonly now: number;
}

export function HistoryGraph({
  sessionId,
  history,
  status,
  expanded,
  onToggle,
  selected,
  onSelectFile,
  onLoadMore,
  scrollTop,
  onScroll,
  now,
}: HistoryGraphProps) {
  // The React Compiler keeps these from being worked out again on every render.
  const rows = layoutGraph({
    commits: history.commits,
    head: history.head,
    ...(history.current === undefined ? {} : { current: history.current }),
    ...(history.upstream === undefined ? {} : { upstream: history.upstream }),
    ...(history.base === undefined ? {} : { base: history.base }),
    ...(history.mergeBase === undefined ? {} : { mergeBase: history.mergeBase }),
  });
  const colored = new Map<string, LaneColor>([
    ...(history.current === undefined ? [] : [[history.current, 'ref'] as const]),
    ...(history.upstream === undefined ? [] : [[history.upstream.ref, 'remote'] as const]),
    ...(history.base === undefined ? [] : [[history.base, 'base'] as const]),
  ]);

  // Each open commit's files, read when it's opened (a commit's files never change).
  const [files, setFiles] = useState<Readonly<Record<string, CommitFiles>>>({});
  const expandedKey = expanded.join(' ');
  useEffect(() => {
    let live = true;
    for (const hash of expandedKey === '' ? [] : expandedKey.split(' ')) {
      if (files[hash] !== undefined) continue;
      void window.canopy.commitFiles(sessionId, hash).then((result) => {
        if (live) setFiles((all) => ({ ...all, [hash]: result }));
      });
    }
    return () => {
      live = false;
    };
    // `files` is read, not watched: a result arriving mustn't ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, expandedKey]);

  // Back to where the list was, once its rows are there (P8).
  const list = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (restored.current || list.current === null || rows.length === 0) return;
    list.current.scrollTop = scrollTop;
    restored.current = true;
  }, [rows.length, scrollTop]);

  const asked = useRef(0);
  const nearEnd = (element: HTMLDivElement) =>
    element.scrollTop + element.clientHeight >= element.scrollHeight - ROW_HEIGHT * 2;

  return (
    <div
      className="graph-list"
      ref={list}
      aria-label="Graph"
      onScroll={(event) => {
        const element = event.currentTarget;
        onScroll(element.scrollTop);
        // More as the list reaches its end, once per page.
        if (history.more && nearEnd(element) && asked.current < history.commits.length) {
          asked.current = history.commits.length;
          onLoadMore();
        }
      }}
    >
      {rows.map((row) => {
        if (row.kind === 'incoming' || row.kind === 'outgoing') {
          return (
            <div key={row.id} className="graph-row graph-marker">
              <Lanes row={row} />
              <span className="graph-subject">{markerText(row.kind, status)}</span>
            </div>
          );
        }
        const commit = row.commit;
        if (commit === undefined) return null;
        const open = expanded.includes(commit.hash);
        const commitFiles = files[commit.hash];
        const labels = commit.refs.filter((ref) => colored.has(ref.name));
        return (
          <div key={row.id} className="graph-commit">
            <button
              type="button"
              className="graph-row"
              aria-expanded={open}
              title={commitTitle(commit, now)}
              onClick={() => {
                onToggle(commit.hash);
              }}
            >
              <Lanes row={row} />
              <span className="graph-subject">{commit.subject}</span>
              {labels.map((ref) => (
                <span
                  key={ref.name}
                  className="graph-label"
                  style={{ background: COLORS[colored.get(ref.name) ?? 'ref'] }}
                >
                  {shortRef(ref.name)}
                </span>
              ))}
              <span className="graph-author">{commit.author}</span>
              <span className="graph-date">{agoText(now - commit.time * 1000)}</span>
            </button>
            {open && (
              <ul className="graph-files" aria-label={`Files in ${commit.subject}`}>
                {commitFiles === undefined ? (
                  <li className="graph-file-note">
                    <PassingLanes lanes={row.output} />
                    Reading…
                  </li>
                ) : commitFiles.kind === 'none' ? (
                  <li className="graph-file-note">
                    <PassingLanes lanes={row.output} />
                    No longer in the history
                  </li>
                ) : (
                  <>
                    {commitFiles.files.length === 0 && (
                      <li className="graph-file-note">
                        <PassingLanes lanes={row.output} />
                        No changed files
                      </li>
                    )}
                    {commitFiles.files.map((file) => {
                      const text = rowText(file);
                      return (
                        <li key={file.path}>
                          <button
                            type="button"
                            className="change-row graph-file"
                            aria-current={
                              selected?.hash === commit.hash && selected.path === file.path
                            }
                            title={text.title}
                            onClick={() => {
                              onSelectFile(commit.hash, file);
                            }}
                          >
                            <PassingLanes lanes={row.output} />
                            <span className="change-name">{text.name}</span>
                            {text.folder !== '' && (
                              <span className="change-folder">{text.folder}</span>
                            )}
                            <span
                              className="change-letter"
                              data-letter={file.letter}
                              title={letterTitle(file)}
                            >
                              {file.letter}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {commitFiles.more > 0 && (
                      <li className="graph-file-note">
                        <PassingLanes lanes={row.output} />
                        {commitFiles.more.toLocaleString()} more not listed
                      </li>
                    )}
                  </>
                )}
              </ul>
            )}
          </div>
        );
      })}
      {history.more && (
        <button
          type="button"
          className="graph-more"
          onClick={() => {
            asked.current = history.commits.length;
            onLoadMore();
          }}
        >
          Load more
        </button>
      )}
    </div>
  );
}
