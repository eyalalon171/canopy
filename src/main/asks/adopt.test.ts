import { describe, expect, it } from 'vitest';

import { adoptAsk, handoverText, WORKER_RULES, type AdoptModel } from './adopt';

/** A batch that checks every branch fine, with no `after`, and whose adopt answers `done`. */
function model(done: Awaited<ReturnType<AdoptModel['adopt']>>): AdoptModel & { acted: number } {
  const m = {
    acted: 0,
    adoptCheck: () =>
      Promise.resolve({
        kind: 'ok' as const,
        branch: 'sprint-5.9-x',
        sessions: [{ id: 's', name: 'app-5.9' }],
        place: "last before the lead's plan branch",
      }),
    adopt: () => {
      m.acted += 1;
      return Promise.resolve(done);
    },
  };
  return m;
}

const itemOf = (b: string) => (b === 'sprint-5.9-x' ? '5.9' : undefined);

describe('the adopt ask (sprint 5.24, P1 to P3)', () => {
  it('hands over the boundary verbatim, then the four rules', () => {
    const text = handoverText('Session 2', '5.9', 'Own a.ts.\nShare b.ts with 5.10.');
    expect(text.split('\n')).toEqual([
      "The user confirmed: Session 2 adopted 5.9 into its batch, which merges as a train. The lead's boundary:",
      '',
      'Own a.ts.',
      'Share b.ts with 5.10.',
      '',
      "Canopy's rules for a worker in a batch:",
      ...WORKER_RULES.map((r) => `- ${r}`),
    ]);
    expect(WORKER_RULES).toHaveLength(4);
    // T5-154 (class `mode-wording`): an adoption with no Confirm names the batch's own mode, full-auto too.
    for (const mode of ['semi-auto', 'full-auto'] as const) {
      const head = handoverText('Session 2', '5.9', 'Own a.ts.', mode).split('\n')[0];
      expect(head).toBe(
        `Session 2 adopted 5.9 into its batch, which merges as a train, with no Confirm: the user made the batch ${mode} at its start, and that covers this adoption. The lead's boundary:`,
      );
    }
    // It stands in for a start prompt: the one notice longer than 200 characters.
    expect(text.length).toBeGreaterThan(200);
  });

  it('rides last with no `after`, and acts only when run, failing when the branch changed meanwhile', async () => {
    const m = model({ kind: 'error', message: '5.9 has merged.' });
    const spec = await adoptAsk(
      m,
      '/r',
      { id: 'lead', name: 'Session 2' },
      { branch: '5.9', boundary: 'b', after: undefined },
      itemOf,
    );
    if (typeof spec === 'string' || 'already' in spec) throw new Error('no ask');
    expect(spec.details).toContain("Place in the train: last before the lead's plan branch");
    expect(spec.details).toContain('Branch sprint-5.9-x, its session app-5.9');
    expect(m.acted).toBe(0);
    await expect(spec.act(new Set())).rejects.toThrow('5.9 has merged.');
    expect(m.acted).toBe(1);
  });

  it('refuses an `after` that is not text', async () => {
    expect(
      await adoptAsk(
        model({ kind: 'ok', branch: 'sprint-5.9-x', place: 'last' }),
        '/r',
        { id: 'lead', name: 'Session 2' },
        { branch: '5.9', boundary: 'b', after: 3 },
        itemOf,
      ),
    ).toBe('`after` is an item or branch of the batch.');
  });
});
