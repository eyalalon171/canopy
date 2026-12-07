import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RepoPlan } from '../../shared/plan';
import { sh, useTempRepo } from '../test-git';
import { FOCUSED_READ_MS, PlansService, type PlanRepo } from './service';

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

describe('PlansService keeps plans fresh (real git)', () => {
  const temp = useTempRepo();

  afterEach(() => {
    vi.useRealTimers();
  });

  function service() {
    const sent: (readonly RepoPlan[])[] = [];
    const repo: PlanRepo = {
      path: temp.repo,
      plan: { kind: 'canopy', path: 'docs/roadmap.md' },
      folders: [temp.repo],
    };
    const plans = new PlansService({
      repos: () => Promise.resolve([repo]),
      send: (list) => sent.push(list),
    });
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
});
