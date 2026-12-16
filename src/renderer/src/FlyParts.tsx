/**
 * Parts *Fly*'s views share (sprint 7.8): a Claude card's body, which the inbox's detail, the pop-out and the HUD's
 * centre show (moved from `FlyView.tsx`), and a session's head and plan steps, the pop-out's and the HUD's (the Fly
 * focus brief, decisions 3 and 5). Every text is shown as text, a reply's Markdown built as elements, never as HTML.
 */
import type { FlyCard } from '../../shared/fly';
import type { RepoPlan } from '../../shared/plan';
import { progressOf, railItem, suggestionLines } from './fly-view';
import { Light } from './Light';
import { Inline, Markdown } from './markdown';
import { lightOf, sessionLabel, usageParts, type SessionEntry } from './model';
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

interface HeadProps {
  readonly session: SessionEntry;
  /** `repo › worktree` (T7-7). */
  readonly place: string;
  readonly plans: readonly RepoPlan[];
  /** Its card, for the tool its dialog waits on. */
  readonly card: FlyCard | undefined;
}

/**
 * A session's head (decisions 3 and 5): its light and name, repo › branch, plan item and progress, context % and
 * spend, its PR and artifact, and the tool its dialog waits on.
 */
export function SessionHead({ session, place, plans, card }: HeadProps) {
  const progress = progressOf(session, plans);
  const parts = usageParts(session.usage);
  const pr = session.usage?.pullRequest;
  const tool = waitsOn(card);
  return (
    <header className="fly-session-head">
      <div className="fly-session-head-title">
        <Light light={lightOf(session)} />
        <b>{sessionLabel(session)}</b>
        {place !== '' && (
          <span className="fly-branch" title={place}>
            {place}
          </span>
        )}
      </div>
      {progress !== undefined && (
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
      )}
      <div className="fly-tile-marks">
        {parts?.contextPercent !== undefined && (
          <span className="fly-tile-context">
            <ContextBar parts={parts} />
          </span>
        )}
        {parts?.cost !== undefined && <span className="fly-rail-cost">{parts.cost}</span>}
        {pr !== undefined && session.id !== undefined && (
          <PullRequestBadge sessionId={session.id} pr={pr} />
        )}
        {session.artifact !== undefined && session.id !== undefined && (
          <ArtifactBadge sessionId={session.id} artifact={session.artifact} />
        )}
      </div>
      {tool !== undefined && (
        <div className="fly-session-tool">
          Waits on <b>{tool}</b>
        </div>
      )}
    </header>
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
