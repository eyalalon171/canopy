/**
 * The *Plans* view (sprint 5.1, P7): each repo's plan, as its default branch has it, with each open branch's rows over
 * it, tagged with the branch. Opened from the sidebar above *Usage*, over the session pane (P1's spike, choice A),
 * with a tab per repo whose plan source is on. It reads nothing itself: main parses and sends the plans, and nothing
 * here writes.
 *
 * Once opened it stays mounted and is only hidden, so it keeps its place (repo, scroll, folded sprints and tasks)
 * across sessions, *Settings* and *Usage*.
 *
 * Sprint 5.2: each sprint and open task row starts a session (*Start*, on hover, or a right-click for every place), or
 * shows the one already running for it. The view names the repo and the item; main finds the item and its branch.
 *
 * T5-5: while a *Start* works, its row says so (*Starting…*, with a spinner) and every *Start* and right-click waits,
 * until the session shows or the start fails. A failure shows on the row it came from, or in the menu when the place
 * was chosen there.
 *
 * Sprint 5.8: below the plan, the repo's open issues (`IssuesSection`), read by main while the view shows.
 *
 * Sprint 5.9: a tab for every repo, not only those with a plan source on. One with no plan shows "No plan yet" and
 * *Start a plan*, a session in the repo's own folder with `/canopy:plan-init` typed (offering to turn the repo's
 * *Workflow plugin* on first), or the offer to turn its *Plan source* on once a roadmap in the format is there.
 *
 * Sprint 5.13 (P3): a repo with several plans gets a second row of tabs, one per plan, its file and key; one plan shows
 * at a time, laid out as before (the spike's choice B), its ids bare as in its file.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';

import type { NoPlanState, PlanPlacesResult, PlanStartRequest, Repo } from '../../shared/api';
import { namedIssues, type RepoIssues } from '../../shared/issues';
import {
  DEFAULT_PLAN_PATH,
  type Overlaid,
  type PlanSource,
  type PlanSprint,
  type PlanStatus,
  type PlanTask,
  type RepoPlan,
  splitKeyedId,
} from '../../shared/plan';
import type { PlanItemRef } from '../../shared/start';
import { IssueRefs, IssuesSection } from './IssuesSection';
import { Light, lightTitle } from './Light';
import { PlanStartMenu } from './PlanStartMenu';
import {
  canStartSprint,
  canStartTask,
  chosenPlan,
  CHANGE_SIGN,
  CHANGE_WORD,
  hasBranch,
  inlinePieces,
  isRow,
  itemRef,
  MARK_NAME,
  MARK_SYMBOL,
  NO_PLAN_CHECK_MS,
  openSprints,
  plansOf,
  planTabs,
  refusedOnError,
  sprintTree,
  splitTasks,
  sprintSessions,
  taskBranch,
  tabBody,
  taskSessions,
  watchesPlanPath,
  type PlanSession,
  type RowItem,
  type TabBody,
} from './plans-view';

type Loaded = Extract<RepoPlan, { kind: 'plan' }>;

interface Props {
  readonly repos: readonly Repo[];
  readonly sessions: readonly PlanSession[];
  readonly hidden: boolean;
  readonly onClose: () => void;
  /** Opens Settings on a repo's page, or the first repo's. */
  readonly onSettings: (repo?: Repo) => void;
  /** An item's folder is ready: start its session there (sprint 5.2). */
  readonly onStart: (repoPath: string, folder: string, item: PlanItemRef) => void;
  /** Selects a session running for an item, and closes the view. */
  readonly onShowSession: (key: string) => void;
  /** Turns a repo's *Issues* on (sprint 5.8); resolves false when main refused it. */
  readonly onRepoIssues: (repo: Repo, on: boolean) => Promise<boolean>;
  /** *Add to plan* on an issue (sprint 5.8, P7): a session in the repo's folder with the add step typed. */
  readonly onAddIssue: (repoPath: string, issue: number) => void;
  /** *Start a plan* (sprint 5.9, P4): a session in the repo's own folder with `/canopy:plan-init` typed by main. */
  readonly onStartPlan: (repoPath: string) => void;
  /** Turns a repo's *Workflow plugin* on (sprint 5.9, P4); resolves false when main refused it. */
  readonly onRepoWorkflow: (repo: Repo, on: boolean) => Promise<boolean>;
  /** Sets a repo's *Plan source* (sprint 5.9, P5); resolves why main refused it, or undefined. */
  readonly onPlanSource: (repo: Repo, source: PlanSource) => Promise<string | undefined>;
  readonly now: number;
  /** A row to open on (sprint 5.11, P5: a `show` link): its repo's tab, the row scrolled to and marked a moment. */
  readonly focus?: PlansFocus | undefined;
}

/** A sprint or task *Plans* opens on; `at` tells one click from the next on the same row. */
export interface PlansFocus {
  readonly repoPath: string;
  readonly item: string;
  readonly at: number;
}

/** What a row's *Start* or right-click does: start, with a menu when asked or when the repo is set to *ask*. */
interface StartActions {
  readonly start: (item: PlanItemRef, at: { x: number; y: number }, ask: boolean) => void;
  readonly show: (key: string) => void;
  /** A *Start* is working, on this row or another: each waits (T5-5). */
  readonly busy: boolean;
  /** Whether the *Start* working is this item's. */
  readonly starting: (item: PlanItemRef) => boolean;
  /** Why this item's last *Start* failed, when it did. */
  readonly failure: (item: PlanItemRef) => string | undefined;
}

interface Menu {
  readonly repoPath: string;
  readonly item: PlanItemRef;
  readonly places: Extract<PlanPlacesResult, { kind: 'places' }>;
  readonly at: { readonly x: number; readonly y: number };
  readonly reason?: string;
}

const CHANGELOG_SHOWN = 5;

/** Draws a row's issues (sprint 5.8, P6). */
type IssueRefsOf = (numbers: readonly number[] | undefined) => ReactNode;

export function PlansView({
  repos,
  sessions,
  hidden,
  onClose,
  onSettings,
  onStart,
  onShowSession,
  onRepoIssues,
  onAddIssue,
  onStartPlan,
  onRepoWorkflow,
  onPlanSource,
  now,
  focus,
}: Props) {
  const [plans, setPlans] = useState<readonly RepoPlan[]>();
  const [selected, setSelected] = useState<string>();
  /** The plan each repo shows, by its path (sprint 5.13); its first until one is chosen. */
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>({});
  const [showDone, setShowDone] = useState(false);
  /** Whether a phase's done and dropped tasks show (T5-7), kept as the sprints' fold is. */
  const [showDoneTasks, setShowDoneTasks] = useState(false);
  const [menu, setMenu] = useState<Menu>();
  /** The row whose *Start* is working, from the click until the session shows or the start fails (T5-5). */
  const [starting, setStarting] = useState<RowItem>();
  const [failed, setFailed] = useState<RowItem & { readonly reason: string }>();
  const busy = starting !== undefined;
  const root = useRef<HTMLDivElement>(null);

  // P5: a focus shows its repo's tab, and opens the fold its row is in, once its plan is here (state adjusted while
  // rendering, as React's docs show); the effect below scrolls to the row.
  const [focusTaken, setFocusTaken] = useState<number>();
  // Sprint 5.13: a keyed id (`ops-1.2`) names its plan, whose tab shows; the row is its bare id.
  const focusId = focus === undefined ? undefined : splitKeyedId(focus.item);
  const focusPlan =
    focus === undefined
      ? undefined
      : plansOf(plans, focus.repoPath).find((p) => p.key === focusId?.key);
  if (focus !== undefined && focus.at !== focusTaken && focusPlan !== undefined) {
    setFocusTaken(focus.at);
    setSelected(focus.repoPath);
    setChosen((before) => ({ ...before, [focus.repoPath]: focusPlan.path }));
    const id = focusId?.id;
    if (focusPlan.kind === 'plan') {
      if (sprintTree(focusPlan.sprints, false).folded.some((s) => s.row.id === id))
        setShowDone(true);
      if (splitTasks(focusPlan.tasks).closed.some((t) => t.row.id === id)) setShowDoneTasks(true);
    }
  }
  const focusScrolled = useRef<number>(undefined);
  useEffect(() => {
    if (
      hidden ||
      focus === undefined ||
      focusTaken !== focus.at ||
      focusScrolled.current === focus.at
    )
      return;
    const item = CSS.escape(splitKeyedId(focus.item)?.id ?? focus.item);
    const row = root.current?.querySelector(`[data-sprint="${item}"], [data-task="${item}"]`);
    if (row === null || row === undefined) return;
    focusScrolled.current = focus.at;
    row.scrollIntoView({ block: 'center' });
    row.classList.add('plans-focus');
    // Not cleared on a render: the mark stays its moment, and a row gone meanwhile just isn't shown.
    setTimeout(() => {
      row.classList.remove('plans-focus');
    }, 2_000);
  });
  const closeMenu = useCallback(() => {
    setMenu(undefined);
  }, []);

  useEffect(() => window.canopy.onPlans(setPlans), []);

  // Issues (sprint 5.8): main reads them while the view shows, and sends each change.
  const [issues, setIssues] = useState<readonly RepoIssues[]>();
  /** `origin`'s host for each repo Canopy offers to turn *Issues* on for, once asked. */
  const [offers, setOffers] = useState<Readonly<Record<string, string | undefined>>>({});
  useEffect(() => window.canopy.onIssues(setIssues), []);
  useEffect(() => {
    if (hidden) return;
    window.canopy.setIssuesShown(true);
    let live = true;
    void window.canopy.issues().then((next) => {
      if (live) setIssues(next);
    });
    return () => {
      live = false;
      window.canopy.setIssuesShown(false);
    };
  }, [hidden]);

  useEffect(() => {
    if (hidden) return;
    root.current?.focus({ preventScroll: true });
    let live = true;
    void window.canopy.plans().then((next) => {
      if (live) setPlans(next);
    });
    return () => {
      live = false;
    };
  }, [hidden]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) onClose();
  };

  const nameOf = (path: string) =>
    repos.find((r) => r.path === path)?.name ?? path.split('/').at(-1) ?? path;
  // A tab per repo (sprint 5.9, P3), its plan when main sent one.
  const tabs = planTabs(repos);
  const shownRepo = tabs.find((r) => r.path === selected) ?? tabs[0];
  const repoPlans = shownRepo === undefined ? [] : plansOf(plans, shownRepo.path);
  const shown = chosenPlan(repoPlans, shownRepo === undefined ? undefined : chosen[shownRepo.path]);

  // What a tab with no plan has at its plan path, asked every second while it shows (P5).
  const [noPlan, setNoPlan] = useState<Readonly<Record<string, NoPlanState | undefined>>>({});
  /** The repo whose *Start a plan* asks to turn its *Workflow plugin* on first (P4). */
  const [askPlugin, setAskPlugin] = useState<string>();
  const [planNote, setPlanNote] = useState<{ readonly repo: string; readonly reason: string }>();
  const body =
    shownRepo === undefined ? undefined : tabBody(shownRepo, shown, noPlan[shownRepo.path]);
  const watched =
    !hidden && body !== undefined && watchesPlanPath(body) ? shownRepo?.path : undefined;
  useEffect(() => {
    if (watched === undefined) return;
    let live = true;
    const ask = () =>
      void window.canopy.noPlanState(watched).then((state) => {
        if (live) setNoPlan((before) => ({ ...before, [watched]: state }));
      });
    ask();
    const timer = setInterval(ask, NO_PLAN_CHECK_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [watched]);

  /** *Start a plan*: the session at once with the repo's plugin on, else the offer to turn it on first. */
  const startPlan = (repo: Repo) => {
    setPlanNote(undefined);
    if (repo.workflow === true) onStartPlan(repo.path);
    else setAskPlugin(repo.path);
  };
  const turnOnPluginAndStart = async (repo: Repo) => {
    if (await onRepoWorkflow(repo, true)) {
      setAskPlugin(undefined);
      onStartPlan(repo.path);
    } else setPlanNote({ repo: repo.path, reason: 'Canopy couldn’t turn the plugin on.' });
  };
  const turnOnSource = async (repo: Repo) => {
    setPlanNote(undefined);
    const reason = await onPlanSource(repo, { kind: 'canopy', path: DEFAULT_PLAN_PATH });
    if (reason !== undefined) setPlanNote({ repo: repo.path, reason });
  };
  const shownIssues = issues?.find((i) => i.repo === shownRepo?.path);
  const offerFor =
    shownRepo !== undefined && shownRepo.issues !== true ? shownRepo.path : undefined;
  useEffect(() => {
    if (hidden || offerFor === undefined) return;
    let live = true;
    void window.canopy.suggestIssues(offerFor).then((host) => {
      if (live) setOffers((before) => ({ ...before, [offerFor]: host }));
    });
    return () => {
      live = false;
    };
  }, [hidden, offerFor]);

  /**
   * Makes the folder ready and starts the session there, the row busy until then. A refusal shows in the menu when the
   * place was chosen there, and on the row otherwise.
   */
  const prepare = async (
    request: PlanStartRequest,
    places: Menu['places'],
    at: Menu['at'],
    fromMenu: boolean,
  ) => {
    const { repoPath, item } = request;
    setFailed(undefined);
    setStarting({ repoPath, item });
    const result = await refusedOnError(window.canopy.preparePlanStart(request));
    setStarting(undefined);
    if (result.kind === 'refused') {
      if (fromMenu) setMenu({ repoPath, item, places, at, reason: result.reason });
      else setFailed({ repoPath, item, reason: result.reason });
      return;
    }
    setMenu(undefined);
    onStart(repoPath, result.folder, item);
  };

  /** *Start* (P1) or a right-click (P2): the item's places from main, then its default place or the menu. */
  const start = async (repoPath: string, item: PlanItemRef, at: Menu['at'], ask: boolean) => {
    setFailed(undefined);
    setStarting({ repoPath, item });
    const places = await refusedOnError(window.canopy.planPlaces(repoPath, item));
    if (places.kind === 'refused') {
      setStarting(undefined);
      setFailed({ repoPath, item, reason: places.reason });
      return;
    }
    // T5-82: a new branch whose name `origin` has opens the menu, which says what happens before anything is made.
    const onOrigin =
      places.place === 'worktree' && !places.branchExists && places.origin !== undefined;
    if (ask || places.place === 'ask' || onOrigin) {
      setStarting(undefined);
      setMenu({ repoPath, item, places, at });
      return;
    }
    const newBranch = places.place === 'worktree' && !places.branchExists;
    await prepare(
      {
        repoPath,
        item,
        place: places.place,
        ...(newBranch && places.base !== undefined ? { baseCommit: places.base.commit } : {}),
      },
      places,
      at,
      false,
    );
  };

  const actions = (repoPath: string): StartActions => ({
    start: (item, at, ask) => void start(repoPath, item, at, ask),
    show: onShowSession,
    busy,
    starting: (item) => isRow(starting, repoPath, item),
    failure: (item) => (isRow(failed, repoPath, item) ? failed?.reason : undefined),
  });

  return (
    <div
      className="settings-overlay plans-view"
      role="region"
      aria-label="Plans"
      tabIndex={-1}
      ref={root}
      hidden={hidden}
      onKeyDown={onKeyDown}
    >
      <div className="settings-body plans-body">
        <button type="button" className="settings-close" aria-label="Close plans" onClick={onClose}>
          ×
        </button>
        <h2>Plans</h2>
        <p className="settings-sub">
          Each repo&apos;s plan as its default branch has it, with each open branch&apos;s changes
          over it, tagged with the branch. Read-only.
        </p>
        {tabs.length === 0 && <p className="plans-empty">Add a repo to see its plan here.</p>}
        {tabs.length > 0 && (
          <div className="plans-repos" role="tablist" aria-label="Repos">
            {tabs.map((r) => (
              <button
                key={r.path}
                type="button"
                role="tab"
                aria-selected={r === shownRepo}
                className={r === shownRepo ? 'plans-repo on' : 'plans-repo'}
                onClick={() => {
                  setSelected(r.path);
                }}
              >
                {nameOf(r.path)}
              </button>
            ))}
          </div>
        )}
        {/* Several plans (sprint 5.13): a tab per plan, only when the repo has more than one. */}
        {shownRepo !== undefined && repoPlans.length > 1 && (
          <div
            className="plans-repos plans-plans"
            role="tablist"
            aria-label={`Plans of ${nameOf(shownRepo.path)}`}
          >
            {repoPlans.map((p) => (
              <button
                key={p.path}
                type="button"
                role="tab"
                aria-selected={p === shown}
                className={p === shown ? 'plans-repo on' : 'plans-repo'}
                onClick={() => {
                  setChosen((before) => ({ ...before, [shownRepo.path]: p.path }));
                }}
              >
                {p.path}
                {p.key !== undefined && (
                  <>
                    {' '}
                    <span className="plans-plan-key">{p.key}</span>
                  </>
                )}
              </button>
            ))}
          </div>
        )}
        {shownRepo !== undefined && body !== undefined && (
          <NoPlanBody
            repo={shownRepo}
            body={body}
            asking={askPlugin === shownRepo.path}
            note={planNote?.repo === shownRepo.path ? planNote.reason : undefined}
            onStart={() => {
              startPlan(shownRepo);
            }}
            onConfirm={() => void turnOnPluginAndStart(shownRepo)}
            onCancel={() => {
              setAskPlugin(undefined);
            }}
            onTurnOn={() => void turnOnSource(shownRepo)}
            onSettings={() => {
              onSettings(shownRepo);
            }}
          />
        )}
        {shown?.kind === 'plan' && (
          <PlanBody
            plan={shown}
            sessions={sessions}
            showDone={showDone}
            onShowDone={setShowDone}
            showDoneTasks={showDoneTasks}
            onShowDoneTasks={setShowDoneTasks}
            actions={actions(shown.repo)}
            issueRefs={(numbers) => (
              <IssueRefs
                numbers={numbers}
                issues={shownRepo?.issues === true ? shownIssues : undefined}
                onOpen={(number) => void window.canopy.openIssue(shown.repo, number)}
              />
            )}
          />
        )}
        {/* No section for a repo with no plan source (issues brief, amended in 5.8; kept in 5.9). */}
        {shownRepo !== undefined && shownRepo.plan.kind !== 'none' && (
          <IssuesSection
            key={shownRepo.path}
            repo={shownRepo}
            issues={shownIssues}
            loaded={issues !== undefined}
            suggestion={offers[shownRepo.path]}
            named={namedIssues(shown)}
            now={now}
            onTurnOn={() => void onRepoIssues(shownRepo, true)}
            onRefresh={() => void window.canopy.refreshIssues(shownRepo.path)}
            onOpen={(number) => void window.canopy.openIssue(shownRepo.path, number)}
            onAdd={(number) => {
              onAddIssue(shownRepo.path, number);
            }}
          />
        )}
      </div>
      {menu !== undefined && !hidden && (
        <PlanStartMenu
          key={`${menu.repoPath}\0${menu.item.id}`}
          repoName={nameOf(menu.repoPath)}
          repoPath={menu.repoPath}
          item={menu.item}
          places={menu.places}
          at={menu.at}
          {...(menu.reason === undefined ? {} : { reason: menu.reason })}
          busy={busy}
          now={now}
          onChoose={(request) => void prepare(request, menu.places, menu.at, true)}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}

function PlanBody({
  plan,
  sessions,
  showDone,
  onShowDone,
  showDoneTasks,
  onShowDoneTasks,
  actions,
  issueRefs,
}: {
  readonly plan: Loaded;
  readonly sessions: readonly PlanSession[];
  readonly showDone: boolean;
  readonly onShowDone: (show: boolean) => void;
  readonly showDoneTasks: boolean;
  readonly onShowDoneTasks: (show: boolean) => void;
  readonly actions: StartActions;
  /** A row's issues, with their states (sprint 5.8, P6). */
  readonly issueRefs: IssueRefsOf;
}) {
  const { rows: sprintRows, folded: done } = sprintTree(plan.sprints, showDone);
  const tasks = splitTasks(plan.tasks);
  const progress = openSprints(plan.sprints);
  return (
    <>
      {plan.problems.length > 0 && (
        <div className="plans-problems" role="alert" aria-label="Problems">
          <strong>
            {plan.problems.length === 1 ? '1 problem' : `${String(plan.problems.length)} problems`}
          </strong>
          <ul>
            {plan.problems.map((p, i) => (
              <li key={i}>
                {p.branch !== undefined && <span className="plans-tag">{p.branch}</span>} {p.file}
                {p.line > 0 && ` line ${String(p.line)}`}: {p.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="plans-base">
        Base: <span className="plans-branch-name">{plan.base}</span>
        {plan.branches.length > 0 && (
          <>
            {' '}
            ·{' '}
            {plan.branches.length === 1
              ? '1 open branch'
              : `${String(plan.branches.length)} open branches`}
          </>
        )}
      </p>
      <section className="plans-phases" aria-label="Phases">
        {plan.phases.map((p, i) => (
          <div
            key={`${p.row.number}-${String(i)}`}
            className={rowClass('plans-phase', p)}
            data-mark={p.row.status.mark}
          >
            <div className="plans-phase-head">
              <Mark status={p.row.status} />
              {` ${p.row.number} · `}
              <Inline text={p.row.name} />
            </div>
            {p.row.doneWhen !== '' && (
              <div className="plans-dim">
                <Inline text={p.row.doneWhen} />
              </div>
            )}
            <Tags overlaid={p} />
          </div>
        ))}
      </section>
      <div className="plans-columns">
        <div className="plans-column">
          <section className="plans-card" aria-label="Sprints">
            <h3>
              Sprints <span className="plans-count">queue order</span>
            </h3>
            <table className="plans-table">
              <tbody>
                {done.length > 0 && (
                  <tr className="plans-folded">
                    <td className="plans-mark">{MARK_SYMBOL.done}</td>
                    <td colSpan={3}>
                      <button
                        type="button"
                        className="plans-link"
                        aria-expanded={showDone}
                        onClick={() => {
                          onShowDone(!showDone);
                        }}
                      >
                        {done.length} done {showDone ? '▾' : '▸'}
                      </button>
                    </td>
                  </tr>
                )}
                {sprintRows.map((r, i) => (
                  <SprintRow
                    key={`${r.sprint.row.id}-${String(i)}`}
                    plan={plan}
                    sprint={r.sprint}
                    depth={r.depth}
                    dim={r.dim}
                    sessions={sessions}
                    actions={actions}
                    issueRefs={issueRefs}
                  />
                ))}
              </tbody>
            </table>
          </section>
          <section className="plans-card" aria-label="Tasks">
            <h3>
              Tasks <span className="plans-count">{tasks.open.length} open</span>
            </h3>
            <table className="plans-table">
              <tbody>
                {tasks.closed.length > 0 && (
                  <tr className="plans-folded">
                    <td className="plans-mark">{MARK_SYMBOL.done}</td>
                    <td colSpan={4}>
                      <button
                        type="button"
                        className="plans-link"
                        aria-expanded={showDoneTasks}
                        onClick={() => {
                          onShowDoneTasks(!showDoneTasks);
                        }}
                      >
                        {tasks.closed.length} done or dropped {showDoneTasks ? '▾' : '▸'}
                      </button>
                    </td>
                  </tr>
                )}
                {(showDoneTasks ? plan.tasks : tasks.open).map((t, i) => (
                  <TaskRow
                    key={`${t.row.id}-${String(i)}`}
                    plan={plan}
                    task={t}
                    sessions={sessions}
                    actions={actions}
                    issueRefs={issueRefs}
                  />
                ))}
              </tbody>
            </table>
          </section>
        </div>
        <div className="plans-column">
          {progress.length > 0 && (
            <section className="plans-card" aria-label="Open sprints' progress">
              <h3>Open sprints&apos; progress</h3>
              {progress.map((s, i) => (
                <div key={`${s.row.id}-${String(i)}`} className="plans-progress">
                  <div className="plans-progress-head">
                    <strong>
                      {s.row.id} {s.row.slug}
                    </strong>
                    <ProgressBar
                      done={s.row.progress?.done ?? 0}
                      total={s.row.progress?.total ?? 0}
                    />
                    <Tags overlaid={s} />
                  </div>
                  {s.row.progress?.lastLog !== undefined && (
                    <div className="plans-dim plans-clamp">
                      <Inline text={s.row.progress.lastLog} />
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}
          <section className="plans-card" aria-label="Deferred">
            <h3>
              Deferred <span className="plans-count">with triggers</span>
            </h3>
            <table className="plans-table">
              <tbody>
                {plan.deferred.map((d, i) => (
                  <tr key={`${d.row.item}-${String(i)}`} className={rowClass('', d)}>
                    <td>
                      <Inline text={d.row.item} />
                      <Tags overlaid={d} />
                    </td>
                    <td className="plans-dim">
                      <Inline text={d.row.trigger} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="plans-card" aria-label="Changelog">
            <h3>
              Changelog <span className="plans-count">last {CHANGELOG_SHOWN}</span>
            </h3>
            {plan.changelog.slice(0, CHANGELOG_SHOWN).map((c, i) => (
              <div key={`${c.row.date}-${String(i)}`} className={rowClass('plans-change', c)}>
                <div>
                  {c.row.date} — <Inline text={c.row.title} />
                  <Tags overlaid={c} />
                </div>
                {c.row.items.map((item, j) => (
                  <div key={j} className="plans-dim plans-clamp">
                    <Inline text={item} />
                  </div>
                ))}
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}

function rowClass(base: string, overlaid: Overlaid<unknown>): string {
  return [base, overlaid.change === undefined ? '' : `plans-overlay plans-${overlaid.change}`]
    .join(' ')
    .trim();
}

function SprintRow({
  plan,
  sprint,
  depth,
  dim,
  sessions,
  actions,
  issueRefs,
}: {
  readonly plan: Loaded;
  readonly sprint: Overlaid<PlanSprint>;
  /** How deep it sits under the sprints it extends (sprint 5.15, P5). */
  readonly depth: number;
  /** A done sprint shown only for an open one under it. */
  readonly dim: boolean;
  readonly sessions: readonly PlanSession[];
  readonly actions: StartActions;
  readonly issueRefs: IssueRefsOf;
}) {
  const s = sprint.row;
  const running = sprintSessions(plan.repo, s, sessions, plan.key);
  const open = s.status.mark === 'in-progress' || hasBranch(plan, s.branch);
  const item = itemRef('sprint', s.id, plan.key);
  const startable = canStartSprint(sprint);
  const starting = actions.starting(item);
  return (
    <tr
      className={startingClass(rowClass(dim ? 'plans-context' : '', sprint), starting)}
      data-sprint={s.id}
      data-depth={depth > 0 ? depth : undefined}
      aria-busy={starting || undefined}
      onContextMenu={startable ? onMenu(item, actions) : undefined}
    >
      <td className="plans-mark">
        <Mark status={s.status} />
      </td>
      <td
        className="plans-id"
        style={depth > 0 ? { paddingLeft: `${String(6 + depth * 14)}px` } : undefined}
      >
        {depth > 0 && (
          <span className="plans-tree" aria-hidden="true">
            └
          </span>
        )}
        {s.id}
      </td>
      <td>
        {s.slug}
        <Tags overlaid={sprint} />
        {issueRefs(s.issues)}
        {open && sprint.change === undefined && (
          <span className="plans-branch-name"> {s.branch}</span>
        )}
        <Sessions running={running} />
        <Failure reason={actions.failure(item)} />
        {s.notes !== '' && (
          <div className="plans-dim plans-clip" title={s.notes}>
            <Inline text={s.notes} />
          </div>
        )}
      </td>
      <StartCell item={item} startable={startable} running={running} actions={actions} />
    </tr>
  );
}

function startingClass(base: string, starting: boolean): string {
  return starting ? `${base} plans-starting`.trim() : base;
}

/** Why the row's last *Start* failed (T5-5). */
function Failure({ reason }: { readonly reason: string | undefined }) {
  if (reason === undefined) return null;
  return (
    <div className="plans-start-failed" role="alert">
      {reason}
    </div>
  );
}

/** A right-click on a row: the menu of every place, at the pointer (P2); nothing while a *Start* works. */
function onMenu(item: PlanItemRef, actions: StartActions) {
  return (event: MouseEvent) => {
    event.preventDefault();
    if (!actions.busy) actions.start(item, { x: event.clientX, y: event.clientY }, true);
  };
}

/** *Start* on a row's hover, or *Show session* when one runs for the item (P1). */
function StartCell({
  item,
  startable,
  running,
  actions,
}: {
  readonly item: PlanItemRef;
  readonly startable: boolean;
  readonly running: readonly PlanSession[];
  readonly actions: StartActions;
}) {
  const first = running[0];
  const starting = actions.starting(item);
  return (
    <td className="plans-start">
      {first !== undefined ? (
        <button
          type="button"
          className="plans-start-button shown"
          title={`Show ${first.label}`}
          onClick={() => {
            actions.show(first.key);
          }}
        >
          Show session
        </button>
      ) : (
        startable &&
        (starting ? (
          <button
            type="button"
            className="plans-start-button starting"
            aria-label={`Starting ${item.id}`}
            title={`Starting a session on ${item.id}`}
            disabled
          >
            <span className="plans-spinner" aria-hidden="true" />
            Starting…
          </button>
        ) : (
          <button
            type="button"
            className="plans-start-button"
            aria-label={`Start ${item.id}`}
            title={`Start a session on ${item.id} (right-click for every place)`}
            disabled={actions.busy}
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              actions.start(item, { x: box.right - 360, y: box.bottom + 4 }, false);
            }}
          >
            Start
          </button>
        ))
      )}
    </td>
  );
}

function TaskRow({
  plan,
  task,
  sessions,
  actions,
  issueRefs,
}: {
  readonly plan: Loaded;
  readonly task: Overlaid<PlanTask>;
  readonly sessions: readonly PlanSession[];
  readonly actions: StartActions;
  readonly issueRefs: IssueRefsOf;
}) {
  const t = task.row;
  const branch = taskBranch(plan, t);
  const item = itemRef('task', t.id, plan.key);
  const startable = canStartTask(task);
  const running = taskSessions(plan.repo, t, sessions, plan.key);
  const starting = actions.starting(item);
  return (
    <tr
      className={startingClass(rowClass('', task), starting)}
      data-task={t.id}
      aria-busy={starting || undefined}
      onContextMenu={startable ? onMenu(item, actions) : undefined}
    >
      <td className="plans-mark">
        <Mark status={t.status} />
      </td>
      <td className="plans-id">{t.id}</td>
      <td>
        <div className="plans-clip" title={t.text}>
          <Inline text={t.text} />
        </div>
        <Tags overlaid={task} />
        {issueRefs(t.issues)}
        {branch !== undefined && !task.branches.includes(branch) && (
          <span className="plans-branch-name"> {branch}</span>
        )}
        <Sessions running={running} />
        <Failure reason={actions.failure(item)} />
      </td>
      <td className="plans-dim plans-next">
        <div className="plans-clip" title={t.next}>
          <Inline text={t.next} />
        </div>
      </td>
      <StartCell item={item} startable={startable} running={running} actions={actions} />
    </tr>
  );
}

function Mark({ status }: { readonly status: PlanStatus }) {
  const title =
    status.note === '' ? MARK_NAME[status.mark] : `${MARK_NAME[status.mark]}: ${status.note}`;
  return (
    <span className="plans-status" title={title} aria-label={title}>
      {MARK_SYMBOL[status.mark]}
    </span>
  );
}

/** The branches that left a row so, each as a tag with its sign. */
function Tags({ overlaid }: { readonly overlaid: Overlaid<unknown> }) {
  const change = overlaid.change;
  if (change === undefined) return null;
  return (
    <>
      {overlaid.branches.map((branch) => (
        <span key={branch} className="plans-tag" title={`${CHANGE_WORD[change]} ${branch}`}>
          {CHANGE_SIGN[change]} {branch}
        </span>
      ))}
    </>
  );
}

function Sessions({ running }: { readonly running: readonly PlanSession[] }) {
  if (running.length === 0) return null;
  return (
    <>
      {running.map((s, i) => (
        <span key={i} className="plans-session" title={`${s.label} · ${lightTitle(s.light)}`}>
          <Light light={s.light} /> session
        </span>
      ))}
    </>
  );
}

function ProgressBar({ done, total }: { readonly done: number; readonly total: number }) {
  const percent = total === 0 ? 0 : Math.round((100 * done) / total);
  return (
    <>
      <span
        className="plans-track"
        role="img"
        aria-label={`${String(done)} of ${String(total)} ticked`}
      >
        <span className="plans-fill" style={{ width: `${String(percent)}%` }} />
      </span>
      <span className="plans-dim">
        {total === 0 ? 'no Plan yet' : `${String(done)} of ${String(total)}`}
      </span>
    </>
  );
}

/** A cell's inline Markdown, as plain React text: nothing is parsed as HTML. */
function Inline({ text }: { readonly text: string }): ReactNode {
  return (
    <>
      {inlinePieces(text).map((piece, i) => {
        switch (piece.kind) {
          case 'code':
            return <code key={i}>{piece.text}</code>;
          case 'strong':
            return <strong key={i}>{piece.text}</strong>;
          case 'em':
            return <em key={i}>{piece.text}</em>;
          default:
            return <span key={i}>{piece.text}</span>;
        }
      })}
    </>
  );
}

// Sprint 5.9: a tab with no plan to show.

interface NoPlanBodyProps {
  readonly repo: Repo;
  readonly body: TabBody;
  /** *Start a plan* asked to turn the repo's *Workflow plugin* on first. */
  readonly asking: boolean;
  /** Why the last turn-on was refused. */
  readonly note: string | undefined;
  readonly onStart: () => void;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly onTurnOn: () => void;
  readonly onSettings: () => void;
}

/**
 * A repo with no plan (P3–P5): "No plan yet" and *Start a plan* when its plan path holds nothing, the offer to turn
 * its *Plan source* on once a roadmap in the format is there, or a source whose file is missing. Nothing for a tab
 * that has its plan, or is still reading it.
 */
function NoPlanBody({
  repo,
  body,
  asking,
  note,
  onStart,
  onConfirm,
  onCancel,
  onTurnOn,
  onSettings,
}: NoPlanBodyProps) {
  if (body.kind === 'plan' || body.kind === 'loading') return null;
  const path = body.kind === 'missing' ? body.plan.path : DEFAULT_PLAN_PATH;
  const sourceLink = (
    <button type="button" className="plans-link" onClick={onSettings}>
      Plan source…
    </button>
  );
  const start = (
    <div className="plans-init">
      <p className="plans-dim">
        <em>Start a plan</em> opens a session in {repo.name}&apos;s folder with{' '}
        <code>/canopy:plan-init</code> typed, not sent. Claude reads the repo, asks a few questions
        and drafts <code>{path}</code> in Canopy&apos;s plan format. It asks before writing and
        commits nothing.
      </p>
      {asking ? (
        <div className="plans-init-ask" role="group" aria-label="Turn on the workflow plugin">
          <p>
            <code>/canopy:plan-init</code> comes with Canopy&apos;s workflow plugin, which is off
            for {repo.name}. Turn it on? Its sessions started from now on get the plugin&apos;s
            skills; nothing is written to the repo.
          </p>
          <button type="button" className="primary" onClick={onConfirm}>
            Turn on and start
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="primary" onClick={onStart}>
          Start a plan
        </button>
      )}
    </div>
  );
  const failed =
    note === undefined ? null : (
      <p className="plans-start-failed" role="alert">
        {note}
      </p>
    );

  if (body.kind === 'missing')
    return (
      <div className="plans-no-plan">
        <p className="plans-missing" role="status">
          {body.plan.reason} {sourceLink}
        </p>
        {body.start && start}
        {failed}
      </div>
    );
  return (
    <div className="plans-no-plan">
      <h3>No plan yet</h3>
      {body.state === 'none' && start}
      {body.state === 'format' && (
        <div className="plans-init">
          <p className="plans-dim">
            <code>{path}</code> has a plan in Canopy&apos;s format. Turn on the repo&apos;s{' '}
            <em>Plan source</em> to show it here.
          </p>
          <button type="button" className="primary" onClick={onTurnOn}>
            Turn on Plan source
          </button>
        </div>
      )}
      {body.state === 'other' && (
        <p className="plans-dim">
          <code>{path}</code> is there but isn&apos;t in Canopy&apos;s plan format. {sourceLink}
        </p>
      )}
      {failed}
    </div>
  );
}
