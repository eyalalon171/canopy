/**
 * A repo's message log (sprint 5.6, P7; spike B and C): every message from or to one of its sessions, newest first,
 * with *Deliver* and *Decline* on a message held from another repo (spike H3). Reached from the repo's row in the
 * sidebar and from each session's *Messages* tab.
 */
import type { MessageEntry } from '../../shared/api';
import { statusText } from './messages-view';

interface Props {
  readonly repoName: string;
  readonly entries: readonly MessageEntry[];
  /** The session whose tab shows it: its own messages stand out. */
  readonly sessionId?: string;
  /** Why the log isn't kept on disk, if it isn't. */
  readonly warning?: string;
  readonly onDeliver: (id: string) => void;
  readonly onDecline: (id: string) => void;
}

function time(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function MessagesLog({
  repoName,
  entries,
  sessionId,
  warning,
  onDeliver,
  onDecline,
}: Props) {
  return (
    <section className="messages-log" aria-label={`Messages in ${repoName}`}>
      <h2>Messages in {repoName}</h2>
      <p className="messages-sub">
        Every message between this repo&apos;s sessions, and with other repos, newest first. Kept 30
        days.
      </p>
      {warning !== undefined && <p className="notice">{warning}</p>}
      {entries.length === 0 ? (
        <p className="messages-empty">
          No messages yet. A session sends one with Canopy&apos;s <code>message</code> tool.
        </p>
      ) : (
        <ul className="messages-list">
          {entries.map((e) => {
            const own =
              sessionId !== undefined &&
              (e.from.sessionId === sessionId || e.to.sessionId === sessionId);
            const crossRepo = e.from.repoPath !== e.to.repoPath;
            return (
              <li
                key={e.id}
                className={`message-row${e.status === 'held' ? ' held' : ''}${own ? ' own' : ''}`}
                data-message={e.id}
                data-status={e.status}
              >
                <span className="message-time" title={new Date(e.at).toLocaleString()}>
                  {time(e.at)}
                </span>
                <span className="message-who">
                  <b>{e.from.name}</b>
                  {crossRepo && (
                    <span className="message-repo"> ({e.from.repoPath.split('/').pop()})</span>
                  )}
                  {' → '}
                  <b>{e.to.name}</b>
                  {crossRepo && (
                    <span className="message-repo"> ({e.to.repoPath.split('/').pop()})</span>
                  )}
                </span>
                <span className="message-text">{e.text}</span>
                <span className="message-status" data-status={e.status} title={e.note}>
                  {statusText(e)}
                </span>
                {e.status === 'held' && (
                  <span className="message-actions">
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
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
