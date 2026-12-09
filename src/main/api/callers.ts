/**
 * Who may call the session API (sprint 5.4, P2): each session Canopy launches gets a secret, made for that launch and
 * kept only here, in main's memory. The session's MCP bridge sends its Canopy id and the secret as its first line; a
 * caller is that session only while the pair matches. Forgotten when the session ends.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';

export class ApiCallers {
  readonly #secrets = new Map<string, Buffer>();

  /** A new secret for `sessionId`'s launch, replacing any earlier one (a reopen). */
  issue(sessionId: string): string {
    const secret = randomBytes(32);
    this.#secrets.set(sessionId, secret);
    return secret.toString('hex');
  }

  /** Whether `secret` is `sessionId`'s current one. */
  verify(sessionId: string, secret: string): boolean {
    const known = this.#secrets.get(sessionId);
    if (known === undefined || !/^[0-9a-f]{64}$/.test(secret)) return false;
    return timingSafeEqual(known, Buffer.from(secret, 'hex'));
  }

  forget(sessionId: string): void {
    this.#secrets.delete(sessionId);
  }
}
