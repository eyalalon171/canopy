/**
 * What the first-run checks need of Claude Code (sprint 4.3, P3; ADR 0004): its version, whether it's signed in, and
 * how to fix either.
 *
 * `claude auth status --json`, measured on 2.1.346 (sprint 4.3 Log, P1 (a)), makes no network call: no socket while it
 * ran, and the same answer with outbound network denied. Signed in, it exits 0 with `"loggedIn": true` (a claude.ai
 * login or an `ANTHROPIC_API_KEY`); signed out, it exits 1 with `"loggedIn": false`. Its JSON also names the account
 * and its organisation: only `loggedIn` is read, and nothing of it is kept.
 */
import type { AgentFirstRun } from '../adapter';

/** The setup page of Claude Code's documentation. */
export const CLAUDE_SETUP_URL = 'https://code.claude.com/docs/en/setup';

/** `true`, `false`, or undefined when the output isn't the JSON `auth status --json` prints. */
export function claudeSignedIn(stdout: string, exitCode: number | null): boolean | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
  const loggedIn = (parsed as Record<string, unknown>)['loggedIn'];
  if (typeof loggedIn !== 'boolean') return undefined;
  // Measured: signed in exits 0, signed out 1. A signed-in reply from a failed run isn't one Canopy knows.
  if (loggedIn && exitCode !== 0) return undefined;
  if (!loggedIn && exitCode !== 0 && exitCode !== 1) return undefined;
  return loggedIn;
}

export const claudeFirstRun: AgentFirstRun = {
  versionArgs: ['--version'],
  signInArgs: ['auth', 'status', '--json'],
  signedIn: claudeSignedIn,
  install: (platform) => ({
    text:
      platform === 'win32'
        ? 'Install Claude Code from its setup page.'
        : 'Install Claude Code in a terminal with its install script, then check again.',
    ...(platform === 'win32' ? {} : { command: 'curl -fsSL https://claude.ai/install.sh | bash' }),
    url: CLAUDE_SETUP_URL,
  }),
  signIn: {
    text: 'Sign in in a terminal, with your Claude subscription or an Anthropic Console account, then check again.',
    command: 'claude auth login',
    url: CLAUDE_SETUP_URL,
  },
};
