/**
 * Wrapping long lines in *Files*' editor (T2-16): a setting under Settings → Terminal → Editor, off by default, that
 * an open editor follows at once and a restart keeps. The built app, its own app data and the fake `claude`, as in
 * `canopy.spec.ts`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { launchCanopy } from './app';

let work = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-wrap-'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** Opens `long.txt` in the first session's *Files* tab and returns the editor's lines as drawn. */
async function openLongFile(page: Page) {
  await page.getByRole('tab', { name: 'Files', exact: true }).click();
  await page
    .getByRole('tree', { name: 'Files' })
    .getByRole('treeitem', { name: /^long\.txt/ })
    .click();
  const lines = page.locator('.code-view[data-loaded="true"] .view-lines');
  await expect(lines).toContainText('word0');
  return lines.locator('.view-line');
}

test('files: long lines wrap when the setting is on, at once and after a restart', async () => {
  const repo = join(work, 'wrap-repo');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  // One line of 400 words, far wider than the window; then one short line.
  const long = Array.from({ length: 400 }, (_, i) => `word${String(i)}`).join(' ');
  writeFileSync(join(repo, 'long.txt'), `${long}\nshort\n`);
  const data = join(work, 'data');
  const launch = () =>
    launchCanopy({ data, pick: repo, claudeConfigDir: join(work, 'claude-config') });

  const first = await launch();
  const { page } = first;
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(page.locator('.session[data-session-key="s1"]')).toHaveAttribute(
    'data-light',
    'idle',
  );

  // Off by default: the long line is one line, cut at the editor's edge.
  const lines = await openLongFile(page);
  await expect(lines).toHaveCount(3);

  // Turned on in Settings: the open editor wraps it over several lines, and the file says so.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings
    .getByRole('navigation', { name: 'Settings pages' })
    .getByRole('button', { name: 'Terminal', exact: true })
    .click();
  const wrap = settings.getByRole('checkbox', { name: 'Wrap long lines' });
  await expect(wrap).not.toBeChecked();
  // Clicked, not `check()`: the box shows the saved value, so it turns on once main has saved it.
  await wrap.click();
  await expect(wrap).toBeChecked();
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect.poll(() => lines.count()).toBeGreaterThan(3);
  const saved = JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')) as {
    terminal: { editorWrap: unknown };
  };
  expect(saved.terminal.editorWrap).toBe(true);
  await first.app.close();

  // After a restart, a new session's editor opens wrapped.
  const second = await launch();
  await second.page.getByRole('button', { name: 'New session' }).click();
  await expect(second.page.locator('.session[data-light="idle"]')).toHaveCount(1);
  await expect.poll(async () => (await openLongFile(second.page)).count()).toBeGreaterThan(3);
  await second.app.close();
});
