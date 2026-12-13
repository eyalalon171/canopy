import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  conversationsOf,
  findTranscript,
  main,
  parseTranscript,
  projectFolderName,
  readSessions,
  renderSession,
} from './transcript';

// The fixture keeps the shapes of Claude Code 2.1.346's transcript lines, cut to the fields `transcript.ts` reads,
// with neutral text and made-up folders (`CLAUDE.md`: a fixture keeps only the fields the code reads).
const fixture = join(import.meta.dirname, '..', 'fixture');
const data = join(fixture, 'data');
const projects = join(fixture, 'projects');
const LEAD = '11111111-1111-4111-8111-111111111111';
const WORKER = '22222222-2222-4222-8222-222222222222';
const NEXT = '33333333-3333-4333-8333-333333333333';

function lines(file: string): string[] {
  return readFileSync(file, 'utf8').split('\n');
}

function line(record: unknown): string {
  return JSON.stringify(record);
}

function transcriptOf(folder: string, id: string): string {
  const file = findTranscript(projects, folder, id);
  if (file === undefined) throw new Error(`no fixture transcript for ${id}`);
  return file;
}

describe('readSessions', () => {
  it('reads each session, oldest first', () => {
    const sessions = readSessions(data);
    expect(sessions.map((s) => s.id)).toEqual([LEAD, WORKER]);
    expect(sessions[1]).toMatchObject({
      folder: '/work/repo-t1.2',
      label: 'Fix the label',
      name: 'repo-T1-2',
      branch: 'task-t1-2-fix-the-label',
      conversationId: NEXT,
      open: false,
    });
  });

  it('says why when there is no sessions.json', () => {
    expect(() => readSessions(projects)).toThrow(/no sessions\.json/);
  });
});

describe('findTranscript', () => {
  it("names a folder's project as Claude Code does", () => {
    expect(projectFolderName('/work/repo-t1.2')).toBe('-work-repo-t1-2');
  });

  it("finds a conversation in its folder's project, else in any project", () => {
    expect(findTranscript(projects, '/work/repo', LEAD)).toBe(
      join(projects, '-work-repo', `${LEAD}.jsonl`),
    );
    expect(findTranscript(projects, '/work/repo-t1.2', NEXT)).toBe(
      join(projects, '-elsewhere', `${NEXT}.jsonl`),
    );
    expect(findTranscript(projects, '/work/repo', 'no-such-id')).toBeUndefined();
  });

  it('shows a session that switched conversation in both', () => {
    const [, worker] = readSessions(data);
    expect(worker && conversationsOf(worker)).toEqual([WORKER, NEXT]);
  });
});

describe('parseTranscript', () => {
  it("reads prompts, commands, messages, answers and tool calls, and skips a subagent's and the meta lines", () => {
    const { events, waiting } = parseTranscript(lines(transcriptOf('/work/repo', LEAD)));
    expect(events.map((e) => e.kind)).toEqual([
      'command',
      'answer',
      'tool',
      'tool',
      'result',
      'message',
      'message',
      'compact',
      'prompt',
      'tool',
      'tool',
    ]);
    expect(events[0]).toMatchObject({ kind: 'command', text: '/canopy:batch start T1-2' });
    expect(events[4]).toMatchObject({ kind: 'result', name: 'Read', error: true });
    expect(events[6]).toMatchObject({ from: 'repo-T1-2', text: 'T1-2 is ready: draft PR #9.' });
    expect(events[9]).toMatchObject({ summary: 'to repo-T1-2: Merging now.' });
    expect(waiting).toEqual({
      kind: 'question',
      questions: [{ question: "Merge T1-2's PR now?", options: ['Merge (Recommended)', 'Wait'] }],
    });
  });

  it("shows a question's answer, and nothing waits once it came", () => {
    const answered = [
      ...lines(transcriptOf('/work/repo', LEAD)),
      line({
        type: 'user',
        timestamp: '2026-12-13T09:08:00.000Z',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_04',
              content: 'User has answered your questions: "Merge T1-2\'s PR now?"="Wait".',
            },
          ],
        },
      }),
    ];
    const { events, waiting } = parseTranscript(answered);
    expect(events.at(-1)).toMatchObject({ kind: 'result', name: 'AskUserQuestion', error: false });
    expect(waiting).toBeUndefined();
  });

  it('says a last tool call with no result may wait on a permission prompt', () => {
    const { waiting } = parseTranscript([
      line({
        type: 'assistant',
        timestamp: '2026-12-13T09:00:00.000Z',
        message: {
          content: [{ type: 'tool_use', id: 'toolu_x', name: 'Bash', input: { command: 'ls' } }],
        },
      }),
    ]);
    expect(waiting).toEqual({ kind: 'tool', name: 'Bash', summary: 'ls' });
  });

  it("names a question at a turn's end, and nothing after a prompt", () => {
    const { waiting } = parseTranscript(lines(transcriptOf('/work/repo-t1.2', NEXT)));
    expect(waiting).toEqual({ kind: 'asked', text: 'Want me to commit it?' });
    expect(parseTranscript(lines(transcriptOf('/work/repo-t1.2', WORKER))).waiting).toBeUndefined();
  });

  it('skips a line that is not JSON', () => {
    expect(parseTranscript(['{"type":', '']).events).toEqual([]);
  });
});

describe('renderSession', () => {
  it('shows each conversation of a session, in order, with what waits', () => {
    const [, worker] = readSessions(data);
    if (worker === undefined) throw new Error('no worker session');
    const text = renderSession(
      worker,
      conversationsOf(worker).map((id) => ({
        id,
        file: findTranscript(projects, worker.folder, id),
      })),
      lines,
      { timeZone: 'UTC' },
    );
    expect(text.split('\n').filter((l) => !l.includes('/fixture/'))).toEqual([
      `━━ repo-T1-2 · ${WORKER} · task-t1-2-fix-the-label · closed`,
      '   /work/repo-t1.2',
      '   label: Fix the label',
      `── conversation ${WORKER}`,
      '09:02:00  ▶ prompt   Fix the label',
      '09:02:30    Edit: /work/repo-t1.2/src/label.ts',
      '09:03:00  ▶ command  /clear',
      `── conversation ${NEXT}`,
      '09:04:00  ▶ prompt   Carry on with the label',
      '09:04:30    Bash: pnpm check',
      '09:04:50  ◀ answer   The check passed. Want me to commit it?',
      '  ⏸ its last answer ends with a question: Want me to commit it?',
    ]);
  });

  it('keeps the last events and cuts a long text short unless asked for all of it', () => {
    const [lead] = readSessions(data);
    if (lead === undefined) throw new Error('no lead session');
    const long = 'word '.repeat(60);
    const read = (): string[] => [
      line({ type: 'user', timestamp: '2026-12-13T09:00:00.000Z', message: { content: 'first' } }),
      line({ type: 'user', timestamp: '2026-12-13T09:00:01.000Z', message: { content: long } }),
    ];
    const cut = renderSession(lead, [{ id: LEAD, file: 'f' }], read, {
      timeZone: 'UTC',
      last: 1,
    });
    expect(cut).toContain('   … 1 earlier events');
    expect(cut).not.toContain('first');
    expect(cut).toMatch(/▶ prompt {3}(word ){30}.*…$/);
    const full = renderSession(lead, [{ id: LEAD, file: 'f' }], read, { full: true });
    expect(full).toContain(long.trim());
  });

  it('says when a session opened on another conversation, and when a transcript is missing', () => {
    const [lead, worker] = readSessions(data);
    if (lead === undefined || worker === undefined) throw new Error('no sessions');
    expect(
      renderSession(
        worker,
        [
          { id: WORKER, file: undefined },
          { id: NEXT, file: undefined },
        ],
        lines,
      ),
    ).toContain('none under its own id: it opened on the next conversation');
    expect(renderSession(lead, [{ id: LEAD, file: undefined }], lines)).toContain(
      `no transcript found for ${LEAD}`,
    );
  });
});

describe('main', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prints the sessions a --session names', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(main([data, '--projects', projects, '--session', 'repo-T1-2'])).toBe(0);
    const printed = log.mock.calls.map((c) => String(c[0])).join('\n');
    expect(printed).toContain('━━ repo-T1-2');
    expect(printed).not.toContain(LEAD);
  });

  it('refuses a bad --last, an unknown session and no data folder', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(main([data, '--last', '0'])).toBe(2);
    expect(main([data, '--projects', projects, '--session', 'nobody'])).toBe(1);
    expect(main([])).toBe(2);
    expect(error).toHaveBeenCalledTimes(3);
  });
});
