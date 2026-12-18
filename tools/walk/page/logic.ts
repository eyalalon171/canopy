/**
 * The walk page's step logic (sprint 4.5, P4 to P6), shared by the page (stripped to `logic.js` by `pnpm walk page`)
 * and by `pnpm walk watch --steps`. Pure: no DOM, no storage, no clock.
 *
 * The page keeps three kinds of record in its storage:
 * - `steps/<id>`: the user's mark (`UserMark`), as the walk pages before this one kept it.
 * - `claude/<id>`: Claude's mark (`ClaudeMark`), written by Claude from what the step left behind.
 * - `walk/failure`: the walk's stop (`Failure`), written by Claude; the user's choice on it clears it.
 * The user's mark always wins over Claude's.
 */

/** A user's mark. */
export type Status = 'pass' | 'fail' | 'skip';

/** Claude's mark: `look` asks the user to confirm a look from Claude's screenshot. */
export type ClaudeStatus = 'watching' | 'pass' | 'fail' | 'look';

/** What passes or fails a step: regular expressions over the watcher's lines, and what Claude reads, in words. */
export interface Check {
  readonly pass?: readonly string[];
  readonly fail?: readonly string[];
  readonly says: string;
}

export interface Step {
  readonly id: string;
  readonly sec: string;
  readonly do: string;
  readonly cmd?: string;
  readonly see: string;
  readonly check: Check;
  /** The step needs the user's eyes: Claude shows a screenshot and the user presses *Pass* or *Fail*. */
  readonly look?: boolean;
}

export interface Section {
  readonly id: string;
  readonly title: string;
}

/** A walk's `steps.json`. */
export interface Walk {
  readonly title: string;
  readonly sub: string;
  readonly setup: readonly string[];
  readonly sections: readonly Section[];
  readonly steps: readonly Step[];
}

export interface UserMark {
  readonly status?: Status | null;
  readonly note?: string;
  readonly shots?: readonly { readonly id: string }[];
  readonly at?: number;
}

export interface ClaudeMark {
  readonly status: ClaudeStatus;
  /** What Claude read, in a line or two: the event, the file, the row. */
  readonly evidence?: string;
  /** An asset id: Claude's screenshot of the window. */
  readonly shot?: string;
  readonly at?: number;
}

export type Choice = 'retry' | 'skip' | 'end';

export interface Failure {
  readonly step: string;
  readonly what: string;
  readonly cause?: string;
  readonly choice?: Choice;
  readonly at?: number;
}

const STATUSES: readonly string[] = ['pass', 'fail', 'skip'];
const CLAUDE_STATUSES: readonly string[] = ['watching', 'pass', 'fail', 'look'];
const CHOICES: readonly string[] = ['retry', 'skip', 'end'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function strings(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/** A `steps.json`, checked: every field the page and the watcher read, each pattern compiled, ids unique. */
export function validateWalk(data: unknown): { walk?: Walk; errors: string[] } {
  const errors: string[] = [];
  if (!isObject(data)) return { errors: ['steps.json is not an object'] };
  for (const key of ['title', 'sub'] as const)
    if (typeof data[key] !== 'string') errors.push(`${key} is not a string`);
  if (!strings(data['setup'])) errors.push('setup is not a list of strings');
  const sections = Array.isArray(data['sections']) ? data['sections'] : [];
  if (!Array.isArray(data['sections'])) errors.push('sections is not a list');
  const sectionIds = new Set<string>();
  for (const [i, s] of sections.entries()) {
    if (!isObject(s) || typeof s['id'] !== 'string' || typeof s['title'] !== 'string')
      errors.push(`section ${String(i + 1)} needs an id and a title`);
    else sectionIds.add(s['id']);
  }
  const steps = Array.isArray(data['steps']) ? data['steps'] : [];
  if (!Array.isArray(data['steps'])) errors.push('steps is not a list');
  const ids = new Set<string>();
  for (const [i, s] of steps.entries()) {
    const at = `step ${String(i + 1)}`;
    if (!isObject(s)) {
      errors.push(`${at} is not an object`);
      continue;
    }
    const id = s['id'];
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id))
      errors.push(`${at}: id is not letters, digits, - or _`);
    else if (ids.has(id)) errors.push(`${at}: id ${id} is used twice`);
    else ids.add(id);
    if (typeof s['sec'] !== 'string' || !sectionIds.has(s['sec']))
      errors.push(`${at}: sec names no section`);
    for (const key of ['do', 'see'] as const)
      if (typeof s[key] !== 'string') errors.push(`${at}: ${key} is not a string`);
    if (s['cmd'] !== undefined && typeof s['cmd'] !== 'string')
      errors.push(`${at}: cmd is not a string`);
    if (s['look'] !== undefined && typeof s['look'] !== 'boolean')
      errors.push(`${at}: look is not true or false`);
    const check = s['check'];
    if (!isObject(check) || typeof check['says'] !== 'string') {
      errors.push(`${at}: check needs says, what Claude reads`);
      continue;
    }
    for (const key of ['pass', 'fail'] as const) {
      const patterns = check[key];
      if (patterns === undefined) continue;
      if (!strings(patterns)) {
        errors.push(`${at}: check.${key} is not a list of strings`);
        continue;
      }
      for (const p of patterns) {
        try {
          new RegExp(p);
        } catch {
          errors.push(`${at}: check.${key} pattern ${p} doesn't compile`);
        }
      }
    }
  }
  return errors.length > 0 ? { errors } : { walk: data as unknown as Walk, errors };
}

export function isUserMark(value: unknown): value is UserMark {
  return (
    isObject(value) &&
    (value['status'] === undefined ||
      value['status'] === null ||
      STATUSES.includes(value['status'] as string))
  );
}

export function isClaudeMark(value: unknown): value is ClaudeMark {
  return isObject(value) && CLAUDE_STATUSES.includes(value['status'] as string);
}

export function isFailure(value: unknown): value is Failure {
  return (
    isObject(value) &&
    typeof value['step'] === 'string' &&
    typeof value['what'] === 'string' &&
    (value['choice'] === undefined || CHOICES.includes(value['choice'] as string))
  );
}

/** A step's mark as the page counts it: the user's, when there is one, else Claude's pass or fail. */
export interface Mark {
  readonly status: Status | 'look' | 'watching' | undefined;
  readonly by: 'user' | 'claude' | undefined;
}

export function markOf(user: UserMark | undefined, claude: ClaudeMark | undefined): Mark {
  const mine = user?.status;
  if (mine !== undefined && mine !== null) return { status: mine, by: 'user' };
  if (claude === undefined) return { status: undefined, by: undefined };
  return { status: claude.status, by: 'claude' };
}

export interface Tally {
  readonly pass: number;
  readonly fail: number;
  readonly skip: number;
  /** Looks Claude asks the user to confirm. */
  readonly look: number;
  readonly open: number;
  readonly byClaude: number;
  readonly byUser: number;
}

/** The progress: each step counted once, by its mark; a look waiting or a step watched is open. */
export function tally(
  steps: readonly Step[],
  users: Readonly<Record<string, UserMark | undefined>>,
  claudes: Readonly<Record<string, ClaudeMark | undefined>>,
): Tally {
  let pass = 0,
    fail = 0,
    skip = 0,
    look = 0,
    byClaude = 0,
    byUser = 0;
  for (const step of steps) {
    const mark = markOf(users[step.id], claudes[step.id]);
    if (mark.status === 'pass') pass++;
    else if (mark.status === 'fail') fail++;
    else if (mark.status === 'skip') skip++;
    else if (mark.status === 'look') look++;
    else continue;
    if (mark.status === 'look') continue;
    if (mark.by === 'user') byUser++;
    else byClaude++;
  }
  return { pass, fail, skip, look, open: steps.length - pass - fail - skip, byClaude, byUser };
}

/** Whether the walk is stopped: a failure the user hasn't chosen on yet. */
export function stopped(failure: Failure | undefined): failure is Failure {
  return failure !== undefined && failure.choice === undefined;
}

/** The steps greyed while the walk is stopped: every step after the failed one. */
export function greyed(steps: readonly Step[], failure: Failure | undefined): Set<string> {
  if (!stopped(failure)) return new Set();
  const at = steps.findIndex((s) => s.id === failure.step);
  return new Set(at < 0 ? [] : steps.slice(at + 1).map((s) => s.id));
}

/** What a watcher line says of `step`: `fail` when a fail pattern matches (it wins), `pass` when a pass one does. */
export function checkEvent(step: Step, line: string): 'pass' | 'fail' | undefined {
  if ((step.check.fail ?? []).some((p) => new RegExp(p).test(line))) return 'fail';
  if ((step.check.pass ?? []).some((p) => new RegExp(p).test(line))) return 'pass';
  return undefined;
}

/** The next open step: the first with no pass or skip, from `from` on (a walk continued mid-way). */
export function nextOpen(
  steps: readonly Step[],
  marks: Readonly<Record<string, Mark['status']>>,
  from?: string,
): Step | undefined {
  const start =
    from === undefined
      ? 0
      : Math.max(
          0,
          steps.findIndex((s) => s.id === from),
        );
  return steps.slice(start).find((s) => {
    const m = marks[s.id];
    return m !== 'pass' && m !== 'skip';
  });
}

/** Text from a step, the page's storage or Claude, made safe for HTML. */
export function esc(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

/** A step's own text, escaped, with `code`, **bold** and *italic*; a `\*` stays a star. */
export function fmt(text: string): string {
  return esc(text)
    .replace(/\\\*/g, '&#42;')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}
