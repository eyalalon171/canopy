import { describe, expect, it } from 'vitest';

import type { Overlaid, PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import {
  branchFolderName,
  defaultPlace,
  findItem,
  itemBranch,
  itemFolderName,
  itemLabel,
  plainText,
  slugFrom,
  startPrompt,
  taskBranchName,
  type FoundItem,
} from './start';

const status = (mark: PlanSprint['status']['mark']) => ({ mark, note: '' });

const sprint = (over: Partial<PlanSprint> = {}): PlanSprint => ({
  id: '5.2',
  slug: 'start-from-plan',
  phase: '5',
  status: status('planned'),
  notes: '',
  branch: 'sprint-5.2-start-from-plan',
  line: 10,
  ...over,
});

const task = (over: Partial<PlanTask> = {}): PlanTask => ({
  id: 'T1-10',
  phase: '1',
  text: 'A permission prompt can show *working* while its dialog is on screen',
  status: status('planned'),
  next: '',
  line: 20,
  ...over,
});

function plan(
  sprints: Overlaid<PlanSprint>[],
  tasks: Overlaid<PlanTask>[],
): Extract<RepoPlan, { kind: 'plan' }> {
  return {
    kind: 'plan',
    path: 'docs/roadmap.md',
    repo: '/r',
    base: 'main',
    branches: [],
    phases: [],
    sprints,
    tasks,
    deferred: [],
    changelog: [],
    problems: [],
  };
}

describe('slugFrom', () => {
  it('keeps the first words, lowercase ASCII, joined by -', () => {
    expect(slugFrom('Answer the trust prompt safely: never blindly')).toBe(
      'answer-the-trust-prompt-safely',
    );
  });

  it('drops punctuation, Markdown and accents, and non-Latin script', () => {
    expect(slugFrom('`pnpm e1` — *Café* déjà vu, [link](x.md)!')).toBe('pnpm-e1-cafe-deja-vu');
    expect(slugFrom('Größe прыжок 2.4')).toBe('grosse-2-4');
    expect(slugFrom('прыжок')).toBe('');
  });

  it('stays within 40 characters', () => {
    const slug = slugFrom('Internationalization accessibility responsiveness everywhere');
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug).toBe('internationalization-accessibility');
  });

  it('doesn’t end on a filler word, unless the title is nothing else', () => {
    expect(slugFrom('Make `pnpm e1` watch the registry')).toBe('make-pnpm-e1-watch');
    expect(slugFrom('Work on the plan of a thing')).toBe('work-on-the-plan');
    expect(slugFrom('Fix a bug in the')).toBe('fix-a-bug');
    expect(slugFrom('The a of')).toBe('the');
    expect(slugFrom('A')).toBe('a');
  });
});

describe('branch names', () => {
  it("names a task's branch task-t<phase>-<n>-<slug>, and a title with nothing usable task", () => {
    expect(taskBranchName(task())).toBe('task-t1-10-a-permission-prompt-can-show');
    expect(taskBranchName(task({ text: 'прыжок' }))).toBe('task-t1-10-task');
  });

  it("uses a sprint's own branch, and a task's branch already open for it", () => {
    const s: FoundItem = { kind: 'sprint', sprint: sprint({ branch: 'from-file' }) };
    expect(itemBranch(s, [])).toBe('from-file');
    const t: FoundItem = { kind: 'task', task: task() };
    expect(itemBranch(t, ['main', 'task-t1-10-permission-light'])).toBe(
      'task-t1-10-permission-light',
    );
    // T1-1's prefix isn't T1-10's.
    expect(itemBranch({ kind: 'task', task: task({ id: 'T1-1' }) }, ['task-t1-10-x'])).toBe(
      'task-t1-1-a-permission-prompt-can-show',
    );
  });
});

describe('startPrompt', () => {
  it('types /sprint-start <id> for a sprint, with a plugin prefix when one is given', () => {
    const s: FoundItem = { kind: 'sprint', sprint: sprint() };
    expect(startPrompt(s)).toBe('/sprint-start 5.2');
    expect(startPrompt(s, { commandPrefix: 'canopy:' })).toBe('/canopy:sprint-start 5.2');
    expect(startPrompt(s, { commandPrefix: 'a b;\n' })).toBe('/absprint-start 5.2');
  });

  it('types /task start <id> for a task where the workflow has it: the plugin’s, else the repo’s own', () => {
    const t: FoundItem = { kind: 'task', task: task() };
    expect(startPrompt(t, { commandPrefix: 'canopy:' })).toBe('/canopy:task start T1-10');
    expect(startPrompt(t, { commandPrefix: 'canopy:', taskCommand: true })).toBe(
      '/canopy:task start T1-10',
    );
    expect(startPrompt(t, { taskCommand: true, planFile: 'docs/roadmap.md' })).toBe(
      '/task start T1-10',
    );
  });

  it('names the task and its plan file in a repo without the workflow, never cut', () => {
    const t: FoundItem = { kind: 'task', task: task() };
    expect(startPrompt(t, { planFile: 'docs/roadmap.md' })).toBe(
      'Work on T1-10 (its row in docs/roadmap.md)',
    );
    expect(startPrompt(t)).toBe('Work on T1-10 (its row in the plan)');
    expect(startPrompt(t, { planFile: 'plan\n.md\u0007' })).toBe(
      'Work on T1-10 (its row in plan .md)',
    );
    // The task's text isn't typed, so a long one can't be cut: Claude reads the whole row.
    const long: FoundItem = { kind: 'task', task: task({ text: `long ${'x'.repeat(300)}` }) };
    expect(startPrompt(long, { taskCommand: true })).toBe('/task start T1-10');
    // eslint-disable-next-line no-control-regex
    expect(startPrompt(long, { planFile: 'a\nb' })).not.toMatch(/[\u0000-\u001f]/);
  });

  it('names a new worktree’s folder from the item’s id, as /worktree does', () => {
    expect(itemFolderName({ kind: 'sprint', sprint: sprint() })).toBe('5.2');
    expect(itemFolderName({ kind: 'task', task: task() })).toBe('t1-10');
  });

  it('names a branch’s folder by its item’s id, as Start does, and any other by the branch (sprint 5.17, P7)', () => {
    expect(branchFolderName('task-t5-19-unique-names')).toBe('t5-19');
    expect(branchFolderName('sprint-5.12-batch-coordination')).toBe('5.12');
    expect(branchFolderName('sprint-2.4.1-x')).toBe('2.4.1'); // 5.15's deep id
    expect(branchFolderName('sprint-ops-1.2-x')).toBe('ops-1.2'); // a keyed plan's (5.13)
    expect(branchFolderName('task-ops-t1-10-x')).toBe('ops-t1-10');
    expect(branchFolderName('feat/login')).toBe('feat/login');
    // One rule with Start's: an item's branch by the format names the folder its item does.
    const t = task();
    expect(branchFolderName(taskBranchName(t))).toBe(itemFolderName({ kind: 'task', task: t }));
    expect(branchFolderName(sprint().branch)).toBe(
      itemFolderName({ kind: 'sprint', sprint: sprint() }),
    );
  });

  it('starts a sprint with further levels as any other (sprint 5.15, #65)', () => {
    const deep = sprint({ id: '2.4.1', slug: 'follow up', branch: 'sprint-2.4.1-follow-up' });
    expect(startPrompt({ kind: 'sprint', sprint: deep }, { commandPrefix: 'canopy:' })).toBe(
      '/canopy:sprint-start 2.4.1',
    );
    expect(itemFolderName({ kind: 'sprint', sprint: deep })).toBe('2.4.1');
    expect(itemLabel({ kind: 'sprint', sprint: deep })).toBe('2.4.1 follow up');
    const p = plan(
      [
        { row: sprint({ id: '2.4' }), branches: [] },
        { row: deep, branches: [] },
      ],
      [],
    );
    expect(findItem(p, { kind: 'sprint', id: '2.4.1' })).toEqual({ kind: 'sprint', sprint: deep });
  });

  it('labels items for the menu', () => {
    expect(itemLabel({ kind: 'sprint', sprint: sprint() })).toBe('5.2 start-from-plan');
    expect(itemLabel({ kind: 'task', task: task({ text: '`a` b' }) })).toBe('T1-10: a b');
    expect(plainText('**bold** _em_ snake_case')).toBe('bold em snake_case');
  });
});

describe('findItem', () => {
  it("finds an open sprint or task, preferring the default branch's row", () => {
    const p = plan(
      [
        {
          row: sprint({ status: status('in-progress'), branch: 'b' }),
          change: 'changed',
          branches: ['b'],
        },
        { row: sprint(), branches: [] },
      ],
      [{ row: task(), branches: [] }],
    );
    expect(findItem(p, { kind: 'sprint', id: '5.2' })).toEqual({
      kind: 'sprint',
      sprint: sprint(),
    });
    expect(findItem(p, { kind: 'task', id: 'T1-10' })).toEqual({ kind: 'task', task: task() });
  });

  it('finds a sprint only a branch added, but not one it deleted, nor a done or dropped item, nor a missing id', () => {
    const added = sprint({ id: '5.9' });
    const p = plan(
      [
        { row: added, change: 'added', branches: ['b'] },
        { row: sprint({ id: '5.8' }), change: 'deleted', branches: ['b'] },
        { row: sprint({ id: '5.1', status: status('done') }), branches: [] },
      ],
      [{ row: task({ status: status('dropped') }), branches: [] }],
    );
    expect(findItem(p, { kind: 'sprint', id: '5.9' })).toEqual({ kind: 'sprint', sprint: added });
    expect(findItem(p, { kind: 'sprint', id: '5.8' })).toBeUndefined();
    expect(findItem(p, { kind: 'sprint', id: '5.1' })).toBeUndefined();
    expect(findItem(p, { kind: 'task', id: 'T1-10' })).toBeUndefined();
    expect(findItem(p, { kind: 'task', id: 'T9-9' })).toBeUndefined();
  });
});

describe('a keyed plan’s item (sprint 5.13, P4)', () => {
  const keyedPlan = {
    ...plan([{ row: sprint(), branches: [] }], [{ row: task(), branches: [] }]),
    key: 'ops',
  };
  const first = plan([{ row: sprint(), branches: [] }], [{ row: task(), branches: [] }]);

  it('is found only in the plan its key names', () => {
    expect(findItem(keyedPlan, { kind: 'sprint', id: '5.2', key: 'ops' })).toEqual({
      kind: 'sprint',
      sprint: sprint(),
      key: 'ops',
    });
    expect(findItem(keyedPlan, { kind: 'sprint', id: '5.2' })).toBeUndefined();
    expect(findItem(first, { kind: 'task', id: 'T1-10', key: 'ops' })).toBeUndefined();
    expect(findItem(first, { kind: 'task', id: 'T1-10' })).toEqual({ kind: 'task', task: task() });
  });

  it('gets a keyed branch, folder, label and typed id', () => {
    const t: FoundItem = { kind: 'task', task: task(), key: 'ops' };
    expect(itemBranch(t, ['task-t1-10-other'])).toBe('task-ops-t1-10-a-permission-prompt-can-show');
    expect(itemBranch(t, ['task-t1-10-other', 'task-ops-t1-10-mine'])).toBe('task-ops-t1-10-mine');
    expect(itemFolderName(t)).toBe('ops-t1-10');
    expect(itemLabel(t)).toBe(
      'ops-T1-10: A permission prompt can show working while its dialog is on screen',
    );
    expect(startPrompt(t, { commandPrefix: 'canopy:' })).toBe('/canopy:task start ops-T1-10');
    expect(startPrompt(t, { planFile: 'ops/roadmap.md' })).toBe(
      'Work on ops-T1-10 (its row in ops/roadmap.md)',
    );
    // A keyed plan's sprint already carries its keyed branch from the reader.
    const s: FoundItem = {
      kind: 'sprint',
      sprint: sprint({ branch: 'sprint-ops-5.2-start-from-plan' }),
      key: 'ops',
    };
    expect(itemBranch(s, [])).toBe('sprint-ops-5.2-start-from-plan');
    expect(itemFolderName(s)).toBe('ops-5.2');
    expect(startPrompt(s, { commandPrefix: 'canopy:' })).toBe('/canopy:sprint-start ops-5.2');
  });
});

describe('defaultPlace', () => {
  it('starts in the worktree already on the branch, else the repo’s choice, else the app-wide one', () => {
    expect(defaultPlace(true, 'folder', 'ask')).toBe('existing');
    expect(defaultPlace(false, 'worktree', undefined)).toBe('worktree');
    expect(defaultPlace(false, 'worktree', 'folder')).toBe('folder');
    expect(defaultPlace(false, 'folder', 'ask')).toBe('ask');
  });
});
