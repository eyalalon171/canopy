import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RepoPlan } from '../../shared/plan';
import { sh, useTempRepo } from '../test-git';
import { PlanReader, type PlanRequest } from './read';
import { FOCUSED_READ_MS, LIVE_CHECK_MS, PlansService, type PlanRepo } from './service';

// The plans brief's step-1 criterion: a commit on a branch not checked out anywhere shows within 10 s while the
// window has focus. Only the service's timers are faked; git runs for real.

const roadmap = (status: string) =>
  [
    '# Roadmap',
    '## Phase overview',
    '| # | Phase | Status |',
    '|---|---|---|',
    '| 1 | One | 🟡 |',
    '## Phases',
    '### 1 — One',
    '| Id | Task | Status | Next step |',
    '|---|---|---|---|',
    `| T1-1 | First task | ${status} | Start |`,
    '',
  ].join('\n');

function writePlan(folder: string, status: string) {
  mkdirSync(join(folder, 'docs'), { recursive: true });
  writeFileSync(join(folder, 'docs/roadmap.md'), roadmap(status));
}

function commitPlan(folder: string, status: string) {
  writePlan(folder, status);
  sh(folder, 'add', '-A');
  sh(folder, 'commit', '-q', '-m', `T1-1 ${status}`);
}

/** T1-1 as the last list sent shows it: its mark, and the branch that changed it. */
function t1(sent: readonly (readonly RepoPlan[])[]): string {
  const plan = sent.at(-1)?.[0];
  if (plan?.kind !== 'plan') throw new Error('no plan sent');
  const task = plan.tasks.find((t) => t.row.id === 'T1-1');
  return `${task?.row.status.mark ?? '?'} ${task?.branches.join('+') ?? ''}`.trim();
}

/**
 * Each test runs real git dozens of times; in `pnpm ci:report`'s x64-emulated Linux container one took over Vitest's
 * default 5 s with the whole suite running (T5-34's gate, 2026-12-12), as the batch service's did (sprint 5.7).
 */
const GIT_TESTS = { timeout: 30_000 };

describe('PlansService keeps plans fresh (real git)', GIT_TESTS, () => {
  const temp = useTempRepo();

  afterEach(() => {
    vi.useRealTimers();
  });

  function service(reader?: PlanReader) {
    const sent: (readonly RepoPlan[])[] = [];
    const repo: PlanRepo = {
      path: temp.repo,
      plan: { kind: 'canopy', path: 'docs/roadmap.md' },
      folders: [temp.repo],
    };
    const plans = new PlansService(
      {
        repos: () => Promise.resolve([repo]),
        send: (list) => sent.push(list),
      },
      reader,
    );
    return { plans, sent };
  }

  it('shows a commit on a branch with no folder within 10 s while focused, and reads nothing while blurred', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    commitPlan(temp.repo, '⚪');
    sh(temp.repo, 'branch', 'feat');
    const { plans, sent } = service();

    plans.focus(true);
    await plans.refresh(); // waits for the read focusing started
    expect(t1(sent)).toBe('planned');
    const before = sent.length;

    // A commit on `feat`, which no folder has checked out once the repo's folder is back on main.
    const onFeat = (status: string) => {
      sh(temp.repo, 'switch', '-q', 'feat');
      commitPlan(temp.repo, status);
      sh(temp.repo, 'switch', '-q', 'main');
    };
    onFeat('🟡');

    await vi.advanceTimersByTimeAsync(FOCUSED_READ_MS - 1);
    expect(sent.length).toBe(before);
    await vi.advanceTimersByTimeAsync(1);
    await plans.refresh(); // queued behind the timer's read
    expect(FOCUSED_READ_MS).toBeLessThanOrEqual(10_000);
    expect(t1(sent)).toBe('in-progress feat');

    plans.focus(false);
    const blurred = sent.length;
    onFeat('🟢');
    await vi.advanceTimersByTimeAsync(FOCUSED_READ_MS * 3);
    expect(sent.length).toBe(blurred);
    plans.stop();
  });

  it('reads a repo not read yet at the next live check, focused or not, so the batch has its plan (sprint 5.12)', async () => {
    commitPlan(temp.repo, '⚪');
    const { plans } = service();
    plans.start();
    // No refresh of the test's own, and no focus: only the live check can read it.
    await vi.waitFor(
      () => {
        expect(plans.keptPlan(temp.repo)?.kind).toBe('plan');
      },
      { timeout: LIVE_CHECK_MS * 3 },
    );
    plans.stop();
  });

  it('reads a repo again when a live file in its folder changes', async () => {
    commitPlan(temp.repo, '⚪');
    const { plans, sent } = service();
    await plans.refresh();
    await plans.checkLive();
    const before = sent.length;

    writeFileSync(join(temp.repo, 'docs/roadmap.md'), roadmap('🟡'));
    await plans.checkLive();
    expect(sent.length).toBe(before + 1);
    expect(t1(sent)).toBe('in-progress');
  });

  it('reads every plan of a repo, its first first, and an edit to a keyed one live (sprint 5.13)', async () => {
    commitPlan(temp.repo, '⚪');
    mkdirSync(join(temp.repo, 'ops'));
    writeFileSync(join(temp.repo, 'ops/roadmap.md'), roadmap('🟢'));
    sh(temp.repo, 'add', '-A');
    sh(temp.repo, 'commit', '-q', '-m', 'ops plan');
    const sent: (readonly RepoPlan[])[] = [];
    const plans = new PlansService({
      repos: () =>
        Promise.resolve([
          {
            path: temp.repo,
            plan: { kind: 'canopy', path: 'docs/roadmap.md' },
            morePlans: [{ path: 'ops/roadmap.md', key: 'ops' }],
            folders: [temp.repo],
          },
        ]),
      send: (list) => sent.push(list),
    });
    const list = await plans.plans();
    expect(list.map((p) => [p.path, p.key])).toEqual([
      ['docs/roadmap.md', undefined],
      ['ops/roadmap.md', 'ops'],
    ]);
    const mark = (plan: RepoPlan | undefined) =>
      plan?.kind === 'plan' ? plan.tasks[0]?.row.status.mark : undefined;
    expect(mark(await plans.repoPlan(temp.repo))).toBe('planned');
    expect(mark(await plans.repoPlan(temp.repo, 'ops'))).toBe('done');
    expect(mark(plans.keptPlan(temp.repo, 'ops'))).toBe('done');
    expect(await plans.repoPlan(temp.repo, 'nope')).toBeUndefined();
    expect((await plans.repoPlans(temp.repo)).length).toBe(2);

    await plans.checkLive();
    writeFileSync(join(temp.repo, 'ops/roadmap.md'), roadmap('🟡'));
    await plans.checkLive();
    expect(mark(sent.at(-1)?.[1])).toBe('in-progress');
    expect(mark(sent.at(-1)?.[0])).toBe('planned');
  });

  /** A reader that, once armed, runs `during` just after its next read: an edit landing before the read's result is kept. */
  class EditingReader extends PlanReader {
    during: (() => void) | undefined;
    override async read(request: PlanRequest) {
      const result = await super.read(request);
      const during = this.during;
      this.during = undefined;
      during?.();
      return result;
    }
  }

  // T5-8: the files' signatures were taken after the read, so an edit landing in between was kept with its new
  // signature over the old rows, and no live check read it again.
  it('reads again when a live file changed while a later read was reading it', async () => {
    commitPlan(temp.repo, '⚪');
    const reader = new EditingReader();
    const { plans, sent } = service(reader);
    await plans.refresh();
    expect(t1(sent)).toBe('planned');

    reader.during = () => {
      writePlan(temp.repo, '🟡');
    };
    await plans.refresh();
    expect(t1(sent)).toBe('planned');
    await plans.checkLive();
    expect(t1(sent)).toBe('in-progress');
  });

  it('reads again when a live file changed while the first read was reading it', async () => {
    commitPlan(temp.repo, '⚪');
    const reader = new EditingReader();
    reader.during = () => {
      writePlan(temp.repo, '🟡');
    };
    const { plans, sent } = service(reader);
    await plans.refresh();
    expect(t1(sent)).toBe('planned');
    await plans.checkLive();
    expect(t1(sent)).toBe('in-progress');

    // Settled once read again: a check with nothing changed reads nothing more.
    const settled = sent.length;
    await plans.checkLive();
    expect(sent.length).toBe(settled);
  });
});
