import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkEvent,
  fmt,
  greyed,
  markOf,
  nextOpen,
  stopped,
  tally,
  validateWalk,
  type Step,
  type Walk,
} from '../page/logic.ts';
import { buildPage, notifyArgs } from './page.ts';

const step = (id: string, check: Step['check'] = { says: 'x' }): Step => ({
  id,
  sec: 'a',
  do: `do ${id}`,
  see: `see ${id}`,
  check,
});
const walk: Walk = {
  title: 'T4-69, walked',
  sub: 'the batch',
  setup: ['a build'],
  sections: [{ id: 'a', title: 'A. Launch' }],
  steps: [step('s1'), step('s2'), step('s3'), step('s4')],
};

describe("the page's step logic (P4 to P6)", () => {
  it("takes a walk's steps.json and names every error in one", () => {
    expect(validateWalk(walk)).toEqual({ walk, errors: [] });
    const { walk: none, errors } = validateWalk({
      ...walk,
      steps: [
        step('s1'),
        step('s1'),
        { ...step('bad id'), sec: 'z' },
        { ...step('s4'), check: { says: 'x', pass: ['('] } },
        { id: 's5', sec: 'a', do: '', see: '' },
      ],
    });
    expect(none).toBeUndefined();
    expect(errors).toEqual([
      'step 2: id s1 is used twice',
      'step 3: id is not letters, digits, - or _',
      'step 3: sec names no section',
      "step 4: check.pass pattern ( doesn't compile",
      'step 5: check needs says, what Claude reads',
    ]);
  });

  it("lets the user's mark win over Claude's", () => {
    expect(markOf({ status: 'fail' }, { status: 'pass' })).toEqual({ status: 'fail', by: 'user' });
    expect(markOf({ status: null }, { status: 'pass' })).toEqual({ status: 'pass', by: 'claude' });
    expect(markOf({ note: 'n' }, { status: 'look' })).toEqual({ status: 'look', by: 'claude' });
    expect(markOf(undefined, undefined)).toEqual({ status: undefined, by: undefined });
  });

  it("counts Claude's marks and the user's, each step once, a look still open", () => {
    expect(
      tally(
        walk.steps,
        { s1: { status: 'skip' }, s2: { status: 'pass' } },
        { s2: { status: 'fail' }, s3: { status: 'pass' }, s4: { status: 'look' } },
      ),
    ).toEqual({ pass: 2, fail: 0, skip: 1, look: 1, open: 1, byClaude: 1, byUser: 2 });
  });

  it('greys the steps after a failure until the user chooses', () => {
    const failure = { step: 's2', what: 'no Write row' };
    expect(stopped(failure)).toBe(true);
    expect([...greyed(walk.steps, failure)]).toEqual(['s3', 's4']);
    expect(greyed(walk.steps, { ...failure, choice: 'retry' }).size).toBe(0);
    expect(greyed(walk.steps, undefined).size).toBe(0);
  });

  it('checks a watcher line against a step: its fail pattern wins over its pass', () => {
    const s = step('s1', { says: 'x', pass: ['activity turn'], fail: ['ending failed'] });
    expect(checkEvent(s, '09:00:00 activity turn Session 1 done')).toBe('pass');
    expect(checkEvent(s, '09:00:00 activity turn Session 1 done ending failed')).toBe('fail');
    expect(checkEvent(s, '09:00:00 git birch gone')).toBeUndefined();
  });

  it('finds the next open step, from a given one', () => {
    expect(nextOpen(walk.steps, { s1: 'pass', s2: 'skip' })?.id).toBe('s3');
    expect(nextOpen(walk.steps, { s1: 'fail' })?.id).toBe('s1');
    expect(nextOpen(walk.steps, {}, 's3')?.id).toBe('s3');
  });

  it("escapes a step's text and keeps its marks", () => {
    expect(fmt('**Allow** `a<b>` *x* \\* <img>')).toBe(
      '<b>Allow</b> <code>a&lt;b&gt;</code> <em>x</em> &#42; &lt;img&gt;',
    );
  });
});

describe('pnpm walk page', () => {
  let out = '';
  afterEach(() => {
    if (out !== '') rmSync(out, { recursive: true, force: true });
  });

  it('writes the template, the logic as plain JavaScript and the checked steps', async () => {
    out = mkdtempSync(join(tmpdir(), 'walk-page-'));
    expect(buildPage(JSON.stringify(walk), out)).toEqual(['index.html', 'logic.js', 'steps.json']);
    expect(readFileSync(join(out, 'index.html'), 'utf8')).toContain("from './logic.js'");
    expect(JSON.parse(readFileSync(join(out, 'steps.json'), 'utf8'))).toEqual(walk);
    const logic = readFileSync(join(out, 'logic.js'), 'utf8');
    expect(logic).not.toMatch(/: readonly |interface /);
    const built = (await import(
      pathToFileURL(join(out, 'logic.js')).href
    )) as typeof import('../page/logic.ts');
    expect(built.markOf({ status: 'skip' }, { status: 'pass' })).toEqual({
      status: 'skip',
      by: 'user',
    });
  });

  it('writes no warning of its own, so a walk puts no filter after `pnpm walk` (T4-96)', () => {
    out = mkdtempSync(join(tmpdir(), 'walk-page-'));
    writeFileSync(join(out, 'in.json'), JSON.stringify(walk));
    const run = spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'walk.ts'), 'page', join(out, 'in.json'), join(out, 'page')],
      { encoding: 'utf8' },
    );
    expect(run.status).toBe(0);
    // Node's own `ExperimentalWarning` for `stripTypeScriptTypes` was the walk's one reason for a `grep`.
    expect(run.stderr).toBe('');
  });

  it('refuses steps with errors', () => {
    out = mkdtempSync(join(tmpdir(), 'walk-page-'));
    expect(() =>
      buildPage(JSON.stringify({ ...walk, steps: [step('s1'), step('s1')] }), out),
    ).toThrow(/used twice/);
  });
});

describe('pnpm walk notify (P6)', () => {
  it("passes the text as osascript's argument, never as script", () => {
    const args = notifyArgs('Step 14 failed: "quote" & end run');
    expect(args.filter((a, i) => args[i - 1] === '-e').join('\n')).not.toContain('Step 14');
    expect(args.at(-2)).toBe('Step 14 failed: "quote" & end run');
  });
});
