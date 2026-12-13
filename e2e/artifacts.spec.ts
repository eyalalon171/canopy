/**
 * A published artifact on the card, and its watch not lit as *background* (sprint 2.12): the built app, its own
 * temporary app data, and the fake `claude` (`e2e/fake-agent/claude`) replaying the publish measured in the sprint's
 * trial on 2.1.340. Its own file, as other sprints run at the same time (sprint 2.12, Parallel work).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { expectCardLabel, launchCanopy, type Run } from './app';

let work = '';
let repo = '';
let run: Run | undefined;

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-e2e-'));
  repo = join(work, 'artifacts-repo');
  execFileSync('git', ['init', '-q', repo]);
});

test.afterEach(async () => {
  await run?.app.close();
  run = undefined;
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const session = (page: Page, key: string) => page.locator(`.session[data-session-key="${key}"]`);
const terminal = (page: Page, key: string) =>
  page.locator(`.session-terminal[data-session-key="${key}"]`);

/** Types a line into a session's terminal, as the user would. */
async function type(page: Page, key: string, line: string): Promise<void> {
  await terminal(page, key).click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

test("an artifact's badge opens main's address, and its watch leaves the light as a finished turn's", async () => {
  run = await launchCanopy({
    data: join(work, 'data-artifact'),
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-artifact'),
  });
  const { app, page } = run;
  // The browser, stubbed: what main would open is recorded instead.
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as unknown as { __opened: string[] }).__opened = opened;
    shell.openExternal = (url: string) => {
      opened.push(url);
      return Promise.resolve();
    };
  });
  const opened = () =>
    app.evaluate(() => (globalThis as unknown as { __opened: string[] }).__opened);
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  const card = session(page, 's1');
  await expect(card).toHaveAttribute('data-light', 'idle');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('fake agent ready');
  await expect(card.locator('.artifact-badge')).toHaveCount(0);

  // The publish: a badge on the card's first line, its title in the tooltip (P3).
  await type(page, 's1', 'artifact');
  await expectCardLabel(card, 'publish an artifact');
  const badge = card.getByRole('button', { name: 'Artifact Fake probe: open in the browser' });
  await expect(badge).toBeVisible();
  await expect(badge).toHaveAttribute('title', /Fake probe/);
  await expect(badge).toBeInViewport();
  const line = await card.locator('.session-line').boundingBox();
  const box = await badge.boundingBox();
  expect(box?.y ?? -1).toBeGreaterThanOrEqual((line?.y ?? 0) - 1);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
    (line?.y ?? 0) + (line?.height ?? 0) + 1,
  );

  // Only the watch is left after the turn: the turn ended (seen, sprint 2.14), never background (P4).
  await expect(card).toHaveAttribute('data-light', 'seen');
  // A window that must pass (sprint 4.4, P8): the watch never turns the light background.
  await page.waitForTimeout(600);
  await expect(card).toHaveAttribute('data-light', 'seen');

  // A click opens the address main holds for the session, which never reached the window.
  await badge.click();
  await expect.poll(opened).toEqual(['https://claude.ai/artifact/FakeProbe']);
  expect(await page.content()).not.toContain('artifact/FakeProbe');

  // A background shell still lights background, with the badge kept.
  await type(page, 's1', 'bg');
  await expect(card).toHaveAttribute('data-light', 'background');
  await expect(badge).toBeVisible();

  // The session ends: main forgets the address, and the badge goes.
  await type(page, 's1', '/exit');
  await expect(card).toHaveAttribute('data-light', 'exited');
  await expect(card.locator('.artifact-badge')).toHaveCount(0);
});
