import { describe, expect, it } from 'vitest';

import { addPrompt } from './add';

const ISSUE = {
  number: 12,
  title: 'Keys typed early\nare dropped\u001b[2J',
  labels: [],
  assignees: [],
  createdAt: '2026-12-01T00:00:00Z',
  url: 'https://github.com/owner/repo/issues/12',
};

describe('addPrompt', () => {
  it('types the plugin’s step with the plugin on, whatever else the repo has', () => {
    expect(addPrompt(12, { plugin: true, taskCommand: true, issue: ISSUE })).toBe(
      '/canopy:task add #12',
    );
  });

  it('types the repo’s own step when it has a task command', () => {
    expect(addPrompt(12, { plugin: false, taskCommand: true })).toBe('/task add #12');
  });

  it('else types the title and link on one line, with no control character to send it', () => {
    const prompt = addPrompt(12, { plugin: false, taskCommand: false, issue: ISSUE });
    expect(prompt).toBe(
      'Add issue #12 to the plan: Keys typed early are dropped [2J (https://github.com/owner/repo/issues/12)',
    );
    expect(prompt).not.toMatch(/\p{Cc}/u);
    expect(addPrompt(12, { plugin: false, taskCommand: false })).toBe('Add issue #12 to the plan');
    const long = addPrompt(1, {
      plugin: false,
      taskCommand: false,
      issue: { ...ISSUE, title: 'x'.repeat(500) },
    });
    expect(long.length).toBeLessThan(300);
  });
});

describe('addPrompt with several plans (sprint 5.13, P4)', () => {
  const plans = ['docs/roadmap.md', 'ops/roadmap.md'];
  it('names them in the fallback and asks which, and leaves the workflow’s steps to ask', () => {
    expect(addPrompt(12, { plugin: false, taskCommand: false, plans })).toBe(
      'Add issue #12 to the plan. The repo has 2 plans (docs/roadmap.md, ops/roadmap.md): ask me which.',
    );
    expect(addPrompt(12, { plugin: true, taskCommand: false, plans })).toBe('/canopy:task add #12');
    expect(addPrompt(12, { plugin: false, taskCommand: true, plans })).toBe('/task add #12');
    expect(addPrompt(12, { plugin: false, taskCommand: false, plans: ['docs/roadmap.md'] })).toBe(
      'Add issue #12 to the plan',
    );
  });
});
