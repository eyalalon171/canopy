/**
 * Fly (sprint 7.1, P8; sprint 7.7, the Fly inbox brief): one page for acting on what waits on the user. An inbox of
 * what waits, grouped by repo, a large detail of the selected item and a context rail with its plan item, batch and
 * train; the overview of every session when nothing waits, or on `v`; a one-line ticker of the feed; Canopy's session
 * in a drawer. Over the session pane as *Activity* is, and kept mounted once opened, so its selection, filter and open
 * fold stay across a switch. Keyboard first (P8), while focus isn't in a text field. Every text is shown as text, a
 * reply's Markdown built as elements (P3), never as HTML.
 */
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';

import type { FlyLine, FlySnapshot, FlyTurnStart } from '../../shared/fly';
import type { FlyCardAction, FlyVia } from '../../shared/fly'; // T7-20
import type { ShadowView } from '../../shared/shadow'; // sprint 7.4
import type { RepoBatch } from '../../shared/batch';
import { DONE_KEEP_MS, type DoneAsk } from '../../shared/modes';
import type { RepoPlan } from '../../shared/plan';
import { Light } from './Light';
import { AllToManual, ModeChip, semiAutoRepos } from './ModeViews';
import { SpendMark } from './SpendMark';
import type { SpendMark as Spend } from '../../shared/project-settings';
import { lightOf, sessionLabel, isRunning, usageParts, type SessionEntry } from './model';
import {
  age,
  blocks,
  EMPTY_FLY,
  withLine,
  withQueue,
  flyItemAtOf,
  flyItemSession,
  flyQueue,
  inboxGroups,
  nextSelection,
  overviewRepos,
  pillOf,
  placeText,
  railBatch,
  railItem,
  reopenSelection,
  sessionWhere,
  openingView,
  railMark,
  startedBy,
  startOf,
  stepSelection,
  summaryOf,
  tickerLines,
  type FlyItem,
  type FlyMode,
  sessionMarks, // T7-41
  type SessionMark, // T7-41
} from './fly-view';
import { Inline, Markdown } from './markdown';
import { ContextBar, PullRequestBadge } from './session-badges';
import { WaitingPanel, type WaitingAnswers } from './WaitingPanel';
import { FlyAnswer } from './FlyAnswer'; // 7.2
import { ClaudeCardBody, TRAIN_WORD } from './FlyParts'; // 7.8
import { FlyHud, ScrollKey } from './FlyHud'; // 7.8; T7-58
import { FLY_KEY } from './fly-key-label'; // T7-59
import type { MessageMap } from './messages-view'; // T7-27
import { Overview, overviewColumns } from './FlyOverview'; // 7.8
import { arrowOf, hudStep, moveFocus, plainBoxes, scrollOf, scrollStep } from './fly-focus'; // 7.8; T7-34; T7-36
import { hooksLine } from './fly-answer'; // 7.2
import { doneOutOfView, withSeen, type Waiting, type WaitingSession } from './waiting';
import { ShadowRail } from './ShadowCount'; // sprint 7.4, P6

interface Repo {
  readonly path: string;
  readonly name: string;
}

interface Props {
  readonly fly: FlySnapshot;
  readonly waiting: readonly Waiting[];
  readonly answers: WaitingAnswers;
  readonly sessions: readonly SessionEntry[];
  readonly repos: readonly Repo[];
  readonly batches: ReadonlyMap<string, RepoBatch>;
  /** T7-4: the repos past their spend figure today, by folder. */
  readonly spendMarks: ReadonlyMap<string, Spend>;
  /** T7-27: the window's copy of the message log, for a turn's sender as the sidebar names it. */
  readonly messages: MessageMap;
  readonly hidden: boolean;
  /** Goes to the session: its Claude tab, where its dialog or its dock is, the two shown together. */
  readonly onOpen: (sessionId: string) => void;
  /** Goes to the session's *Setup* tab. */
  readonly onOpenSetup: (sessionId: string) => void;
  /** T7-10: a *turn ended* card's *Mark seen*: the session's turn counts as looked at, as a look at it does. */
  readonly onMarkSeen: (sessionId: string) => void;
  /** Sprint 7.7 (P6): the ticker's *Activity →*, as *Activity*'s own button opens it. */
  readonly onOpenActivity: () => void;
  readonly onClose: () => void;
  /**
   * T7-24, T7-33: the session the rail marks: the HUD's centre, else the overview's focused tile; undefined in the
   * inbox and while Fly is closed.
   */
  readonly onRailMark?: (key: string | undefined) => void;
  /** T7-41: how many deliveries to a session the user hasn't seen, the sidebar card's *✉ N new*. */
  readonly unseen: (sessionId: string) => number;
}

/** Fly as main holds it, followed from the window's start: the button's count needs it before the page opens. */
export function useFly(): FlySnapshot {
  const [fly, setFly] = useState<FlySnapshot>(EMPTY_FLY);
  useEffect(() => {
    let live = true;
    const offQueue = window.canopy.onFlyQueue((queue) => {
      setFly((f) => withQueue(f, queue));
    });
    const offLine = window.canopy.onFlyLine((line) => {
      setFly((f) => withLine(f, line));
    });
    void window.canopy.fly().then((now) => {
      // Lines that came while it was read are kept, newest first.
      if (live) setFly((f) => f.feed.reduceRight(withLine, now));
    });
    return () => {
      live = false;
      offQueue();
      offLine();
    };
  }, []);
  return fly;
}

/**
 * The *✓ N* on Fly's button (T7-3's line, carried over; *Decisions at the opening*): a semi-auto lead's *done* lines of
 * the last minute that were never in view, in its dock or on Fly's page, where the feed shows them.
 */
export function useDoneChip(
  done: readonly DoneAsk[],
  sessions: readonly WaitingSession[],
  inView: (sessionId: string) => boolean,
): number {
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const nextSeen = withSeen(seen, done, inView);
  if (nextSeen !== seen) setSeen(nextSeen);
  const [now, setNow] = useState(() => Date.now());
  const shown = doneOutOfView(done, sessions, now, inView, nextSeen);
  const next = shown.length === 0 ? undefined : Math.min(...shown.map((d) => d.at)) + DONE_KEEP_MS;
  useEffect(() => {
    if (next === undefined) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(0, next - Date.now()) + 50,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [next, done]);
  return shown.length;
}

/** The plans, read while the page shows and followed as *Plans* follows them (P7). */
function usePlans(hidden: boolean): readonly RepoPlan[] {
  const [plans, setPlans] = useState<readonly RepoPlan[]>([]);
  useEffect(() => window.canopy.onPlans(setPlans), []);
  useEffect(() => {
    if (hidden) return;
    let live = true;
    void window.canopy.plans().then((next) => {
      if (live) setPlans(next);
    });
    return () => {
      live = false;
    };
  }, [hidden]);
  return plans;
}

/** `now`, moved on each 10 s while the page shows, for the cards' ages. */
function useNow(hidden: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (hidden) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 10_000);
    return () => {
      clearInterval(timer);
    };
  }, [hidden]);
  return now;
}

export function time(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Shift+↑ and Shift+↓ on the HUD's centre or the overview's grown tile (T7-36; T7-34's `j` and `k` before it): three
 * of its lines a press, with no animation (decision 9).
 */
function scrollBody(body: HTMLElement | null, way: 'up' | 'down'): void {
  if (body === null) return;
  const step = scrollStep(Number.parseFloat(getComputedStyle(body).lineHeight));
  body.scrollTop += way === 'down' ? step : -step;
}

/** What a key is for, as a keycap before its button's text (P8, T7-22). */
function Key({ k }: { readonly k: string }) {
  return (
    <kbd className="fly-key" aria-hidden="true">
      {k}
    </kbd>
  );
}

/** A key in a view's strip (T7-58), read with its words, where `Key` before a button's text is hidden from them. */
function Cap({ k, title }: { readonly k: string; readonly title?: string }) {
  return (
    <kbd className="fly-key" {...(title === undefined ? {} : { title })}>
      {k}
    </kbd>
  );
}

/**
 * T7-58: the inbox's and the overview's keys, in a strip at their foot as the HUD has its own; T7-59's key last, which
 * goes back to the session as Esc does. `c` only while Canopy's session runs, as its button is enabled.
 */
function ViewKeys({ overview, canopy }: { readonly overview: boolean; readonly canopy: boolean }) {
  return (
    <footer className="fly-keys fly-view-keys" aria-label="Keys">
      {overview ? (
        <span>
          <Cap k="←" />
          <Cap k="→" />
          <Cap k="↑" />
          <Cap k="↓" /> session · <ScrollKey up />
          <ScrollKey /> scroll · <Cap k="Enter" /> its HUD · <Cap k="o" /> open · <Cap k="i" />{' '}
          inbox ·{' '}
          {canopy && (
            <>
              <Cap k="c" /> Canopy’s session ·{' '}
            </>
          )}
          <Cap k="Esc" /> or <Cap k={FLY_KEY} title="Window → Fly" /> back to the session
        </span>
      ) : (
        <span>
          <Cap k="j" />
          <Cap k="k" /> or <Cap k="↑" />
          <Cap k="↓" /> select · <Cap k="Enter" /> its HUD · <Cap k="o" /> open · <Cap k="v" />{' '}
          overview ·{' '}
          {canopy && (
            <>
              <Cap k="c" /> Canopy’s session ·{' '}
            </>
          )}
          <Cap k="Esc" /> or <Cap k={FLY_KEY} title="Window → Fly" /> back to the session
        </span>
      )}
    </footer>
  );
}

/** Whether a key went to a text field (or a select), where Fly's keys don't apply (P8). */
function inTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** An item's kind as its pill's colour. */
function pillClass(item: FlyItem): string {
  if (item.kind === 'canopy') return 'canopy';
  if (item.card.kind === 'turn-ended') return 'ended';
  if (item.card.kind === 'setup-failed') return 'setup';
  return 'needs';
}

interface RowProps {
  readonly item: FlyItem;
  readonly session: SessionEntry | undefined;
  readonly selected: boolean;
  readonly now: number;
  readonly onSelect: () => void;
}

/** One row of the inbox (P1): the light, the session's name, its branch, the kind's pill, a summary and its age. */
function InboxRow({ item, session, selected, now, onSelect }: RowProps) {
  const name = session === undefined ? 'A session' : sessionLabel(session);
  const where = session === undefined ? undefined : sessionWhere(session);
  const pill = pillOf(item);
  const summary = summaryOf(item);
  return (
    <button
      type="button"
      className={selected ? 'fly-row selected' : 'fly-row'}
      aria-pressed={selected}
      aria-label={`${name}: ${pill}`}
      data-fly-row={item.id}
      onClick={onSelect}
    >
      <span className="fly-row-top">
        {session !== undefined && <Light light={lightOf(session)} />}
        <b className="fly-row-name">{name}</b>
        {where !== undefined && <span className="fly-branch">{where}</span>}
        <span className="fly-row-age">{age(flyItemAtOf(item), now)}</span>
      </span>
      <span className="fly-row-bottom">
        <span className={`fly-pill fly-pill-${pillClass(item)}`}>{pill}</span>
        <span className="fly-row-summary" title={summary}>
          {summary}
        </span>
      </span>
    </button>
  );
}

/**
 * What started the item's turn (P12), above it: *You asked* with the user's whole prompt, or *From <sender>*, then each
 * question the user answered in it, the latest last. Nothing when Canopy didn't see the turn open.
 */
function Started({ start }: { readonly start: FlyTurnStart | undefined }) {
  if (start === undefined) return null;
  const by = startedBy(start);
  return (
    <section className="fly-started" aria-label="What started it">
      {by === undefined ? (
        start.prompt !== undefined &&
        start.prompt !== '' && (
          <>
            <div className="fly-started-label">You asked</div>
            <div className="fly-asked">{start.prompt}</div>
            {start.cut === true && (
              <p className="fly-note fly-cut">
                Cut at 64 KiB: Open shows it whole in its terminal.
              </p>
            )}
          </>
        )
      ) : (
        <div className="fly-started-label">From {by}</div>
      )}
      {start.answers.map((a, n) => (
        <div key={n} className="fly-answered">
          You answered: <span className="fly-answered-q">{a.question}</span> →{' '}
          <b className="fly-answered-a">{a.answer}</b>
        </div>
      ))}
    </section>
  );
}

interface DetailProps {
  readonly item: FlyItem;
  /** What started its turn (P12), when Canopy saw it open. */
  readonly start: FlyTurnStart | undefined;
  readonly session: SessionEntry | undefined;
  /** `repo › worktree` (T7-7); empty for Canopy's own. */
  readonly place: string;
  readonly now: number;
  readonly answers: WaitingAnswers;
  readonly folded: boolean;
  /** 7.2: whether its answer's keys apply (Fly shows the inbox). */
  readonly active: boolean;
  readonly onOpen: () => void;
  readonly onMarkSeen: () => void;
  readonly onNotYet: () => void;
}

/** The selected item, large (P2): its session, kind, place and age, then its whole reply or dialog, then its actions. */
function Detail({
  item,
  start,
  session,
  place,
  now,
  answers,
  folded,
  active,
  onOpen,
  onMarkSeen,
  onNotYet,
}: DetailProps) {
  const name = session === undefined ? 'A session' : sessionLabel(session);
  const pill = pillOf(item);
  const setup = item.kind === 'claude' && item.card.kind === 'setup-failed';
  const ended = item.kind === 'claude' && item.card.kind === 'turn-ended';
  return (
    <article
      className={`fly-detail-item fly-card-${pillClass(item)}`}
      aria-label={place === '' ? `${name}: ${pill}` : `${name}, ${place}: ${pill}`}
      data-fly-card={item.id}
    >
      <header className="fly-detail-head">
        <div className="fly-detail-title">
          {session !== undefined && <Light light={lightOf(session)} />}
          <b>{name}</b>
          <span className={`fly-pill fly-pill-${pillClass(item)}`}>{pill}</span>
        </div>
        <div className="fly-detail-where">
          {place !== '' && <span title={place}>{place}</span>}
          <span>{age(flyItemAtOf(item), now)}</span>
        </div>
      </header>
      <div className="fly-detail-body">
        <Started start={start} />
        {item.kind === 'claude' ? (
          <>
            <ClaudeCardBody card={item.card} />
            <FlyAnswer card={item.card} active={active && session !== undefined} />
          </>
        ) : (
          <WaitingPanel
            item={item.item}
            answers={answers}
            closed={session === undefined || !isRunning(session)}
          />
        )}
      </div>
      <footer className="fly-card-actions">
        <button
          type="button"
          className={item.kind === 'claude' ? 'primary' : undefined}
          disabled={session === undefined}
          onClick={onOpen}
        >
          <Key k="o" /> {setup ? 'Open Setup' : 'Open'}
        </button>
        {ended && (
          <button
            type="button"
            title="Its turn counts as looked at: the item goes, and the session's light turns Seen"
            disabled={session === undefined}
            onClick={onMarkSeen}
          >
            <Key k="s" /> Mark seen
          </button>
        )}
        {folded ? (
          <button type="button" onClick={() => void window.canopy.flyPick(item.id)}>
            Back to the queue
          </button>
        ) : (
          <button
            type="button"
            title="Later: it comes back by itself when its session does anything new"
            onClick={onNotYet}
          >
            <Key k="l" /> Not yet
          </button>
        )}
      </footer>
    </article>
  );
}

interface RailProps {
  readonly session: SessionEntry | undefined;
  readonly plans: readonly RepoPlan[];
  readonly batch: RepoBatch | undefined;
  readonly asking: ReadonlySet<string>;
  readonly nameOf: (sessionId: string) => string | undefined;
  /** Sprint 7.4 (P6): the session's repo's shadow count, and its name for the tooltip. */
  readonly shadow?: ShadowView | undefined;
  readonly repoName?: string | undefined;
}

/**
 * The context rail (P4): the selected session's plan item with its steps, its batch with each branch's state, the lead,
 * the mode and the train's state, then its PR, context and spend. A session in no batch, or on no plan item, says so.
 */
function Rail({ session, plans, batch, asking, nameOf, shadow, repoName }: RailProps) {
  if (session === undefined || session.canopy === true) {
    return (
      <aside className="fly-rail" aria-label="Context">
        <p className="fly-note">
          {session === undefined
            ? 'This session isn’t running.'
            : 'Canopy’s own session belongs to no repo: no plan item or batch.'}
        </p>
      </aside>
    );
  }
  const item = railItem(session, plans);
  const inBatch = railBatch(session, batch, asking, nameOf);
  const parts = usageParts(session.usage);
  const pr = session.usage?.pullRequest;
  return (
    <aside className="fly-rail" aria-label="Context">
      <section className="fly-rail-part" aria-label="Plan item">
        <h4>Plan item</h4>
        {item === undefined ? (
          <p className="fly-note">On no plan item.</p>
        ) : item.kind === 'sprint' ? (
          <>
            <div className="fly-rail-item">
              <b>{item.label}</b>
              {item.total > 0 && (
                <span className="fly-rail-count">
                  {item.done}/{item.total}
                </span>
              )}
            </div>
            {item.title !== undefined && (
              <div className="fly-rail-title">
                <Inline text={item.title} />
              </div>
            )}
            {item.total > 0 && (
              <span className="fly-bar" aria-hidden="true">
                <i style={{ width: `${String(Math.round((100 * item.done) / item.total))}%` }} />
              </span>
            )}
            {item.steps.length > 0 && (
              <ul className="fly-steps" aria-label="Steps">
                {item.steps.map((step, n) => (
                  <li key={n} className={step.done ? 'done' : undefined}>
                    <span className="fly-step-box" aria-label={step.done ? 'done' : 'to do'}>
                      {step.done ? '☑' : '☐'}
                    </span>
                    <span className="fly-step-text">
                      <Inline text={step.text} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <div className="fly-rail-item">
              <b>{item.label}</b>
            </div>
            <div className="fly-rail-title">
              <Inline text={item.text} />
            </div>
            {item.next !== '' && (
              <div className="fly-rail-next">
                Next: <Inline text={item.next} />
              </div>
            )}
          </>
        )}
      </section>
      <section className="fly-rail-part" aria-label="Batch">
        <h4>Batch</h4>
        {inBatch === undefined ? (
          <p className="fly-note">In no batch.</p>
        ) : (
          <>
            <ul className="fly-rail-branches">
              {inBatch.branches.map((b) => (
                <li key={b.branch} className={b.own ? 'own' : undefined}>
                  <span className="fly-rail-branch" title={b.branch}>
                    {b.item ?? b.branch}
                  </span>
                  <span className={`fly-state fly-state-${b.tone}`}>{b.state}</span>
                </li>
              ))}
            </ul>
            <div className="fly-rail-line">
              Lead: {inBatch.lead ?? 'none'} · {inBatch.mode}
            </div>
            {inBatch.train !== undefined && (
              <div className="fly-rail-line" title={inBatch.train.reason}>
                Train: {TRAIN_WORD[inBatch.train.state] ?? inBatch.train.state}
                <span className="fly-rail-reason"> · {inBatch.train.reason}</span>
              </div>
            )}
          </>
        )}
        {shadow !== undefined && <ShadowRail repoName={repoName ?? 'This repo'} view={shadow} />}
      </section>
      <section className="fly-rail-part" aria-label="Session">
        <h4>Session</h4>
        <div className="fly-rail-marks">
          {pr !== undefined && session.id !== undefined && (
            <PullRequestBadge sessionId={session.id} pr={pr} />
          )}
          {parts?.contextPercent !== undefined && (
            <span className="fly-rail-context">
              <ContextBar parts={parts} />
            </span>
          )}
          {parts?.cost !== undefined && <span className="fly-rail-cost">{parts.cost}</span>}
          {pr === undefined && parts === undefined && (
            <span className="fly-note">Nothing reported yet.</span>
          )}
        </div>
      </section>
    </aside>
  );
}

/** One line of the ticker (P6): its time, its session and place, and what happened. */
function TickerLine({
  line,
  repoName,
}: {
  readonly line: FlyLine;
  readonly repoName: string | undefined;
}) {
  // T7-7: two repos' sessions can share a name, and one repo's two worktrees: the line says where.
  const place = placeText(repoName, line.where);
  return (
    <li className={`fly-line fly-line-${line.kind}`}>
      <time dateTime={new Date(line.at).toISOString()}>{time(line.at)}</time>
      <span className="fly-line-name">{line.sessionName ?? ''}</span>
      {place !== '' && (
        <span className="fly-line-place" title={place}>
          {place}
        </span>
      )}
      <span className="fly-line-text">
        {line.by === 'lead' && (
          <span className="done-ok" aria-hidden="true">
            ✓{' '}
          </span>
        )}
        {line.text}
        {line.sender !== undefined && (
          <span className="fly-by"> · a message from {line.sender}</span>
        )}
        {line.by !== undefined && (
          <span className="fly-by"> · by {line.by === 'you' ? 'you' : 'the lead'}</span>
        )}
      </span>
    </li>
  );
}

export function FlyView({
  fly,
  waiting,
  answers,
  sessions,
  repos,
  batches,
  spendMarks,
  messages,
  hidden,
  onOpen,
  onOpenSetup,
  onMarkSeen,
  onOpenActivity,
  onClose,
  onRailMark,
  unseen,
}: Props) {
  const [repoFilter, setRepoFilter] = useState<string>();
  const [laterOpen, setLaterOpen] = useState(false);
  // P7: Canopy's session's drawer, closed by default.
  const [drawerOpen, setDrawerOpen] = useState(false);
  // P5, T7-35: the inbox or the overview, changed only by the user's keys and buttons. `picked` is the last view the
  // user picked, which Fly reopens on; `mode` is the one showing, set as Fly opens and on each pick.
  const [picked, setPicked] = useState<FlyMode>();
  const [mode, setMode] = useState<FlyMode>();
  const plans = usePlans(hidden);
  const now = useNow(hidden);
  const { queue, later } = flyQueue(fly.cards, waiting, fly.later);
  // T7-41: each session's marks as its sidebar card shows them, for the overview's tiles and the HUD.
  const marksOf = (s: SessionEntry): readonly SessionMark[] =>
    sessionMarks(s, { batches, waiting, unseen });
  const byId = new Map(sessions.filter((s) => s.id !== undefined).map((s) => [s.id, s]));
  const sessionOf = (item: FlyItem) => byId.get(flyItemSession(item));
  const repoName = (path: string | undefined) => repos.find((r) => r.path === path)?.name;
  const inRepo = (item: FlyItem) =>
    repoFilter === undefined || sessionOf(item)?.repoPath === repoFilter;
  const shownQueue = queue.filter(inRepo);
  const shownLater = later.filter(inRepo);
  const groups = inboxGroups(shownQueue, (id) => byId.get(id), repos);
  const laterIds = new Set(shownLater.map((i) => i.id));
  // The rows in the order they show: the queue's groups, then *Later*'s while its fold is open.
  const rows = [...groups.flatMap((g) => g.items), ...(laterOpen ? shownLater : [])];
  const order = rows.map((i) => i.id);

  // P2: the selection follows the list: the same row while it's there, else the next, else the one before.
  const [selection, setSelection] = useState<{
    readonly id: string | undefined;
    readonly order: readonly string[];
  }>({ id: undefined, order: [] });
  const selectedId = nextSelection(selection.order, selection.id, order);
  if (selectedId !== selection.id || selection.order.join('\n') !== order.join('\n'))
    setSelection({ id: selectedId, order });
  // Sprint 7.8 (P4): one focus, kept: the session focused in the overview is the selected item's, and the other way.
  const [focusKey, setFocusKey] = useState<string>();
  const select = (id: string | undefined) => {
    setSelection({ id, order });
    const row = rows.find((i) => i.id === id);
    const key = row === undefined ? undefined : sessionOf(row)?.key;
    if (key !== undefined) setFocusKey(key);
  };
  // P5, P8: the HUD on a session, its live terminal, and the view it was opened from, which Esc goes back to.
  /** T7-34: the HUD centre's scrolling body, for Shift+↑ and Shift+↓ (T7-36; `j` and `k` before). */
  const hudBody = useRef<HTMLDivElement>(null);
  /** T7-36: the overview's grown tile's scrolling body, which Shift+↑ and Shift+↓ scroll as they do the HUD's centre. */
  const popoutBody = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<{
    readonly centre: string;
    readonly live: boolean;
    readonly from: 'overview' | 'inbox';
  }>();
  // T7-15: Fly opens on the row selected when it closed, while that item still waits and shows; else on the first.
  const [wasHidden, setWasHidden] = useState(hidden);
  const [kept, setKept] = useState<string>();
  if (wasHidden !== hidden) {
    setWasHidden(hidden);
    if (hidden) {
      setKept(selectedId);
      setHud(undefined); // 7.8 (P4): Fly reopens on its view and focus, never the HUD or the live terminal
    } else {
      setSelection({ id: reopenSelection(kept, order), order });
      setMode(undefined); // T7-35: chosen again below, as Fly opens
    }
  }
  const selected = rows.find((i) => i.id === selectedId);

  // T7-35: the view is chosen as Fly opens, and then only a pick changes it.
  const view = mode ?? openingView(picked, shownQueue.length);
  if (mode === undefined) setMode(view);
  const overview = view === 'overview';
  const pick = (next: FlyMode) => {
    setPicked(next);
    setMode(next);
  };
  /** `i`, *Inbox*, *N later* (T7-16): the inbox, and *Later* open while nothing else waits or when asked for. */
  const showInbox = (openLater: boolean) => {
    pick('inbox');
    if (openLater || shownQueue.length === 0) setLaterOpen(true);
    // 7.8 (P4): the focused session's item selected, when it has one.
    const item = focusKey === undefined ? undefined : itemOf(focusKey);
    if (item !== undefined) setSelection({ id: item.id, order });
  };
  const canopy = sessions.find((s) => s.canopy === true && isRunning(s));
  const running = sessions.filter((s) => s.canopy !== true && isRunning(s));
  const shownRunning =
    repoFilter === undefined ? running : running.filter((s) => s.repoPath === repoFilter);
  const canopyReply = canopy?.id === undefined ? undefined : fly.replies[canopy.id];
  const asking = new Set(shownQueue.filter(blocks).map((i) => flyItemSession(i)));
  const nameOf = (id: string) => {
    const s = byId.get(id);
    return s === undefined ? undefined : sessionLabel(s);
  };

  // Sprint 7.8: the overview's order, its focus (the first tile when the focused session is gone), and the HUD's.
  const tileGroups = overviewRepos(repos, shownRunning, batches);
  const ordered = tileGroups.flatMap((r) => r.sessions);
  const focused = ordered.find((s) => s.key === focusKey) ?? ordered[0];
  const itemOf = (key: string) => rows.find((i) => sessionOf(i)?.key === key);
  /** P4: focuses a session, and selects its item in the inbox when it has one. */
  const focusSession = (key: string) => {
    setFocusKey(key);
    const item = itemOf(key);
    if (item !== undefined && (selected === undefined || sessionOf(selected)?.key !== key))
      setSelection({ id: item.id, order });
  };
  /** P5: the HUD on the focused session (the selected item's, from the inbox). */
  const openHud = (): boolean => {
    const inboxKey = selected === undefined ? undefined : sessionOf(selected)?.key;
    const key = overview ? focused?.key : (inboxKey ?? focused?.key);
    if (key === undefined || !ordered.some((s) => s.key === key)) return false;
    setHud({ centre: key, live: false, from: overview ? 'overview' : 'inbox' });
    return true;
  };
  /** `v`, *Overview* (P4): the overview, on the session whose item the inbox selects. */
  const showOverview = () => {
    const key = !overview && selected !== undefined ? sessionOf(selected)?.key : undefined;
    if (key !== undefined) setFocusKey(key);
    pick('overview');
  };
  // T7-24, T7-33: the rail marks the HUD's centre, else the overview's focused tile, as the sidebar marks the selected
  // session; nothing in the inbox. A layout effect, so the rail's mark moves in the same paint as the centre or focus.
  const marked = railMark(hidden, view, hud?.centre, focused?.key);
  useLayoutEffect(() => {
    onRailMark?.(marked);
    // onRailMark changes identity each render; the mark follows the centre or focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marked]);
  /** P9: up one level, to the view the HUD was opened from, on the session it showed. */
  const leaveHud = () => {
    if (hud === undefined) return;
    focusSession(hud.centre);
    setHud(undefined);
  };

  // T7-20: each card action is logged in *Activity* once its own call answered, with the key or click that gave it.
  const logged = (id: string, action: FlyCardAction, via: FlyVia) => () =>
    void window.canopy.flyLogAction(id, action, via);
  const openItem = (item: FlyItem, via: FlyVia) => {
    const session = sessionOf(item);
    if (session?.id === undefined) return;
    // T7-13: a turn's card goes in main, as the window's *seen* light comes only once the session rests.
    if (item.kind === 'claude' && item.card.kind === 'turn-ended')
      void window.canopy.flySeen(item.id).then(logged(item.id, 'open', via));
    else logged(item.id, 'open', via)();
    if (item.kind === 'claude' && item.card.kind === 'setup-failed') onOpenSetup(session.id);
    else onOpen(session.id);
  };
  const markSeen = (item: FlyItem, via: FlyVia) => {
    const session = sessionOf(item);
    if (session?.id === undefined || item.kind !== 'claude' || item.card.kind !== 'turn-ended')
      return;
    void window.canopy.flySeen(item.id).then(logged(item.id, 'seen', via)); // T7-13: whatever the session does now
    onMarkSeen(session.id);
  };
  const notYet = (item: FlyItem, via: FlyVia) => {
    if (laterIds.has(item.id)) return;
    void window.canopy.flyNotYet(item.id).then(logged(item.id, 'not-yet', via));
  };
  /** Sprint 7.8 (P9): `o` on the focused or centred session: its item's *Open* when it has one, else the session. */
  const openSession = (key: string) => {
    const item = itemOf(key);
    if (item !== undefined) {
      openItem(item, 'key');
      return;
    }
    const id = ordered.find((s) => s.key === key)?.id;
    if (id !== undefined) onOpen(id);
  };
  /** Sprint 7.8 (P7): the HUD's centre counts as looking, as *Open* does: its *turn ended* item is seen. */
  const looked = (sessionId: string) => {
    const card = fly.cards.find((c) => c.sessionId === sessionId && c.kind === 'turn-ended');
    if (card !== undefined) void window.canopy.flySeen(card.id);
    onMarkSeen(sessionId);
  };
  /**
   * Sprint 7.8: the HUD's keys (P5, P8), and the overview's arrows, `o` and Enter (P2, P5, P9). True when the key was
   * Fly's; the live terminal's keys are the session's.
   */
  const focusKeys = (event: KeyboardEvent): boolean => {
    // T7-36: a Shift+arrow is no arrow, so it never moves the focus; Shift+↑ and Shift+↓ scroll.
    const direction = arrowOf(event);
    const scroll = scrollOf(event);
    if (hud !== undefined) {
      if (hud.live) return false;
      if (scroll !== undefined) {
        scrollBody(hudBody.current, scroll);
        return true;
      }
      if (direction !== undefined) {
        const steps = ordered.map((s) => ({ key: s.key, repo: s.repoPath }));
        setHud({ ...hud, centre: hudStep(steps, hud.centre, direction) });
        return true;
      }
      switch (event.key) {
        case 't':
          setHud({ ...hud, live: true });
          return true;
        case 'o':
          openSession(hud.centre);
          return true;
        case 'v':
          leaveHud();
          showOverview();
          return true;
        case 'i':
          leaveHud();
          showInbox(false);
          return true;
        default:
          return false;
      }
    }
    if (event.key === 'Enter') {
      // A button's own Enter stays the button's; an inbox row's opens the HUD on its item's session.
      const target = event.target instanceof HTMLElement ? event.target : undefined;
      const button = target?.closest('button, a, summary');
      if (button !== null && button !== undefined && !button.classList.contains('fly-row'))
        return false;
      return openHud();
    }
    if (!overview) return false;
    if (scroll !== undefined) {
      scrollBody(popoutBody.current, scroll);
      return true;
    }
    if (direction !== undefined) {
      // T7-25: by the tiles' places with none grown, so the room the focused tile makes never moves an arrow's target.
      const plain = plainBoxes(
        tileGroups.map((g) => g.sessions.map((s) => s.key)),
        overviewColumns(document),
      );
      const to = moveFocus(plain, focused?.key, direction);
      if (to !== undefined) focusSession(to);
      return true;
    }
    if (event.key === 'o' && focused !== undefined) {
      openSession(focused.key);
      return true;
    }
    return false;
  };

  // P8: the selected row scrolls into view.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hidden || selectedId === undefined) return;
    listRef.current
      ?.querySelector(`[data-fly-row="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [hidden, selectedId, overview]);

  // P8: Fly's keys, while it shows and focus isn't in a text field.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (inTextField(event.target)) return;
      event.preventDefault();
      if (drawerOpen) setDrawerOpen(false);
      else if (hud !== undefined)
        leaveHud(); // 7.8, P9
      else onClose();
      return;
    }
    if (inTextField(event.target)) return;
    // Sprint 7.8: the HUD's keys and the overview's arrows first; in the HUD, the inbox's keys don't apply.
    if (focusKeys(event)) {
      event.preventDefault();
      return;
    }
    if (hud !== undefined && event.key !== 'c') return;
    // T7-36: a Shift+arrow never moves the inbox's selection either.
    if (event.shiftKey && event.key.startsWith('Arrow')) return;
    const inbox = !overview;
    switch (event.key) {
      case 'j':
      case 'ArrowDown':
        if (!inbox) return;
        select(stepSelection(order, selectedId, 1));
        break;
      case 'k':
      case 'ArrowUp':
        if (!inbox) return;
        select(stepSelection(order, selectedId, -1));
        break;
      case 'o':
        if (!inbox || selected === undefined) return;
        openItem(selected, 'key');
        break;
      case 's':
        if (!inbox || selected === undefined) return;
        markSeen(selected, 'key');
        break;
      case 'l':
        if (!inbox || selected === undefined) return;
        notYet(selected, 'key');
        break;
      case 'v':
        showOverview();
        break;
      case 'i':
        showInbox(false);
        break;
      case 'c':
        if (canopy?.id === undefined) return;
        setDrawerOpen(!drawerOpen);
        break;
      default:
        return;
    }
    event.preventDefault();
  });
  useEffect(() => {
    if (hidden) return;
    const listener = (event: KeyboardEvent) => {
      onKey(event);
    };
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
    };
  }, [hidden]);

  const selectedSession = selected === undefined ? undefined : sessionOf(selected);
  const ticker = tickerLines(fly.feed, repoFilter);
  return (
    <div className="settings-overlay fly-view" role="region" aria-label="Fly" hidden={hidden}>
      <header className="fly-head">
        <h2>Fly</h2>
        <span className="fly-sub" data-testid="fly-waiting">
          {shownQueue.length} {shownQueue.length === 1 ? 'waits' : 'wait'} on you
          {shownLater.length > 0 && (
            <>
              {' · '}
              <button
                type="button"
                className="fly-link"
                title="Show what waits later"
                onClick={() => {
                  showInbox(true);
                }}
              >
                {shownLater.length} later
              </button>
            </>
          )}
        </span>
        {/* 7.2 (P12): the answering hooks that wait, and the oldest's wait. */}
        {hooksLine(fly.hooks, now) !== undefined && (
          <span className="fly-sub fly-hooks" data-testid="fly-hooks">
            {hooksLine(fly.hooks, now)}
          </span>
        )}
        <span className="fly-switch" role="group" aria-label="View">
          <button
            type="button"
            aria-pressed={!overview}
            onClick={() => {
              showInbox(false);
            }}
          >
            <Key k="i" /> Inbox
          </button>
          <button
            type="button"
            aria-pressed={overview}
            onClick={() => {
              showOverview();
            }}
          >
            <Key k="v" /> Overview
          </button>
        </span>
        <label className="fly-filter">
          <span className="visually-hidden">Repo</span>
          <select
            aria-label="Show the repo"
            value={repoFilter ?? ''}
            onChange={(event) => {
              setRepoFilter(event.target.value === '' ? undefined : event.target.value);
            }}
          >
            <option value="">All repos</option>
            {repos.map((r) => (
              <option key={r.path} value={r.path}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <AllToManual count={semiAutoRepos(batches).length} />
        <button
          type="button"
          className="fly-drawer-toggle"
          aria-pressed={drawerOpen}
          disabled={canopy?.id === undefined}
          title={canopy?.id === undefined ? 'Canopy’s session isn’t running' : undefined}
          onClick={() => {
            setDrawerOpen(!drawerOpen);
          }}
        >
          <Key k="c" /> Canopy’s session
        </button>
        <button type="button" className="fly-close" aria-label="Close Fly" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="fly-body">
        {hud !== undefined ? (
          <FlyHud
            order={ordered}
            repos={repos}
            centre={hud.centre}
            live={hud.live}
            plans={plans}
            replies={fly.replies}
            cards={fly.cards}
            starts={fly.starts}
            batches={batches}
            now={now}
            messages={messages}
            onCentre={(key) => {
              setHud({ ...hud, centre: key, live: false });
            }}
            onLive={(on) => {
              setHud({ ...hud, live: on });
            }}
            onLooked={looked}
            bodyRef={hudBody}
            marksOf={marksOf}
            spendMarks={spendMarks}
            onOpenSetup={onOpenSetup}
            canopyKey={canopy?.id !== undefined} // T7-58
          />
        ) : overview ? (
          <>
            {shownQueue.length === 0 && (
              <p className="fly-all-clear">
                Nothing waits on you.
                {shownLater.length > 0 && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="fly-link"
                      onClick={() => {
                        showInbox(true);
                      }}
                    >
                      {shownLater.length} later
                    </button>
                  </>
                )}
              </p>
            )}
            <Overview
              repos={repos}
              running={shownRunning}
              plans={plans}
              batches={batches}
              spendMarks={spendMarks}
              replies={fly.replies}
              cards={fly.cards}
              starts={fly.starts}
              now={now}
              messages={messages}
              focus={focused?.key}
              active={!hidden}
              onFocus={focusSession}
              onOpen={onOpen}
              bodyRef={popoutBody}
              marksOf={marksOf}
              onOpenSetup={onOpenSetup}
            />
          </>
        ) : (
          <>
            <section className="fly-inbox" aria-label="Waiting on you" ref={listRef}>
              {groups.length === 0 && <p className="fly-empty">Nothing waits on you.</p>}
              {groups.map((group) => (
                <div key={group.repoPath ?? group.name} className="fly-group">
                  <h3 className="fly-repo-head">
                    {group.name}
                    {group.repoPath !== undefined && (
                      <>
                        <SpendMark repoName={group.name} mark={spendMarks.get(group.repoPath)} />
                        <ModeChip repoName={group.name} batch={batches.get(group.repoPath)} />
                      </>
                    )}
                    <span className="fly-col-count">{group.items.length}</span>
                  </h3>
                  {group.items.map((item) => (
                    <InboxRow
                      key={item.id}
                      item={item}
                      session={sessionOf(item)}
                      selected={item.id === selectedId}
                      now={now}
                      onSelect={() => {
                        select(item.id);
                      }}
                    />
                  ))}
                </div>
              ))}
              {shownLater.length > 0 && (
                <div className="fly-later">
                  <button
                    type="button"
                    className="fly-later-toggle"
                    aria-expanded={laterOpen}
                    onClick={() => {
                      setLaterOpen(!laterOpen);
                    }}
                  >
                    <span aria-hidden="true">{laterOpen ? '▾' : '▸'}</span> Later{' '}
                    <span className="fly-col-count">{shownLater.length}</span>
                  </button>
                  {laterOpen &&
                    shownLater.map((item) => (
                      <InboxRow
                        key={item.id}
                        item={item}
                        session={sessionOf(item)}
                        selected={item.id === selectedId}
                        now={now}
                        onSelect={() => {
                          select(item.id);
                        }}
                      />
                    ))}
                </div>
              )}
            </section>
            <section className="fly-detail" aria-label="Selected">
              {selected === undefined ? (
                <p className="fly-empty">Select a row.</p>
              ) : (
                <Detail
                  key={selected.id}
                  item={selected}
                  start={startOf(selected, fly.starts)}
                  session={selectedSession}
                  place={
                    selectedSession === undefined || selectedSession.canopy === true
                      ? ''
                      : placeText(repoName(selectedSession.repoPath), sessionWhere(selectedSession))
                  }
                  now={now}
                  answers={answers}
                  folded={laterIds.has(selected.id)}
                  active={!hidden && !overview}
                  onOpen={() => {
                    openItem(selected, 'click');
                  }}
                  onMarkSeen={() => {
                    markSeen(selected, 'click');
                  }}
                  onNotYet={() => {
                    notYet(selected, 'click');
                  }}
                />
              )}
            </section>
            {selected !== undefined && (
              <Rail
                session={selectedSession}
                plans={plans}
                batch={
                  selectedSession === undefined ? undefined : batches.get(selectedSession.repoPath)
                }
                asking={asking}
                nameOf={nameOf}
                shadow={
                  selectedSession === undefined ? undefined : fly.shadow?.[selectedSession.repoPath]
                }
                repoName={
                  selectedSession === undefined ? undefined : repoName(selectedSession.repoPath)
                }
              />
            )}
          </>
        )}
        {drawerOpen && canopy?.id !== undefined && (
          <aside className="fly-drawer" aria-label="Canopy's session">
            <div className="fly-drawer-head">
              <Light light={lightOf(canopy)} />
              <b>Canopy’s session</b>
              <span className="fly-sub">· every repo</span>
              <button
                type="button"
                className="fly-drawer-open"
                onClick={() => {
                  if (canopy.id !== undefined) onOpen(canopy.id);
                }}
              >
                Open
              </button>
              <button
                type="button"
                aria-label="Close Canopy’s session"
                onClick={() => {
                  setDrawerOpen(false);
                }}
              >
                ×
              </button>
            </div>
            <div className="fly-drawer-body">
              {canopyReply === undefined || canopyReply === '' ? (
                <span className="fly-note">No reply yet. Open it to type to Canopy.</span>
              ) : (
                <Markdown text={canopyReply} />
              )}
            </div>
          </aside>
        )}
      </div>
      {hud === undefined && <ViewKeys overview={overview} canopy={canopy?.id !== undefined} />}
      <footer className="fly-ticker" aria-label="Ticker">
        <ol className="fly-lines">
          {ticker.length === 0 && <li className="fly-note">Nothing new.</li>}
          {ticker.map((line) => (
            <TickerLine key={line.id} line={line} repoName={repoName(line.repoPath)} />
          ))}
        </ol>
        <button type="button" className="fly-link fly-activity" onClick={onOpenActivity}>
          Activity →
        </button>
      </footer>
    </div>
  );
}
