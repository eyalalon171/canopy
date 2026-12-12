/**
 * The empty pane while no repo is listed (sprint 4.3, P4): what Canopy needs on this machine, as main's first-run
 * checks found it, each failed one with what to do. Canopy never installs anything: a fix is a command to copy into a
 * terminal, or a page to open. *Check again* runs them again. Sprint 8.2's welcome later replaces this pane.
 */
import { useCallback, useEffect, useState } from 'react';

import type { FirstRunCheck, FirstRunCheckId, FirstRunChecks } from '../../shared/first-run';

/** The user guide, on the project's page. */
export const GUIDE_URL = 'https://github.com/eyalalon171/canopy/blob/main/docs/guide.md';

const MARK: Record<FirstRunCheck['state'], string> = { ok: '✓', failed: '✕', unknown: '–' };

function CheckRow({ check }: { readonly check: FirstRunCheck }) {
  const [copied, setCopied] = useState<FirstRunCheckId | undefined>(undefined);
  const copy = (id: FirstRunCheckId) => {
    void window.canopy.copyFirstRunFix(id).then((done) => {
      setCopied(done ? id : undefined);
    });
  };
  const fix = check.state === 'ok' ? undefined : check.fix;
  const state = check.state === 'failed' && check.optional === true ? 'optional' : check.state;
  return (
    <li className={`first-run-check ${state}`} data-check={check.id}>
      <span className="first-run-mark" aria-hidden="true">
        {MARK[check.state]}
      </span>
      <div className="first-run-body">
        <div>
          <span className="first-run-label">{check.label}</span>
          {check.optional === true && <span className="first-run-optional"> (optional)</span>}
          <span className="visually-hidden">
            {check.state === 'ok'
              ? ': passed'
              : check.state === 'failed'
                ? ': failed'
                : ': not checked'}
          </span>
        </div>
        <div className="first-run-detail">{check.detail}</div>
        {fix !== undefined && (
          <div className="first-run-fix">
            <p>{fix.text}</p>
            {fix.command !== undefined && (
              <div className="first-run-command">
                <code>{fix.command}</code>
                <button
                  type="button"
                  aria-label={`Copy: ${fix.command}`}
                  onClick={() => {
                    copy(check.id);
                  }}
                >
                  {copied === check.id ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
            {fix.url !== undefined && (
              <button
                type="button"
                className="plans-link"
                onClick={() => {
                  void window.canopy.openLink(fix.url ?? '');
                }}
              >
                {fix.url}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function FirstRunPane() {
  const [result, setResult] = useState<FirstRunChecks | undefined>(undefined);
  const [checking, setChecking] = useState(true);
  // `checking` starts true: the checks run once as the pane opens, and again on *Check again*.
  const run = useCallback(
    () =>
      window.canopy
        .firstRunChecks()
        .then(setResult)
        .finally(() => {
          setChecking(false);
        }),
    [],
  );
  useEffect(() => {
    void run();
  }, [run]);
  const check = () => {
    setChecking(true);
    void run();
  };

  const needed = result?.checks.filter((c) => c.optional !== true) ?? [];
  const ready = result !== undefined && needed.every((c) => c.state === 'ok');
  return (
    <section className="first-run" aria-label="Before you start">
      <h2>Welcome to Canopy</h2>
      <p className="first-run-intro">
        Canopy runs Claude Code sessions side by side, each in a repository on this machine. It
        needs Claude Code, installed and signed in, and git.
      </p>
      {result === undefined ? (
        <p className="first-run-intro" role="status">
          Checking this machine…
        </p>
      ) : (
        <ul className="first-run-checks" aria-busy={checking}>
          {result.checks.map((c) => (
            <CheckRow key={c.id} check={c} />
          ))}
        </ul>
      )}
      <div className="first-run-actions">
        <button type="button" onClick={check} disabled={checking}>
          {checking ? 'Checking…' : 'Check again'}
        </button>
        <button
          type="button"
          className="plans-link"
          onClick={() => {
            void window.canopy.openLink(GUIDE_URL);
          }}
        >
          User guide
        </button>
      </div>
      <p className="first-run-next">
        {ready ? 'All set. ' : ''}Next: <em>Add repository…</em> at the top of the sidebar, and
        choose a folder that is a git repository. Then click its <strong>+</strong> to start a
        session.
      </p>
    </section>
  );
}
