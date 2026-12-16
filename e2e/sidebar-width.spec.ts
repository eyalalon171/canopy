/**
 * The sidebar's width (sprint 1.7): its right border drags it from 150 to 360 px, and the terminals refit once, when
 * the drag ends (P1); below 180 px each card takes the compact look, two lines (its light, name and dots, then its
 * context as a % and its branch's merge label) with no worktree headings (P2); the width is kept across a relaunch, and
 * a double-click puts back 240 with the full look. At 240 an asking card shows a red dot and its whole name (P3,
 * T5-83). The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';

import { launchCanopy } from './app';

let workLink = '';
let work = '';

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): string {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: config,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

function commit(cwd: string, file: string): string {
  writeFileSync(join(cwd, file), `${file}\n`);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', file);
  return git(cwd, 'rev-parse', 'HEAD');
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-side-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/**
 * Runs in the window (as a string: the test's own types have no DOM). How many of a card's name's characters show
 * before the ellipsis: those that end inside the name's box, less the ellipsis's own width when the name is cut.
 */
const SHOWN_CHARACTERS = (key: string) => `(() => {
  const label = document.querySelector('.session[data-session-key="${key}"] .session-label');
  const text = label?.firstChild;
  if (!text) return 0;
  const cut = label.scrollWidth > label.clientWidth;
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = getComputedStyle(label).font;
  const room = label.getBoundingClientRect().right - (cut ? pen.measureText('…').width : 0);
  const range = document.createRange();
  let count = 0;
  for (let i = 1; i <= text.textContent.length; i += 1) {
    range.setStart(text, 0);
    range.setEnd(text, i);
    if (range.getBoundingClientRect().right > room + 0.5) break;
    count = i;
  }
  return count;
})()`;

/** Runs in the window: the border's line's colour, its `::after`. */
const BORDER_LINE = `getComputedStyle(document.querySelector('.sidebar-border'), '::after').backgroundColor`;

const KEPT_WIDTH = `localStorage.getItem('canopy.sidebarWidth')`;

/** The labels of the menu a right-click on `target` opens; the menu is closed with nothing chosen. */
async function menuOf(app: ElectronApplication, target: Locator): Promise<string[]> {
  await app.evaluate(({ Menu }) => {
    const proto = Menu.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, 'popup');
    const g = globalThis as unknown as { __menu?: string[] | undefined };
    g.__menu = undefined;
    proto.popup = function (this: Electron.Menu, options?: Electron.PopupOptions) {
      if (own === undefined) Reflect.deleteProperty(proto, 'popup');
      else Object.defineProperty(proto, 'popup', own);
      g.__menu = this.items.map((i) => i.label);
      options?.callback?.();
    };
  });
  await target.click({ button: 'right' });
  await expect
    .poll(() =>
      app.evaluate(
        () => (globalThis as unknown as { __menu?: string[] | undefined }).__menu !== undefined,
      ),
    )
    .toBe(true);
  return app.evaluate(
    () => (globalThis as unknown as { __menu?: string[] | undefined }).__menu ?? [],
  );
}

function helpers(page: Page) {
  const sidebar = page.locator('aside.sidebar');
  const border = page.getByRole('separator', { name: 'Sidebar width' });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
  const terminal = (key: string) => pane(key).locator('.xterm-rows');
  const type = async (key: string, line: string) => {
    // Its row first: only the selected session's terminal shows.
    await session(key).click();
    await pane(key).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  /** The shown terminal's drawn width: xterm sets it from its columns, so it changes only when it refits. */
  const drawn = async (key: string) =>
    (await pane(key).locator('.xterm-screen').boundingBox())?.width ?? 0;
  /** Presses on the border's middle and moves by `dx` in steps; the button stays down until `up`. */
  const dragBy = async (dx: number) => {
    const box = await border.boundingBox();
    if (box === null) throw new Error('no border');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y, { steps: 4 });
    await page.mouse.move(x + dx, y, { steps: 4 });
  };
  /** Whether `part` of a card ends inside the card, never past its edge. */
  const inside = async (card: string, part: string) => {
    const outer = await session(card).boundingBox();
    const inner = await session(card).locator(part).boundingBox();
    return outer !== null && inner !== null && inner.x + inner.width <= outer.x + outer.width + 0.5;
  };
  /** How many of a card's name's characters show before the ellipsis. */
  const shown = (card: string) => page.evaluate<number>(SHOWN_CHARACTERS(card));
  return { sidebar, border, session, pane, terminal, type, drawn, dragBy, inside, shown };
}

test('the sidebar drags from 150 to 360 px, keeps its width, and takes the compact look below 180 px', async () => {
  test.setTimeout(120_000);
  const repo = join(work, 'app');
  const origin = join(work, 'origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  commit(repo, 'README.md');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const wtA = join(work, 'app-a');
  git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-1-a', wtA, 'main');

  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'app',
          worktrees: 'ask',
          found: 'show',
          added: [wtA],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'none' },
        },
      ],
    }),
  );
  const launch = () =>
    launchCanopy({ data, pick: repo, claudeConfigDir: join(work, 'claude-config') });
  let { app, page } = await launch();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  let h = helpers(page);
  const heading = page.locator(`.worktree[data-worktree="${wtA}"] .worktree-row`);

  try {
    await expect(h.sidebar).toHaveAttribute('data-width', '240');
    // A session in the worktree, with a reply (its context) and a gate (its branch's label), and one in the repo.
    await page.getByRole('button', { name: 'Start a session in task-t1-1-a' }).click();
    await expect(h.terminal('s1')).toContainText('fake agent ready');
    await h.type('s1', 'work');
    await h.type('s1', 'done');
    await expect(h.session('s1').locator('.usage-percent')).toHaveText('10%');
    const a = commit(wtA, 'a.ts');
    git(wtA, 'push', '-q', 'origin', 'task-t1-1-a');
    await h.type('s1', `api gate ${JSON.stringify({ result: 'passed', commit: a })}`);
    await expect(heading.locator('.batch-chip')).toHaveText('1 · clear');
    await page.getByRole('button', { name: 'New session in app' }).click();
    // The repo asks where; its own folder is the default.
    await page
      .getByRole('dialog', { name: 'New session in app' })
      .getByRole('button', { name: 'Start' })
      .click();
    await expect(h.terminal('s2')).toContainText('fake agent ready');

    // P3 (T5-83): at 240, an asking card, selected so its *Stop* shows, has the red dot and its whole name.
    await h.type(
      's2',
      `api start_session ${JSON.stringify({ where: 'new_worktree', branch: 'task-t1-2-x', prompt: 'prompt go on' })}`,
    );
    await expect(h.terminal('s2')).toContainText("api: waiting for the user's OK in Canopy");
    const dot = h.session('s2').locator('.asks-dot');
    await expect(dot).toBeVisible();
    await expect(dot).toHaveAccessibleName('Asks you');
    await expect(h.session('s2').locator('.session-action', { hasText: 'Stop' })).toBeVisible();
    await expect(h.session('s2').locator('.session-label')).toHaveText('Session 2');
    expect(await h.shown('s2')).toBe('Session 2'.length);
    await expect(h.session('s2').locator('.asks-pill')).toHaveCount(0);

    // P1: the border shows it drags, and lights in the accent while hovered.
    await expect(h.border).toHaveCSS('cursor', 'col-resize');
    await h.border.hover();
    await expect.poll(() => page.evaluate<string>(BORDER_LINE)).not.toBe('rgba(0, 0, 0, 0)');

    // P1: a drag to 160 px. The pane holds its width while the button is down, so the terminal doesn't refit on
    // each move; it refits once the drag ends, wider.
    const before = await h.drawn('s2');
    await h.dragBy(-80);
    await expect(h.sidebar).toHaveAttribute('data-width', '160');
    await expect(page.locator('.app')).toHaveClass(/resizing/);
    expect(await h.drawn('s2')).toBe(before);
    await page.mouse.up();
    await expect(page.locator('.app')).not.toHaveClass(/resizing/);
    await expect.poll(() => h.drawn('s2')).toBeGreaterThan(before);

    // P2: the compact look. No worktree heading; each card two lines, the % and the label on the second.
    await expect(h.sidebar).toHaveClass(/compact/);
    await expect(heading).toHaveCount(0);
    await expect(page.locator('.sidebar .worktree-row')).toHaveCount(0);
    const line2 = h.session('s1').locator('.compact-detail');
    await expect(line2.locator('.usage-percent')).toHaveText('10%');
    await expect(line2.locator('.batch-chip')).toHaveText('1 · clear');
    await expect(line2.locator('.batch-chip')).toHaveAttribute('title', /Right-click for/);
    const one = await h.session('s1').locator('.session-line').boundingBox();
    const two = await line2.boundingBox();
    expect(one !== null && two !== null && two.y >= one.y + one.height - 1).toBe(true);
    expect(await h.inside('s1', '.compact-detail .batch-chip')).toBe(true);
    await expect(h.session('s1').locator('.session-age')).toHaveCount(0);
    await expect(h.session('s1').locator('.usage-bar')).toHaveCount(0);
    await expect(h.session('s2').locator('.asks-dot')).toBeVisible();
    // The selected card's *Stop* is in its right-click menu, with its worktree heading's actions and its branch's.
    await expect(h.session('s2')).toHaveClass(/selected/);
    await expect(page.locator('.sidebar .session-action')).toHaveCount(0);
    expect(await menuOf(app, h.session('s1'))).toEqual(
      expect.arrayContaining([
        'Stop — end this session',
        'New session in task-t1-1-a',
        'Hide this worktree — remove its sessions first',
        expect.stringMatching(/^Hold/),
      ]),
    );
    expect(await menuOf(app, h.session('s2'))).toEqual(
      expect.arrayContaining(['Stop — end this session', 'New session in app']),
    );
    await expect(page.getByRole('button', { name: 'Add repository…' })).toHaveText('+ Add');
    // The repo's ✉ and + show on hover only.
    const plus = page.getByRole('button', { name: 'New session in app' });
    await expect(plus).toBeHidden();
    await page.locator('.repo-row').hover();
    await expect(plus).toBeVisible();

    // At 150, the least: a drag further left stops there. Each name shows at least five characters, and the label
    // stays inside its card.
    await h.dragBy(-200);
    await page.mouse.up();
    await expect(h.sidebar).toHaveAttribute('data-width', '150');
    expect(await h.shown('s1')).toBeGreaterThanOrEqual(5);
    expect(await h.shown('s2')).toBeGreaterThanOrEqual(5);
    expect(await h.inside('s1', '.compact-detail .batch-chip')).toBe(true);
    expect(await h.inside('s1', '.compact-detail .usage-percent')).toBe(true);

    // At 180 the full look comes back (T5-121): the context bar, its % and the age fit inside a worktree's card, the
    // narrowest. They ran about 14 px past its edge.
    await h.dragBy(30);
    await page.mouse.up();
    await expect(h.sidebar).toHaveAttribute('data-width', '180');
    await expect(h.sidebar).not.toHaveClass(/compact/);
    await expect(h.session('s1').locator('.session-detail .usage-bar')).toBeVisible();
    expect(await h.inside('s1', '.session-detail .usage-percent')).toBe(true);
    expect(await h.inside('s1', '.session-detail .session-usage')).toBe(true);
    expect(await h.inside('s2', '.session-detail .session-usage')).toBe(true);

    // Past 180, and at 360, the most, a drag further right stops there.
    await h.dragBy(30);
    await page.mouse.up();
    await expect(h.sidebar).toHaveAttribute('data-width', '210');
    await expect(h.sidebar).not.toHaveClass(/compact/);
    await expect(heading).toBeVisible();
    await h.dragBy(400);
    await page.mouse.up();
    await expect(h.sidebar).toHaveAttribute('data-width', '360');

    // Back to 160; a switch to the other session and back keeps the look.
    await h.dragBy(-200);
    await page.mouse.up();
    await expect(h.sidebar).toHaveAttribute('data-width', '160');
    await h.session('s1').click();
    await h.session('s2').click();
    await expect(h.sidebar).toHaveClass(/compact/);
    await expect(heading).toHaveCount(0);
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }

  // P1: a relaunch keeps 160 px and the compact look.
  ({ app, page } = await launch());
  h = helpers(page);
  try {
    await expect(h.sidebar).toHaveAttribute('data-width', '160');
    await expect(h.sidebar).toHaveClass(/compact/);
    // A double-click puts back 240, with the full look, and keeps it.
    await h.border.dblclick();
    await expect(h.sidebar).toHaveAttribute('data-width', '240');
    await expect(h.sidebar).not.toHaveClass(/compact/);
    await expect(page.getByRole('button', { name: 'Add repository…' })).toHaveText(
      'Add repository…',
    );
    expect(await page.evaluate<string | null>(KEPT_WIDTH)).toBe('240');
  } finally {
    await app.close();
  }
});
