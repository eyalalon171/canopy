/**
 * A message log (sprint 5.6, P7), as a chat (sprint 5.10, P6; spike D): oldest first, opening on the newest, with
 * *Deliver* and *Decline* under a message held from another repo (5.6, spike H3).
 *
 * Two places show it: a repo's row (every message from or to one of its sessions, each under *From → To*) and a
 * session's *Messages* tab (only that session's messages, sprint 5.10, P5: what it sent on the right, what it got on
 * the left, under the other side's name).
 */
import { Fragment, useEffect, useRef } from 'react';

import type { MessageEntry, MessageParty } from '../../shared/api';
import { codeSpans, linkLabel, statusText } from './messages-view';

interface Props {
  /** The log's title, and its region's name: *Messages in <repo>*, or *Messages of <session>*. */
  readonly title: string;
  /** Shown beside the title, dimmer: the session's branch. */
  readonly detail?: string;
  /** What the log holds. */
  readonly sub: string;
  /** Newest first, as the window keeps them; shown oldest first. */
  readonly entries: readonly MessageEntry[];
  /** The repo whose log, or whose session's, this is: a party from another repo is shown with its repo's name. */
  readonly repoPath: string;
  /** The session whose tab shows it: what it sent is on the right. */
  readonly sessionId?: string;
  /** Why the log isn't kept on disk, if it isn't. */
  readonly warning?: string;
  readonly onDeliver: (id: string) => void;
  readonly onDecline: (id: string) => void;
  /** Opens a `show` link (sprint 5.11, P5); undefined for a link that can't open now (its session isn't running). */
  readonly onOpenLink: (entry: MessageEntry) => (() => void) | undefined;
}

/** A `show` link: opens only on a click, and only while its session runs. */
function LinkButton({ label, open }: { label: string; open: (() => void) | undefined }) {
  return (
    <button
      type="button"
      className="message-link"
      disabled={open === undefined}
      title={open === undefined ? 'Opens while the session that showed it runs.' : undefined}
      onClick={open}
    >
      {label}
    </button>
  );
}

function time(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function MessagesLog({
  title,
  detail,
  sub,
  entries,
  repoPath,
  sessionId,
  warning,
  onDeliver,
  onDecline,
  onOpenLink,
}: Props) {
  const end = useRef<HTMLDivElement>(null);
  const newest = entries[0]?.id;
  // Opens on the newest message, and follows one that arrives.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [newest]);

  /** A party's name, with its repo's when it's another repo's. */
  const who = (party: MessageParty) => (
    <>
      <b className="message-name">{party.name}</b>
      {party.repoPath !== repoPath && (
        <span className="message-repo"> ({party.repoPath.split('/').pop()})</span>
      )}
    </>
  );

  return (
    <section className="messages-log" aria-label={title}>
      <h2>
        {title}
        {detail !== undefined && <span className="messages-detail"> {detail}</span>}
      </h2>
      <p className="messages-sub">{sub}</p>
      {warning !== undefined && <p className="notice">{warning}</p>}
      {entries.length === 0 ? (
        <p className="messages-empty">
          No messages yet. A session sends one with Canopy&apos;s <code>message</code> tool.
        </p>
      ) : (
        <ul className="messages-list">
          {[...entries].reverse().map((e) => {
            const out = sessionId !== undefined && e.from.sessionId === sessionId;
            const side = out ? 'out' : 'in';
            return (
              <li
                key={e.id}
                className={`message-row ${side}${e.status === 'held' ? ' held' : ''}`}
                data-message={e.id}
                data-status={e.status}
                data-side={side}
              >
                <span className="message-meta">
                  {sessionId === undefined ? (
                    <>
                      {who(e.from)}
                      {' → '}
                      {who(e.to)}
                    </>
                  ) : out ? (
                    <>
                      {'to '}
                      {who(e.to)}
                      {e.to.branch !== undefined && (
                        <span className="message-branch"> {e.to.branch}</span>
                      )}
                    </>
                  ) : (
                    <>
                      {who(e.from)}
                      {e.from.branch !== undefined && (
                        <span className="message-branch"> {e.from.branch}</span>
                      )}
                    </>
                  )}
                  {' · '}
                  <span className="message-time" title={new Date(e.at).toLocaleString()}>
                    {time(e.at)}
                  </span>
                </span>
                <span className="message-text">
                  {/* Code spans as code (T5-17): Canopy's notices name a branch or a commit in backticks. */}
                  {codeSpans(e.text).map((run, i) => (
                    <Fragment key={i}>{run.code ? <code>{run.text}</code> : run.text}</Fragment>
                  ))}
                </span>
                <span className="message-foot">
                  {e.link === undefined ? (
                    <span className="message-status" data-status={e.status} title={e.note}>
                      {statusText(e)}
                    </span>
                  ) : (
                    <LinkButton label={linkLabel(e.link)} open={onOpenLink(e)} />
                  )}
                  {e.status === 'held' && (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => {
                          onDeliver(e.id);
                        }}
                      >
                        Deliver
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDecline(e.id);
                        }}
                      >
                        Decline
                      </button>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div ref={end} />
    </section>
  );
}
