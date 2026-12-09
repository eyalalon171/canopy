/**
 * Which of the user's extra arguments (Settings, sprint 2.4) Canopy refuses: flags that break what it relies on to
 * follow a session. From `claude --help` on 2.1.337, and a trial of the flags that might skip hooks (sprint 2.4 Log):
 * `--bare` and `--safe-mode` skip the hooks passed with `--settings`, so the lights would stop; `--restricted` and
 * `--setting-sources` keep them and are allowed.
 *
 * `--plugin-dir` is allowed (sprint 5.3): it's repeatable, so the user's own plugins load beside Canopy's workflow
 * plugin.
 *
 * `--mcp-config` and `-n` are Canopy's (sprint 5.4): the first carries the session API's server, and a config of the
 * user's could name a server `canopy` in its place; the second is the name Canopy gives a session started from the
 * plan. `--strict-mcp-config` is allowed: it keeps the servers `--mcp-config` names, Canopy's among them.
 */

const OWN = 'Canopy sets it itself to follow the session.';
const NEW_ID = "It changes the session's id, so Canopy would lose track of it.";
const ELSEWHERE = "It runs the session outside Canopy's terminal.";
const NO_SAVE = "It stops the conversation being saved, so Canopy couldn't reopen it.";
const NO_HOOKS = "It skips Canopy's hooks, so the lights would stop working.";
const EXITS = 'It makes claude exit at once.';
const API = "Canopy sets it itself, to give the session Canopy's API.";
const NAME = 'Canopy sets it itself, to name sessions started from the plan.';

/** Each refused flag, its short and long forms alike, with the reason shown in Settings. */
const REFUSED: ReadonlyMap<string, string> = new Map([
  ['--settings', OWN],
  ['--session-id', OWN],
  ['-r', OWN],
  ['--resume', OWN],
  ['-c', OWN],
  ['--continue', OWN],
  ['--mcp-config', API],
  ['-n', NAME],
  ['--name', NAME],
  ['--fork-session', NEW_ID],
  ['--from-pr', NEW_ID],
  ['--teleport', NEW_ID],
  ['-p', ELSEWHERE],
  ['--print', ELSEWHERE],
  ['--bg', ELSEWHERE],
  ['--background', ELSEWHERE],
  ['--desktop', ELSEWHERE],
  ['--cloud', ELSEWHERE],
  ['--tmux', ELSEWHERE],
  ['-w', ELSEWHERE],
  ['--worktree', ELSEWHERE],
  ['--no-session-persistence', NO_SAVE],
  ['--bare', NO_HOOKS],
  ['--safe-mode', NO_HOOKS],
  ['-h', EXITS],
  ['--help', EXITS],
  ['-v', EXITS],
  ['--version', EXITS],
]);

/** Why `args` can't be added to every session, naming the first refused flag; undefined when they can. */
export function checkClaudeArgs(args: readonly string[]): string | undefined {
  for (const arg of args) {
    // `--flag=value` is the same flag.
    const flag = arg.startsWith('--') ? (arg.split('=', 1)[0] ?? arg) : arg;
    const reason = REFUSED.get(flag);
    if (reason !== undefined) return `${flag}: ${reason}`;
  }
  return undefined;
}
