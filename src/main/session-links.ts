/**
 * Each running session's latest link of each kind (sprint 2.12, P3), such as a Claude artifact it published. The
 * agent reports the address; main keeps it here and never sends it to the window, as it keeps a PR's
 * (`pull-requests.ts`). The window asks to open a session's link of a kind, and main opens the address it holds,
 * checked again: only `https`.
 */
import type { SessionLink } from '../shared/api';

const KINDS: ReadonlySet<string> = new Set<SessionLink['kind']>(['artifact']);

/** `url` when it's an `https` address, else undefined. */
export function httpsUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

export class SessionLinks {
  private readonly urls = new Map<string, Map<string, string>>();

  /** The session's latest link of its kind replaces the one before. False when the address isn't `https`. */
  record(sessionId: string, link: SessionLink, url: string): boolean {
    const checked = httpsUrl(url);
    if (checked === undefined) return false;
    const own = this.urls.get(sessionId) ?? new Map<string, string>();
    own.set(link.kind, checked);
    this.urls.set(sessionId, own);
    return true;
  }

  /** The session ended: its links are no longer kept. */
  ended(sessionId: string): void {
    this.urls.delete(sessionId);
  }

  /**
   * Opens the link of `kind` of the session the window named, with `open` (the browser). False when either name is
   * unknown, the session has no such link, or the browser fails.
   */
  async open(
    sessionId: unknown,
    kind: unknown,
    open: (url: string) => Promise<void>,
  ): Promise<boolean> {
    if (typeof sessionId !== 'string' || typeof kind !== 'string' || !KINDS.has(kind)) {
      return false;
    }
    const url = httpsUrl(this.urls.get(sessionId)?.get(kind));
    if (url === undefined) return false;
    try {
      await open(url);
      return true;
    } catch {
      return false;
    }
  }
}
