/**
 * Parts *Fly*'s views share (sprint 7.8): a Claude card's body, which the inbox's detail, the pop-out and the HUD's
 * centre show (moved from `FlyView.tsx`), and a session's head and plan steps, the pop-out's and the HUD's (the Fly
 * focus brief, decisions 3 and 5). T7-23 splits the head into its parts (the status and its time, the title, the
 * progress, the marks with the lead's 📣), which a tile, the pop-out and the HUD each lay out in their own look. Every text is shown as text, a reply's Markdown built as elements, never as HTML.
 * T7-21 (#226) adds the tool a session runs now, which the pop-out's band and the HUD's head show while its turn is open.
 * T7-41 (#240, the spike's B) adds every other mark a session's sidebar card shows, as outlined pills before the marks,
 * and the repo's line, which the overview's repo heading and the HUD's centre share.
 */
import { useEffect, useState } from 'react';

import type { RepoBatch } from '../../shared/batch'; // T7-41
import type { FlyCard, FlyRunningTool } from '../../shared/fly';
import type { RepoPlan } from '../../shared/plan';
import type { SpendMark as Spend } from '../../shared/project-settings'; // T7-41
import {
  progressOf,
  railItem,
  statusText,
  suggestionLines,
  type OverviewRepo, // T7-41
  type SessionMark, // T7-41
} from './fly-view';
import { Light, LIGHT_NAMES } from './Light';
import { Inline, Markdown } from './markdown';
import {
  ageText,
  lightOf,
  sessionLabel,
  usageParts,
  type Light as LightState,
  type SessionEntry,
} from './model';
import { ModeChip } from './ModeViews'; // T7-41
import { ArtifactBadge, ContextBar, PullRequestBadge } from './session-badges';
import { SpendMark } from './SpendMark'; // T7-41

/** A Claude card's body (sprint 7.7, P2): its reply, its setup's failure, or its dialog whole. */
export function ClaudeCardBody({ card }: { readonly card: FlyCard }) {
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

/** A train's state in a word (sprint 7.7). */
export const TRAIN_WORD: Readonly<Record<string, string>> = {
  building: 'building',
  conflict: 'conflict',
  built: 'built',
  gating: 'gating',
  passed: 'passed',
  failed: 'failed',
  merging: 'merging',
  merged: 'merged',
};

/** What a card's dialog waits on, in a few words, for the head's *tool* line (decision 3). */
function waitsOn(card: FlyCard | undefined): string | undefined {
  if (card === undefined || card.kind !== 'needs-you') return undefined;
  switch (card.dialog?.kind) {
    case 'permission':
      return card.dialog.tool;
    case 'question':
      return 'a question';
    case 'plan':
      return 'a plan to approve';
    case undefined:
      return 'its terminal';
  }
}

/** A light's colours for a tile's edge, a status line and a tinted strip (T7-23): `--lit` and its pill's. */
export function litClass(light: LightState): string {
  return `fly-lit-${light}`;
}

/** A session's status and its time, under its name (T7-23): *Working · 2 min*, in its light's colour. */
export function StatusLine({
  session,
  now,
}: {
  readonly session: SessionEntry;
  readonly now: number;
}) {
  return (
    <span className="fly-status" data-light={lightOf(session)}>
      {statusText(lightOf(session), session.since, now)}
    </span>
  );
}

/**
 * A band across the pop-out's top in the sidebar's pill colour (T7-23, spike 2's C band): the status and its time,
 * the pill's own colours (`light-pill-*`), so each light reads as it does in the session's header.
 */
export function StatusBand({
  session,
  now,
  running = [],
}: {
  readonly session: SessionEntry;
  readonly now: number;
  /** T7-21: the tools its open turn runs now. */
  readonly running?: readonly FlyRunningTool[];
}) {
  const light = lightOf(session);
  return (
    <div className={`fly-band light-pill-${light}`} data-light={light}>
      <span className="fly-band-status">● {LIGHT_NAMES[light]}</span>
      {session.since !== 0 && <span className="fly-band-time">{ageText(now - session.since)}</span>}
      <RunningTool tools={running} />
    </div>
  );
}

/** A session's light, name and `repo › worktree` (T7-7), on one line. */
export function SessionTitle({
  session,
  place,
}: {
  readonly session: SessionEntry;
  readonly place: string;
}) {
  return (
    <div className="fly-session-head-title">
      <Light light={lightOf(session)} />
      <b>{sessionLabel(session)}</b>
      {place !== '' && (
        <span className="fly-branch" title={place}>
          {place}
        </span>
      )}
    </div>
  );
}

/** A session's plan item and progress (decision 3); nothing on no item. */
export function Progress({
  session,
  plans,
}: {
  readonly session: SessionEntry;
  readonly plans: readonly RepoPlan[];
}) {
  const progress = progressOf(session, plans);
  if (progress === undefined) return null;
  return (
    <div className="fly-progress">
      {progress.label}
      {progress.progress !== undefined && progress.progress.total > 0 && (
        <>
          <span className="fly-bar" aria-hidden="true">
            <i
              style={{
                width: `${String(Math.round((100 * progress.progress.done) / progress.progress.total))}%`,
              }}
            />
          </span>
          {progress.progress.done}/{progress.progress.total}
        </>
      )}
      {progress.text !== undefined && (
        <span className="fly-progress-text">
          <Inline text={progress.text} />
        </span>
      )}
    </div>
  );
}

/**
 * A session's marks (T7-23, tile D): T7-41's pills first (`pills`), then its context %, its spend where `cost` asks for
 * it, the lead's 📣, its PR and its artifact, in one row that wraps; nothing when it has none.
 */
export function Marks({
  session,
  lead,
  cost = false,
  pills = [],
  onOpenSetup,
}: {
  readonly session: SessionEntry;
  readonly lead: boolean;
  readonly cost?: boolean;
  /** T7-41: the marks the sidebar's card shows beside these (`sessionMarks`). */
  readonly pills?: readonly SessionMark[];
  /** T7-41: the setup pill's click, to the session's *Setup* tab. */
  readonly onOpenSetup?: (() => void) | undefined;
}) {
  const parts = usageParts(session.usage);
  const pr = session.usage?.pullRequest;
  const spend = cost ? parts?.cost : undefined;
  const artifact = session.id === undefined ? undefined : session.artifact;
  if (
    pills.length === 0 &&
    parts?.contextPercent === undefined &&
    spend === undefined &&
    !lead &&
    (pr === undefined || session.id === undefined) &&
    artifact === undefined
  )
    return null;
  return (
    <div className="fly-tile-marks">
      <MarkPills marks={pills} onOpenSetup={onOpenSetup} />
      {parts?.contextPercent !== undefined && (
        <span className="fly-tile-context">
          <ContextBar parts={parts} />
        </span>
      )}
      {spend !== undefined && <span className="fly-rail-cost">{spend}</span>}
      {lead && (
        <span
          className="fly-lead"
          title="This repo's lead: its batch's events come to this session"
        >
          <span aria-hidden="true">📣</span> lead
        </span>
      )}
      {pr !== undefined && session.id !== undefined && (
        <PullRequestBadge sessionId={session.id} pr={pr} />
      )}
      {artifact !== undefined && session.id !== undefined && (
        <ArtifactBadge sessionId={session.id} artifact={artifact} />
      )}
    </div>
  );
}

/** The tool a session's dialog waits on (decision 3), on a line of its own; nothing while none waits. */
export function WaitsOn({ card }: { readonly card: FlyCard | undefined }) {
  const tool = waitsOn(card);
  if (tool === undefined) return null;
  return (
    <div className="fly-session-tool">
      Waits on <b>{tool}</b>
    </div>
  );
}

/** A sprint's *Plan* steps, as the rail lists them (decision 3); nothing for a task or a session on no item. */
export function PlanSteps({
  session,
  plans,
}: {
  readonly session: SessionEntry;
  readonly plans: readonly RepoPlan[];
}) {
  const item = railItem(session, plans);
  if (item?.kind !== 'sprint' || item.steps.length === 0) return null;
  return (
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
  );
}

/** A reply as Markdown elements, or nothing for none. */
export function Reply({
  text,
  className,
}: {
  readonly text: string | undefined;
  readonly className: string;
}) {
  if (text === undefined || text.trim() === '') return null;
  return <Markdown className={className} text={text} />;
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-21 (#226): the tool a session runs now, while its turn is open. Main sends each session's whole list as it
// changes, and none once the turn ends, when the turn's tools line takes over.

/** A session's running tools, oldest first, followed as main sends them; none for no session. */
export function useRunning(sessionId: string | undefined): readonly FlyRunningTool[] {
  const [running, setRunning] = useState<{
    readonly of: string | undefined;
    readonly tools: readonly FlyRunningTool[];
  }>({ of: undefined, tools: [] });
  useEffect(() => {
    if (sessionId === undefined) return;
    const run = { live: true, heard: false };
    const off = window.canopy.onFlyRunning((r) => {
      if (r.sessionId !== sessionId) return;
      run.heard = true;
      setRunning({ of: sessionId, tools: r.tools });
    });
    void window.canopy.flyRunning().then((all) => {
      // A change heard meanwhile is newer than this read.
      if (!run.live || run.heard) return;
      setRunning({ of: sessionId, tools: all.find((r) => r.sessionId === sessionId)?.tools ?? [] });
    });
    return () => {
      run.live = false;
      off();
    };
  }, [sessionId]);
  return running.of === sessionId ? running.tools : [];
}

/** A running tool in a few words, for a tooltip: `Bash: pnpm test`. */
export function runningText(tool: FlyRunningTool): string {
  const where = tool.agent === true ? ' (in a subagent)' : '';
  return tool.text === undefined ? `${tool.tool}${where}` : `${tool.tool}${where}: ${tool.text}`;
}

/**
 * The tool a session runs now, the newest started (#226): its name, and its command or path, cut to one line; how many
 * more run beside it. Nothing while none runs.
 */
export function RunningTool({ tools }: { readonly tools: readonly FlyRunningTool[] }) {
  const tool = tools.at(-1);
  if (tool === undefined) return null;
  const more = tools.length - 1;
  return (
    <span className="fly-running" title={tools.map(runningText).join('\n')}>
      <span className="fly-running-tool">{tool.tool}</span>
      {tool.agent === true && <span className="fly-running-agent">subagent</span>}
      {tool.text !== undefined && <code className="fly-running-text">{tool.text}</code>}
      {more > 0 && <span className="fly-running-more">+{more}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-41 (#240, the spike's B): a session's marks as outlined pills, and its repo's line.

/**
 * A session's marks as outlined pills, the chip's shape, in their own colours (T7-41). With `max`, the first `max` and
 * `+N` for the rest, named in its tooltip (the HUD's ring). The setup pill is a button to the *Setup* tab where
 * `onOpenSetup` is given; in the ring, itself a button, every pill is a span.
 */
export function MarkPills({
  marks,
  max,
  onOpenSetup,
}: {
  readonly marks: readonly SessionMark[];
  readonly max?: number;
  readonly onOpenSetup?: (() => void) | undefined;
}) {
  if (marks.length === 0) return null;
  const shown = max === undefined ? marks : marks.slice(0, max);
  const rest = marks.slice(shown.length);
  return (
    <>
      {shown.map((mark) =>
        mark.kind === 'setup' && onOpenSetup !== undefined ? (
          <button
            key={mark.kind}
            type="button"
            className={`fly-mark ${mark.className}`}
            data-mark={mark.kind}
            title={mark.title}
            onClick={(event) => {
              event.stopPropagation();
              onOpenSetup();
            }}
          >
            {mark.text}
          </button>
        ) : (
          <span
            key={mark.kind}
            className={`fly-mark ${mark.className}`}
            data-mark={mark.kind}
            title={mark.title}
          >
            {mark.text}
          </span>
        ),
      )}
      {rest.length > 0 && (
        <span className="fly-mark-more" title={rest.map((m) => m.text).join('\n')}>
          +{rest.length}
        </span>
      )}
    </>
  );
}

/**
 * A repo's line (sprint 7.7's overview heading; T7-41 moves it here for the HUD's centre too): its name, the spend
 * mark, the batch's mode, its branches as small bars and the train's state.
 */
export function RepoLine({
  view,
  batch,
  spend,
  className = 'fly-repo-head',
}: {
  readonly view: Pick<OverviewRepo<unknown>, 'repo' | 'bars' | 'train'>;
  readonly batch: RepoBatch | undefined;
  readonly spend: Spend | undefined;
  readonly className?: string;
}) {
  const { repo, bars, train } = view;
  return (
    <div className={className}>
      {repo.name}
      <SpendMark repoName={repo.name} mark={spend} />
      <ModeChip repoName={repo.name} batch={batch} />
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
  );
}
