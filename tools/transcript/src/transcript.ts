/**
 * `pnpm transcript <data folder>` (T5-74): each session of a Canopy data folder's `sessions.json`, with what its
 * Claude Code transcript says it was sent (the user's prompts and commands, messages from other sessions and from
 * Canopy), what it answered, the tools it called, and any question still waiting for the user.
 *
 *   pnpm transcript <data folder> [--session <id, name or label>] [--last <n>] [--full] [--projects <folder>]
 *
 * A dev tool for checking and debugging Canopy (`CLAUDE.md` → *A manual check*): it reads, and writes nothing.
 * Canopy itself never reads a transcript; this runs only when a contributor types it. Its output carries the
 * transcripts' own text and paths, so it is for reading here, never for pasting into a commit.
 *
 * A session's transcript is `<projects>/<its folder, each character but a letter or digit as ->/<id>.jsonl`, with
 * `<projects>` `$CLAUDE_CONFIG_DIR/projects` or `~/.claude/projects`; when it isn't there, every project folder is
 * looked in for `<id>.jsonl`. A session that switched conversation (`/clear`, `/resume`: its `conversationId`) is
 * shown in both.
 *
 * What it reads of a transcript line (shapes from Claude Code 2.1.346), and nothing else: `type` (`user` or
 * `assistant`; other lines are skipped), `isSidechain`, `isMeta`, `isCompactSummary`, `timestamp`, `origin`'s
 * `kind`, `name` and `body`, and `message.content`: a string, or blocks of `text` (`text`), `tool_use` (`id`, `name`,
 * `input`) and `tool_result` (`tool_use_id`, `is_error`, `content`).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

/** What this reads of one session in `sessions.json` (`SavedSession`, `src/shared/api.ts`). */
export interface Session {
  readonly id: string;
  readonly folder: string;
  readonly label: string;
  readonly name?: string;
  readonly branch?: string;
  readonly conversationId?: string;
  readonly open: boolean;
  readonly startedAt: number;
}

/** One thing that happened in a conversation, in transcript order. */
export type Event =
  | { readonly kind: 'prompt'; readonly at: string; readonly text: string }
  | { readonly kind: 'command'; readonly at: string; readonly text: string }
  | { readonly kind: 'message'; readonly at: string; readonly from: string; readonly text: string }
  | { readonly kind: 'notice'; readonly at: string; readonly text: string }
  | { readonly kind: 'compact'; readonly at: string }
  | { readonly kind: 'answer'; readonly at: string; readonly text: string }
  | {
      readonly kind: 'tool';
      readonly at: string;
      readonly id: string;
      readonly name: string;
      readonly summary: string;
    }
  | {
      readonly kind: 'result';
      readonly at: string;
      readonly name: string;
      readonly error: boolean;
      readonly text: string;
    };

/** What a conversation is left waiting on, as its last lines show. */
export type Waiting =
  | {
      readonly kind: 'question';
      readonly questions: readonly {
        readonly question: string;
        readonly options: readonly string[];
      }[];
    }
  | { readonly kind: 'tool'; readonly name: string; readonly summary: string }
  | { readonly kind: 'asked'; readonly text: string };

export interface Conversation {
  readonly events: readonly Event[];
  readonly waiting: Waiting | undefined;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** The sessions of `<dataFolder>/sessions.json`, oldest first; throws with the reason when it can't be read. */
export function readSessions(dataFolder: string): Session[] {
  const file = join(dataFolder, 'sessions.json');
  if (!existsSync(file)) throw new Error(`no sessions.json in ${dataFolder}`);
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!isObject(data) || data['version'] !== 1 || !Array.isArray(data['sessions']))
    throw new Error(`${file} isn't a version 1 sessions file`);
  const sessions: Session[] = [];
  for (const s of data['sessions']) {
    if (!isObject(s)) continue;
    const id = str(s['id']);
    const folder = str(s['folder']);
    if (id === undefined || folder === undefined) continue;
    const name = str(s['name']);
    const branch = str(s['branch']);
    const conversationId = str(s['conversationId']);
    sessions.push({
      id,
      folder,
      label: str(s['label']) ?? '',
      ...(name === undefined ? {} : { name }),
      ...(branch === undefined ? {} : { branch }),
      ...(conversationId === undefined ? {} : { conversationId }),
      open: s['open'] === true,
      startedAt: typeof s['startedAt'] === 'number' ? s['startedAt'] : 0,
    });
  }
  return sessions.sort((a, b) => a.startedAt - b.startedAt);
}

/** Claude Code's project folder name for `folder`: each character but a letter or digit as `-`. */
export function projectFolderName(folder: string): string {
  return folder.replace(/[^A-Za-z0-9]/g, '-');
}

/** The default `<projects>` folder. */
export function defaultProjects(): string {
  const config = process.env['CLAUDE_CONFIG_DIR'];
  return join(
    config !== undefined && config !== '' ? config : join(homedir(), '.claude'),
    'projects',
  );
}

/** The transcript of conversation `id`, run in `folder`, or undefined when there is none. */
export function findTranscript(projects: string, folder: string, id: string): string | undefined {
  const direct = join(projects, projectFolderName(folder), `${id}.jsonl`);
  if (existsSync(direct)) return direct;
  if (!existsSync(projects)) return undefined;
  for (const entry of readdirSync(projects, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidate = join(projects, entry.name, `${id}.jsonl`);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/** A tool call's input in one line: the field that says what it does, else its JSON. */
export function summarizeInput(name: string, input: unknown): string {
  if (!isObject(input)) return '';
  if (name === 'AskUserQuestion' && Array.isArray(input['questions'])) {
    return input['questions']
      .map((q) => (isObject(q) ? (str(q['question']) ?? '') : ''))
      .join(' / ');
  }
  const to = str(input['to']);
  const text = str(input['text']);
  if (to !== undefined && text !== undefined) return `to ${to}: ${text}`;
  for (const key of [
    'command',
    'file_path',
    'path',
    'pattern',
    'url',
    'query',
    'skill',
    'description',
    'prompt',
  ]) {
    const value = str(input[key]);
    if (value !== undefined) return value;
  }
  return JSON.stringify(input);
}

function questionsOf(input: unknown): Extract<Waiting, { kind: 'question' }>['questions'] {
  if (!isObject(input) || !Array.isArray(input['questions'])) return [];
  return input['questions'].filter(isObject).map((q) => ({
    question: str(q['question']) ?? '',
    options: Array.isArray(q['options'])
      ? q['options'].filter(isObject).map((o) => str(o['label']) ?? '')
      : [],
  }));
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(isObject)
    .map((b) => str(b['text']) ?? '')
    .join('\n');
}

/** A typed slash command's `/name args`, from Claude Code's `<command-name>` and `<command-args>` tags. */
function command(text: string): string | undefined {
  const name = /<command-name>([^<]*)<\/command-name>/.exec(text)?.[1];
  if (name === undefined) return undefined;
  const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1]?.trim() ?? '';
  return args === '' ? name.trim() : `${name.trim()} ${args}`;
}

/** Text a user line carries that isn't a prompt: a command's output or its caveat. */
function isNoise(text: string): boolean {
  return /^\s*<(local-command-stdout|local-command-stderr|local-command-caveat)>/.test(text);
}

/** The events of one transcript's lines, and what it is left waiting on. */
export function parseTranscript(lines: readonly string[]): Conversation {
  const events: Event[] = [];
  const pending = new Map<string, { name: string; input: unknown }>();
  const names = new Map<string, string>();
  for (const line of lines) {
    if (line.trim() === '') continue;
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isObject(record) || record['isSidechain'] === true) continue;
    const at = str(record['timestamp']) ?? '';
    const message = record['message'];
    const content = isObject(message) ? message['content'] : undefined;
    if (record['type'] === 'user') {
      if (record['isCompactSummary'] === true) {
        events.push({ kind: 'compact', at });
        continue;
      }
      const origin = isObject(record['origin']) ? record['origin'] : undefined;
      if (origin?.['kind'] === 'peer') {
        events.push({
          kind: 'message',
          at,
          from: str(origin['name']) ?? '?',
          text: str(origin['body']) ?? '',
        });
        continue;
      }
      if (Array.isArray(content)) {
        for (const block of content.filter(isObject)) {
          if (block['type'] !== 'tool_result') continue;
          const id = str(block['tool_use_id']) ?? '';
          pending.delete(id);
          const name = names.get(id) ?? '?';
          const error = block['is_error'] === true;
          if (error || name === 'AskUserQuestion')
            events.push({ kind: 'result', at, name, error, text: resultText(block['content']) });
        }
      }
      if (record['isMeta'] === true) continue;
      const text =
        typeof content === 'string'
          ? content
          : Array.isArray(content)
            ? content
                .filter(isObject)
                .filter((b) => b['type'] === 'text')
                .map((b) => str(b['text']) ?? '')
                .join('\n')
            : '';
      const typed = command(text);
      if (typed !== undefined) events.push({ kind: 'command', at, text: typed });
      else if (text.trim() === '' || isNoise(text)) continue;
      else if (origin?.['kind'] === 'task-notification' || text.startsWith('<task-notification>'))
        events.push({ kind: 'notice', at, text });
      else events.push({ kind: 'prompt', at, text });
      continue;
    }
    if (record['type'] === 'assistant' && Array.isArray(content)) {
      for (const block of content.filter(isObject)) {
        if (block['type'] === 'text') {
          const text = str(block['text']) ?? '';
          if (text.trim() !== '') events.push({ kind: 'answer', at, text });
        } else if (block['type'] === 'tool_use') {
          const id = str(block['id']) ?? '';
          const name = str(block['name']) ?? '?';
          names.set(id, name);
          pending.set(id, { name, input: block['input'] });
          events.push({
            kind: 'tool',
            at,
            id,
            name,
            summary: summarizeInput(name, block['input']),
          });
        }
      }
    }
  }
  return { events, waiting: waitingOf(events, pending) };
}

function waitingOf(
  events: readonly Event[],
  pending: ReadonlyMap<string, { name: string; input: unknown }>,
): Waiting | undefined {
  const last = events.at(-1);
  if (last === undefined) return undefined;
  if (last.kind === 'tool' && pending.has(last.id)) {
    const call = pending.get(last.id);
    if (call?.name === 'AskUserQuestion')
      return { kind: 'question', questions: questionsOf(call.input) };
    return { kind: 'tool', name: last.name, summary: last.summary };
  }
  if (last.kind === 'answer' && /\?\s*$/.test(last.text)) {
    const paragraphs = last.text.trim().split(/\n\s*\n/);
    return { kind: 'asked', text: paragraphs.at(-1) ?? last.text };
  }
  return undefined;
}

export interface RenderOptions {
  /** Whole texts, not their first line cut short. */
  readonly full?: boolean;
  /** Only the last n events of each conversation. */
  readonly last?: number;
  /** The zone times are shown in; the machine's by default. */
  readonly timeZone?: string;
}

const CUT = 160;

function time(at: string, timeZone: string | undefined): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    ...(timeZone === undefined ? {} : { timeZone }),
  }).format(date);
}

function body(text: string, full: boolean): string {
  if (full) return text.trim().replace(/\n/g, '\n           ');
  const flat = text.trim().replace(/\s+/g, ' ');
  return flat.length > CUT ? `${flat.slice(0, CUT - 1)}…` : flat;
}

function eventLine(event: Event, options: RenderOptions): string {
  const full = options.full === true;
  const t = time(event.at, options.timeZone);
  switch (event.kind) {
    case 'prompt':
      return `${t}  ▶ prompt   ${body(event.text, full)}`;
    case 'command':
      return `${t}  ▶ command  ${body(event.text, full)}`;
    case 'message':
      return `${t}  ✉ from ${event.from}: ${body(event.text, full)}`;
    case 'notice':
      return `${t}  ✉ notice   ${body(event.text, full)}`;
    case 'compact':
      return `${t}  ─ compacted`;
    case 'answer':
      return `${t}  ◀ answer   ${body(event.text, full)}`;
    case 'tool':
      return `${t}    ${event.name}: ${body(event.summary, full)}`;
    case 'result':
      return event.error
        ? `${t}    ✗ ${event.name} failed: ${body(event.text, full)}`
        : `${t}    ↳ ${event.name}: ${body(event.text, full)}`;
  }
}

function waitingLines(waiting: Waiting, full: boolean): string[] {
  switch (waiting.kind) {
    case 'question':
      return waiting.questions.map(
        (q) =>
          `  ⏸ waiting for the user's answer: ${body(q.question, full)}` +
          (q.options.length > 0 ? ` [${q.options.join(' | ')}]` : ''),
      );
    case 'tool':
      return [
        `  ⏸ ${waiting.name} has no result yet: still running, or waiting on a permission prompt: ${body(waiting.summary, full)}`,
      ];
    case 'asked':
      return [`  ⏸ its last answer ends with a question: ${body(waiting.text, full)}`];
  }
}

/** One session's report, its transcripts read through `read`. */
export function renderSession(
  session: Session,
  transcripts: readonly { readonly id: string; readonly file: string | undefined }[],
  read: (file: string) => readonly string[],
  options: RenderOptions = {},
): string {
  const title = session.name ?? session.label;
  const out = [
    `━━ ${title} · ${session.id} · ${session.branch ?? 'no branch'} · ${session.open ? 'open' : 'closed'}`,
    `   ${session.folder}`,
  ];
  if (session.name !== undefined && session.label !== '') out.push(`   label: ${session.label}`);
  for (const { id, file } of transcripts) {
    if (transcripts.length > 1) out.push(`── conversation ${id}`);
    if (file === undefined) {
      out.push(
        id === session.id && transcripts.length > 1
          ? '   none under its own id: it opened on the next conversation'
          : `   no transcript found for ${id}`,
      );
      continue;
    }
    out.push(`   ${file}`);
    const conversation = parseTranscript(read(file));
    const events =
      options.last === undefined ? conversation.events : conversation.events.slice(-options.last);
    if (events.length < conversation.events.length)
      out.push(`   … ${String(conversation.events.length - events.length)} earlier events`);
    for (const event of events) out.push(eventLine(event, options));
    if (conversation.waiting !== undefined)
      out.push(...waitingLines(conversation.waiting, options.full === true));
  }
  return out.join('\n');
}

/** The conversations to show for `session`: its own, then the one it switched to, if any. */
export function conversationsOf(session: Session): string[] {
  return session.conversationId === undefined || session.conversationId === session.id
    ? [session.id]
    : [session.id, session.conversationId];
}

function matches(session: Session, wanted: string): boolean {
  return (
    session.id === wanted ||
    session.id.startsWith(wanted) ||
    session.name === wanted ||
    session.label === wanted
  );
}

const USAGE =
  'usage: pnpm transcript <data folder> [--session <id, name or label>] [--last <n>] [--full] [--projects <folder>]';

export function main(argv: readonly string[]): number {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      session: { type: 'string' },
      last: { type: 'string' },
      full: { type: 'boolean' },
      projects: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const dataFolder = positionals[0];
  if (values.help === true || dataFolder === undefined || positionals.length > 1) {
    console.error(USAGE);
    return values.help === true ? 0 : 2;
  }
  const last = values.last === undefined ? undefined : Number(values.last);
  if (last !== undefined && (!Number.isInteger(last) || last < 1)) {
    console.error(`--last takes a whole number above 0\n${USAGE}`);
    return 2;
  }
  let sessions: Session[];
  try {
    sessions = readSessions(dataFolder);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const wanted = values.session;
  if (wanted !== undefined) sessions = sessions.filter((s) => matches(s, wanted));
  if (sessions.length === 0) {
    console.error(wanted === undefined ? 'no sessions saved' : `no session matches ${wanted}`);
    return 1;
  }
  const projects = values.projects ?? defaultProjects();
  const read = (file: string): string[] => readFileSync(file, 'utf8').split('\n');
  const options: RenderOptions = {
    ...(values.full === true ? { full: true } : {}),
    ...(last === undefined ? {} : { last }),
  };
  const reports = sessions.map((s) =>
    renderSession(
      s,
      conversationsOf(s).map((id) => ({ id, file: findTranscript(projects, s.folder, id) })),
      read,
      options,
    ),
  );
  console.log(reports.join('\n\n'));
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
