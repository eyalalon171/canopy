/**
 * Fly (sprint 7.1, P8): one page of everything that waits on the user, laid out as P1's pick C. The queue of cards, the
 * sessions with their plan progress and last replies, and the feed are three columns. Canopy's own session sits in a
 * drawer under them. Over the session pane as *Activity* is, and kept mounted once opened, so its scroll, filter and
 * open fold stay across a switch. It never takes focus. Every text is shown as text.
 */
import { useEffect, useState } from 'react';

import type { FlyCard, FlyLine, FlySnapshot } from '../../shared/fly';
import type { RepoBatch } from '../../shared/batch';
import { DONE_KEEP_MS, type DoneAsk } from '../../shared/modes';
import type { RepoPlan } from '../../shared/plan';
import { Light } from './Light';
import { AllToManual, ModeChip, semiAutoRepos } from './ModeViews';
import { SpendMark } from './SpendMark';
import type { SpendMark as Spend } from '../../shared/project-settings';
import { lightOf, sessionLabel, isRunning, type SessionEntry } from './model';
import {
  age,
  cardKind,
  EMPTY_FLY,
  withLine,
  withQueue,
  feedFor,
  flyItemSession,
  flyQueue,
  placeText,
  plainText,
  progressOf,
  sessionWhere,
  suggestionLines,
  type FlyItem,
} from './fly-view';
import { WaitingPanel, type WaitingAnswers } from './WaitingPanel';
import { doneOutOfView, withSeen, type Waiting, type WaitingSession } from './waiting';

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
  readonly hidden: boolean;
  /** Goes to the session: its Claude tab, where its dialog or its dock is, the two shown together. */
  readonly onOpen: (sessionId: string) => void;
  /** Goes to the session's *Setup* tab. */
  readonly onOpenSetup: (sessionId: string) => void;
  /** T7-10: a *turn ended* card's *Mark seen*: the session's turn counts as looked at, as a look at it does. */
  readonly onMarkSeen: (sessionId: string) => void;
  readonly onClose: () => void;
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

function time(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function ClaudeCardBody({ card }: { readonly card: FlyCard }) {
  if (card.kind === 'turn-ended') {
    return card.reply === undefined || card.reply === '' ? (
      <p className="fly-note">Its turn ended with no reply.</p>
    ) : (
      <div className="fly-reply">{card.reply}</div>
    );
  }
  if (card.kind === 'setup-failed') {
    return (
      <p className="fly-note">
        Its setup script failed or couldn’t start. Its first command waits, typed and unsent.
      </p>
    );
  }
  const dialog = card.dialog;
  const cut = card.cut === true && (
    <p className="fly-note fly-cut">Cut at 64 KiB: Open shows it whole in its terminal.</p>
  );
  switch (dialog?.kind) {
    case undefined:
      return <p className="fly-note">It waits on you in its terminal.</p>;
    case 'permission': {
      const offers = suggestionLines(dialog.suggestions);
      return (
        <>
          <div className="fly-card-title">{dialog.tool}</div>
          <pre className="fly-code">{dialog.input}</pre>
          {cut}
          {offers.length > 0 && (
            <div className="fly-offers">
              <span className="fly-offers-label">
                Claude offers, with <em>don’t ask again</em>:
              </span>
              <ul>
                {offers.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      );
    }
    case 'question':
      return (
        <>
          {dialog.questions.map((q, n) => (
            <div key={n} className="fly-question">
              {q.header !== undefined && <span className="fly-question-header">{q.header}</span>}
              <div className="fly-card-title">{q.question}</div>
              <ul className="fly-options">
                {q.options.map((o) => (
                  <li key={o.label}>
                    <span aria-hidden="true">{q.multiSelect ? '☐ ' : '○ '}</span>
                    {o.label}
                    {o.description !== undefined && (
                      <small className="fly-option-description"> · {o.description}</small>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {cut}
        </>
      );
    case 'plan':
      return (
        <>
          <div className="fly-card-title">A plan to approve</div>
          <pre className="fly-code fly-plan">{dialog.plan}</pre>
          {cut}
        </>
      );
  }
}

interface CardProps {
  readonly item: FlyItem;
  readonly session: SessionEntry | undefined;
  /** `repo › worktree` (T7-7), as the sidebar groups the session; empty for Canopy's own. */
  readonly place: string;
  readonly now: number;
  readonly answers: WaitingAnswers;
  readonly folded: boolean;
  readonly onOpen: (sessionId: string) => void;
  readonly onOpenSetup: (sessionId: string) => void;
  readonly onMarkSeen: (sessionId: string) => void;
}

function FlyCardView({
  item,
  session,
  place,
  now,
  answers,
  folded,
  onOpen,
  onOpenSetup,
  onMarkSeen,
}: CardProps) {
  const sessionId = flyItemSession(item);
  const name = session === undefined ? 'A session' : sessionLabel(session);
  const kind =
    item.kind === 'claude'
      ? cardKind(item.card)
      : item.item.kind === 'ask'
        ? 'asks you'
        : item.item.kind === 'held'
          ? 'message'
          : 'messages';
  const kindClass =
    item.kind === 'canopy'
      ? 'canopy'
      : item.card.kind === 'turn-ended'
        ? 'ended'
        : item.card.kind === 'setup-failed'
          ? 'setup'
          : 'needs';
  const at = item.kind === 'claude' ? item.card.at : undefined;
  const setup = item.kind === 'claude' && item.card.kind === 'setup-failed';
  const ended = item.kind === 'claude' && item.card.kind === 'turn-ended';
  return (
    <article
      className={`fly-card fly-card-${kindClass}`}
      aria-label={place === '' ? `${name}: ${kind}` : `${name}, ${place}: ${kind}`}
      data-fly-card={item.id}
    >
      {/* T7-7: two repos each have a *Session 1*: the card says where, as the sidebar's repo and worktree titles. */}
      {place !== '' && (
        <div className="fly-card-place" title={place}>
          {place}
        </div>
      )}
      <div className="fly-card-meta">
        {session !== undefined && <Light light={lightOf(session)} />}
        <b>{name}</b>
        {at !== undefined && <span>· {age(at, now)}</span>}
        <span className="fly-card-kind">{kind}</span>
      </div>
      {item.kind === 'claude' ? (
        <ClaudeCardBody card={item.card} />
      ) : (
        <WaitingPanel
          item={item.item}
          answers={answers}
          closed={session === undefined || !isRunning(session)}
        />
      )}
      <div className="fly-card-actions">
        <button
          type="button"
          className={item.kind === 'claude' ? 'primary' : undefined}
          disabled={session === undefined}
          onClick={() => {
            // T7-13: the card goes in main, as the window's *seen* light comes only once the session rests.
            if (ended) void window.canopy.flySeen(item.id);
            if (setup) onOpenSetup(sessionId);
            else onOpen(sessionId);
          }}
        >
          {setup ? 'Open Setup' : 'Open'}
        </button>
        {ended && (
          <button
            type="button"
            title="Its turn counts as looked at: the card goes, and the session's light turns Seen"
            disabled={session === undefined}
            onClick={() => {
              void window.canopy.flySeen(item.id); // T7-13: whatever the session does now
              onMarkSeen(sessionId);
            }}
          >
            Mark seen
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
            onClick={() => void window.canopy.flyNotYet(item.id)}
          >
            Not yet
          </button>
        )}
      </div>
    </article>
  );
}

function FeedLine({
  line,
  repoName,
}: {
  readonly line: FlyLine;
  readonly repoName: string | undefined;
}) {
  // T7-7: two repos' sessions can share a name, and one repo's two worktrees: the line says where, under the name.
  const place = placeText(repoName, line.where);
  return (
    <li className={`fly-line fly-line-${line.kind}`}>
      <time dateTime={new Date(line.at).toISOString()}>{time(line.at)}</time>
      <span className="fly-line-who">
        <span className="fly-line-name">{line.sessionName ?? ''}</span>
        {place !== '' && (
          <span className="fly-line-place" title={place}>
            {place}
          </span>
        )}
      </span>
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
  hidden,
  onOpen,
  onOpenSetup,
  onMarkSeen,
  onClose,
}: Props) {
  const [repoFilter, setRepoFilter] = useState<string>();
  const [laterOpen, setLaterOpen] = useState(false);
  // Layout C's drawer folds to its title line, kept while the page is mounted (P8).
  const [drawerOpen, setDrawerOpen] = useState(true);
  const plans = usePlans(hidden);
  const now = useNow(hidden);
  const { queue, later } = flyQueue(fly.cards, waiting, fly.later);
  const byId = new Map(sessions.filter((s) => s.id !== undefined).map((s) => [s.id, s]));
  const repoName = (path: string | undefined) => repos.find((r) => r.path === path)?.name;
  const inRepo = (item: FlyItem) =>
    repoFilter === undefined || byId.get(flyItemSession(item))?.repoPath === repoFilter;
  const card = (item: FlyItem, folded: boolean) => {
    const session = byId.get(flyItemSession(item));
    return (
      <FlyCardView
        key={item.id}
        item={item}
        session={session}
        place={
          session === undefined || session.canopy === true
            ? ''
            : placeText(repoName(session.repoPath), sessionWhere(session))
        }
        now={now}
        answers={answers}
        folded={folded}
        onOpen={onOpen}
        onOpenSetup={onOpenSetup}
        onMarkSeen={onMarkSeen}
      />
    );
  };
  const shownQueue = queue.filter(inRepo);
  const shownLater = later.filter(inRepo);
  const canopy = sessions.find((s) => s.canopy === true && isRunning(s));
  const running = sessions.filter((s) => s.canopy !== true && isRunning(s));
  const shownRepos = repos.filter(
    (r) =>
      (repoFilter === undefined || r.path === repoFilter) &&
      running.some((s) => s.repoPath === r.path),
  );
  const canopyReply = canopy?.id === undefined ? undefined : fly.replies[canopy.id];
  return (
    <div
      className="settings-overlay fly-view"
      role="region"
      aria-label="Fly"
      hidden={hidden}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) onClose();
      }}
    >
      <header className="fly-head">
        <h2>Fly</h2>
        <span className="fly-sub">
          {shownQueue.length} {shownQueue.length === 1 ? 'waits' : 'wait'} on you
          {shownLater.length > 0 ? ` · ${String(shownLater.length)} later` : ''}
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
        <button type="button" className="fly-close" aria-label="Close Fly" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="fly-cols">
        <section className="fly-col fly-queue" aria-label="Waiting on you">
          <h3 className="fly-col-head">
            Waiting on you <span className="fly-col-count">{shownQueue.length}</span>
          </h3>
          <div className="fly-scroll">
            {shownQueue.length === 0 && <p className="fly-empty">Nothing waits on you.</p>}
            {shownQueue.map((item) => card(item, false))}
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
                {laterOpen && shownLater.map((item) => card(item, true))}
              </div>
            )}
          </div>
        </section>
        <section className="fly-col fly-sessions" aria-label="Sessions">
          <h3 className="fly-col-head">Sessions</h3>
          <div className="fly-scroll">
            {shownRepos.length === 0 && <p className="fly-empty">No session runs.</p>}
            {shownRepos.map((repo) => (
              <div key={repo.path} className="fly-repo">
                <div className="fly-repo-head">
                  {repo.name}
                  <SpendMark repoName={repo.name} mark={spendMarks.get(repo.path)} />
                  <ModeChip repoName={repo.name} batch={batches.get(repo.path)} />
                </div>
                {running
                  .filter((s) => s.repoPath === repo.path)
                  .map((s) => {
                    const progress = progressOf(s, plans);
                    // T7-8: the reply's words, its Markdown's marks dropped; the style clamps it at a whole line.
                    const reply = s.id === undefined ? undefined : fly.replies[s.id];
                    const shown = reply === undefined ? '' : plainText(reply);
                    return (
                      <button
                        type="button"
                        key={s.key}
                        className="fly-session"
                        title="Open this session"
                        onClick={() => {
                          if (s.id !== undefined) onOpen(s.id);
                        }}
                      >
                        <span className="fly-session-top">
                          <Light light={lightOf(s)} />
                          <span className="fly-session-name">{sessionLabel(s)}</span>
                          {s.branch !== undefined && <span className="fly-branch">{s.branch}</span>}
                        </span>
                        {progress !== undefined && (
                          <span className="fly-progress">
                            {progress.label}
                            {progress.progress !== undefined && progress.progress.total > 0 && (
                              <>
                                <span className="fly-bar" aria-hidden="true">
                                  <i
                                    style={{
                                      width: `${String(
                                        Math.round(
                                          (100 * progress.progress.done) / progress.progress.total,
                                        ),
                                      )}%`,
                                    }}
                                  />
                                </span>
                                {progress.progress.done}/{progress.progress.total}
                              </>
                            )}
                            {progress.text !== undefined && (
                              <span className="fly-progress-text">{progress.text}</span>
                            )}
                          </span>
                        )}
                        {shown !== '' && <span className="fly-last-reply">{shown}</span>}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </section>
        <section className="fly-col fly-feed" aria-label="Feed">
          <h3 className="fly-col-head">Feed</h3>
          <ol className="fly-scroll fly-lines">
            {feedFor(fly.feed, repoFilter).map((line) => (
              <FeedLine key={line.id} line={line} repoName={repoName(line.repoPath)} />
            ))}
          </ol>
        </section>
      </div>
      {canopy?.id !== undefined && (
        <section
          className={drawerOpen ? 'fly-drawer' : 'fly-drawer folded'}
          aria-label="Canopy's session"
        >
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
              aria-expanded={drawerOpen}
              onClick={() => {
                setDrawerOpen(!drawerOpen);
              }}
            >
              {drawerOpen ? 'Hide' : 'Show'}
            </button>
          </div>
          {drawerOpen && (
            <div className="fly-drawer-body">
              {canopyReply === undefined || canopyReply === '' ? (
                <span className="fly-note">No reply yet. Open it to type to Canopy.</span>
              ) : (
                canopyReply
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
