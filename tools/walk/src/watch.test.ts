import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Step } from '../page/logic.ts';
import {
  batchLines,
  cut,
  gitLines,
  marksFile,
  readMarks,
  parseSince,
  readGit,
  StepMatcher,
  Watcher,
  type GitReader,
  type GitState,
} from './watch.ts';

const FIXTURE = join(import.meta.dirname, '..', 'fixture', 'walk.fixture.json');
/** T4-82's: cut from T4-81's walk. */
const GAPS = join(import.meta.dirname, '..', 'fixture', 't4-82.fixture.json');
/** A transcript's lines from T4-81's walk: a prompt and a message Claude Code queued and took in mid-turn. */
const QUEUED = join(import.meta.dirname, '..', 'fixture', 'queued.jsonl');
/** `pnpm transcript`'s own fixture: transcripts cut from a real run, keeping only the fields it reads. */
const TRANSCRIPT = join(
  import.meta.dirname,
  '..',
  '..',
  'transcript',
  'fixture',
  'projects',
  '-work-repo',
  '11111111-1111-4111-8111-111111111111.jsonl',
);

interface Fixture {
  readonly activity: readonly unknown[];
  readonly messagesBefore: unknown;
  readonly messagesAfter: unknown;
  readonly batchBefore: unknown;
  readonly batchRunning: unknown;
  readonly batchPassed: unknown;
}
const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;
interface Gaps {
  readonly batchBefore: unknown;
  readonly batchAfter: unknown;
  readonly turnRows: readonly unknown[];
  readonly steps: Step[];
  readonly marks: unknown;
}
const gaps = JSON.parse(readFileSync(GAPS, 'utf8')) as Gaps;
const jsonl = (rows: readonly unknown[]): string =>
  rows.map((r) => `${JSON.stringify(r)}\n`).join('');
/** Each line without its `HH:MM:SS `, which is the local time. */
const bare = (lines: readonly string[]): string[] => lines.map((l) => l.slice(9));

let dir = '';
let data = '';
let projects = '';
let transcript = '';
const noGit: GitReader = () => undefined;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'walk-watch-'));
  data = join(dir, 'data');
  projects = join(dir, 'projects');
  mkdirSync(join(data, 'activity'), { recursive: true });
  mkdirSync(join(projects, '-work-repo'), { recursive: true });
  transcript = join(projects, '-work-repo', '11111111-1111-4111-8111-111111111111.jsonl');
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({ version: 4, repos: [{ path: '/work/repo', name: 'repo' }] }),
  );
  writeFileSync(
    join(data, 'sessions.json'),
    JSON.stringify({
      version: 1,
      sessions: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          repoPath: '/work/repo',
          folder: '/work/repo',
          label: 'Plan the batch',
          number: 1,
          startedAt: 1000,
          open: true,
        },
      ],
    }),
  );
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('pnpm walk watch (P3)', () => {
  it('prints nothing at its start, then a line per event of each kind', () => {
    const all = readFileSync(TRANSCRIPT, 'utf8').split('\n');
    writeFileSync(transcript, all.slice(0, 4).join('\n') + '\n');
    writeFileSync(join(data, 'activity', '2026-12-18.jsonl'), jsonl(fixture.activity.slice(0, 1)));
    writeFileSync(join(data, 'messages.json'), JSON.stringify(fixture.messagesBefore));
    writeFileSync(join(data, 'batch.json'), JSON.stringify(fixture.batchBefore));
    const watcher = new Watcher(data, { projects, git: noGit });
    expect(watcher.poll()).toEqual([]);

    appendFileSync(join(data, 'activity', '2026-12-18.jsonl'), jsonl(fixture.activity.slice(1)));
    writeFileSync(join(data, 'messages.json'), JSON.stringify(fixture.messagesAfter));
    writeFileSync(join(data, 'batch.json'), JSON.stringify(fixture.batchRunning));
    writeFileSync(transcript, all.slice(0, 8).join('\n') + '\n');
    const lines = bare(watcher.poll());
    // Activity: a call, a turn's end, the same turn reported again, a Window row.
    expect(lines).toContain(
      'activity call Session 2 message ok «{"to":"Session 1","text":"Run touch from-two.txt with Bash, then answer done."}»',
    );
    expect(
      lines.find((l) => l.startsWith('activity turn Session 1 done from message Session-2')),
    ).toMatch(
      /«Message from @Session-2: Run touch from-two\.txt with Bash, then answer done\.» → «Session 2 asked.*» tools Bash×1 ToolSearch×1 calls message×1$/,
    );
    expect(lines).toContain(
      'activity turn Session 1 done (again) from message Session-2 «Message from @Session-2: Run touch from-two.txt with Bash, then answer done.» → «done» tools Bash×1 ToolSearch×1 calls message×1',
    );
    expect(lines).toContain(
      'activity window confirm Session 1: «Messages that waited for Session 1, on reopening it: 1 message delivered, 1 message declined»',
    );
    // messages.json: each status change.
    expect(lines).toContain('message Session 2 → Session 1 queued → delivered: «one»');
    expect(lines).toContain('message Session 2 → Session 1 queued → declined: «two»');
    // batch.json, field by field.
    expect(lines).toContain('batch branches[task-t1-4-reverse-words].gate.result = "running"');
    // The transcript: a tool call and its result, named by the session's repo and number.
    expect(lines.filter((l) => l.startsWith('transcript'))).toEqual([
      'transcript repo/Session 1 tool Bash «git status --short»',
      'transcript repo/Session 1 tool Read «/work/repo/missing.md»',
      'transcript repo/Session 1 result Read error «File does not exist.»',
    ]);
    expect(lines.some((l) => l.includes('/elsewhere') || l.includes('subagent'))).toBe(false);

    writeFileSync(join(data, 'batch.json'), JSON.stringify(fixture.batchPassed));
    expect(bare(watcher.poll())).toEqual([
      'batch branches[task-t1-4-reverse-words].gate.result "running" → "passed"',
      'batch branches[task-t1-4-reverse-words].gate.at 1797590000000 → 1797590060000',
    ]);
    expect(watcher.poll()).toEqual([]);
  });

  it('with --since, prints the rows and events from then on at its start', () => {
    copyFileSync(TRANSCRIPT, transcript);
    writeFileSync(join(data, 'activity', '2026-12-18.jsonl'), jsonl(fixture.activity));
    const watcher = new Watcher(data, {
      projects,
      git: noGit,
      since: Date.parse('2026-12-13T09:07:00.000Z'),
    });
    const lines = bare(watcher.poll());
    expect(lines[0]).toBe('transcript repo/Session 1 prompt «merge it»');
    expect(lines.filter((l) => l.startsWith('activity'))).toHaveLength(4);
  });

  it('prints a prompt or message Claude Code queued mid-turn (T4-82 a)', () => {
    const all = readFileSync(QUEUED, 'utf8').split('\n');
    writeFileSync(transcript, all.slice(0, 1).join('\n') + '\n');
    const watcher = new Watcher(data, { projects, git: noGit });
    expect(watcher.poll()).toEqual([]);
    writeFileSync(transcript, all.join('\n'));
    const lines = bare(watcher.poll());
    expect(lines).toEqual([
      `transcript repo/Session 1 message from quill-T1-5 «Correction to my T1-5 end message: "#6/T1-4" was a guess at T1-4's PR number; I didn't check it.» (queued mid-turn)`,
      "transcript repo/Session 1 prompt «When the train passes its gate, wait for me to type go before you call Canopy's merge tool.» (queued mid-turn)",
    ]);
    // Step 24's own check, which the walk's line never met.
    expect(lines[1]).toMatch(/transcript repo\/Session 1 prompt «When the train passes/);
    expect(watcher.poll()).toEqual([]);
  });

  it('prints a list that gains its first item as added (T4-82 b)', () => {
    expect(batchLines(gaps.batchBefore, gaps.batchAfter)).toEqual([
      'batch branches[task-t1-5-char-count-text-the-number].after[0].on = "T1-4"',
      'batch branches[task-t1-5-char-count-text-the-number].after[0].why = "Chain: both add to the end of quill/text.py, quill/__init__.py and tests/test_text.py"',
      'batch branches[task-t1-5-char-count-text-the-number].after[0].at = 1797616709749',
      'batch trains[quill].told[0] = "built:a8279d0845ebe176832359a621ceaf789e3858f4"',
    ]);
    // A list that loses its last item says so, and its items are gone.
    expect(batchLines(gaps.batchAfter, gaps.batchBefore)).toContain(
      'batch trains[quill].told = []',
    );
  });

  it('prints one line for a branch entry that left batch.json, not one per field (T4-90)', () => {
    // The kept batch.json of T4-89's walk after its batch ended: no branches, and no trains key.
    expect(batchLines(gaps.batchAfter, { version: 1, branches: [] })).toEqual([
      'batch branches = []',
      'batch branches[task-t1-5-char-count-text-the-number] removed',
      'batch trains removed',
    ]);
    // A key in brackets keeps its dots: a sprint branch's entry is still one line.
    const sprint = {
      branches: [{ branch: 'sprint-5.18-train', after: [], told: ['a'] }, { branch: 'b' }],
    };
    expect(batchLines(sprint, { branches: [{ branch: 'b' }] })).toEqual([
      'batch branches[sprint-5.18-train] removed',
    ]);
    // A field that went from an entry that stayed is still its own line.
    expect(
      batchLines(sprint, {
        branches: [{ branch: 'sprint-5.18-train', after: [] }, { branch: 'b' }],
      }),
    ).toEqual(['batch branches[sprint-5.18-train].told removed']);
  });

  it('prints a turn row appended again only when a field its line shows changed (T4-82 d)', () => {
    writeFileSync(join(data, 'activity', '2026-12-18.jsonl'), '');
    const watcher = new Watcher(data, { projects, git: noGit });
    watcher.poll();
    const [first, again] = gaps.turnRows;
    appendFileSync(join(data, 'activity', '2026-12-18.jsonl'), jsonl([first, again]));
    expect(bare(watcher.poll())).toEqual([
      'activity turn birch-session-2 done from user «Run git add -A with Bash, then answer done.» → «Done. I ran `git add -A`; it printed nothing.» tools Bash×1',
    ]);
    // The same turn with a new reply prints again, marked so.
    appendFileSync(
      join(data, 'activity', '2026-12-18.jsonl'),
      jsonl([{ ...(again as object), reply: 'done' }]),
    );
    expect(bare(watcher.poll())).toEqual([
      'activity turn birch-session-2 done (again) from user «Run git add -A with Bash, then answer done.» → «done» tools Bash×1',
    ]);
  });

  it('cuts a prompt or reply to 120 characters on one line', () => {
    const long = `${'word '.repeat(40)}\nnext line`;
    expect(cut(long)).toHaveLength(120);
    expect(cut(long).endsWith('…')).toBe(true);
    expect(cut(long)).not.toContain('\n');
    writeFileSync(join(data, 'activity', '2026-12-18.jsonl'), '');
    const watcher = new Watcher(data, { projects, git: noGit });
    watcher.poll();
    appendFileSync(
      join(data, 'activity', '2026-12-18.jsonl'),
      jsonl([{ kind: 'window', id: 'w1', at: 1, action: 'fly', text: long }]),
    );
    const [line = ''] = bare(watcher.poll());
    expect(line.slice(line.indexOf('«') + 1, line.indexOf('»'))).toHaveLength(120);
  });

  it("reads a repo's HEAD and branches with the real git, and says what changed", () => {
    const repo = join(dir, 'repo');
    const git = (...args: string[]): string =>
      execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
    mkdirSync(repo);
    git('init', '-q', '-b', 'main');
    git(
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'a',
    );
    writeFileSync(
      join(data, 'repos.json'),
      JSON.stringify({ version: 4, repos: [{ path: repo, name: 'birch' }] }),
    );
    const watcher = new Watcher(data, { projects, git: readGit });
    expect(watcher.poll()).toEqual([]);
    git('branch', 'task-x');
    git(
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'b',
    );
    const head = git('rev-parse', '--short', 'HEAD');
    expect(bare(watcher.poll()).sort()).toEqual(
      [
        `git birch HEAD main ${git('rev-parse', '--short', 'HEAD~1')} → ${head}`,
        `git birch branch main ${git('rev-parse', '--short', 'HEAD~1')} → ${head}`,
        `git birch branch task-x created at ${git('rev-parse', '--short', 'task-x')}`,
      ].sort(),
    );
  });

  it('names a switch, a deleted branch and a folder that went', () => {
    const a: GitState = { head: 'a1', branch: 'main', branches: { main: 'a1', old: 'b2' } };
    const b: GitState = { head: 'c3', branch: 'sprint-x', branches: { main: 'a1' } };
    expect(gitLines('birch', a, b)).toEqual([
      'git birch switched main → sprint-x at c3',
      'git birch branch old deleted',
    ]);
    expect(gitLines('birch', a, undefined)).toEqual(['git birch gone']);
  });

  it('reads --since as HH:MM, epoch ms or ISO', () => {
    const today = new Date(2026, 11, 18, 15, 0);
    expect(parseSince('13:05', today)).toBe(new Date(2026, 11, 18, 13, 5).getTime());
    expect(parseSince('1797586165769')).toBe(1797586165769);
    expect(parseSince('2026-12-18T10:00:00Z')).toBe(Date.parse('2026-12-18T10:00:00Z'));
    expect(parseSince('soon')).toBeUndefined();
  });
});

describe('--steps: the next open step (P3, the step found from what happens)', () => {
  const steps: Step[] = [
    {
      id: 's13',
      sec: 'f',
      do: '',
      see: '',
      check: { says: 'Bash dialog waits', pass: ['tool Bash «touch long'] },
    },
    {
      id: 's14',
      sec: 'f',
      do: '',
      see: '',
      look: true,
      check: {
        says: 'buttons in view',
        pass: ['activity window fly'],
        fail: ['activity turn .* failed'],
      },
    },
  ];
  it("matches each line against the page's next open step only, once until its mark changes", () => {
    let marks: Record<string, 'pass' | 'fail' | undefined> = {};
    const m = new StepMatcher(steps, () => marks);
    expect(m.match('09:00:00 activity window fly x')).toBeUndefined(); // s14's, while s13 is open
    const bash = '09:00:01 transcript birch/Session 1 tool Bash «touch long.txt»';
    expect(m.match(bash)).toBe('step 1 (s13) passes? Bash dialog waits');
    expect(m.match(bash)).toBeUndefined(); // said once
    // Not marked on the page yet: s13 stays the open step.
    expect(m.match('09:00:02 activity turn Session 1 failed «x»')).toBeUndefined();
    marks = { s13: 'pass' };
    expect(m.match('09:00:02 activity turn Session 1 failed «x»')).toBe(
      'step 2 (s14) FAILS? buttons in view',
    );
    marks = { s13: 'pass', s14: 'fail' };
    expect(m.match('09:00:03 activity turn Session 1 failed «x»')).toBe(
      'step 2 (s14) FAILS? buttons in view',
    );
  });
  it('starts from --from', () => {
    expect(new StepMatcher(steps, () => ({}), 's14').match('activity window fly')).toBe(
      'step 2 (s14) passes? buttons in view',
    );
  });
  it("follows the page's marks past a step with no pattern (T4-82 c)", () => {
    // T4-81's walk from step 24, the page's marks before step 32's line: the watcher's own count had stuck behind.
    const m = new StepMatcher(gaps.steps, () => readMarks(gaps.marks), 's24');
    expect(m.match('20:34:54 transcript birch/Session 2 answer «blue»')).toBe(
      "step 6 (t1) FAILS? birch Session 2's answer in its transcript.",
    );
  });
  it('reads --marks again when the file changes', () => {
    const file = join(dir, 'marks.json');
    const marks = marksFile(file);
    expect(marks()).toEqual({});
    writeFileSync(file, JSON.stringify({ claude: { s13: { status: 'pass' } } }));
    expect(marks()).toEqual({ s13: 'pass' });
    writeFileSync(
      file,
      JSON.stringify({ steps: { s13: { status: 'fail' } }, claude: { s13: { status: 'pass' } } }),
    );
    expect(marks()).toEqual({ s13: 'fail' }); // the user's mark wins
  });
});
