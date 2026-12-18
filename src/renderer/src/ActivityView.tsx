/**
 * The *Activity* view (sprint 5.19, P6; ADR 0025): every turn of every session, each with the session-API calls it
 * made under it, and the window's own actions between them, newest first, laid out as P1's pick (look B). Kept 30 days
 * in main, read a day at a time; new rows arrive as main makes them. Opened from the sidebar beside *Usage* and *Plans*,
 * or filtered to one session from its card's menu, and kept mounted once opened, so it keeps its filters and scroll.
 * Every text is shown as text.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import type { ActivityRow, CallRow, TurnRow, WindowRow } from '../../shared/activity';
import type { Repo } from '../../shared/api';
import { knownSenders } from '../../shared/message-sender';
import {
  activityItems,
  activitySessions,
  CANOPY_REPO,
  clockTime,
  ENDING_TEXT,
  firstSentence,
  inline,
  pretty,
  spendText,
  tookText,
  turnStarter,
  type TurnStarter,
  type ActivityKind,
} from './activity-view';
import type { MessageMap } from './messages-view';
import { folderName } from './model';

/** Opening the view filtered to one session (P6), from its card's menu; `at` makes each opening count. */
export interface ActivityFocus {
  readonly sessionId: string;
  readonly at: number;
}

const KINDS: readonly { kind: ActivityKind; label: string }[] = [
  { kind: 'turn', label: 'Turns' },
  { kind: 'call', label: 'Calls' },
  { kind: 'window', label: 'Window' },
];

/** Rows kept by id: a turn reported again replaces its row. */
function merged(rows: ReadonlyMap<string, ActivityRow>, more: readonly ActivityRow[]) {
  const next = new Map(rows);
  for (const row of more) next.set(row.id, row);
  return next;
}

export function ActivityView({
  repos,
  hidden,
  focus,
  messages,
  onClose,
}: {
  repos: readonly Repo[];
  hidden: boolean;
  focus: ActivityFocus | undefined;
  /** T5-130: the window's copy of the message log, which names a message's sender as Canopy does. */
  messages: MessageMap;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<ReadonlyMap<string, ActivityRow>>(new Map());
  const [days, setDays] = useState<readonly string[]>();
  /** How many of `days` are read, newest first. */
  const [read, setRead] = useState(0);
  const [repo, setRepo] = useState<string>();
  const [sessionId, setSessionId] = useState<string | undefined>(focus?.sessionId);
  const [kinds, setKinds] = useState<ReadonlySet<ActivityKind>>(
    new Set(['turn', 'call', 'window']),
  );
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mounted = { live: true };
    const gone = () => !mounted.live;
    const off = window.canopy.onActivity((row) => {
      setRows((current) => merged(current, [row]));
    });
    void window.canopy.activityDays().then(async (list) => {
      if (gone()) return;
      setDays(list);
      const first = list[0];
      if (first === undefined) return;
      const dayRows = await window.canopy.activityRows(first);
      if (gone()) return;
      setRows((current) => merged(new Map(dayRows.map((r) => [r.id, r])), [...current.values()]));
      setRead(1);
    });
    return () => {
      mounted.live = false;
      off();
    };
  }, []);

  // P6: opened from a session's menu, filtered to it, every repo: set as the new focus renders, not in an effect.
  const [seenFocus, setSeenFocus] = useState(focus);
  if (focus !== seenFocus) {
    setSeenFocus(focus);
    if (focus !== undefined) {
      setRepo(undefined);
      setSessionId(focus.sessionId);
    }
  }

  useEffect(() => {
    if (!hidden) root.current?.focus();
  }, [hidden]);

  const readEarlier = async () => {
    const day = days?.[read];
    if (day === undefined) return;
    const dayRows = await window.canopy.activityRows(day);
    setRows((current) => merged(current, dayRows));
    setRead(read + 1);
  };

  const all = [...rows.values()];
  const items = useMemo(
    () =>
      activityItems(rows.values(), {
        ...(repo === undefined ? {} : { repo }),
        ...(sessionId === undefined ? {} : { sessionId }),
        kinds,
      }),
    [rows, repo, sessionId, kinds],
  );
  const sessions = useMemo(() => activitySessions(rows.values()), [rows]);
  const senders = useMemo(() => knownSenders(rows.values()), [rows]);
  const repoName = (path: string | undefined) =>
    path === undefined ? 'Canopy' : (repos.find((r) => r.path === path)?.name ?? folderName(path));
  const toggle = (id: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) onClose();
  };

  return (
    <div
      className="settings-overlay activity-overlay"
      role="region"
      aria-label="Activity"
      tabIndex={-1}
      ref={root}
      hidden={hidden}
      onKeyDown={onKeyDown}
    >
      <div className="settings-body activity-body">
        <button
          type="button"
          className="settings-close"
          aria-label="Close activity"
          onClick={onClose}
        >
          ×
        </button>
        <h2>Activity</h2>
        <p className="settings-sub activity-sub">
          Every turn, every call a session made to Canopy, and what the window did, kept 30 days on
          this machine. Prompts and replies are kept to 200 characters; a session&apos;s last reply
          is whole until Canopy quits.
        </p>
        <div className="activity-filters">
          <select
            aria-label="Repo"
            value={repo ?? ''}
            onChange={(e) => {
              setRepo(e.target.value === '' ? undefined : e.target.value);
            }}
          >
            <option value="">All repos</option>
            {repos.map((r) => (
              <option key={r.path} value={r.path}>
                {r.name}
              </option>
            ))}
            <option value={CANOPY_REPO}>Canopy</option>
          </select>
          <select
            aria-label="Session"
            value={sessionId ?? ''}
            onChange={(e) => {
              setSessionId(e.target.value === '' ? undefined : e.target.value);
            }}
          >
            <option value="">All sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            {sessionId !== undefined && !sessions.some((s) => s.id === sessionId) && (
              <option value={sessionId}>This session</option>
            )}
          </select>
          <span className="activity-kinds" role="group" aria-label="Kinds">
            {KINDS.map(({ kind, label }) => (
              <button
                key={kind}
                type="button"
                className={kinds.has(kind) ? 'activity-kind on' : 'activity-kind'}
                aria-pressed={kinds.has(kind)}
                onClick={() => {
                  const next = new Set(kinds);
                  if (next.has(kind)) next.delete(kind);
                  else next.add(kind);
                  setKinds(next);
                }}
              >
                {label}
              </button>
            ))}
          </span>
          <span className="activity-count">
            {String(items.length)} of {String(all.length)}
          </span>
        </div>
        {days !== undefined && all.length === 0 && (
          <p className="activity-empty">No activity yet.</p>
        )}
        <ol className="activity-list" aria-label="Activity rows">
          {items.map((item) =>
            item.kind === 'turn' ? (
              <TurnBlock
                key={item.row.id}
                row={item.row}
                calls={item.calls}
                starter={turnStarter(item.row, senders, messages.values())}
                repo={repoName(item.row.repoPath)}
                open={open}
                onToggle={toggle}
              />
            ) : item.kind === 'call' ? (
              <li key={item.row.id} className="activity-call-line">
                <CallLine
                  row={item.row}
                  open={open.has(item.row.id)}
                  onToggle={toggle}
                  standalone
                />
              </li>
            ) : (
              <WindowLine key={item.row.id} row={item.row} />
            ),
          )}
        </ol>
        {days !== undefined && read < days.length && (
          <button type="button" className="activity-earlier" onClick={() => void readEarlier()}>
            Earlier: {days[read]}
          </button>
        )}
      </div>
    </div>
  );
}

function TurnBlock({
  row,
  calls,
  starter,
  repo,
  open,
  onToggle,
}: {
  row: TurnRow;
  calls: readonly CallRow[];
  /** Who started it, when the user didn't (T5-111). */
  starter: TurnStarter | undefined;
  repo: string;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  const prompt = starter?.prompt ?? row.prompt;
  const opened = open.has(row.id);
  const [whole, setWhole] = useState<string>();
  useEffect(() => {
    if (!opened || row.replyClipped !== true || row.sessionId === undefined) return;
    let live = true;
    void window.canopy.turnReply(row.sessionId, row.id).then((reply) => {
      if (live) setWhole(reply);
    });
    return () => {
      live = false;
    };
  }, [opened, row.id, row.sessionId, row.replyClipped]);

  const files =
    row.files.length === 0
      ? ''
      : row.files.length <= 2
        ? row.files.map((f) => f.split('/').pop()).join(', ')
        : `${row.files
            .slice(0, 2)
            .map((f) => f.split('/').pop())
            .join(', ')} +${String(row.files.length - 2)}`;
  return (
    <li className="activity-turn" data-turn={row.id} data-ending={row.ending}>
      <button
        type="button"
        className="activity-turn-head"
        aria-expanded={opened}
        onClick={() => {
          onToggle(row.id);
        }}
      >
        <span className="activity-time">{clockTime(row.at)}</span>
        <span className="activity-session" title={repo}>
          {row.sessionName ?? 'Session'}
        </span>
        {starter !== undefined && (
          <span className="activity-tag activity-by" data-from={row.from} title={starter.title}>
            {starter.label}
          </span>
        )}
        <span className="activity-prompt">{prompt === '' ? '—' : prompt}</span>
        <span className="activity-meta">
          {tookText(row.endedAt - row.startedAt)}
          {row.spendUsd === undefined ? '' : ` · ${spendText(row.spendUsd)}`} ·{' '}
          <span className={`activity-ending ${row.ending}`}>{ENDING_TEXT[row.ending]}</span>
        </span>
      </button>
      {row.reply !== undefined && !opened && (
        <div className="activity-reply">{firstSentence(row.reply)}</div>
      )}
      {(row.tools.length > 0 || files !== '' || row.filesOutside !== undefined) && (
        <div className="activity-tools">
          {row.tools.map((t) => (
            <span
              key={t.name}
              className="activity-tag"
              title={[
                t.failed === undefined ? '' : `${String(t.failed)} failed`,
                t.inAgents === undefined ? '' : `${String(t.inAgents)} in subagents`,
              ]
                .filter((x) => x !== '')
                .join(', ')}
            >
              {t.name} ×{String(t.count)}
            </span>
          ))}
          {files !== '' && <span className="activity-files">{files}</span>}
          {row.filesOutside !== undefined && (
            <span className="activity-files">+{String(row.filesOutside)} outside its folder</span>
          )}
        </div>
      )}
      {opened && (
        <div className="activity-detail">
          {row.reply !== undefined && (
            <>
              <h4>
                {whole === undefined && row.replyClipped === true
                  ? 'Reply (kept to 200 characters)'
                  : 'Reply'}
              </h4>
              <pre>{whole ?? row.reply}</pre>
            </>
          )}
          {row.files.length > 0 && (
            <>
              <h4>Files</h4>
              <pre>{row.files.join('\n')}</pre>
            </>
          )}
        </div>
      )}
      {calls.length > 0 && (
        <ul className="activity-calls" aria-label="Calls in this turn">
          {calls.map((c) => (
            <li key={c.id}>
              <CallLine row={c} open={open.has(c.id)} onToggle={onToggle} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function CallLine({
  row,
  open,
  onToggle,
  standalone = false,
}: {
  row: CallRow;
  open: boolean;
  onToggle: (id: string) => void;
  standalone?: boolean;
}) {
  return (
    <>
      <button
        type="button"
        className="activity-call"
        data-call={row.tool}
        aria-expanded={open}
        onClick={() => {
          onToggle(row.id);
        }}
      >
        {standalone && <span className="activity-time">{clockTime(row.at)}</span>}
        {standalone && <span className="activity-session">{row.sessionName ?? 'Refused'}</span>}
        <span className="activity-tool">{row.tool}</span>
        <span className="activity-args">{inline(row.args)}</span>
        <span className={`activity-outcome ${row.outcome}`}>→ {row.outcome}</span>
        <span className="activity-took">{tookText(row.ms)}</span>
      </button>
      {open && (
        <div className="activity-detail">
          <h4>Arguments</h4>
          <pre>{pretty(row.args)}</pre>
          {row.error !== undefined && (
            <>
              <h4>Error</h4>
              <pre>{row.error}</pre>
            </>
          )}
          {row.result !== undefined && (
            <>
              <h4>Result</h4>
              <pre>{pretty(row.result)}</pre>
            </>
          )}
        </div>
      )}
    </>
  );
}

function WindowLine({ row }: { row: WindowRow }) {
  return (
    <li className="activity-window" data-action={row.action}>
      <span className="activity-time">{clockTime(row.at)}</span>
      <span>
        {/* Sprint 7.5 (P6): a spend figure passed is Canopy's own line, not the window's; T7-20: a Fly card's action. */}
        {row.action === 'spend' ? 'Spend' : row.action === 'fly' ? 'Fly' : 'Window'} · {row.text}
        {row.sessionName === undefined || row.text.includes(row.sessionName)
          ? ''
          : ` (${row.sessionName})`}
      </span>
    </li>
  );
}
