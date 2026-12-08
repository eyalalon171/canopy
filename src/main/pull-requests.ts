/**
 * Each running session's open pull request address (sprint 2.11, P7; ADR 0011, amended). The agent reports it with
 * the session's usage; main keeps it here and never sends it to the window. The window asks to open the PR of a
 * session it names, and main opens the address it holds for that session, checked again as ADR 0019 checks a link:
 * only `http` and `https`.
 */
import { browserUrl } from './terminal-links';

export class PullRequestLinks {
  private readonly urls = new Map<string, string>();

  /** The session's latest report: its PR's address, or undefined once it has none (merged, closed, not found). */
  record(sessionId: string, url: string | undefined): void {
    if (url === undefined) this.urls.delete(sessionId);
    else this.urls.set(sessionId, url);
  }

  /** The session ended: its PR is no longer followed. */
  ended(sessionId: string): void {
    this.urls.delete(sessionId);
  }

  /**
   * Opens the PR of the session the window named, with `open` (the browser). False when the name isn't a session's,
   * the session has no PR, its address isn't `http` or `https`, or the browser fails.
   */
  async open(sessionId: unknown, open: (url: string) => Promise<void>): Promise<boolean> {
    if (typeof sessionId !== 'string') return false;
    const url = browserUrl(this.urls.get(sessionId));
    if (url === undefined) return false;
    try {
      await open(url);
      return true;
    } catch {
      return false;
    }
  }
}
