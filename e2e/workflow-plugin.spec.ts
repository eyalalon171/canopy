/**
 * The workflow plugin (sprint 5.3): a repo's *Workflow plugin*, off by default, starts its new and reopened sessions
 * with `--plugin-dir` at Canopy's own plugin, and a session started after it's turned off has none. The built app (or
 * the packaged one, whose plugin is in its resources), its own app data and the fake `claude`, which names each
 * plugin it's given by its manifest.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication, type Page } from '@playwright/test';

import { launchCanopy } from './app';

let work = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-wf-'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const terminalText = (page: Page, key: string) =>
  page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
const row = (page: Page, key: string) => page.locator(`.session[data-session-key="${key}"]`);

async function type(page: Page, key: string, line: string): Promise<void> {
  await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

async function quit(app: ElectronApplication): Promise<void> {
  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
}

/** The repo's page in Settings, and its *Workflow plugin* checkbox. */
async function workflowBox(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings
    .getByRole('navigation', { name: 'Settings pages' })
    .getByRole('button', { name: 'wf-repo', exact: true })
    .click();
  return { settings, box: settings.getByRole('checkbox', { name: 'Workflow plugin' }) };
}

test('workflow plugin: off by default, then on for new and reopened sessions, then off again', async () => {
  const repo = join(work, 'wf-repo');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  const data = join(work, 'data');
  const launch = () =>
    launchCanopy({ data, pick: repo, claudeConfigDir: join(work, 'claude-config') });

  const first = await launch();
  const { page } = first;
  await page.getByRole('button', { name: 'Add repository…' }).click();

  // Off by default: a session gets no plugin.
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(row(page, 's1')).toHaveAttribute('data-light', 'idle');
  await expect(terminalText(page, 's1')).toContainText('fake agent ready');
  await expect(terminalText(page, 's1')).not.toContainText('plugins:');

  // Turned on: the page says it applies to sessions started from now on, and the running one is left as it is.
  const { settings, box } = await workflowBox(page);
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(settings.getByRole('status')).toContainText(
    'On for sessions started or reopened from now on',
  );
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(terminalText(page, 's1')).not.toContainText('plugins:');

  // A new session loads Canopy's plugin, found by its manifest.
  await page.getByRole('button', { name: 'New session' }).click();
  const where = page.getByRole('dialog', { name: 'New session in wf-repo' });
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(row(page, 's2')).toHaveAttribute('data-light', 'idle');
  await expect(terminalText(page, 's2')).toContainText('plugins: canopy');
  // A conversation to reopen: it exists once it has had a prompt.
  await type(page, 's2', 'work');
  await expect(row(page, 's2').locator('.session-label')).toHaveText('work on the fake task');
  await type(page, 's2', 'done');
  await quit(first.app);
  const saved = JSON.parse(readFileSync(join(data, 'repos.json'), 'utf8')) as {
    repos: Record<string, unknown>[];
  };
  expect(saved.repos[0]).toMatchObject({ workflow: true });

  // After a restart, a reopened session loads it too: `--resume` doesn't remember it.
  const second = await launch();
  await second.page.getByRole('button', { name: 'Reopen all' }).click();
  const reopened = second.page.locator('.session-terminal .xterm-rows', {
    hasText: 'fake agent resumed',
  });
  await expect(reopened).toContainText('plugins: canopy');

  // Turned off: a session started after has none.
  const { box: again } = await workflowBox(second.page);
  await expect(again).toBeChecked();
  await again.uncheck();
  await second.page.getByRole('button', { name: 'Close Settings' }).click();
  const before = await second.page.locator('.session').count();
  await second.page.getByRole('button', { name: 'New session' }).click();
  const dialog = second.page.getByRole('dialog', { name: 'New session in wf-repo' });
  await dialog.getByRole('radio', { name: /repo's own folder/ }).check();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(second.page.locator('.session')).toHaveCount(before + 1);
  const newest = second.page.locator('.session-terminal .xterm-rows', {
    hasText: 'fake agent ready',
  });
  await expect(newest).toHaveCount(1);
  await expect(newest).not.toContainText('plugins:');
  await quit(second.app);
});
