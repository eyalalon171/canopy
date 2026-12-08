import { describe, expect, it } from 'vitest';

import type { Overlaid, PlanSprint, PlanTask, RepoPlan } from '../../shared/plan';
import {
  defaultPlace,
  findItem,
  itemBranch,
  itemLabel,
  plainText,
  slugFrom,
  startPrompt,
  taskBranchName,
  TASK_PROMPT_LENGTH,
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

  it("types a task's id and plain text on one line, cut when long", () => {
    expect(startPrompt({ kind: 'task', task: task() })).toBe(
      'Work on T1-10: A permission prompt can show working while its dialog is on screen',
    );
    const long = startPrompt({
      kind: 'task',
      task: task({ text: `line one\nline two\r\u0007 ${'x'.repeat(400)}` }),
    });
    expect(long).toMatch(/^Work on T1-10: line one line two x+…$/);
    expect(long.length).toBe(TASK_PROMPT_LENGTH);
    // eslint-disable-next-line no-control-regex
    expect(long).not.toMatch(/[\u0000-\u001f]/);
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

describe('defaultPlace', () => {
  it('starts in the worktree already on the branch, else the repo’s choice, else the app-wide one', () => {
    expect(defaultPlace(true, 'folder', 'ask')).toBe('existing');
    expect(defaultPlace(false, 'worktree', undefined)).toBe('worktree');
    expect(defaultPlace(false, 'worktree', 'folder')).toBe('folder');
    expect(defaultPlace(false, 'folder', 'ask')).toBe('ask');
  });
});
