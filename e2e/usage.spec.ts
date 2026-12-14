/**
 * The Usage view's time per session (T2-34): each session's active time (every light but idle) and working time
 * (working and background) beside its spend, and a card of the time in each light on hovering a day's bar, in either
 * chart, or a table's split, or on focusing a split. Seeded from a `usage.json` in the app's own data, so the numbers
 * are known. The built app, hidden.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Locator } from '@playwright/test';

import { launchCanopy } from './app';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

let work = '';

test.beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'cnp-usage-'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** The local day `offset` days before today, as `usage.json` keys it. */
function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const usage = (
  costUsd: number,
  working: number,
  background: number,
  needs_you: number,
  idle: number,
) => ({ costUsd, working, background, needs_you, idle });

/** A hover card's value for one label, the label matched whole. */
function cardValue(card: Locator, label: string): Locator {
  return card
    .locator('.usage-card-row')
    .filter({ has: card.page().getByText(label, { exact: true }) })
    .locator('.n');
}

test('usage: active and working time per session, and a card of each light on hover or focus', async () => {
  const today = day(0);
  const data = join(work, 'd');
  mkdirSync(data);
  writeFileSync(
    join(data, 'usage.json'),
    JSON.stringify({
      version: 1,
      conversations: {},
      sessions: {
        a: {
          repoPath: join(work, 'alpha'),
          label: 'add the hover card',
          days: {
            [today]: usage(4.21, 1.4 * HOUR, 20 * MINUTE, 12 * MINUTE, 3 * HOUR),
            [day(1)]: usage(2.5, 50 * MINUTE, 5 * MINUTE, 8 * MINUTE, 5 * HOUR),
          },
        },
        b: {
          repoPath: join(work, 'alpha'),
          label: 'fix the resize test',
          days: { [day(2)]: usage(1.1, 25 * MINUTE, 0, 3 * MINUTE, 7 * HOUR) },
        },
        c: {
          repoPath: join(work, 'beta'),
          days: { [today]: usage(0.3, 6 * MINUTE, 30 * MINUTE, 0, HOUR) },
        },
      },
    }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: work,
    claudeConfigDir: join(work, 'claude'),
  });
  await page.getByRole('button', { name: 'Usage', exact: true }).click();
  const view = page.getByRole('region', { name: 'Usage' });
  const card = page.locator('.usage-card');

  // Beside its spend: a's active time is all but its 8 h idle, its working time its working and background.
  const a = view.getByRole('region', { name: 'Per session' }).locator('[data-session-id="a"]');
  await expect(a.locator('.usage-active')).toHaveText('3.0 h');
  await expect(a.locator('.usage-working')).toHaveText('2.6 h');
  const b = view.getByRole('region', { name: 'Per session' }).locator('[data-session-id="b"]');
  await expect(b.locator('.usage-active')).toHaveText('28 m');
  await expect(b.locator('.usage-working')).toHaveText('25 m');
  await expect(card).toHaveCount(0);

  // Today's bar in the time chart: a's and c's time, light by light, and its spend.
  const timeChart = view.getByRole('region', { name: 'Session time per day, by light' });
  await timeChart.locator(`.usage-bar[data-day="${today}"]`).hover();
  await expect(card).toBeVisible();
  await expect(cardValue(card, 'Spend')).toHaveText('$4.51');
  await expect(cardValue(card, 'Working')).toHaveText('1.5 h');
  await expect(cardValue(card, 'Background')).toHaveText('50 m');
  await expect(cardValue(card, 'Needs you')).toHaveText('12 m');
  await expect(cardValue(card, 'Idle (finished or seen)')).toHaveText('4.0 h');
  await expect(cardValue(card, 'Active (all but idle)')).toHaveText('2.5 h');
  await expect(cardValue(card, 'Working + background')).toHaveText('2.3 h');
  await expect(cardValue(card, 'In all')).toHaveText('6.5 h');
  await page.mouse.move(1, 1);
  await expect(card).toHaveCount(0);

  // The same day's bar in the spend chart shows the same card.
  const spendChart = view.getByRole('region', { name: 'Spend per day' });
  await spendChart.locator(`.usage-bar[data-day="${today}"]`).hover();
  await expect(cardValue(card, 'Spend')).toHaveText('$4.51');
  await expect(cardValue(card, 'Background')).toHaveText('50 m');
  await page.mouse.move(1, 1);
  await expect(card).toHaveCount(0);

  // A session's split: its own lights, under its name; a light with no time isn't listed.
  await b.locator('.usage-split').hover();
  await expect(card.locator('.usage-card-head')).toHaveText('fix the resize test');
  await expect(cardValue(card, 'Needs you')).toHaveText('3 m');
  await expect(cardValue(card, 'Active (all but idle)')).toHaveText('28 m');
  await expect(card.getByText('Background', { exact: true })).toHaveCount(0);
  await page.mouse.move(1, 1);
  await expect(card).toHaveCount(0);

  // Focused, a split shows its card too, and loses it on blur; a repo's split names the repo.
  const beta = view.getByRole('region', { name: 'Per repo' }).locator('tr', { hasText: 'beta' });
  await beta.locator('.usage-split').focus();
  await expect(card.locator('.usage-card-head')).toHaveText('beta');
  await expect(cardValue(card, 'Working + background')).toHaveText('36 m');
  await beta.locator('.usage-split').blur();
  await expect(card).toHaveCount(0);

  await app.close();
});

test("usage: Canopy's own session's spend is a line of its own, in no repo's total (sprint 7.5, P7; T7-1)", async () => {
  const data = join(work, 'd-canopy');
  mkdirSync(data);
  const { app, page } = await launchCanopy({
    data,
    pick: work,
    claudeConfigDir: join(work, 'claude-canopy'),
    canopySession: true,
  });
  try {
    const canopyCard = page.locator('.canopy-pinned .session');
    await expect(canopyCard).toHaveCount(1, { timeout: 10_000 });
    const key = (await canopyCard.getAttribute('data-session-key')) ?? '';
    const terminal = page.locator(`.session-terminal[data-session-key="${key}"]`);
    await canopyCard.click();
    await expect(terminal.locator('.xterm-rows')).toContainText('fake agent ready');
    for (const line of ['prompt how are the projects doing', 'usage 10 0.5']) {
      await terminal.click();
      await page.keyboard.type(line);
      await page.keyboard.press('Enter');
    }
    await expect(canopyCard.locator('.usage-percent')).toHaveText('10%');

    await page.getByRole('button', { name: 'Usage', exact: true }).click();
    const view = page.getByRole('region', { name: 'Usage' });
    const perRepo = view.getByRole('region', { name: 'Per repo' });
    const line = perRepo.locator('tr.usage-canopy');
    await expect(line.locator('td').first()).toHaveText('Canopy');
    await expect(line.locator('td.n').first()).toHaveText('$0.50');
    // Its folder is no repo: no repo row for it, and it isn't listed among the sessions.
    await expect(perRepo.locator('tbody tr')).toHaveCount(1);
    await expect(view.getByRole('region', { name: 'Per session' }).locator('tbody tr')).toHaveCount(
      0,
    );
  } finally {
    await app.close();
  }
});
