/**
 * Fly's HUD (sprint 7.8, the Fly focus brief, decisions 5 to 7): one session in the 3 × 3 centre of a 5 × 5 grid, the
 * others in the ring around it in the overview's order, the nearest 16 when there are more. T7-23 (spike 2's HUD D)
 * gives each ring tile the overview tile's edge and status line, and the centre's head one strip tinted in its light's
 * colour, with its status and time, name, place and marks. The centre is readable
 * and follows the session as it works: its head, its last three turns from *Activity*'s rows (the prompt, the tools
 * in a line, the reply as Markdown elements), the last reply whole, and a waiting dialog with 7.2's answers, whose
 * keys answer here (decision 8). On `t` the session's own terminal moves into the centre, fitted to it and typeable;
 * ⌘Esc gives it back to the readable centre, as plain Esc belongs to Claude. Nothing animates (decision 9).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { TurnRow } from '../../shared/activity';
import type { RepoBatch } from '../../shared/batch';
import type { FlyCard, FlyTurnStart } from '../../shared/fly';
import type { RepoPlan } from '../../shared/plan';
import { FlyAnswer } from './FlyAnswer';
import { cardOf, RING_CELLS, ringOf, toolsLine, withTurn } from './fly-focus';
import {
  ClaudeCardBody,
  litClass,
  Marks,
  PlanSteps,
  Progress,
  Reply,
  StatusLine,
  WaitsOn,
} from './FlyParts';
import { isLead, lastLine, placeText, sessionWhere } from './fly-view';
import { Light } from './Light';
import { lightOf, sessionLabel, type SessionEntry } from './model';
import { lendTerminal } from './terminal';

interface Repo {
  readonly path: string;
  readonly name: string;
}

/** How many turns the centre shows (P6). */
const TURNS = 3;
/** How many days back the centre looks for them. */
const DAYS_BACK = 7;

/**
 * A session's latest turns as *Activity* keeps them (P6), newest first, followed as rows come; the overview's pop-out
 * reads the newest (T7-23).
 */
export function useTurns(sessionId: string | undefined): readonly TurnRow[] {
  const [turns, setTurns] = useState<{
    readonly of: string | undefined;
    readonly rows: readonly TurnRow[];
  }>({
    of: undefined,
    rows: [],
  });
  useEffect(() => {
    if (sessionId === undefined) return;
    const run = { live: true };
    const off = window.canopy.onActivity((row) => {
      if (row.kind !== 'turn' || row.sessionId !== sessionId) return;
      setTurns((t) => ({
        of: sessionId,
        rows: withTurn(t.of === sessionId ? t.rows : [], row, TURNS),
      }));
    });
    void (async () => {
      const found: TurnRow[] = [];
      for (const day of (await window.canopy.activityDays()).slice(0, DAYS_BACK)) {
        for (const row of await window.canopy.activityRows(day)) {
          if (row.kind === 'turn' && row.sessionId === sessionId) found.push(row);
        }
        if (found.length >= TURNS) break;
      }
      if (!run.live) return;
      setTurns((t) => ({
        of: sessionId,
        rows: found.reduce<TurnRow[]>(
          (rows, row) => withTurn(rows, row, TURNS),
          t.of === sessionId ? [...t.rows] : [],
        ),
      }));
    })();
    return () => {
      run.live = false;
      off();
    };
  }, [sessionId]);
  return turns.of === sessionId ? turns.rows : [];
}

/** Who started a turn, in a word for its head. */
function startedBy(row: TurnRow): string {
  switch (row.from) {
    case 'message':
      return row.sender === undefined ? 'A message' : `From ${row.sender}`;
    case 'task':
      return 'A background task';
    case 'subagent':
      return 'A subagent';
    default:
      return 'You';
  }
}

interface Props {
  /** The running sessions in the overview's order. */
  readonly order: readonly SessionEntry[];
  readonly repos: readonly Repo[];
  /** The centred session's key. */
  readonly centre: string;
  /** Its own terminal shows in the centre (P8). */
  readonly live: boolean;
  readonly plans: readonly RepoPlan[];
  readonly replies: Readonly<Record<string, string>>;
  readonly cards: readonly FlyCard[];
  readonly starts: Readonly<Record<string, readonly FlyTurnStart[]>>;
  /** For the lead's 📣 (T7-23). */
  readonly batches: ReadonlyMap<string, RepoBatch>;
  /** The time each status counts from (T7-23). */
  readonly now: number;
  readonly onCentre: (key: string) => void;
  readonly onLive: (on: boolean) => void;
  /** The centred session was looked at (P7): its *turn ended* item, if any, is seen. */
  readonly onLooked: (sessionId: string) => void;
}

export function FlyHud({
  order,
  repos,
  centre,
  live,
  plans,
  replies,
  cards,
  starts,
  batches,
  now,
  onCentre,
  onLive,
  onLooked,
}: Props) {
  const session = order.find((s) => s.key === centre);
  const ring = ringOf(
    order.map((s) => s.key),
    centre,
  );
  const byKey = new Map(order.map((s) => [s.key, s]));
  const placeOf = (s: SessionEntry) =>
    placeText(repos.find((r) => r.path === s.repoPath)?.name, sessionWhere(s));
  const sessionId = session?.id;
  const card = sessionId === undefined ? undefined : cardOf(cards, sessionId);
  const turns = useTurns(sessionId);
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);

  // P7: the centre counts as looking, as *Open* does; a turn that ends while it's there is looked at too.
  const ended = card?.kind === 'turn-ended' ? card.id : undefined;
  useEffect(() => {
    if (sessionId !== undefined) onLooked(sessionId);
    // onLooked changes identity each render; the look is per session and per turn that ended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, ended]);

  // P8: the session's one terminal, lent to the centre and given back as the HUD or the live view goes (a layout
  // effect, so it is back in its pane before the workspace's terminals are released).
  const [noTerminal, setNoTerminal] = useState<string>();
  useLayoutEffect(() => {
    const into = host.current;
    if (!live || into === null) return;
    const lent = lendTerminal(centre, into);
    if (lent === undefined) {
      setNoTerminal(centre);
      onLive(false);
      return;
    }
    const resized = new ResizeObserver(() => {
      lent.fit();
    });
    resized.observe(into);
    return () => {
      resized.disconnect();
      lent.giveBack();
    };
    // onLive changes identity each render; the terminal moves per session and per switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, centre]);

  // ⌘Esc leaves the live terminal before xterm or Fly sees it; plain Esc reaches Claude.
  useEffect(() => {
    if (!live) {
      root.current?.focus({ preventScroll: true });
      return;
    }
    const listener = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      onLive(false);
    };
    document.addEventListener('keydown', listener, true);
    return () => {
      document.removeEventListener('keydown', listener, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const reply = sessionId === undefined ? undefined : replies[sessionId];
  const open = sessionId === undefined ? undefined : starts[sessionId]?.at(-1);
  const light = session === undefined ? undefined : lightOf(session);
  // The open turn's prompt, while it has no row of its own yet: it works, or waits on a dialog mid-turn.
  const opening =
    (light === 'working' || light === 'needs_you') &&
    open !== undefined &&
    !turns.some((t) => t.id === open.turnId)
      ? open
      : undefined;
  const shown = [...turns].reverse();
  return (
    <div className="fly-hud" role="group" aria-label="HUD" ref={root} tabIndex={-1}>
      {ring.map((key, n) => {
        const s = byKey.get(key);
        const cell = RING_CELLS[n];
        if (s === undefined || cell === undefined) return null;
        const line = lastLine(s.id === undefined ? undefined : replies[s.id]);
        return (
          <button
            key={key}
            type="button"
            className={`fly-hud-tile ${litClass(lightOf(s))}`}
            style={{ gridRow: cell[0], gridColumn: cell[1] }}
            data-session-key={key}
            aria-label={`${sessionLabel(s)}: put in the centre`}
            onClick={() => {
              onCentre(key);
            }}
          >
            <span className="fly-session-top">
              <Light light={lightOf(s)} />
              <b className="fly-hud-name">{sessionLabel(s)}</b>
            </span>
            <span className="fly-branch">{placeOf(s)}</span>
            {/* T7-23: as the overview's tile, its status and time under its name. */}
            <StatusLine session={s} now={now} />
            {line !== '' && <span className="fly-last-reply">{line}</span>}
          </button>
        );
      })}
      <section
        className={live ? 'fly-hud-centre live' : 'fly-hud-centre'}
        aria-label={session === undefined ? 'Centre' : `${sessionLabel(session)}, in the centre`}
        data-session-key={centre}
      >
        {live ? (
          <div className="fly-hud-live" ref={host} />
        ) : session === undefined ? (
          <p className="fly-note">This session isn’t running.</p>
        ) : (
          <>
            {/* T7-23 (spike 2's HUD D): the head one strip tinted in its light's colour. */}
            <header className={`fly-session-head fly-hud-strip ${litClass(lightOf(session))}`}>
              <div className="fly-hud-strip-line">
                <Light light={lightOf(session)} />
                <StatusLine session={session} now={now} />
                <b>{sessionLabel(session)}</b>
                <span className="fly-branch" title={placeOf(session)}>
                  {placeOf(session)}
                </span>
                <Marks session={session} lead={isLead(session, batches)} cost />
              </div>
            </header>
            <Progress session={session} plans={plans} />
            <WaitsOn card={card} />
            <div className="fly-hud-body">
              <div className="fly-hud-turns" aria-label="Last turns">
                {shown.length === 0 && opening === undefined && (
                  <p className="fly-note">No turn yet.</p>
                )}
                {shown.map((turn, n) => {
                  const last = n === shown.length - 1 && opening === undefined;
                  const tools = toolsLine(turn.tools, turn.calls);
                  return (
                    <article key={turn.id} className="fly-turn" data-turn={turn.id}>
                      <div className="fly-turn-prompt">
                        <span className="fly-started-label">{startedBy(turn)}</span> {turn.prompt}
                      </div>
                      {tools !== '' && <div className="fly-turn-tools">{tools}</div>}
                      {/* The newest turn's reply whole, as main holds it; older ones as *Activity* kept them. */}
                      <Reply
                        className="fly-reply"
                        text={last && reply !== undefined ? reply : turn.reply}
                      />
                    </article>
                  );
                })}
                {opening !== undefined && (
                  <article className="fly-turn fly-turn-open">
                    <div className="fly-turn-prompt">
                      <span className="fly-started-label">
                        {opening.sender === undefined ? 'You' : `From ${opening.sender}`}
                      </span>{' '}
                      {opening.prompt ?? ''}
                    </div>
                    <p className="fly-note">{light === 'working' ? 'Working…' : 'Waits on you.'}</p>
                  </article>
                )}
              </div>
              <PlanSteps session={session} plans={plans} />
              {card !== undefined && (
                <div className="fly-hud-card">
                  {card.kind !== 'turn-ended' && <ClaudeCardBody card={card} />}
                  {/* Decision 8: the dialog shows whole here, and its keys answer. */}
                  <FlyAnswer card={card} active={!live} />
                </div>
              )}
              {noTerminal === centre && (
                <p className="fly-note">
                  Its terminal isn’t open in this window: Open shows the session.
                </p>
              )}
            </div>
          </>
        )}
      </section>
      <footer className="fly-hud-keys" aria-label="Keys">
        {live ? (
          <span>
            <kbd className="fly-key">⌘Esc</kbd> back to the readable view · keys go to the session
          </span>
        ) : (
          <span>
            <kbd className="fly-key">←</kbd>
            <kbd className="fly-key">→</kbd> session · <kbd className="fly-key">↑</kbd>
            <kbd className="fly-key">↓</kbd> repo · <kbd className="fly-key">t</kbd> its terminal ·{' '}
            <kbd className="fly-key">o</kbd> open · <kbd className="fly-key">Esc</kbd> back
          </span>
        )}
      </footer>
    </div>
  );
}
