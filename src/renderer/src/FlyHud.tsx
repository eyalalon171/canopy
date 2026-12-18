/**
 * Fly's HUD (sprint 7.8, the Fly focus brief, decisions 5 to 7): one session in the 3 × 3 centre of a 5 × 5 grid, the
 * others in the ring around it in fixed slots (T7-42, below). T7-23 (spike 2's HUD D)
 * gives each ring tile the overview tile's edge and status line, and the centre's head one strip tinted in its light's
 * colour, with its status and time, name, place and marks. The centre is readable
 * and follows the session as it works: its head, its last three turns from *Activity*'s rows (the prompt, the tools
 * in a line, the reply as Markdown elements), the last reply whole, and a waiting dialog with 7.2's answers, whose
 * keys answer here (decision 8). On `t` the session's own terminal moves into the centre, fitted to it and typeable;
 * ⌘. (T7-28; ⌘Esc where it arrives) or a click on its hint gives it back to the readable centre, as plain Esc belongs
 * to Claude. Nothing animates (decision 9). T7-34 (maintainer, T4-50's walk): the centre says when text runs past its
 * top or bottom edge, `j` and `k` scroll it, and a dialog that opens below the fold is scrolled into view. T7-36: Shift+↑
 * and Shift+↓ scroll it in their place, as they do the overview's grown tile, which shares its cues and its reveal.
 * T7-41 (#240, the spike's B): a ring tile's foot has the first two of its sidebar card's other marks as pills and `+N`
 * for the rest; the centre has its repo's line above its head, and its pills in a strip at its foot.
 * T7-42 (#241's variant D): every session keeps a fixed slot in the ring, in the sidebar's order, each repo opened by a
 * divider cell; the centred session's slot is an empty socket pointing at the centre, and past the ring's cells it
 * turns in fixed pages.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { TurnRow } from '../../shared/activity';
import type { MessageEntry } from '../../shared/api';
import { senderName, wrapperName } from '../../shared/message-sender';
import type { RepoBatch } from '../../shared/batch';
import { FLY_PROMPT_MAX, oneLine, type FlyCard, type FlyTurnStart } from '../../shared/fly';
import type { RepoPlan } from '../../shared/plan';
import { FlyAnswer } from './FlyAnswer';
import { FLY_KEY } from './fly-key-label'; // T7-59
import { turnStarter } from './activity-view';
import {
  cardOf,
  revealBy,
  RING_CELLS,
  ringOf,
  scrollCue,
  toolsLine,
  towardCentre, // T7-42
  withTurn,
} from './fly-focus';
import {
  ClaudeCardBody,
  litClass,
  Marks,
  MarkPills, // T7-41
  PlanSteps,
  Progress,
  RepoLine, // T7-41
  Reply,
  RunningTool, // T7-21
  StatusLine,
  useRunning, // T7-21
  WaitsOn,
} from './FlyParts';
import {
  isLead,
  lastLine,
  overviewRepos, // T7-41
  placeText,
  sessionWhere,
  type SessionMark, // T7-41
} from './fly-view';
import { Light } from './Light';
import { lightOf, sessionLabel, type SessionEntry } from './model';
import type { MessageMap } from './messages-view';
import { lendTerminal } from './terminal';
import type { SpendMark as Spend } from '../../shared/project-settings'; // T7-41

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

/** The keycap of Shift+↑ (`up`) or Shift+↓, which scroll the HUD's centre and the grown tile (T7-36). */
export function ScrollKey({ up = false }: { readonly up?: boolean }) {
  return (
    <kbd className="fly-key" title={up ? 'Shift+↑' : 'Shift+↓'}>
      {up ? '⇧↑' : '⇧↓'}
    </kbd>
  );
}

/** Text runs past neither edge. */
const NO_CUE = { above: false, below: false } as const;

/**
 * Whether text runs past a scroller's top or bottom edge (T7-34's `scrollCue`), kept as it scrolls, resizes, or its
 * text grows or changes: the HUD's centre, and the overview's grown tile (T7-36). Nothing while `on` is false.
 */
export function useScrollCue(
  bodyRef: RefObject<HTMLElement | null>,
  on: boolean,
): { readonly above: boolean; readonly below: boolean } {
  const [cue, setCue] = useState<{ readonly above: boolean; readonly below: boolean }>(NO_CUE);
  useEffect(() => {
    const body = bodyRef.current;
    if (!on || body === null) {
      setCue(NO_CUE);
      return;
    }
    const update = () => {
      const next = scrollCue(body);
      setCue((was) => (was.above === next.above && was.below === next.below ? was : next));
    };
    const resized = new ResizeObserver(update);
    const watch = () => {
      resized.observe(body);
      for (const child of body.children) resized.observe(child);
    };
    // A turn, a reply or a dialog that comes or goes: its new children are watched too.
    const changed = new MutationObserver(() => {
      watch();
      update();
    });
    watch();
    changed.observe(body, { childList: true, subtree: true, characterData: true });
    update();
    body.addEventListener('scroll', update, { passive: true });
    return () => {
      body.removeEventListener('scroll', update);
      changed.disconnect();
      resized.disconnect();
    };
  }, [bodyRef, on]);
  return cue;
}

/**
 * A waiting dialog scrolled into view as it opens (T7-34; the grown tile's too, T7-36): its answer, the buttons, rather
 * than the whole dialog, which can be taller than the scroller (T7-30: a question card's answer row stays at the
 * scroller's foot, `styles.css`). Again as `moved` changes, as the turns that load after it push it down. `waiting` is
 * the waiting card's id while it shows; a waiting session starts no turn, so this never moves what the user scrolled to.
 *
 * T7-38, T4-63: and again as the scroller or what it holds changes size (a window resize, the cue lines that come once
 * it scrolls, a reply or a band that loads late), while the answer was in view before the change: a user who scrolled
 * it out of view keeps their place, until the next reveal.
 *
 * T7-61: a drag of the window's edge resizes it every frame, and each step's layout comes before the scroll event the
 * last step's reveal queued, which then finds the answer below the fold again. A scroll event at the place a reveal
 * scrolled to is the reveal's own, and leaves `inView` as it was; any other is the user's, or a clamp, and decides it.
 */
export function useRevealDialog(
  bodyRef: RefObject<HTMLElement | null>,
  dialogRef: RefObject<HTMLElement | null>,
  waiting: string | undefined,
  moved: string,
): void {
  /** The answer was in view after the last reveal or scroll. */
  const inView = useRef(false);
  /** Where the last reveal scrolled to, until its scroll event comes (T7-61). */
  const revealed = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const answer = answerOf(dialogRef.current);
    if (waiting === undefined || body === null || answer === null) return;
    const by = revealBy(body.getBoundingClientRect(), answer.getBoundingClientRect());
    if (by > 0) {
      body.scrollTop += by;
      revealed.current = body.scrollTop;
    }
    inView.current = true;
  }, [bodyRef, dialogRef, waiting, moved]);
  useEffect(() => {
    const body = bodyRef.current;
    if (waiting === undefined || body === null) return;
    /** How far the answer lies below the fold; 0 when it's in view or there is none. */
    const below = (): number => {
      const answer = answerOf(dialogRef.current);
      return answer === null
        ? 0
        : revealBy(body.getBoundingClientRect(), answer.getBoundingClientRect());
    };
    // A ResizeObserver runs after layout and before the scroll events that layout queued, so `inView` is still what
    // the user last saw when a change pushes the answer down.
    const resized = () => {
      if (!inView.current) return;
      const by = below();
      if (by < 1) return;
      body.scrollTop += by;
      revealed.current = body.scrollTop;
    };
    const scrolled = () => {
      const own = revealed.current;
      revealed.current = undefined;
      if (own !== undefined && Math.abs(body.scrollTop - own) < 1) return;
      inView.current = below() < 1;
    };
    const observer = new ResizeObserver(resized);
    const watch = () => {
      observer.observe(body);
      for (const child of body.children) observer.observe(child);
    };
    // A child that comes later is watched too, and one that comes above the answer pushes it down at once.
    const changed = new MutationObserver(() => {
      watch();
      resized();
    });
    watch();
    changed.observe(body, { childList: true });
    body.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      body.removeEventListener('scroll', scrolled);
      changed.disconnect();
      observer.disconnect();
    };
  }, [bodyRef, dialogRef, waiting]);
}

/**
 * A dialog's answer, its buttons, which the reveal shows rather than the whole dialog (T7-34). T7-56 (the user's pick,
 * the spike's B): the HUD's permission card is revealed whole, from its top when it's taller than the body, as its
 * answer stays at the body's foot (`styles.css`), so the request shows above the buttons.
 */
function answerOf(dialog: HTMLElement | null): Element | null {
  if (dialog?.classList.contains(WHOLE) === true) return dialog;
  return dialog?.querySelector('.fly-answer') ?? dialog;
}

/** The class of a dialog the reveal shows whole (T7-56). */
const WHOLE = 'fly-hud-whole';

/** The open turn's ask in one line: a message's text, newest delivered to it from its sender, or the prompt (T7-57). */
function askedText(
  opening: Pick<FlyTurnStart, 'from' | 'sender' | 'prompt'>,
  log: Iterable<MessageEntry>,
  receiverId: string,
): string {
  if (opening.from !== 'message' || opening.sender === undefined)
    return oneLine(opening.prompt ?? '', FLY_PROMPT_MAX);
  let found: MessageEntry | undefined;
  for (const entry of log) {
    if (entry.status !== 'delivered' || entry.to.sessionId !== receiverId) continue;
    if (entry.from.name !== opening.sender && wrapperName(entry.from.name) !== opening.sender)
      continue;
    if (found === undefined || (entry.settledAt ?? entry.at) >= (found.settledAt ?? found.at))
      found = entry;
  }
  return found === undefined ? '' : oneLine(found.text, FLY_PROMPT_MAX);
}

/**
 * Who started a turn, in a word for its head, open or ended: a message's sender as the sidebar names it (T7-27; the
 * shared `senderName`, T7-53).
 */
function startedBy(
  row: Pick<TurnRow, 'from' | 'sender'>,
  sender: (handle: string) => string,
): string {
  switch (row.from) {
    case 'message':
      return row.sender === undefined ? 'A message' : `From ${sender(row.sender)}`;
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
  /** T7-27: the window's copy of the message log; a turn's sender is named as it names it. */
  readonly messages: MessageMap;
  readonly onCentre: (key: string) => void;
  readonly onLive: (on: boolean) => void;
  /** The centred session was looked at (P7): its *turn ended* item, if any, is seen. */
  readonly onLooked: (sessionId: string) => void;
  /** T7-34: the centre's scrolling body, which Fly's Shift+↑ and Shift+↓ scroll (T7-36). */
  readonly bodyRef: RefObject<HTMLDivElement | null>;
  /** T7-41: a session's marks as its sidebar card shows them (`sessionMarks`). */
  readonly marksOf: (session: SessionEntry) => readonly SessionMark[];
  /** T7-41: for the centre's repo line. */
  readonly spendMarks: ReadonlyMap<string, Spend>;
  /** T7-41: the setup pill's click, to the session's *Setup* tab. */
  readonly onOpenSetup: (sessionId: string) => void;
  /** T7-58: whether the strip names `c`, while Canopy's session runs. */
  readonly canopyKey?: boolean;
}

/** How many of a ring tile's marks show as pills, before `+N` (T7-41). */
const RING_PILLS = 2;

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
  messages,
  onCentre,
  onLive,
  onLooked,
  bodyRef,
  marksOf,
  spendMarks,
  onOpenSetup,
  canopyKey = false,
}: Props) {
  const session = order.find((s) => s.key === centre);
  const ring = ringOf(
    order.map((s) => ({ key: s.key, repo: s.repoPath })),
    centre,
  );
  const byKey = new Map(order.map((s) => [s.key, s]));
  const placeOf = (s: SessionEntry) =>
    placeText(repos.find((r) => r.path === s.repoPath)?.name, sessionWhere(s));
  const sessionId = session?.id;
  const card = sessionId === undefined ? undefined : cardOf(cards, sessionId);
  const turns = useTurns(sessionId);
  const running = useRunning(sessionId); // T7-21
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

  // T7-28: ⌘. (or ⌘Esc, where it arrives) leaves the live terminal, caught in main before the page, xterm or Fly sees
  // it: a real ⌘Esc never reached Canopy on a Mac. Plain Esc reaches Claude.
  useEffect(() => {
    if (!live) {
      root.current?.focus({ preventScroll: true });
      return;
    }
    return window.canopy.onLeaveKey(() => {
      onLive(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const reply = sessionId === undefined ? undefined : replies[sessionId];
  const open = sessionId === undefined ? undefined : starts[sessionId]?.at(-1);

  // T7-34: whether text runs past the centre's top or bottom edge, kept as it scrolls, resizes or gains a turn.
  const shows = !live && session !== undefined;
  const cue = useScrollCue(bodyRef, shows);

  // T7-34: a dialog that opens, or a centre that changes to one waiting, is scrolled into view, its buttons with it;
  // again as the session's turns arrive, which load after the HUD opens and push it down.
  const dialogRef = useRef<HTMLDivElement>(null);
  const waiting = shows && card?.kind === 'needs-you' ? card.id : undefined;
  useRevealDialog(bodyRef, dialogRef, waiting, `${centre}\n${String(turns.length)}`);
  const light = session === undefined ? undefined : lightOf(session);
  // The open turn's prompt, while it has no row of its own yet: it works, or waits on a dialog mid-turn.
  const opening =
    (light === 'working' || light === 'needs_you') &&
    open !== undefined &&
    !turns.some((t) => t.id === open.turnId)
      ? open
      : undefined;
  const shown = [...turns].reverse();
  const asked =
    opening === undefined || sessionId === undefined
      ? ''
      : askedText(opening, messages.values(), sessionId);
  // T7-41: the centre's repo line, as the overview's heading has it, and its marks as pills.
  const repoLine =
    session === undefined
      ? undefined
      : overviewRepos(
          repos.filter((r) => r.path === session.repoPath),
          [session],
          batches,
        )[0];
  const pills = session === undefined ? [] : marksOf(session);
  const openSetup =
    sessionId === undefined
      ? undefined
      : () => {
          onOpenSetup(sessionId);
        };
  return (
    <div className="fly-hud" role="group" aria-label="HUD" ref={root} tabIndex={-1}>
      {ring.map((entry, n) => {
        const cell = RING_CELLS[n];
        if (cell === undefined) return null;
        const style = { gridRow: cell[0], gridColumn: cell[1] };
        // T7-42: a repo's divider, the page's last cell, and the cells a page leaves empty.
        if (entry.kind === 'repo') {
          const name = repos.find((r) => r.path === entry.repo)?.name ?? entry.repo;
          return (
            <div
              key={`repo:${entry.repo}`}
              className="fly-hud-divider"
              style={style}
              data-repo={entry.repo}
            >
              <b title={name}>{name}</b>
              <span className="fly-hud-cell-sub">
                {entry.continued ? 'continued · ' : ''}
                {entry.count === 1 ? '1 session' : `${String(entry.count)} sessions`} ·{' '}
                <kbd className="fly-key">↑</kbd>
                <kbd className="fly-key">↓</kbd> repo
              </span>
            </div>
          );
        }
        if (entry.kind === 'more')
          return (
            <div key="more" className="fly-hud-more-cell" style={style}>
              <b>+{entry.rest} more</b>
              <span>
                ring {entry.page} of {entry.pages}
              </span>
              <span className="fly-hud-cell-sub">
                <kbd className="fly-key">←</kbd>
                <kbd className="fly-key">→</kbd> past its ends turns it
              </span>
            </div>
          );
        if (entry.kind === 'empty') return <div key={`empty:${String(n)}`} style={style} />;
        const key = entry.key;
        const s = byKey.get(key);
        if (s === undefined) return null;
        if (entry.centre) {
          const toward = towardCentre(cell);
          return (
            <div
              key={key}
              className={`fly-hud-socket to-${toward.edge}`}
              style={style}
              data-session-key={key}
              aria-label={`${sessionLabel(s)}'s place: in the centre`}
            >
              <span className="fly-session-top">
                <Light light={lightOf(s)} />
                <b className="fly-hud-name">{sessionLabel(s)}</b>
              </span>
              <span className="fly-hud-cell-sub">in the centre</span>
              <span className="fly-hud-socket-bar" aria-hidden />
              <span className="fly-hud-socket-arrow" aria-hidden>
                {toward.arrow}
              </span>
            </div>
          );
        }
        const line = lastLine(s.id === undefined ? undefined : replies[s.id]);
        const ringPills = marksOf(s); // T7-41
        return (
          <button
            key={key}
            type="button"
            className={`fly-hud-tile ${litClass(lightOf(s))}`}
            style={style}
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
            {/* T7-41: the first two of its marks as pills, +N for the rest; spans, as the tile is a button. */}
            {ringPills.length > 0 && (
              <span className="fly-hud-tile-marks">
                <MarkPills marks={ringPills} max={RING_PILLS} />
              </span>
            )}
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
            {/* T7-41: its repo's line above its head. */}
            {repoLine !== undefined && (
              <RepoLine
                view={repoLine}
                batch={batches.get(session.repoPath)}
                spend={spendMarks.get(session.repoPath)}
                className="fly-repo-head fly-hud-repo"
              />
            )}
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
              {/* T7-21: the tool its open turn runs now, on a line of its own; T7-57 (the user's pick, the spike's 2):
                  after who started the turn and what they asked, cut to the line, as that sits above the view. */}
              {(running.length > 0 || opening !== undefined) && (
                <div className="fly-hud-strip-line fly-hud-running">
                  {opening !== undefined && (
                    <span className="fly-hud-asked" title={asked}>
                      <span className="fly-hud-asked-label">
                        {startedBy(opening, (named) => named)}:
                      </span>{' '}
                      {asked}
                    </span>
                  )}
                  <RunningTool tools={running} />
                </div>
              )}
            </header>
            <Progress session={session} plans={plans} />
            <WaitsOn card={card} />
            {/* Their room is kept while empty, so the text never jumps as one comes or goes. */}
            <p className="fly-hud-more above" aria-hidden={!cue.above}>
              <ScrollKey up /> More above
            </p>
            <div className="fly-hud-body" ref={bodyRef}>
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
                        <span className="fly-started-label">
                          {startedBy(turn, (handle) =>
                            senderName(handle, {
                              log: messages.values(),
                              ...(sessionId === undefined ? {} : { receiverId: sessionId }),
                            }),
                          )}
                        </span>{' '}
                        {/* T7-27: a message's prompt without the `Message from @<handle>: ` the log keeps. */}
                        {turnStarter(turn)?.prompt ?? turn.prompt}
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
                      {/* T7-53: worded as the ended turn's head, a task's or a subagent's no longer *You*. */}
                      <span className="fly-started-label">
                        {startedBy(opening, (named) => named)}
                      </span>{' '}
                      {opening.prompt ?? ''}
                    </div>
                    <p className="fly-note">{light === 'working' ? 'Working…' : 'Waits on you.'}</p>
                  </article>
                )}
              </div>
              <PlanSteps session={session} plans={plans} />
              {card !== undefined && (
                <div
                  className={
                    card.dialog?.kind === 'permission' ? `fly-hud-card ${WHOLE}` : 'fly-hud-card'
                  }
                  ref={dialogRef}
                >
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
            <p className="fly-hud-more below" aria-hidden={!cue.below}>
              <ScrollKey /> More below
            </p>
            {/* T7-41: its marks as pills, in a strip at its foot. */}
            {pills.length > 0 && (
              <div className="fly-hud-foot" aria-label="Marks">
                <MarkPills marks={pills} onOpenSetup={openSetup} />
              </div>
            )}
          </>
        )}
      </section>
      <footer className="fly-hud-keys" aria-label="Keys">
        {live ? (
          <span>
            <button
              type="button"
              className="fly-hud-leave"
              onClick={() => {
                onLive(false);
              }}
            >
              <kbd className="fly-key">⌘.</kbd> back to the readable view
            </button>{' '}
            · keys go to the session
          </span>
        ) : (
          <span>
            <kbd className="fly-key">←</kbd>
            <kbd className="fly-key">→</kbd> session · <kbd className="fly-key">↑</kbd>
            <kbd className="fly-key">↓</kbd> repo · <kbd className="fly-key">t</kbd> its terminal ·{' '}
            <ScrollKey up />
            <ScrollKey /> scroll · <kbd className="fly-key">o</kbd> open ·{' '}
            {/* T7-58: the views' keys, as their buttons name them; T7-59's key, which leaves Fly from here too. */}
            <kbd className="fly-key">i</kbd> inbox · <kbd className="fly-key">v</kbd> overview ·{' '}
            {canopyKey && (
              <>
                <kbd className="fly-key">c</kbd> Canopy’s session ·{' '}
              </>
            )}
            <kbd className="fly-key">Esc</kbd> back ·{' '}
            <kbd className="fly-key" title="Window → Fly">
              {FLY_KEY}
            </kbd>{' '}
            to the session
          </span>
        )}
      </footer>
    </div>
  );
}
