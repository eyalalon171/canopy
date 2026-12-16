/**
 * Parts *Fly*'s views share (sprint 7.8): a Claude card's body, which the inbox's detail, the pop-out and the HUD's
 * centre show (moved from `FlyView.tsx`), and a session's head and plan steps, the pop-out's and the HUD's (the Fly
 * focus brief, decisions 3 and 5). T7-23 splits the head into its parts (the status and its time, the title, the
 * progress, the marks with the lead's 📣), which a tile, the pop-out and the HUD each lay out in their own look. Every text is shown as text, a reply's Markdown built as elements, never as HTML.
 */
import type { FlyCard } from '../../shared/fly';
import type { RepoPlan } from '../../shared/plan';
import { progressOf, railItem, statusText, suggestionLines } from './fly-view';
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
import { ArtifactBadge, ContextBar, PullRequestBadge } from './session-badges';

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
}: {
  readonly session: SessionEntry;
  readonly now: number;
}) {
  const light = lightOf(session);
  return (
    <div className={`fly-band light-pill-${light}`} data-light={light}>
      <span className="fly-band-status">● {LIGHT_NAMES[light]}</span>
      {session.since !== 0 && <span className="fly-band-time">{ageText(now - session.since)}</span>}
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
 * A session's marks (T7-23, tile D): its context %, its spend where `cost` asks for it, the lead's 📣, its PR and its
 * artifact; nothing when it has none.
 */
export function Marks({
  session,
  lead,
  cost = false,
}: {
  readonly session: SessionEntry;
  readonly lead: boolean;
  readonly cost?: boolean;
}) {
  const parts = usageParts(session.usage);
  const pr = session.usage?.pullRequest;
  const spend = cost ? parts?.cost : undefined;
  const artifact = session.id === undefined ? undefined : session.artifact;
  if (
    parts?.contextPercent === undefined &&
    spend === undefined &&
    !lead &&
    (pr === undefined || session.id === undefined) &&
    artifact === undefined
  )
    return null;
  return (
    <div className="fly-tile-marks">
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
