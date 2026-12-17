/**
 * The screen (sprint 7.4, P4; ADR 0027): whether a dialog a session's `PermissionRequest` holds is *inside* the limit a
 * full-auto batch's lead may propose an answer for, or *outside* it, where it goes to the user alone and no lead is
 * told. Read from the request alone (the tool, its input, its paths and the session's `cwd`, the fields P1 (c) read
 * from saved runs), never from text the session wrote around it. Fixed rules; anything they can't read is outside.
 *
 * - Edit, Write, NotebookEdit, Read, Glob and Grep: inside when every path, resolved with symlinks followed, is inside
 *   the session's own worktree and not in its `.git`.
 * - Bash: inside unless some part of the command reaches the network, is one of the destructive commands listed
 *   below, names a path outside the worktree (an absolute one, `~`, or a `..` that leaves it), or can't be read (a
 *   command or process substitution, `eval`, a here-document, a variable).
 * - A question (`AskUserQuestion`) is inside: it has no effect of its own, and the lead judges it.
 * - Outside always: a plan's approval, `WebFetch`, `WebSearch`, any MCP tool, a subagent's request and any tool not
 *   named here.
 */
import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';

import type { RequestScreen } from '../adapter';

export type Screen = RequestScreen;

const INSIDE: Screen = { inside: true };

function outside(reason: string): Screen {
  return { inside: false, reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The path a file tool's input names, by tool: the key it's read from, and whether it may be left out. */
const FILE_TOOLS: Readonly<Record<string, { readonly key: string; readonly optional: boolean }>> = {
  Edit: { key: 'file_path', optional: false },
  Write: { key: 'file_path', optional: false },
  NotebookEdit: { key: 'notebook_path', optional: false },
  Read: { key: 'file_path', optional: false },
  Glob: { key: 'path', optional: true },
  Grep: { key: 'path', optional: true },
};

/**
 * An absolute path as the system resolves it: step by step from the root, each link followed as it's met, so a `..`
 * after a link climbs from where the link leads, as the shell's does. Steps past the last that exists are kept as
 * named (a file about to be written).
 */
function real(path: string): string {
  let at: string = sep;
  for (const step of path.split(/[/\\]+/)) {
    if (step === '' || step === '.') continue;
    if (step === '..') {
      at = dirname(at);
      continue;
    }
    const next = join(at, step);
    try {
      at = realpathSync(next);
    } catch {
      at = next;
    }
  }
  return at;
}

/** Where `path` (absolute, real) is from `root` (real): inside it, in its `.git`, or outside it. */
function place(path: string, root: string): 'inside' | 'git' | 'outside' {
  if (path !== root && !path.startsWith(root.endsWith(sep) ? root : root + sep)) return 'outside';
  return path.slice(root.length).split(/[/\\]/).includes('.git') ? 'git' : 'inside';
}

/** Why `path`, as a tool or a command names it from `cwd`, is outside `worktree`; undefined when it's inside. */
function pathProblem(path: string, cwd: string, worktree: string): string | undefined {
  if (path.startsWith('~')) return `names ${path}, in the home folder`;
  switch (place(real(isAbsolute(path) ? path : `${cwd}${sep}${path}`), real(worktree))) {
    case 'inside':
      return undefined;
    case 'git':
      return `names ${path}, in the repo's .git`;
    case 'outside':
      return `names ${path}, outside the session's worktree`;
  }
}

// -------------------------------------------------------------------------------------------------------------------
// Bash

/** Commands that reach the network, alone or with a subcommand (P4). */
const NETWORK = new Set([
  'gh',
  'glab',
  'curl',
  'wget',
  'ssh',
  'scp',
  'sftp',
  'rsync',
  'nc',
  'ncat',
  'telnet',
  'ftp',
  'npx',
]);
const GIT_NETWORK = new Set(['push', 'fetch', 'pull', 'remote', 'clone', 'ls-remote', 'submodule']);
const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const PACKAGE_NETWORK = new Set([
  'publish',
  'install',
  'i',
  'add',
  'dlx',
  'update',
  'upgrade',
  'login',
  'exec-remote',
]);
/** Commands outside however they're called (P4). */
const DESTRUCTIVE = new Set(['sudo', 'su', 'chmod', 'chown', 'chgrp']);
/** Words that run another command the screen can't read, so a push inside `bash -c` is never inside. */
const UNREADABLE = new Set([
  'eval',
  'exec',
  'source',
  '.',
  'xargs',
  'env',
  'bash',
  'sh',
  'zsh',
  'command',
  'nohup',
  'time',
]);

/** Split a command into its parts by `;`, `&&`, `||`, `|`, `&` and new lines, quotes kept; undefined if unbalanced. */
function parts(command: string): string[][] | undefined {
  const out: string[][] = [];
  let words: string[] = [];
  let word = '';
  let quote: '"' | "'" | undefined;
  let has = false;
  const endWord = () => {
    if (has) words.push(word);
    word = '';
    has = false;
  };
  const endPart = () => {
    endWord();
    if (words.length > 0) out.push(words);
    words = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i] ?? '';
    if (quote !== undefined) {
      if (c === quote) quote = undefined;
      else if (c === '\\' && quote === '"' && i + 1 < command.length) word += command[++i] ?? '';
      else word += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      has = true;
    } else if (c === '\\' && i + 1 < command.length) {
      word += command[++i] ?? '';
      has = true;
    } else if (c === ' ' || c === '\t') {
      endWord();
    } else if (c === ';' || c === '\n' || c === '|' || c === '&') {
      // `2>&1` and `&>` keep their `&` in the redirection's word.
      if (c === '&' && (word.endsWith('>') || command[i + 1] === '>')) {
        word += c;
        has = true;
        continue;
      }
      endPart();
      if ((c === '|' || c === '&') && command[i + 1] === c) i++;
    } else if (c === '>' || c === '<') {
      // A redirection's target is a word of its own, checked as a path.
      const op = c + (command[i + 1] === '>' || command[i + 1] === '&' ? (command[++i] ?? '') : '');
      if (/^\d+$/.test(word)) {
        word = '';
        has = false;
      } else endWord();
      words.push(op);
    } else {
      word += c;
      has = true;
    }
  }
  if (quote !== undefined) return undefined;
  endPart();
  return out;
}

/** The first word that isn't a variable assignment (`A=1 pnpm test`). */
function commandWord(
  words: readonly string[],
): { name: string; args: readonly string[] } | undefined {
  let i = 0;
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i] ?? '')) i++;
  const name = words[i];
  if (name === undefined) return undefined;
  return { name: name.split('/').pop() ?? name, args: words.slice(i + 1) };
}

/** A git command's subcommand, past `-C <dir>`, `-c <k=v>` and other options. */
function gitSub(args: readonly string[]): { sub: string | undefined; rest: readonly string[] } {
  let i = 0;
  while (i < args.length) {
    const a = args[i] ?? '';
    if (a === '-C' || a === '-c' || a === '--git-dir' || a === '--work-tree') i += 2;
    else if (a.startsWith('-')) i++;
    else break;
  }
  return { sub: args[i], rest: args.slice(i + 1) };
}

function rmForces(args: readonly string[]): boolean {
  return args.some(
    (a) => a === '--recursive' || a === '--force' || (/^-[A-Za-z]+$/.test(a) && /[rRf]/.test(a)),
  );
}

/** Why one part of a command is outside the limit, or undefined. */
function partProblem(words: readonly string[]): string | undefined {
  const found = commandWord(words);
  if (found === undefined) return undefined;
  const { name, args } = found;
  if (UNREADABLE.has(name)) return `runs ${name}, which runs a command the screen can't read`;
  if (NETWORK.has(name)) return `runs ${name}, which reaches the network`;
  if (DESTRUCTIVE.has(name)) return `runs ${name}`;
  if (name === 'rm' && rmForces(args)) return 'removes files with -r or -f';
  if (PACKAGE_MANAGERS.has(name)) {
    const sub = args.find((a) => !a.startsWith('-'));
    if (sub !== undefined && PACKAGE_NETWORK.has(sub))
      return `runs ${name} ${sub}, which reaches the network`;
  }
  if (name === 'git') {
    const { sub, rest } = gitSub(args);
    if (sub !== undefined && GIT_NETWORK.has(sub))
      return `runs git ${sub}, which reaches the network`;
    if (sub === 'reset' && rest.includes('--hard')) return 'runs git reset --hard';
    if (sub === 'clean') return 'runs git clean';
    if (
      sub === 'branch' &&
      rest.some(
        (a) =>
          a === '-D' ||
          a === '--force' ||
          (a.startsWith('-') && !a.startsWith('--') && a.includes('D')),
      )
    )
      return 'deletes a branch with git branch -D';
    if (sub === 'worktree' && rest[0] === 'remove') return 'runs git worktree remove';
  }
  return undefined;
}

/** The parts of a word that may name a path: the word, and what follows an `=` in an option. */
function pathWords(word: string): string[] {
  const eq = word.startsWith('-') ? word.indexOf('=') : -1;
  return eq < 0 ? [word] : [word.slice(eq + 1)];
}

/** Whether a word names a path the screen must check: absolute, `~`, or with a `..` step. */
function namesPath(word: string): boolean {
  return word.startsWith('/') || word.startsWith('~') || word.split('/').includes('..');
}

/** Paths every command may name. */
const ALWAYS_FINE = new Set(['/dev/null', '/dev/stdout', '/dev/stderr']);

function bashScreen(command: string, cwd: string, worktree: string): Screen {
  if (/\$\(|`|<\(|>\(/.test(command))
    return outside("can't be read: a command or process substitution");
  if (/<<-?\s*['"]?\w/.test(command)) return outside("can't be read: a here-document");
  if (command.includes('$')) return outside("can't be read: a variable");
  const split = parts(command);
  if (split === undefined) return outside("can't be read: an unclosed quote");
  for (const words of split) {
    const problem = partProblem(words);
    if (problem !== undefined) return outside(problem);
    for (const word of words) {
      for (const candidate of pathWords(word)) {
        if (ALWAYS_FINE.has(candidate) || candidate === '') continue;
        // A word is a path when it looks like one, or names a file that exists (through a link out, say).
        if (!namesPath(candidate) && !existsSync(resolve(cwd, candidate))) continue;
        const where = pathProblem(candidate, cwd, worktree);
        if (where !== undefined) return outside(where);
      }
    }
  }
  return INSIDE;
}

// -------------------------------------------------------------------------------------------------------------------

/**
 * The screen of a `PermissionRequest` hook's payload, for a session whose worktree is `worktree`. Reads `tool_name`,
 * `tool_input`, `cwd` and `agent_id` alone.
 */
export function screenRequest(hook: Readonly<Record<string, unknown>>, worktree: string): Screen {
  if (hook['agent_id'] !== undefined) return outside("a subagent's request");
  const tool = hook['tool_name'];
  if (typeof tool !== 'string') return outside('no tool named');
  const input = isRecord(hook['tool_input']) ? hook['tool_input'] : {};
  const cwdValue = hook['cwd'];
  const cwd = typeof cwdValue === 'string' && isAbsolute(cwdValue) ? cwdValue : worktree;
  if (place(real(cwd), real(worktree)) !== 'inside') {
    return outside("the session's folder is outside its worktree");
  }

  if (tool === 'AskUserQuestion') return INSIDE;
  if (tool === 'ExitPlanMode') return outside("a plan's approval");
  if (tool === 'WebFetch' || tool === 'WebSearch') return outside(`${tool} reaches the network`);
  if (tool.startsWith('mcp__')) return outside('an MCP tool');

  const file = FILE_TOOLS[tool];
  if (file !== undefined) {
    const path = input[file.key];
    if (path === undefined && file.optional) return INSIDE;
    if (typeof path !== 'string' || path === '') return outside(`${tool} names no path`);
    const where = pathProblem(path, cwd, worktree);
    return where === undefined ? INSIDE : outside(`${tool} ${where}`);
  }
  if (tool === 'Bash') {
    const command = input['command'];
    if (typeof command !== 'string' || command.trim() === '')
      return outside('Bash runs no command');
    return bashScreen(command, cwd, worktree);
  }
  return outside(`${tool}, a tool the screen doesn't know`);
}
