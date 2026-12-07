/**
 * The *Plans* view (sprint 5.1, P7): each repo's plan, as its default branch has it, with each open branch's rows over
 * it, tagged with the branch. Opened from the sidebar above *Usage*, over the session pane (P1's spike, choice A),
 * with a tab per repo whose plan source is on. It reads nothing itself: main parses and sends the plans, and nothing
 * here writes.
 *
 * Once opened it stays mounted and is only hidden, so it keeps its place (repo, scroll, folded sprints) across
 * sessions, *Settings* and *Usage*.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { Repo } from '../../shared/api';
import type { Overlaid, PlanSprint, PlanStatus, PlanTask, RepoPlan } from '../../shared/plan';
import { Light, lightTitle } from './Light';
import {
  CHANGE_SIGN,
  CHANGE_WORD,
  hasBranch,
  inlinePieces,
  MARK_NAME,
  MARK_SYMBOL,
  openSprints,
  openTasks,
  splitDone,
  sprintSessions,
  taskBranch,
  taskSessions,
  type PlanSession,
} from './plans-view';

type Loaded = Extract<RepoPlan, { kind: 'plan' }>;

interface Props {
  readonly repos: readonly Repo[];
  readonly sessions: readonly PlanSession[];
  readonly hidden: boolean;
  readonly onClose: () => void;
  /** Opens Settings on a repo's page, or the first repo's. */
  readonly onSettings: (repo?: Repo) => void;
}

const CHANGELOG_SHOWN = 5;

export function PlansView({ repos, sessions, hidden, onClose, onSettings }: Props) {
  const [plans, setPlans] = useState<readonly RepoPlan[]>();
  const [selected, setSelected] = useState<string>();
  const [showDone, setShowDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => window.canopy.onPlans(setPlans), []);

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
  const shown = plans?.find((p) => p.repo === selected) ?? plans?.[0];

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
        {plans !== undefined && plans.length === 0 && (
          <div className="plans-empty">
            <p>No repo has a plan source yet. Turn one on in a repo&apos;s page in Settings.</p>
            {repos.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSettings();
                }}
              >
                Open Settings
              </button>
            )}
          </div>
        )}
        {plans !== undefined && plans.length > 0 && (
          <div className="plans-repos" role="tablist" aria-label="Repos">
            {plans.map((p) => (
              <button
                key={p.repo}
                type="button"
                role="tab"
                aria-selected={p === shown}
                className={p === shown ? 'plans-repo on' : 'plans-repo'}
                onClick={() => {
                  setSelected(p.repo);
                }}
              >
                {nameOf(p.repo)}
              </button>
            ))}
          </div>
        )}
        {shown?.kind === 'missing' && (
          <p className="plans-missing" role="status">
            {shown.reason}{' '}
            <button
              type="button"
              className="plans-link"
              onClick={() => {
                onSettings(repos.find((r) => r.path === shown.repo));
              }}
            >
              Plan source…
            </button>
          </p>
        )}
        {shown?.kind === 'plan' && (
          <PlanBody plan={shown} sessions={sessions} showDone={showDone} onShowDone={setShowDone} />
        )}
      </div>
    </div>
  );
}

function PlanBody({
  plan,
  sessions,
  showDone,
  onShowDone,
}: {
  readonly plan: Loaded;
  readonly sessions: readonly PlanSession[];
  readonly showDone: boolean;
  readonly onShowDone: (show: boolean) => void;
}) {
  const { done, rest } = splitDone(plan.sprints);
  const tasks = openTasks(plan.tasks);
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
                    <td colSpan={2}>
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
                {(showDone ? [...done, ...rest] : rest).map((s, i) => (
                  <SprintRow
                    key={`${s.row.id}-${String(i)}`}
                    plan={plan}
                    sprint={s}
                    sessions={sessions}
                  />
                ))}
              </tbody>
            </table>
          </section>
          <section className="plans-card" aria-label="Open tasks">
            <h3>
              Open tasks <span className="plans-count">{tasks.length}</span>
            </h3>
            <table className="plans-table">
              <tbody>
                {tasks.map((t, i) => (
                  <TaskRow
                    key={`${t.row.id}-${String(i)}`}
                    plan={plan}
                    task={t}
                    sessions={sessions}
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
  sessions,
}: {
  readonly plan: Loaded;
  readonly sprint: Overlaid<PlanSprint>;
  readonly sessions: readonly PlanSession[];
}) {
  const s = sprint.row;
  const running = sprintSessions(plan.repo, s, sessions);
  const open = s.status.mark === 'in-progress' || hasBranch(plan, s.branch);
  return (
    <tr className={rowClass('', sprint)} data-sprint={s.id}>
      <td className="plans-mark">
        <Mark status={s.status} />
      </td>
      <td className="plans-id">{s.id}</td>
      <td>
        {s.slug}
        <Tags overlaid={sprint} />
        {open && sprint.change === undefined && (
          <span className="plans-branch-name"> {s.branch}</span>
        )}
        <Sessions running={running} />
        {s.notes !== '' && (
          <div className="plans-dim plans-clip" title={s.notes}>
            <Inline text={s.notes} />
          </div>
        )}
      </td>
    </tr>
  );
}

function TaskRow({
  plan,
  task,
  sessions,
}: {
  readonly plan: Loaded;
  readonly task: Overlaid<PlanTask>;
  readonly sessions: readonly PlanSession[];
}) {
  const t = task.row;
  const branch = taskBranch(plan, t);
  return (
    <tr className={rowClass('', task)} data-task={t.id}>
      <td className="plans-mark">
        <Mark status={t.status} />
      </td>
      <td className="plans-id">{t.id}</td>
      <td>
        <div className="plans-clip" title={t.text}>
          <Inline text={t.text} />
        </div>
        <Tags overlaid={task} />
        {branch !== undefined && !task.branches.includes(branch) && (
          <span className="plans-branch-name"> {branch}</span>
        )}
        <Sessions running={taskSessions(plan.repo, t, sessions)} />
      </td>
      <td className="plans-dim plans-next">
        <div className="plans-clip" title={t.next}>
          <Inline text={t.next} />
        </div>
      </td>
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
