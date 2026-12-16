/**
 * Fly (sprint 7.1, P8; sprint 7.7, the Fly inbox brief): one page for acting on what waits on the user. An inbox of
 * what waits, grouped by repo, a large detail of the selected item and a context rail with its plan item, batch and
 * train; the overview of every session when nothing waits, or on `v`; a one-line ticker of the feed; Canopy's session
 * in a drawer. Over the session pane as *Activity* is, and kept mounted once opened, so its selection, filter and open
 * fold stay across a switch. Keyboard first (P8), while focus isn't in a text field. Every text is shown as text, a
 * reply's Markdown built as elements (P3), never as HTML.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { FlyCard, FlyLine, FlySnapshot, FlyTurnStart } from '../../shared/fly';
import type { FlyCardAction, FlyVia } from '../../shared/fly'; // T7-20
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
  lastLine,
  nextSelection,
  overviewRepos,
  pillOf,
  placeText,
  progressOf,
  railBatch,
  railItem,
  reopenSelection,
  sessionWhere,
  settledMode,
  showsOverview,
  startedBy,
  startOf,
  stepSelection,
  suggestionLines,
  summaryOf,
  tickerLines,
  type FlyItem,
  type FlyMode,
} from './fly-view';
import { Inline, Markdown } from './markdown';
import { ArtifactBadge, ContextBar, PullRequestBadge } from './session-badges';
import { WaitingPanel, type WaitingAnswers } from './WaitingPanel';
import { FlyAnswer } from './FlyAnswer'; // 7.2
import { hooksLine } from './fly-answer'; // 7.2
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
  /** Sprint 7.7 (P6): the ticker's *Activity →*, as *Activity*'s own button opens it. */
  readonly onOpenActivity: () => void;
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

export function time(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function ClaudeCardBody({ card }: { readonly card: FlyCard }) {
  if (card.kind === 'turn-ended') {
    return card.reply === undefined || card.reply === '' ? (
      <p className="fly-note">Its turn ended with no reply.</p>
    ) : (
      <Markdown className="fly-reply" text={card.reply} />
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
          {/* 7.2: with an answer, the offers are its buttons. */}
          {offers.length > 0 && card.offer === undefined && (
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
      // 7.2: with an answer, its options are the answer's own (FlyAnswer).
      if (card.offer !== undefined) return <>{cut}</>;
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
          <Markdown className="fly-plan" text={dialog.plan} />
          {cut}
        </>
      );
  }
}

/** What a key is for, on its button (P8). */
function Key({ k }: { readonly k: string }) {
  return (
    <kbd className="fly-key" aria-hidden="true">
      {k}
    </kbd>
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
          {setup ? 'Open Setup' : 'Open'} <Key k="o" />
        </button>
        {ended && (
          <button
            type="button"
            title="Its turn counts as looked at: the item goes, and the session's light turns Seen"
            disabled={session === undefined}
            onClick={onMarkSeen}
          >
            Mark seen <Key k="s" />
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
            Not yet <Key k="l" />
          </button>
        )}
      </footer>
    </article>
  );
}

const TRAIN_WORD: Readonly<Record<string, string>> = {
  building: 'building',
  conflict: 'conflict',
  built: 'built',
  gating: 'gating',
  passed: 'passed',
  failed: 'failed',
  merging: 'merging',
  merged: 'merged',
};

interface RailProps {
  readonly session: SessionEntry | undefined;
  readonly plans: readonly RepoPlan[];
  readonly batch: RepoBatch | undefined;
  readonly asking: ReadonlySet<string>;
  readonly nameOf: (sessionId: string) => string | undefined;
}

/**
 * The context rail (P4): the selected session's plan item with its steps, its batch with each branch's state, the lead,
 * the mode and the train's state, then its PR, context and spend. A session in no batch, or on no plan item, says so.
 */
function Rail({ session, plans, batch, asking, nameOf }: RailProps) {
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

interface OverviewProps {
  readonly repos: readonly Repo[];
  readonly running: readonly SessionEntry[];
  readonly plans: readonly RepoPlan[];
  readonly batches: ReadonlyMap<string, RepoBatch>;
  readonly spendMarks: ReadonlyMap<string, Spend>;
  readonly replies: Readonly<Record<string, string>>;
  readonly onOpen: (sessionId: string) => void;
}

/**
 * The overview (P5): every running session as a tile, under its repo, whose heading carries its batch's branches as
 * small bars and the train's state. A tile's click opens its session as *Open* does.
 */
function Overview({ repos, running, plans, batches, spendMarks, replies, onOpen }: OverviewProps) {
  const view = overviewRepos(repos, running, batches);
  return (
    <section className="fly-overview" aria-label="Overview">
      {view.length === 0 && <p className="fly-empty">No session runs.</p>}
      {view.map(({ repo, sessions, bars, train }) => (
        <div key={repo.path} className="fly-repo">
          <div className="fly-repo-head">
            {repo.name}
            <SpendMark repoName={repo.name} mark={spendMarks.get(repo.path)} />
            <ModeChip repoName={repo.name} batch={batches.get(repo.path)} />
            {bars.length > 0 && (
              <span className="fly-bars" aria-label={`${repo.name}'s batch`}>
                {bars.map((b) => (
                  <i key={b.branch} className={`fly-state-${b.tone}`} title={b.label} />
                ))}
              </span>
            )}
            {train !== undefined && (
              <span className="fly-train" title={train.reason}>
                train {TRAIN_WORD[train.state] ?? train.state}
              </span>
            )}
          </div>
          <div className="fly-tiles">
            {sessions.map((s) => {
              const progress = progressOf(s, plans);
              const line = lastLine(s.id === undefined ? undefined : replies[s.id]);
              const parts = usageParts(s.usage);
              const pr = s.usage?.pullRequest;
              return (
                <article
                  key={s.key}
                  className="fly-tile"
                  aria-label={sessionLabel(s)}
                  data-session-key={s.key}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('button') !== null) return;
                    if (s.id !== undefined) onOpen(s.id);
                  }}
                >
                  <div className="fly-session-top">
                    <Light light={lightOf(s)} />
                    <button
                      type="button"
                      className="fly-tile-name"
                      title="Open this session"
                      onClick={() => {
                        if (s.id !== undefined) onOpen(s.id);
                      }}
                    >
                      {sessionLabel(s)}
                    </button>
                    {s.branch !== undefined && <span className="fly-branch">{s.branch}</span>}
                  </div>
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
                  {line !== '' && (
                    <span className="fly-last-reply" title={line}>
                      {line}
                    </span>
                  )}
                  {(parts?.contextPercent !== undefined ||
                    pr !== undefined ||
                    s.artifact !== undefined) && (
                    <div className="fly-tile-marks">
                      {parts?.contextPercent !== undefined && (
                        <span className="fly-tile-context">
                          <ContextBar parts={parts} />
                        </span>
                      )}
                      {pr !== undefined && s.id !== undefined && (
                        <PullRequestBadge sessionId={s.id} pr={pr} />
                      )}
                      {s.artifact !== undefined && s.id !== undefined && (
                        <ArtifactBadge sessionId={s.id} artifact={s.artifact} />
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </section>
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
  hidden,
  onOpen,
  onOpenSetup,
  onMarkSeen,
  onOpenActivity,
  onClose,
}: Props) {
  const [repoFilter, setRepoFilter] = useState<string>();
  const [laterOpen, setLaterOpen] = useState(false);
  // P7: Canopy's session's drawer, closed by default.
  const [drawerOpen, setDrawerOpen] = useState(false);
  // P5: the overview, on `v` while things wait; it shows by itself when nothing does, unless the inbox is asked for
  // to reach what *Later* holds (T7-16).
  const [mode, setMode] = useState<FlyMode>('auto');
  const plans = usePlans(hidden);
  const now = useNow(hidden);
  const { queue, later } = flyQueue(fly.cards, waiting, fly.later);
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
  const select = (id: string | undefined) => {
    setSelection({ id, order });
  };
  // T7-15: Fly opens on the row selected when it closed, while that item still waits and shows; else on the first.
  const [wasHidden, setWasHidden] = useState(hidden);
  const [kept, setKept] = useState<string>();
  if (wasHidden !== hidden) {
    setWasHidden(hidden);
    if (hidden) setKept(selectedId);
    else setSelection({ id: reopenSelection(kept, order), order });
  }
  const selected = rows.find((i) => i.id === selectedId);

  const settled = settledMode(mode, shownQueue.length, shownLater.length);
  if (settled !== mode) setMode(settled);
  const overview = showsOverview(settled, shownQueue.length, shownLater.length);
  /** `i`, *Inbox*, *N later* (T7-16): the inbox, and *Later* open while nothing else waits or when asked for. */
  const showInbox = (openLater: boolean) => {
    setMode(shownQueue.length === 0 ? 'inbox' : 'auto');
    if (openLater || shownQueue.length === 0) setLaterOpen(true);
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
      else onClose();
      return;
    }
    if (inTextField(event.target)) return;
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
        setMode('overview');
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
            Inbox <Key k="i" />
          </button>
          <button
            type="button"
            aria-pressed={overview}
            onClick={() => {
              setMode('overview');
            }}
          >
            Overview <Key k="v" />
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
          Canopy’s session <Key k="c" />
        </button>
        <button type="button" className="fly-close" aria-label="Close Fly" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="fly-body">
        {overview ? (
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
              onOpen={onOpen}
            />
          </>
        ) : (
          <>
            <section className="fly-inbox" aria-label="Waiting on you" ref={listRef}>
              {groups.length === 0 && <p className="fly-empty">Nothing else waits on you.</p>}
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
