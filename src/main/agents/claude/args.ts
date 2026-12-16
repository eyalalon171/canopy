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

/**
 * The permission modes a repo's sessions may start in (sprint 7.5, P2), as `claude --permission-mode` takes them: from
 * `claude --help` on 2.1.346 and the sprint's opening trial, where each showed its own footer. `plan`, `dontAsk` and
 * `bypassPermissions` aren't offered (maintainer, 2026-12-14).
 */
const PERMISSION_MODES: ReadonlySet<string> = new Set(['manual', 'acceptEdits', 'auto']);

/**
 * Why `mode` can't be passed as `--permission-mode`, or undefined when it can (sprint 7.5, P2). An unknown mode makes
 * `claude` exit at once (the opening trial: `error: option '--permission-mode <mode>' argument … is invalid`).
 */
export function checkClaudePermissionMode(mode: string): string | undefined {
  return PERMISSION_MODES.has(mode) ? undefined : `${mode} isn't a permission mode Canopy passes.`;
}

/**
 * Why `prompt` can't be `claude`'s first prompt, or undefined when it can (sprint 5.21, P6a). One bare word, of a
 * command's shape, is refused: `claude` reads its first argument as a command of its own when it names one, even after
 * a `--` (the sprint's opening trial on 2.1.346: `claude -- doctor` ran `claude doctor`), so a prompt such as `update`
 * would run a command and start no turn. Refused whatever the word, since the commands change with Claude Code.
 */
export function checkClaudePrompt(prompt: string): string | undefined {
  if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(prompt))
    return `The prompt is one word, which \`claude\` could read as a command of its own (\`claude ${prompt}\`): say what to do in a few words.`;
  return undefined;
}

/**
 * T5-116: the line every session of a repo with *Ask with options* on gets, appended to Claude Code's system prompt
 * with `--append-system-prompt`, so a question with a few answers comes as `AskUserQuestion`, which *Fly* answers in
 * place with a key. Fixed text of the adapter's: nothing from the window or the repo reaches it.
 */
export const ASK_LINE =
  'Canopy shows your questions to the user as cards they answer with one key. Whenever the answer is one of a few ' +
  'choices (a yes or no, a pick between options, an OK to commit, push or merge), ask with the AskUserQuestion tool, ' +
  "the recommended option first, rather than in text. Ask an open question, whose answer is in the user's own " +
  'words, in text.';

const APPEND = '--append-system-prompt';

/**
 * The user's extra arguments with `line` appended to the system prompt (T5-116). `claude` keeps only the last
 * `--append-system-prompt` it's given (the task's opening trial on 2.1.348, both orders and the `=` form), so a user's
 * own is taken out and its text passed after the line, in the one flag, after the rest of their arguments. A user's
 * `--append-system-prompt-file` is left as it is: `claude` applies it beside the flag (the same trial).
 */
export function withAppendedLine(extraArgs: readonly string[], line: string): string[] {
  const rest: string[] = [];
  let own: string | undefined;
  for (let i = 0; i < extraArgs.length; i += 1) {
    const arg = extraArgs[i] ?? '';
    if (arg === APPEND) {
      // With no value after it, `claude` would refuse it: it is dropped with the rest.
      if (i + 1 < extraArgs.length) own = extraArgs[i + 1];
      i += 1;
    } else if (arg.startsWith(`${APPEND}=`)) own = arg.slice(APPEND.length + 1);
    else rest.push(arg);
  }
  const text = own === undefined || own.trim() === '' ? line : `${line}\n\n${own}`;
  return [...rest, APPEND, text];
}
