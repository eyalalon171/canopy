import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  issueNumbers,
  looksLikeCanopyFormat,
  parseRoadmap,
  parseSprintFile,
  parseStatus,
  splitRow,
} from './canopy-format';
import { sprintBranch } from '../../shared/plan';
import { CanopyFormatSource, type FileReader } from './source';

/** This repo's roadmap and every sprint file, copied at sprint 5.1's opening (its Testing section). */
const FIXTURE = join(import.meta.dirname, 'fixture');
const ROADMAP = readFileSync(join(FIXTURE, 'docs/roadmap.md'), 'utf8');

const fixtureReader: FileReader = (path) => {
  try {
    return Promise.resolve({ kind: 'text', text: readFileSync(join(FIXTURE, path), 'utf8') });
  } catch {
    return Promise.resolve({ kind: 'missing' });
  }
};

const lineOf = (text: string, needle: string) =>
  text.split('\n').findIndex((line) => line.includes(needle)) + 1;

describe('this repo’s plan', () => {
  it('reads with no problems', () => {
    const plan = parseRoadmap(ROADMAP, 'docs/roadmap.md');
    expect(plan.problems).toEqual([]);
    expect(plan.phases.map((p) => `${p.number} ${p.name} ${p.status.mark}`)).toEqual([
      '0 Foundation done',
      '1 Radar in-progress',
      '2 Workspace done',
      '3 Worktree lifecycle on-hold',
      '4 Public release done',
      '5 Plans in-progress',
    ]);
  });

  it('reads the queue in order, then sprints only the phases list', () => {
    const plan = parseRoadmap(ROADMAP, 'docs/roadmap.md');
    const ids = plan.sprints.map((s) => s.id);
    expect(ids.slice(0, 3)).toEqual(['0.1', '0.2', '1.1']);
    expect(ids).toContain('5.1');
    expect(new Set(ids).size).toBe(ids.length);
    const notify = plan.sprints.find((s) => s.id === '1.3');
    expect(notify).toMatchObject({ slug: 'notify', status: { mark: 'on-hold' } });
    expect(notify?.file).toBeUndefined();
    const plans = plan.sprints.find((s) => s.id === '5.1');
    expect(plans).toMatchObject({
      slug: 'plans-view',
      status: { mark: 'in-progress' },
      file: 'docs/sprints/phase-5/sprint-5.1-plans-view.md',
      branch: 'sprint-5.1-plans-view',
    });
    expect(plans?.queue).toBeTypeOf('number');
    const history = plan.sprints.find((s) => s.id === '2.5');
    expect(history?.branch).toBe('sprint-2.5-git-history');
  });

  it('reads each phase’s tasks with their status notes', () => {
    const plan = parseRoadmap(ROADMAP, 'docs/roadmap.md');
    const t11 = plan.tasks.find((t) => t.id === 'T1-1');
    expect(t11).toMatchObject({ phase: '1', status: { mark: 'done', note: 'sprint 1.1' } });
    const t216 = plan.tasks.find((t) => t.id === 'T2-16');
    expect(t216).toMatchObject({ phase: '2', status: { mark: 'planned', note: '' } });
    expect(t216?.next).toContain('wordWrap');
    expect(plan.tasks.every((t) => t.id.startsWith(`T${t.phase}-`))).toBe(true);
  });

  it('reads the Deferred pile and the Changelog, newest first', () => {
    const plan = parseRoadmap(ROADMAP, 'docs/roadmap.md');
    expect(plan.deferred.length).toBeGreaterThan(5);
    expect(plan.deferred.every((d) => d.item !== '' && d.trigger !== '')).toBe(true);
    expect(plan.changelog[0]).toMatchObject({ date: '2026-12-07', title: 'sprint 5.1 open' });
    expect(plan.changelog[0]?.items.length).toBe(2);
    expect(plan.changelog.at(-1)).toMatchObject({ date: '2026-12-04', title: 'sprint 0.1 open' });
  });

  it('reads every sprint file through the source, with no problems', async () => {
    const read = await new CanopyFormatSource('docs/roadmap.md').read(fixtureReader);
    expect(read.kind).toBe('plan');
    if (read.kind !== 'plan') return;
    expect(read.plan.problems).toEqual([]);
    const withFiles = read.plan.sprints.filter((s) => s.file !== undefined);
    expect(withFiles.length).toBe(17);
    expect(withFiles.every((s) => s.progress !== undefined)).toBe(true);
    expect(read.files).toHaveLength(18);
    const closed = read.plan.sprints.find((s) => s.id === '2.8');
    expect(closed?.progress?.total).toBeGreaterThan(0);
    expect(closed?.progress?.done).toBe(closed?.progress?.total);
    const open = read.plan.sprints.find((s) => s.id === '5.1');
    expect(open?.progress).toMatchObject({ done: 1, total: 8 });
    expect(open?.progress?.steps?.map((s) => s.done)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(open?.progress?.steps?.[0]?.text).toMatch(
      /^\*\*P1\*\* \*\*Placement, from a spike\.\*\*/,
    );
    expect(open?.progress?.lastLog).toMatch(/^2026-12-07 — \*\*P1 placement/);
  });
});

// Sprint 5.27 (P3): the workflow plugin's `## Problems` section of bug classes, between Deferred and the Changelog,
// is a section Canopy doesn't read. Its table must not end up in the Deferred pile, the tasks or the problems.
describe('a roadmap with ## Problems (sprint 5.27)', () => {
  const PROBLEMS = [
    '## Problems',
    '',
    'Bug classes that came back, each with its guard.',
    '',
    '| Class | Cause | Guard | Status |',
    '|---|---|---|---|',
    '| `linked-paths` | A path is compared before it is resolved | T7-52 | 🟡 guard open |',
    '| `e2e-budget` | An e2e test waits past its budget | none | ⚪ |',
    '',
    '| Id | Task | Status | Next step |',
    '|---|---|---|---|',
    '| T9-1 | a task-shaped row inside Problems | ⚪ | none |',
    '',
  ].join('\n');
  const withProblems = ROADMAP.replace('\n## Changelog', `\n${PROBLEMS}\n## Changelog`);
  /** A parsed plan with every line number taken out, since the section moves the Changelog down. */
  const unlined = (value: unknown): unknown =>
    JSON.parse(JSON.stringify(value, (key, v: unknown) => (key === 'line' ? undefined : v)));

  it('reads the phases, sprints, tasks, Deferred and the first five Changelog entries as without it', () => {
    expect(withProblems).not.toBe(ROADMAP);
    expect(withProblems.indexOf('## Problems')).toBeGreaterThan(
      withProblems.indexOf('## Deferred'),
    );
    expect(withProblems.indexOf('## Problems')).toBeLessThan(withProblems.indexOf('## Changelog'));
    const before = parseRoadmap(ROADMAP, 'docs/roadmap.md');
    const after = parseRoadmap(withProblems, 'docs/roadmap.md');
    expect(after.problems).toEqual([]);
    expect(unlined(after.phases)).toEqual(unlined(before.phases));
    expect(unlined(after.sprints)).toEqual(unlined(before.sprints));
    expect(unlined(after.tasks)).toEqual(unlined(before.tasks));
    expect(unlined(after.deferred)).toEqual(unlined(before.deferred));
    expect(unlined(after.changelog.slice(0, 5))).toEqual(unlined(before.changelog.slice(0, 5)));
    expect(after.changelog.length).toBe(before.changelog.length);
  });

  it('reads no problem row as a task, a deferred item or a problem', () => {
    const plan = parseRoadmap(withProblems, 'docs/roadmap.md');
    expect(plan.tasks.find((t) => t.id === 'T9-1')).toBeUndefined();
    expect(plan.deferred.some((d) => d.item.includes('linked-paths'))).toBe(false);
    expect(plan.problems).toEqual([]);
  });
});

describe('a broken row', () => {
  it('is one problem with its line, and the rest still reads', () => {
    // T2-16's row loses its status cell.
    const broken = ROADMAP.replace(/^(\| T2-16 \|[^|]*\|) ⚪ \|/m, '$1');
    const line = lineOf(broken, '| T2-16 |');
    expect(broken).not.toBe(ROADMAP);
    const plan = parseRoadmap(broken, 'docs/roadmap.md');
    expect(plan.problems).toMatchObject([
      {
        file: 'docs/roadmap.md',
        line,
        message: "couldn't read row: it has 5 cells, the table has 6",
      },
    ]);
    expect(plan.problems[0]?.cells?.[0]).toBe('T2-16');
    const whole = parseRoadmap(ROADMAP, 'docs/roadmap.md');
    expect(plan.tasks.length).toBe(whole.tasks.length - 1);
    expect(plan.sprints).toEqual(whole.sprints);
    expect(plan.phases).toEqual(whole.phases);
  });

  it('names an unknown status, a bad id and a link that leaves the repo', () => {
    const text = [
      '## Execution queue',
      '| # | Sprint | Status | Notes |',
      '|---|---|---|---|',
      '| 1 | [1.1 shell](../../elsewhere.md) | 🟢 | |',
      '| 2 | 1.2 lights | done | |',
      '| 3 | lights | 🟢 | |',
      '## Phases',
      '### 1 — Radar',
      '| Id | Task | Status |',
      '|---|---|---|',
      '| X-1 | A task | ⚪ |',
      '| T1-1 | A task | ⚪ |',
      '| T1-1 | Again | ⚪ |',
    ].join('\n');
    const plan = parseRoadmap(text, 'docs/roadmap.md');
    expect(plan.problems.map((p) => p.line)).toEqual([4, 5, 6, 11, 13]);
    expect(plan.problems[1]?.message).toContain('“done” has no');
    expect(plan.tasks.map((t) => t.text)).toEqual(['A task']);
    expect(plan.sprints).toEqual([]);
  });
});

describe('sprint ids with further levels (sprint 5.15, #65)', () => {
  const text = [
    '## Execution queue',
    '| # | Sprint | Status | Notes |',
    '|---|---|---|---|',
    '| 1 | [2.4 settings](sprints/phase-2/sprint-2.4-settings.md) | 🟢 | |',
    '| 2 | [2.4.1 follow up](sprints/phase-2/sprint-2.4.1-follow-up.md) | 🟡 | Import |',
    '| 3 | 2.4.1.2 deeper | ⚪ | |',
    '## Phases',
    '### 2 — Workspace',
    '| Sprint | Status | Focus |',
    '|---|---|---|',
    '| [2.4 settings](sprints/phase-2/sprint-2.4-settings.md) | 🟢 | The settings page |',
    '| [2.4.1 follow up](sprints/phase-2/sprint-2.4.1-follow-up.md) | 🟡 | Import a file |',
    '| 2.4.2 only here | ⚪ | Sync |',
  ].join('\n');

  it('reads each as its own sprint, in the queue and in its phase’s table', () => {
    const plan = parseRoadmap(text, 'docs/roadmap.md');
    expect(plan.problems).toEqual([]);
    expect(
      plan.sprints.map((s) => [s.id, s.slug, s.phase, s.status.mark, s.queue, s.branch, s.file]),
    ).toEqual([
      [
        '2.4',
        'settings',
        '2',
        'done',
        0,
        'sprint-2.4-settings',
        'docs/sprints/phase-2/sprint-2.4-settings.md',
      ],
      [
        '2.4.1',
        'follow up',
        '2',
        'in-progress',
        1,
        'sprint-2.4.1-follow-up',
        'docs/sprints/phase-2/sprint-2.4.1-follow-up.md',
      ],
      ['2.4.1.2', 'deeper', '2', 'planned', 2, 'sprint-2.4.1.2-deeper', undefined],
      ['2.4.2', 'only here', '2', 'planned', undefined, 'sprint-2.4.2-only-here', undefined],
    ]);
  });

  it('keeps a sprint and the one under it apart: neither fills in the other', () => {
    const plan = parseRoadmap(text, 'docs/roadmap.md');
    const byId = new Map(plan.sprints.map((s) => [s.id, s]));
    expect(byId.get('2.4')?.notes).toBe('The settings page');
    expect(byId.get('2.4.1')?.notes).toBe('Import');
    expect(byId.get('2.4.1.2')?.notes).toBe('');
  });

  it('a level without a number is still a problem, named with the new shape', () => {
    const bad = [
      '## Execution queue',
      '| # | Sprint | Status | Notes |',
      '|---|---|---|---|',
      '| 1 | 2.4. trailing | ⚪ | |',
      '| 2 | 2..4 empty | ⚪ | |',
      '| 3 | 2.4.x letter | ⚪ | |',
      '| 4 | [2.4.1. x](sprints/x.md) | ⚪ | |',
    ].join('\n');
    const plan = parseRoadmap(bad, 'docs/roadmap.md');
    expect(plan.sprints).toEqual([]);
    expect(plan.problems.map((p) => p.line)).toEqual([4, 5, 6, 7]);
    expect(plan.problems[0]?.message).toContain('“<phase>.<n>[.<n>…] <slug>”');
  });
});

describe('tables by header name', () => {
  it('ignores unknown columns and takes columns in any order', () => {
    const text = [
      '## Phase overview',
      '| Owner | Status | Phase | # | Colour |',
      '|---|---|---|---|---|',
      '| me | 🟡 started | Radar | 1 | blue |',
      '## Phases',
      '### 1 - Radar',
      '| Status | Extra | Task | Id |',
      '|:-:|---|:--|--:|',
      '| ⏸️ | x | Pipe \\| inside | T1-4 |',
    ].join('\n');
    const plan = parseRoadmap(text, 'r.md');
    expect(plan.problems).toEqual([]);
    expect(plan.phases).toEqual([
      {
        number: '1',
        name: 'Radar',
        status: { mark: 'in-progress', note: 'started' },
        doneWhen: '',
        ships: '',
        line: 4,
      },
    ]);
    expect(plan.tasks).toEqual([
      {
        id: 'T1-4',
        phase: '1',
        text: 'Pipe | inside',
        status: { mark: 'on-hold', note: '' },
        next: '',
        line: 9,
      },
    ]);
  });

  it('names a table without a required column', () => {
    const plan = parseRoadmap('## Deferred\n| Item | When |\n|---|---|\n| a | b |\n', 'r.md');
    expect(plan.problems).toEqual([
      { file: 'r.md', line: 2, message: "couldn't read the table: it has no “trigger” column" },
    ]);
  });

  it('skips tables in code blocks and sections it doesn’t read', () => {
    const text = [
      '## Notes',
      '| Id | Task | Status |',
      '|---|---|---|',
      '| T9-9 | not read | ⚪ |',
      '## Deferred',
      '```',
      '| Item | Trigger |',
      '|---|---|',
      '```',
    ].join('\n');
    expect(parseRoadmap(text, 'r.md')).toMatchObject({ tasks: [], deferred: [], problems: [] });
  });
});

describe('parts', () => {
  it('splits rows on unescaped pipes', () => {
    expect(splitRow('| a | b \\| c |  |')).toEqual(['a', 'b | c', '']);
    expect(splitRow('a | b')).toEqual(['a', 'b']);
  });

  it('reads the five marks and what follows them', () => {
    expect(parseStatus('✖️ dropped for now')).toEqual({ mark: 'dropped', note: 'dropped for now' });
    expect(parseStatus('🟢 sprint 2.4')).toEqual({ mark: 'done', note: 'sprint 2.4' });
    expect(parseStatus('done')).toBeUndefined();
  });

  it('names branches with spaces as dashes', () => {
    expect(sprintBranch('2.5', 'git history')).toBe('sprint-2.5-git-history');
  });

  it('recognises the format by its headings only', () => {
    expect(looksLikeCanopyFormat(ROADMAP)).toBe(true);
    expect(looksLikeCanopyFormat('# Roadmap\n## Phase overview\n')).toBe(false);
    expect(looksLikeCanopyFormat('## phase overview\n\n## Execution Queue\n')).toBe(true);
  });
});

describe('a sprint file', () => {
  it('counts only the Plan’s boxes and keeps the Log’s last entry whole', () => {
    const read = parseSprintFile(
      [
        '---',
        'sprint: "9.1"',
        'branch: feature/nine   # where it runs',
        '---',
        '## Plan',
        '- [x] **P1** one',
        '  - [ ] nested',
        '- [X] **P2** two',
        '```',
        '- [ ] in a code block',
        '```',
        '## Testing',
        '- [ ] not counted',
        '## Log',
        '- 2026-12-01 — first',
        '- 2026-12-02 — second,',
        '  carried on',
        '  - a sub-point',
        '',
        '## Close',
        '- **Outcome:**',
      ].join('\n'),
    );
    expect(read).toEqual({
      branch: 'feature/nine',
      progress: {
        done: 2,
        total: 3,
        lastLog: '2026-12-02 — second, carried on - a sub-point',
        // 7.7, P4: each box's first line and its tick, in order; a code block's and Testing's left out.
        steps: [
          { text: '**P1** one', done: true },
          { text: 'nested', done: false },
          { text: '**P2** two', done: true },
        ],
      },
    });
  });

  it('reads a file without front matter or Log', () => {
    expect(parseSprintFile('# Sprint\n## Plan\n- [ ] one\n')).toEqual({
      progress: { done: 0, total: 1, steps: [{ text: 'one', done: false }] },
    });
  });

  it('gives no steps for a Plan with no boxes (7.7)', () => {
    expect(parseSprintFile('## Plan\nNothing yet.\n## Log\n- 2026-12-14 — planned\n')).toEqual({
      progress: { done: 0, total: 0, lastLog: '2026-12-14 — planned' },
    });
  });

  it('a link to a missing sprint file is a problem; the sprint still shows', async () => {
    const text =
      '## Execution queue\n| Sprint | Status |\n|---|---|\n| [1.1 shell](sprints/s.md) | ⚪ |\n';
    const read = await new CanopyFormatSource('docs/roadmap.md').read((path) =>
      Promise.resolve(path === 'docs/roadmap.md' ? { kind: 'text', text } : { kind: 'missing' }),
    );
    expect(read).toMatchObject({
      kind: 'plan',
      plan: {
        sprints: [{ id: '1.1', file: 'docs/sprints/s.md' }],
        problems: [
          { line: 4, message: "couldn't read sprint 1.1's file docs/sprints/s.md: it isn’t there" },
        ],
      },
    });
  });
});

// Issues (sprint 5.8): a row names an issue only in its Source cell, a sprint only in its `issues:`.
describe('the issues a plan names', () => {
  it('reads a task’s Source cell and nothing else: T2-7 names #12, T2-4’s “Done in #11” names nothing', () => {
    const plan = parseRoadmap(ROADMAP, 'docs/roadmap.md');
    expect(plan.tasks.find((t) => t.id === 'T2-7')?.issues).toEqual([12]);
    const t24 = plan.tasks.find((t) => t.id === 'T2-4');
    expect(t24?.next).toContain('#11');
    expect(t24?.issues).toBeUndefined();
    expect(plan.tasks.filter((t) => t.issues !== undefined).map((t) => t.id)).toEqual(['T2-7']);
  });

  it('finds each #<n> in a cell once, not an HTML entity or an anchor', () => {
    expect(issueNumbers('#12')).toEqual([12]);
    expect(issueNumbers('#12, #15 and #12 (maintainer)')).toEqual([12, 15]);
    expect(issueNumbers('maintainer')).toEqual([]);
    expect(issueNumbers('&#123; docs/guide.md#3 ##4 #0')).toEqual([]);
  });

  it('reads a sprint file’s issues: in each form, and sprint 2.4’s [12] through the source', async () => {
    const front = (lines: string[]) =>
      parseSprintFile(['---', ...lines, '---', '## Plan'].join('\n'));
    expect(front(['issues: [12, 15]']).issues).toEqual([12, 15]);
    expect(front(['issues: 7 # one']).issues).toEqual([7]);
    expect(front(['issues:', '  - 3', '  - "#4"', 'branch: b']).issues).toEqual([3, 4]);
    expect(front(['issues: []']).issues).toBeUndefined();
    expect(front(['branch: b']).issues).toBeUndefined();
    const read = await new CanopyFormatSource('docs/roadmap.md').read(fixtureReader);
    const sprints = read.kind === 'plan' ? read.plan.sprints : [];
    expect(sprints.find((s) => s.id === '2.4')?.issues).toEqual([12]);
    expect(sprints.filter((s) => s.issues !== undefined).map((s) => s.id)).toEqual(['2.4']);
  });

  it('reads a sprint file’s depends_on: in each form (sprint 5.7)', () => {
    const front = (lines: string[]) =>
      parseSprintFile(['---', ...lines, '---', '## Plan'].join('\n'));
    expect(front(['depends_on: [5.6, "2.14"]']).dependsOn).toEqual(['5.6', '2.14']);
    expect(front(['depends_on: 1.2 # the lights']).dependsOn).toEqual(['1.2']);
    expect(front(['depends_on:', '  - 5.6', '  - 5.6', 'issues: [3]']).dependsOn).toEqual(['5.6']);
    expect(front(['depends_on:', '  - 5.6', 'issues: [3]']).issues).toEqual([3]);
    expect(front(['depends_on: []']).dependsOn).toBeUndefined();
    expect(front(['depends_on: [v5.6, 1.2., 1..2]']).dependsOn).toBeUndefined();
  });

  it('reads a depends_on with deeper ids (sprint 5.15, #65)', () => {
    const front = (lines: string[]) =>
      parseSprintFile(['---', ...lines, '---', '## Plan'].join('\n'));
    expect(front(['depends_on: [2.4.1, "2.4.1.2", 5.6]']).dependsOn).toEqual([
      '2.4.1',
      '2.4.1.2',
      '5.6',
    ]);
    expect(front(['depends_on:', '  - 2.4.1']).dependsOn).toEqual(['2.4.1']);
  });

  it('reads a sprint file’s touches: as a list or inline, leaving out what isn’t a relative path (sprint 5.12)', () => {
    const front = (lines: string[]) =>
      parseSprintFile(['---', ...lines, '---', '## Plan'].join('\n'));
    expect(
      front([
        'touches:',
        '  - src/main/batch/',
        '  - "docs/guide.md" # the guide',
        '  - src/main/batch/',
        'issues: [3]',
      ]).touches,
    ).toEqual(['src/main/batch/', 'docs/guide.md']);
    expect(front(['touches:', '  - a.ts', 'issues: [3]']).issues).toEqual([3]);
    expect(front(['touches: [src/a.ts, "./src/b/"]']).touches).toEqual(['src/a.ts', 'src/b/']);
    expect(front(['touches: src/a.ts']).touches).toEqual(['src/a.ts']);
    expect(
      front([
        'touches:',
        '  - /etc/hosts',
        '  - ../out.ts',
        '  - src/*.ts',
        '  - a\\b',
        '  - src/./a.ts',
      ]).touches,
    ).toBeUndefined();
    expect(front(['touches: []']).touches).toBeUndefined();
    expect(front(['branch: b']).touches).toBeUndefined();
  });
});
