/**
 * Fly's overview (sprint 7.7, P5; moved from `FlyView.tsx` by sprint 7.8): every running session as a tile under its
 * repo, whose heading carries its batch's branches as small bars and the train's state. Sprint 7.8 (the Fly focus
 * brief, decisions 2, 3 and 9) gives it a focus: one tile has a ring and the real focus (a roving `tabindex`), moved by
 * arrows by position (`fly-focus.ts`) or a click; a double click, or the tile's name, opens its session. T7-23 gives
 * each tile its status and time under its name, its left edge in its light's colour and its marks, the lead's among
 * them, at its foot (spike 2's tile D). T7-25 (spike B) grows the focused tile in place over two columns and two rows,
 * and the grid makes room, so no tile is covered; it shows the pop-out (spike 2's D with C's band): a band in the
 * sidebar's pill colour with the status and time, what was asked, the turn's tools, the reply, the plan steps and any
 * dialog's buttons, which a click answers and its keys don't (decision 8), and the marks with spend and the lead at its
 * foot. Nothing animates. T7-36: under its band the pop-out scrolls by Shift+↑ and Shift+↓, says when text runs past
 * its top or bottom edge as the HUD's centre does, and scrolls a dialog that opens below its fold into view. T7-41 (#240,
 * the spike's B): a tile's foot, and the pop-out's, put every other mark of its sidebar card before its marks, as
 * outlined pills (`sessionMarks`).
 */
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { RepoBatch } from '../../shared/batch';
import type { FlyCard, FlyTurnStart } from '../../shared/fly';
import type { RepoPlan } from '../../shared/plan';
import { senderName } from '../../shared/message-sender';
import type { SpendMark as Spend } from '../../shared/project-settings';
import { turnStarter } from './activity-view';
import { FlyAnswer } from './FlyAnswer';
import { ScrollKey, useRevealDialog, useScrollCue, useTurns, WHOLE_DIALOG } from './FlyHud';
import { askedLabel, askedOf, cardOf, grownCell } from './fly-focus';
import {
  ClaudeCardBody,
  litClass,
  Marks,
  PlanSteps,
  Progress,
  RepoLine, // T7-41
  Reply,
  SessionTitle,
  StatusBand,
  StatusLine,
  WaitsOn,
  useRunning, // T7-21
} from './FlyParts';
import {
  isLead,
  lastLine,
  overviewRepos,
  placeText,
  sessionWhere,
  type SessionMark, // T7-41
} from './fly-view';
import { Light } from './Light';
import type { MessageMap } from './messages-view';
import { lightOf, sessionLabel, type SessionEntry } from './model';

interface Repo {
  readonly path: string;
  readonly name: string;
}

/** The overview's columns, as its grids lay them out at the window's width (every repo's grid has the same). */
export function overviewColumns(root: ParentNode): number {
  const grid = root.querySelector<HTMLElement>('.fly-overview .fly-tiles');
  if (grid === null) return 1;
  const tracks = getComputedStyle(grid)
    .gridTemplateColumns.split(' ')
    .filter((t) => t !== '');
  return Math.max(1, tracks.length);
}

interface Props {
  readonly repos: readonly Repo[];
  readonly running: readonly SessionEntry[];
  readonly plans: readonly RepoPlan[];
  readonly batches: ReadonlyMap<string, RepoBatch>;
  readonly spendMarks: ReadonlyMap<string, Spend>;
  readonly replies: Readonly<Record<string, string>>;
  /** Main's cards, for the focused session's dialog. */
  readonly cards: readonly FlyCard[];
  /** The turns as they opened, for what the focused session was asked (T7-23). */
  readonly starts: Readonly<Record<string, readonly FlyTurnStart[]>>;
  /** The time each status line counts from (T7-23). */
  readonly now: number;
  /** The window's copy of the message log: a turn's sender is named as the sidebar names it (T7-27). */
  readonly messages: MessageMap;
  /** The focused session's key. */
  readonly focus: string | undefined;
  /** Fly shows the overview: the focused tile takes the real focus and grows. */
  readonly active: boolean;
  readonly onFocus: (key: string) => void;
  readonly onOpen: (sessionId: string) => void;
  /** T7-36: the grown tile's scrolling body, which Fly's Shift+↑ and Shift+↓ scroll. */
  readonly bodyRef: RefObject<HTMLDivElement | null>;
  /** T7-41: a session's marks as its sidebar card shows them (`sessionMarks`). */
  readonly marksOf: (session: SessionEntry) => readonly SessionMark[];
  /** T7-41: the setup pill's click, to the session's *Setup* tab. */
  readonly onOpenSetup: (sessionId: string) => void;
}

export function Overview({
  repos,
  running,
  plans,
  batches,
  spendMarks,
  replies,
  cards,
  starts,
  now,
  messages,
  focus,
  active,
  onFocus,
  onOpen,
  bodyRef,
  marksOf,
  onOpenSetup,
}: Props) {
  const view = overviewRepos(repos, running, batches);
  const section = useRef<HTMLElement>(null);
  const focused = running.find((s) => s.key === focus);

  // T7-25: the grids' columns, for the cell the focused tile grows over; measured before the first paint and on a
  // resize, as `repeat(auto-fill, …)` sets them by the width.
  const [columns, setColumns] = useState(0);
  useLayoutEffect(() => {
    const area = section.current;
    if (area === null) return;
    const measure = () => {
      setColumns(overviewColumns(area));
      // T7-65: the grown tile's cap is the room the overview shows, under Fly's head and above its keys and ticker,
      // which 70% of the window's height overran at 450 px; and a resize keeps the grown tile in view.
      const pad = getComputedStyle(area);
      const room = area.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
      area.style.setProperty('--fly-room', `${String(Math.max(0, room))}px`);
      area.querySelector('.fly-tile.grown')?.scrollIntoView({ block: 'nearest' });
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(area);
    return () => {
      resized.disconnect();
    };
  }, [view.length]);

  // The real focus follows the ring, so a screen reader names the session (the accepted default).
  useEffect(() => {
    if (!active || focus === undefined) return;
    const tile = section.current?.querySelector<HTMLElement>(
      `.fly-tile[data-session-key="${CSS.escape(focus)}"]`,
    );
    if (tile === null || tile === undefined) return;
    if (document.activeElement !== tile) tile.focus({ preventScroll: true });
    tile.scrollIntoView({ block: 'nearest' });
  }, [active, focus, columns]);

  return (
    <section className="fly-overview" aria-label="Overview" ref={section}>
      {view.length === 0 && <p className="fly-empty">No session runs.</p>}
      {view.map(({ repo, sessions, ...line }) => (
        <div key={repo.path} className="fly-repo">
          <RepoLine
            view={{ repo, ...line }}
            batch={batches.get(repo.path)}
            spend={spendMarks.get(repo.path)}
          />
          <div className="fly-tiles">
            {sessions.map((s, n) => {
              const isFocused = s.key === focused?.key;
              const reply = s.id === undefined ? undefined : replies[s.id];
              const pills = marksOf(s); // T7-41
              const openSetup =
                s.id === undefined
                  ? undefined
                  : () => {
                      if (s.id !== undefined) onOpenSetup(s.id);
                    };
              return (
                <Tile
                  key={s.key}
                  session={s}
                  plans={plans}
                  reply={reply}
                  lead={isLead(s, batches)}
                  pills={pills}
                  onOpenSetup={openSetup}
                  now={now}
                  focused={isFocused}
                  grown={isFocused && active && columns > 0 ? grownCell(n, columns) : undefined}
                  onFocus={() => {
                    onFocus(s.key);
                  }}
                  onOpen={() => {
                    if (s.id !== undefined) onOpen(s.id);
                  }}
                >
                  {isFocused && active && columns > 0 && (
                    <PopoutBody
                      session={s}
                      place={placeText(repo.name, sessionWhere(s))}
                      plans={plans}
                      reply={reply}
                      card={s.id === undefined ? undefined : cardOf(cards, s.id)}
                      starts={s.id === undefined ? undefined : starts[s.id]}
                      lead={isLead(s, batches)}
                      pills={pills}
                      onOpenSetup={openSetup}
                      now={now}
                      messages={messages}
                      bodyRef={bodyRef}
                    />
                  )}
                </Tile>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

interface TileProps {
  readonly session: SessionEntry;
  readonly plans: readonly RepoPlan[];
  readonly reply: string | undefined;
  readonly lead: boolean;
  /** T7-41: its sidebar card's other marks, as pills at its foot. */
  readonly pills: readonly SessionMark[];
  readonly onOpenSetup: (() => void) | undefined;
  readonly now: number;
  readonly focused: boolean;
  /** T7-25: focused while the overview shows, the cell it grows over; its pop-out is its children. */
  readonly grown: ReturnType<typeof grownCell> | undefined;
  readonly onFocus: () => void;
  readonly onOpen: () => void;
  readonly children: ReactNode;
}

/**
 * One session's tile (7.7, P5; T7-23's look D): a click focuses it, a double click or its name opens it (the accepted
 * default). Grown (T7-25), the same element holds the pop-out, so the focus stays on it as it grows.
 */
function Tile({
  session: s,
  plans,
  reply,
  lead,
  pills,
  onOpenSetup,
  now,
  focused,
  grown,
  onFocus,
  onOpen,
  children,
}: TileProps) {
  const line = lastLine(reply);
  const classes = ['fly-tile', litClass(lightOf(s))];
  if (focused) classes.push('focused');
  if (grown !== undefined) classes.push('grown', 'fly-popout');
  return (
    <article
      className={classes.join(' ')}
      aria-label={sessionLabel(s)}
      aria-current={focused ? 'true' : undefined}
      tabIndex={focused ? 0 : -1}
      data-session-key={s.key}
      style={
        grown === undefined
          ? undefined
          : {
              gridRow: `${String(grown.row)} / span ${String(grown.rowSpan)}`,
              gridColumn: `${String(grown.column)} / span ${String(grown.columnSpan)}`,
            }
      }
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button') !== null) return;
        onFocus();
      }}
      onFocus={(event) => {
        if (event.target === event.currentTarget && !focused) onFocus();
      }}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest('button, textarea, input, a') !== null) return;
        onOpen();
      }}
    >
      {grown !== undefined ? (
        children
      ) : (
        <>
          <div className="fly-session-top">
            <Light light={lightOf(s)} />
            <button
              type="button"
              className="fly-tile-name"
              title="Open this session"
              onClick={onOpen}
            >
              {sessionLabel(s)}
            </button>
            {s.branch !== undefined && <span className="fly-branch">{s.branch}</span>}
          </div>
          <StatusLine session={s} now={now} />
          <Progress session={s} plans={plans} />
          {line !== '' && (
            <span className="fly-last-reply" title={line}>
              {line}
            </span>
          )}
          <Marks session={s} lead={lead} pills={pills} onOpenSetup={onOpenSetup} />
        </>
      )}
    </article>
  );
}

interface PopoutProps {
  readonly session: SessionEntry;
  readonly place: string;
  readonly plans: readonly RepoPlan[];
  readonly reply: string | undefined;
  readonly card: FlyCard | undefined;
  readonly starts: readonly FlyTurnStart[] | undefined;
  readonly lead: boolean;
  readonly pills: readonly SessionMark[];
  readonly onOpenSetup: (() => void) | undefined;
  readonly now: number;
  readonly messages: MessageMap;
  readonly bodyRef: RefObject<HTMLDivElement | null>;
}

/**
 * The grown tile's pop-out (decision 3 as amended; T7-23's D with C's band): the status band, the session's title,
 * progress and the tool its dialog waits on, what was asked with the turn's tools, the reply, the plan steps, a
 * waiting dialog with its buttons, and the marks with spend and the lead at its foot.
 */
function PopoutBody({
  session,
  place,
  plans,
  reply,
  card,
  starts,
  lead,
  pills,
  onOpenSetup,
  now,
  messages,
  bodyRef,
}: PopoutProps) {
  // A message's turn without the log's `Message from @…: ` (T7-27's `turnStarter`), its sender as the sidebar names it.
  const turns = useTurns(session.id).map((t) => ({
    ...t,
    prompt: turnStarter(t)?.prompt ?? t.prompt,
  }));
  const light = lightOf(session);
  const asked = askedOf(starts, turns, light === 'working' || light === 'needs_you');
  // T7-53: named as everywhere else, an open turn's sender (main named it already) and an ended row's (a handle) alike.
  const sender =
    asked?.sender === undefined
      ? undefined
      : senderName(asked.sender, {
          log: messages.values(),
          ...(session.id === undefined ? {} : { receiverId: session.id }),
        });
  const dialog = card !== undefined && card.kind === 'needs-you' && card.dialog !== undefined;
  const running = useRunning(session.id); // T7-21
  // T7-36: the HUD's cues and its reveal, under the band.
  const cue = useScrollCue(bodyRef, true);
  const dialogRef = useRef<HTMLDivElement>(null);
  useRevealDialog(bodyRef, dialogRef, dialog ? card.id : undefined, String(turns.length));
  // The cues take room only while the body scrolls, so a pop-out that fits keeps its size.
  const scrolls = cue.above || cue.below;
  return (
    <>
      <StatusBand session={session} now={now} running={running} />
      {scrolls && (
        <p className="fly-hud-more fly-popout-more above" aria-hidden={!cue.above}>
          <ScrollKey up /> More above
        </p>
      )}
      {/* T4-63: the turns it loaded, which a test waits for before it resizes the window. */}
      <div className="fly-popout-body" ref={bodyRef} data-turns={turns.length}>
        <header className="fly-session-head">
          <SessionTitle session={session} place={place} />
          <Progress session={session} plans={plans} />
          <WaitsOn card={card} />
        </header>
        {asked !== undefined && (
          <div className="fly-asked">
            <span className="fly-asked-label">{askedLabel(asked.from, sender)}</span> {asked.prompt}
          </div>
        )}
        {asked !== undefined && asked.tools !== '' && (
          <div className="fly-turn-tools">{asked.tools}</div>
        )}
        {/* The reply is the last turn's: an open turn has none yet. */}
        {asked?.open !== true && <Reply className="fly-reply fly-popout-reply" text={reply} />}
        <PlanSteps session={session} plans={plans} />
        {dialog && (
          <div
            className={
              // T7-65: a permission card shows from its title, its answer held at the body's foot, as the HUD's (T7-56).
              card.dialog.kind === 'permission'
                ? `fly-popout-dialog ${WHOLE_DIALOG}`
                : 'fly-popout-dialog'
            }
            ref={dialogRef}
          >
            <ClaudeCardBody card={card} />
            {/* Decision 8 as amended (T7-34): its buttons and its keys answer, as in the HUD; the arrows only move. */}
            <FlyAnswer card={card} active />
          </div>
        )}
        <Marks session={session} lead={lead} cost pills={pills} onOpenSetup={onOpenSetup} />
      </div>
      {scrolls && (
        <p className="fly-hud-more fly-popout-more below" aria-hidden={!cue.below}>
          <ScrollKey /> More below
        </p>
      )}
    </>
  );
}
