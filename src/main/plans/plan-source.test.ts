import { describe, expect, it } from 'vitest';

import { checkMorePlans, planFolderProblem, readMorePlans } from './plan-source';

describe('the roadmaps beyond the first (sprint 5.13, P2)', () => {
  it('takes paths inside the repo, each with its own key', () => {
    expect(
      checkMorePlans('docs/roadmap.md', [
        { path: 'ops/roadmap.md', key: 'ops' },
        { path: ' docs/infra.md ', key: ' infra ' },
      ]),
    ).toEqual({
      plans: [
        { path: 'ops/roadmap.md', key: 'ops' },
        { path: 'docs/infra.md', key: 'infra' },
      ],
    });
    expect(checkMorePlans('docs/roadmap.md', [])).toEqual({ plans: [] });
  });

  it('refuses a path outside the repo, a bad key, and a repeated path or key', () => {
    const refused = (plans: unknown) => 'refused' in checkMorePlans('docs/roadmap.md', plans);
    expect(refused([{ path: '../other/roadmap.md', key: 'ops' }])).toBe(true);
    expect(refused([{ path: '/etc/roadmap.md', key: 'ops' }])).toBe(true);
    expect(refused([{ path: '.git/roadmap.md', key: 'ops' }])).toBe(true);
    expect(refused([{ path: '.GIT/roadmap.md', key: 'ops' }])).toBe(true);
    expect(refused([{ path: 'ops/roadmap.md', key: 'Ops' }])).toBe(true);
    expect(refused([{ path: 'ops/roadmap.md', key: 't1' }])).toBe(true);
    expect(refused([{ path: 'ops/roadmap.md', key: '' }])).toBe(true);
    expect(refused([{ path: 'docs/roadmap.md', key: 'ops' }])).toBe(true);
    expect(
      refused([
        { path: 'ops/roadmap.md', key: 'ops' },
        { path: 'ops/roadmap.md', key: 'ops2' },
      ]),
    ).toBe(true);
    expect(
      refused([
        { path: 'ops/roadmap.md', key: 'ops' },
        { path: 'infra/roadmap.md', key: 'ops' },
      ]),
    ).toBe(true);
    expect(refused('ops/roadmap.md')).toBe(true);
    expect(refused([{ path: 'ops/roadmap.md' }])).toBe(true);
    expect(
      refused(
        Array.from({ length: 10 }, (_, n) => ({ path: `p${String(n)}.md`, key: `k${String(n)}` })),
      ),
    ).toBe(true);
  });

  it('reads a saved list leniently: what doesn’t check out is dropped, the rest kept', () => {
    expect(
      readMorePlans('docs/roadmap.md', [
        { path: 'ops/roadmap.md', key: 'ops' },
        { path: '../x.md', key: 'x' },
        { path: 'infra.md', key: 'ops' },
        { path: 'docs/roadmap.md', key: 'dup' },
        'junk',
        { path: 'infra.md', key: 'infra' },
      ]),
    ).toEqual([
      { path: 'ops/roadmap.md', key: 'ops' },
      { path: 'infra.md', key: 'infra' },
    ]);
    expect(readMorePlans(undefined, undefined)).toEqual([]);
  });

  it('takes a plain folder inside the repo to look in, and refuses anything else', () => {
    for (const folder of ['docs', 'plans/ops', 'a b'])
      expect(planFolderProblem(folder)).toBeUndefined();
    for (const folder of [
      '',
      ' ',
      '../x',
      '/abs',
      'docs/../x',
      '.git',
      'x/.git',
      '.GIT',
      'x/.Git/y',
      'do*s',
      'do?s',
      'd[o]cs',
      ':(top)',
      'a\\b',
    ])
      expect(planFolderProblem(folder)).toBeDefined();
  });
});
