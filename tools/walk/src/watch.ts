/**
 * `pnpm walk watch <data folder> [--steps <steps.json>] [--from <step id>] [--since <time>] [--projects <folder>]`
 * (sprint 4.5, P3): one line per event a watched walk leaves behind, for Claude's Monitor to read as the user walks.
 *
 * - A new *Activity* row (`<data>/activity/*.jsonl`): a turn's end (its start is the transcript's prompt), a session
 *   API call, a Window row.
 * - A message's new status in `<data>/messages.json`.
 * - A change in `<data>/batch.json`, field by field.
 * - A prompt, message, notice, tool call, tool result or answer in the transcript of a session of
 *   `<data>/sessions.json` (read as `pnpm transcript` reads it).
 * - A repo's `HEAD` or branch change, in each folder of `<data>/repos.json` and each session's folder (its worktrees).
 *
 * Nothing from outside the data folder's sessions and repos is printed, and every prompt, reply or text is cut to 120
 * characters on one line. It reads, and writes nothing; its `git` reads take no lock (`GIT_OPTIONAL_LOCKS=0`).
 *
 * With `--steps`, a line that a step's `check` matches is followed by a `step` line: `step 14 (s14) passes?` for the
 * next open step from `--from`, which Claude confirms on the page. `--since` (an ISO time or epoch ms) prints the
 * Activity rows and transcript events from then on at the start: a re-armed watch picks up where the last one ended.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  conversationsOf,
  defaultProjects,
  findTranscript,
  parseTranscript,
  readSessions,
  type Event,
  type Session,
} from '../../transcript/src/transcript.ts';
import { checkEvent, nextOpen, validateWalk, type Step } from '../page/logic.ts';

/** The longest text in a line, in characters. */
export const CUT = 120;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** `text` on one line, cut to `max` characters with `…`. */
export function cut(text: string, max = CUT): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= max ? line : `${line.slice(0, max - 1)}…`;
}

function quote(text: string): string {
  return `«${cut(text)}»`;
}

/** A time as the line's `HH:MM:SS`, local. */
export function clock(at: number): string {
  const d = new Date(at);
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function counts(list: unknown): string {
  if (!Array.isArray(list)) return '';
  return list
    .filter(isObject)
    .map((t) => `${str(t['name'])}×${String(t['count'])}`)
    .join(' ');
}

/** One Activity row as a line, or undefined for a line that isn't a row (the file's version line). */
export function activityLine(row: Json, again: boolean): string | undefined {
  const who = str(row['sessionName']) || 'Canopy';
  const kind = row['kind'];
  if (kind === 'turn') {
    const from = str(row['from']);
    const sender = str(row['sender']);
    const tools = counts(row['tools']);
    const calls = counts(row['calls']);
    const files = Array.isArray(row['files']) ? row['files'].map(str).join(' ') : '';
    return [
      `activity turn ${who} ${str(row['ending'])}${again ? ' (again)' : ''}`,
      from === '' ? '' : `from ${from}${sender === '' ? '' : ` ${sender}`}`,
      quote(str(row['prompt'])),
      row['reply'] === undefined ? '' : `→ ${quote(str(row['reply']))}`,
      tools === '' ? '' : `tools ${tools}`,
      calls === '' ? '' : `calls ${calls}`,
      files === '' ? '' : `files ${cut(files)}`,
    ]
      .filter((p) => p !== '')
      .join(' ');
  }
  if (kind === 'call') {
    const error = str(row['error']);
    return [
      `activity call ${who} ${str(row['tool'])} ${str(row['outcome'])}`,
      row['args'] === undefined ? '' : quote(JSON.stringify(row['args'])),
      error === '' ? '' : `error ${quote(error)}`,
    ]
      .filter((p) => p !== '')
      .join(' ');
  }
  if (kind === 'window') {
    const name = str(row['sessionName']);
    return `activity window ${str(row['action'])}${name === '' ? '' : ` ${name}`}: ${quote(str(row['text']))}`;
  }
  return undefined;
}

interface Message {
  readonly id: string;
  readonly status: string;
  readonly from: string;
  readonly to: string;
  readonly text: string;
}

/** The messages of a `messages.json`'s data, by id. */
export function readMessages(data: unknown): Map<string, Message> {
  const out = new Map<string, Message>();
  if (!isObject(data) || !Array.isArray(data['messages'])) return out;
  for (const m of data['messages']) {
    if (!isObject(m) || typeof m['id'] !== 'string') continue;
    const end = (e: unknown): string => (isObject(e) ? str(e['name']) : '') || 'Canopy';
    out.set(m['id'], {
      id: m['id'],
      status: str(m['status']),
      from: end(m['from']),
      to: end(m['to']),
      text: str(m['text']),
    });
  }
  return out;
}

/** A line for each message that is new or changed its status. */
export function messageLines(before: Map<string, Message>, after: Map<string, Message>): string[] {
  const lines: string[] = [];
  for (const [id, m] of after) {
    const was = before.get(id);
    if (was === undefined) lines.push(`message ${m.from} → ${m.to} ${m.status}: ${quote(m.text)}`);
    else if (was.status !== m.status)
      lines.push(`message ${m.from} → ${m.to} ${was.status} → ${m.status}: ${quote(m.text)}`);
  }
  return lines;
}

/** A JSON value's leaves by path, arrays keyed by an item's `branch`, `id` or `repoPath` where it has one. */
export function flatten(
  value: unknown,
  path = '',
  out = new Map<string, string>(),
): Map<string, string> {
  if (Array.isArray(value)) {
    value.forEach((item, i) => {
      const key = isObject(item)
        ? str(item['branch']) || str(item['id']) || basename(str(item['repoPath'])) || String(i)
        : String(i);
      flatten(item, `${path}[${key}]`, out);
    });
    if (value.length === 0) out.set(path, '[]');
  } else if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) flatten(v, path === '' ? k : `${path}.${k}`, out);
  } else {
    out.set(path, value === undefined ? 'undefined' : JSON.stringify(value));
  }
  return out;
}

/** A line for each field of `batch.json` that was added, changed or removed. */
export function batchLines(before: unknown, after: unknown): string[] {
  const was = flatten(before);
  const now = flatten(after);
  const lines: string[] = [];
  for (const [path, v] of now) {
    const old = was.get(path);
    if (old === undefined) lines.push(`batch ${path} = ${cut(v)}`);
    else if (old !== v) lines.push(`batch ${path} ${cut(old, 50)} → ${cut(v)}`);
  }
  for (const path of was.keys()) if (!now.has(path)) lines.push(`batch ${path} removed`);
  return lines;
}

/** A transcript event as a line. */
export function transcriptLine(who: string, event: Event): string {
  switch (event.kind) {
    case 'prompt':
      return `transcript ${who} prompt ${quote(event.text)}`;
    case 'command':
      return `transcript ${who} command ${quote(event.text)}`;
    case 'message':
      return `transcript ${who} message from ${event.from} ${quote(event.text)}`;
    case 'notice':
      return `transcript ${who} notice ${quote(event.text)}`;
    case 'compact':
      return `transcript ${who} compacted`;
    case 'answer':
      return `transcript ${who} answer ${quote(event.text)}`;
    case 'tool':
      return `transcript ${who} tool ${event.name} ${quote(event.summary)}`;
    case 'result':
      return `transcript ${who} result ${event.name} ${event.error ? 'error' : 'ok'} ${quote(event.text)}`;
  }
}

/** What git says of a folder: its `HEAD`, its branch, and (for a repo's own folder) its branches. */
export interface GitState {
  readonly head: string;
  readonly branch: string;
  readonly branches: Readonly<Record<string, string>>;
}

export type GitReader = (folder: string, withBranches: boolean) => GitState | undefined;

/** Reads a folder with the real `git`, taking no lock; undefined when it isn't a repo (or is gone). */
export const readGit: GitReader = (folder, withBranches) => {
  if (!existsSync(folder)) return undefined;
  const git = (...args: string[]): string =>
    execFileSync('git', ['-C', folder, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    }).trim();
  try {
    const head = git('rev-parse', '--short', 'HEAD');
    let branch = '';
    try {
      branch = git('symbolic-ref', '--short', '-q', 'HEAD');
    } catch {
      branch = '(detached)';
    }
    const branches: Record<string, string> = {};
    if (withBranches) {
      for (const line of git(
        'for-each-ref',
        '--format=%(refname:short) %(objectname:short)',
        'refs/heads',
      ).split('\n')) {
        const [name, sha] = line.split(' ');
        if (name !== undefined && name !== '' && sha !== undefined) branches[name] = sha;
      }
    }
    return { head, branch, branches };
  } catch {
    return undefined;
  }
};

/** A line for each change between two reads of one folder. */
export function gitLines(
  name: string,
  before: GitState | undefined,
  after: GitState | undefined,
): string[] {
  if (before === undefined && after === undefined) return [];
  if (before === undefined)
    return after === undefined ? [] : [`git ${name} appeared on ${after.branch} at ${after.head}`];
  if (after === undefined) return [`git ${name} gone`];
  const lines: string[] = [];
  if (before.branch !== after.branch)
    lines.push(`git ${name} switched ${before.branch} → ${after.branch} at ${after.head}`);
  else if (before.head !== after.head)
    lines.push(`git ${name} HEAD ${after.branch} ${before.head} → ${after.head}`);
  for (const [b, sha] of Object.entries(after.branches)) {
    const was = before.branches[b];
    if (was === undefined) lines.push(`git ${name} branch ${b} created at ${sha}`);
    else if (was !== sha) lines.push(`git ${name} branch ${b} ${was} → ${sha}`);
  }
  for (const b of Object.keys(before.branches))
    if (!(b in after.branches)) lines.push(`git ${name} branch ${b} deleted`);
  return lines;
}

/** The repos of `<data>/repos.json`: each folder and its name. */
export function readRepos(dataFolder: string): { path: string; name: string }[] {
  const file = join(dataFolder, 'repos.json');
  if (!existsSync(file)) return [];
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!isObject(data) || !Array.isArray(data['repos'])) return [];
  return data['repos']
    .filter(isObject)
    .map((r) => ({ path: str(r['path']), name: str(r['name']) || basename(str(r['path'])) }))
    .filter((r) => r.path !== '');
}

function readJson(file: string): unknown {
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown) : undefined;
  } catch {
    return undefined; // mid-write: read again at the next poll
  }
}

/** A session to watch, and its name in a line: its repo's name and its own, as the sidebar numbers it. */
export interface Watched {
  readonly session: Session;
  readonly who: string;
}

/**
 * The data folder's sessions: each of `sessions.json` (its `number` and `repoPath` read here, the rest as
 * `pnpm transcript` reads it), and Canopy's own session (`canopy-session.json`'s `id`, run in `<data>/canopy-session`).
 */
export function watchedSessions(dataFolder: string): Watched[] {
  let sessions: Session[];
  try {
    sessions = readSessions(dataFolder);
  } catch {
    return [];
  }
  const raw = readJson(join(dataFolder, 'sessions.json'));
  const extra = new Map<string, { number?: number; repoPath: string }>();
  if (isObject(raw) && Array.isArray(raw['sessions']))
    for (const s of raw['sessions'].filter(isObject)) {
      const n = s['number'];
      extra.set(str(s['id']), {
        ...(typeof n === 'number' ? { number: n } : {}),
        repoPath: str(s['repoPath']),
      });
    }
  const repos = readRepos(dataFolder);
  const out: Watched[] = sessions.map((session) => {
    const more = extra.get(session.id);
    const repo = repos.find((r) => r.path === (more?.repoPath ?? '') || r.path === session.folder);
    const where = repo?.name ?? basename(more?.repoPath || session.folder);
    const own =
      session.name ??
      (more?.number === undefined ? session.label : `Session ${String(more.number)}`);
    return { session, who: `${where}/${cut(own, 40)}` };
  });
  const canopy = readJson(join(dataFolder, 'canopy-session.json'));
  if (isObject(canopy) && typeof canopy['id'] === 'string')
    out.push({
      session: {
        id: canopy['id'],
        folder: join(dataFolder, 'canopy-session'),
        label: 'Canopy',
        open: true,
        startedAt: 0,
      },
      who: 'Canopy',
    });
  return out;
}

export interface WatchOptions {
  readonly projects: string;
  readonly git: GitReader;
  /** Print the Activity rows and transcript events from this time (epoch ms) at the first poll. */
  readonly since?: number;
}

/** The watcher: each `poll()` returns the lines for what changed since the last; the first sets the baseline. */
export class Watcher {
  private first = true;
  private readonly activityOffsets = new Map<string, number>();
  private readonly turnIds = new Set<string>();
  private messages = new Map<string, Message>();
  private batch: unknown;
  private readonly transcripts = new Map<string, { size: number; seen: number }>();
  private readonly gits = new Map<string, GitState | undefined>();

  private readonly data: string;
  private readonly options: WatchOptions;

  constructor(data: string, options: WatchOptions) {
    this.data = data;
    this.options = options;
  }

  poll(now = Date.now()): string[] {
    const lines: { at: number; text: string }[] = [];
    const add = (at: number, text: string): void => {
      lines.push({ at, text });
    };
    const since = this.first ? this.options.since : undefined;
    this.pollActivity(add, since);
    this.pollMessages(add, now);
    this.pollBatch(add, now);
    this.pollTranscripts(add, since);
    this.pollGit(add, now);
    this.first = false;
    return lines.sort((a, b) => a.at - b.at).map((l) => `${clock(l.at)} ${l.text}`);
  }

  private pollActivity(add: (at: number, text: string) => void, since: number | undefined): void {
    const folder = join(this.data, 'activity');
    if (!existsSync(folder)) return;
    for (const file of readdirSync(folder)
      .filter((f) => f.endsWith('.jsonl'))
      .sort()) {
      const path = join(folder, file);
      const text = readFileSync(path, 'utf8');
      const offset = this.activityOffsets.get(path) ?? 0;
      const end = text.lastIndexOf('\n') + 1; // a line still being written waits for its newline
      if (end <= offset) continue;
      this.activityOffsets.set(path, end);
      for (const line of text.slice(offset, end).split('\n')) {
        if (line.trim() === '') continue;
        let row: unknown;
        try {
          row = JSON.parse(line);
        } catch {
          continue;
        }
        if (!isObject(row)) continue;
        const id = str(row['id']);
        const again = row['kind'] === 'turn' && this.turnIds.has(id);
        if (row['kind'] === 'turn') this.turnIds.add(id);
        const at = typeof row['at'] === 'number' ? row['at'] : Date.now();
        if (this.first && (since === undefined || at < since)) continue;
        const out = activityLine(row, again);
        if (out !== undefined) add(at, out);
      }
    }
  }

  private pollMessages(add: (at: number, text: string) => void, now: number): void {
    const data = readJson(join(this.data, 'messages.json'));
    if (data === undefined && existsSync(join(this.data, 'messages.json'))) return;
    const after = readMessages(data);
    if (!this.first) for (const l of messageLines(this.messages, after)) add(now, l);
    this.messages = after;
  }

  private pollBatch(add: (at: number, text: string) => void, now: number): void {
    const file = join(this.data, 'batch.json');
    const data = readJson(file);
    if (data === undefined && existsSync(file)) return;
    if (!this.first) for (const l of batchLines(this.batch ?? {}, data ?? {})) add(now, l);
    this.batch = data;
  }

  private pollTranscripts(
    add: (at: number, text: string) => void,
    since: number | undefined,
  ): void {
    for (const { session, who } of watchedSessions(this.data)) {
      for (const id of conversationsOf(session)) {
        const file = findTranscript(this.options.projects, session.folder, id);
        if (file === undefined) continue;
        const size = statSync(file).size;
        const known = this.transcripts.get(file);
        if (known !== undefined && known.size === size) continue;
        const events = parseTranscript(readFileSync(file, 'utf8').split('\n')).events;
        // A session that appears mid-walk prints from its start; one there at the start, from `since` on.
        const seen =
          known?.seen ??
          (this.first
            ? since === undefined
              ? events.length
              : events.filter((e) => Date.parse(e.at) < since).length
            : 0);
        for (const e of events.slice(seen))
          add(Date.parse(e.at) || Date.now(), transcriptLine(who, e));
        this.transcripts.set(file, { size, seen: Math.max(seen, events.length) });
      }
    }
  }

  private pollGit(add: (at: number, text: string) => void, now: number): void {
    const repos = readRepos(this.data);
    const folders = new Map<string, { name: string; withBranches: boolean }>();
    for (const r of repos) folders.set(r.path, { name: r.name, withBranches: true });
    for (const { session: s } of watchedSessions(this.data))
      if (!folders.has(s.folder) && !s.folder.startsWith(this.data))
        folders.set(s.folder, { name: basename(s.folder), withBranches: false });
    for (const [folder, { name, withBranches }] of folders) {
      const after = this.options.git(folder, withBranches);
      if (!this.first || this.gits.has(folder)) {
        for (const l of gitLines(name, this.gits.get(folder), after)) add(now, l);
      }
      this.gits.set(folder, after);
    }
  }
}

/** The `step` lines for one event line: the next open step's check, which moves on once it passes. */
export class StepMatcher {
  private readonly marks: Record<string, 'pass' | 'fail' | undefined> = {};

  private readonly steps: readonly Step[];
  private readonly from: string | undefined;

  constructor(steps: readonly Step[], from?: string) {
    this.steps = steps;
    this.from = from;
  }

  match(line: string): string | undefined {
    const step = nextOpen(this.steps, this.marks, this.from);
    if (step === undefined) return undefined;
    const verdict = checkEvent(step, line);
    if (verdict === undefined) return undefined;
    this.marks[step.id] = verdict;
    const n = this.steps.indexOf(step) + 1;
    return `step ${String(n)} (${step.id}) ${verdict === 'pass' ? 'passes?' : 'FAILS?'} ${step.check.says}`;
  }
}

/** `--since`: an ISO time, an epoch in ms, or a `HH:MM` today. */
export function parseSince(text: string, today = new Date()): number | undefined {
  if (/^\d{1,2}:\d{2}$/.test(text)) {
    const [h, m] = text.split(':').map(Number);
    const d = new Date(today);
    d.setHours(h ?? 0, m ?? 0, 0, 0);
    return d.getTime();
  }
  if (/^\d+$/.test(text)) return Number(text);
  const t = Date.parse(text);
  return Number.isNaN(t) ? undefined : t;
}

const USAGE =
  'usage: pnpm walk watch <data folder> [--steps <steps.json>] [--from <step id>] [--since <time>] [--projects <folder>] [--every <ms>]';

export async function watchMain(argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      steps: { type: 'string' },
      from: { type: 'string' },
      since: { type: 'string' },
      projects: { type: 'string' },
      every: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [data] = positionals;
  if (values.help === true || data === undefined || positionals.length > 1) {
    console.error(USAGE);
    return values.help === true ? 0 : 2;
  }
  if (!existsSync(join(data, 'sessions.json')) && !existsSync(join(data, 'repos.json'))) {
    console.error(`${data} isn't a Canopy data folder (no sessions.json or repos.json)`);
    return 1;
  }
  const since = values.since === undefined ? undefined : parseSince(values.since);
  if (values.since !== undefined && since === undefined) {
    console.error(`--since takes an ISO time, epoch ms or HH:MM\n${USAGE}`);
    return 2;
  }
  let matcher: StepMatcher | undefined;
  if (values.steps !== undefined) {
    const { walk, errors } = validateWalk(
      JSON.parse(readFileSync(values.steps, 'utf8')) as unknown,
    );
    if (walk === undefined) {
      console.error(`${values.steps}: ${errors.join('; ')}`);
      return 1;
    }
    matcher = new StepMatcher(walk.steps, values.from);
  }
  const every = Number(values.every ?? '1000');
  const watcher = new Watcher(data, {
    projects: values.projects ?? defaultProjects(),
    git: readGit,
    ...(since === undefined ? {} : { since }),
  });
  console.log(`${clock(Date.now())} walk: watching ${data}`);
  for (;;) {
    for (const line of watcher.poll()) {
      console.log(line);
      const step = matcher?.match(line);
      if (step !== undefined) console.log(`${line.slice(0, 8)} ${step}`);
    }
    await new Promise((done) => setTimeout(done, every));
  }
}
