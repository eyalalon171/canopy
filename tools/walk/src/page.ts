/**
 * `pnpm walk page <steps.json> <out folder>` (sprint 4.5, P4 and P5): the walk page's files, ready to publish as one
 * artifact from files: `index.html` (the template, `tools/walk/page/`), `logic.js` (the page's step logic, its types
 * stripped) and the walk's `steps.json`, checked first. A live edit of a step republishes `steps.json` alone, so the
 * page's storage (marks, notes, screenshots) stays as it was.
 *
 * `pnpm walk notify <text>`: a Mac notification for a walk's stop (P6), through `osascript` with the text as its
 * argument, never as script.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join, resolve } from 'node:path';
import { validateWalk } from '../page/logic.ts';

export const PAGE = resolve(import.meta.dirname, '..', 'page');

/** The page's files from `steps` (a `steps.json`'s text) into `out`; throws with every error in the steps. */
export function buildPage(steps: string, out: string): string[] {
  const { walk, errors } = validateWalk(JSON.parse(steps) as unknown);
  if (walk === undefined) throw new Error(`steps.json: ${errors.join('; ')}`);
  mkdirSync(out, { recursive: true });
  copyFileSync(join(PAGE, 'index.html'), join(out, 'index.html'));
  const logic = stripTypeScriptTypes(readFileSync(join(PAGE, 'logic.ts'), 'utf8'), {
    mode: 'strip',
  });
  writeFileSync(join(out, 'logic.js'), logic);
  writeFileSync(join(out, 'steps.json'), `${JSON.stringify(walk, null, 2)}\n`);
  return ['index.html', 'logic.js', 'steps.json'];
}

export function pageMain(argv: readonly string[]): number {
  const [steps, out] = argv;
  if (steps === undefined || out === undefined || argv.length > 2) {
    console.error('usage: pnpm walk page <steps.json> <out folder>');
    return 2;
  }
  try {
    const files = buildPage(readFileSync(steps, 'utf8'), resolve(out));
    console.log(`walk: ${files.join(', ')} in ${resolve(out)}`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

/** `osascript`'s arguments for a notification: the text passes as `argv`, so nothing in it runs. */
export function notifyArgs(text: string, title = 'Canopy walk'): string[] {
  return [
    '-e',
    'on run argv',
    '-e',
    'display notification (item 1 of argv) with title (item 2 of argv) sound name "Basso"',
    '-e',
    'end run',
    text,
    title,
  ];
}

export function notifyMain(argv: readonly string[]): number {
  const text = argv.join(' ').trim();
  if (text === '') {
    console.error('usage: pnpm walk notify <text>');
    return 2;
  }
  if (process.platform !== 'darwin') {
    console.error('walk: a notification needs macOS; say it in the chat');
    return 1;
  }
  execFileSync('osascript', notifyArgs(text), { stdio: 'inherit' });
  return 0;
}
