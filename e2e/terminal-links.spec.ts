/**
 * Links and drops in the terminals, end to end (sprint 2.9): a path or URL printed in a shell opens on ⌘-click (Ctrl
 * off macOS), a plain click opens nothing, and a drop types the path. Through a shell, whose output is whatever the
 * test prints, so the fake `claude` needs nothing new; Claude's tab uses the same terminal code.
 *
 * Nothing leaves the test: the browser is stubbed in main, and the editor is a script that records what it was given.
 */
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { launchCanopy } from './app';

const OPEN = process.platform === 'darwin' ? 'Meta' : 'Control';

let work = '';
let repo = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder (Unix socket paths are limited to ~104 bytes).
  work = mkdtempSync(join(tmpdir(), 'cnp-links-'));
  repo = join(work, 'links-repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, 'notes dir'));
  execFileSync('git', ['init', '-q', repo]);
  writeFileSync(
    join(repo, 'src', 'app.ts'),
    'const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\n',
  );
  writeFileSync(join(repo, 'notes dir', 'a file.md'), '# A\n');
  writeFileSync(join(work, 'outside.md'), '# Outside\n');
  // The editor: records its arguments, one call per line.
  const editor = join(work, 'editor.sh');
  writeFileSync(editor, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${join(work, 'editor.log')}'\n`);
  chmodSync(editor, 0o755);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** The row of `terminal` that shows `text`, as the renderer drew it. */
const row = (terminal: Locator, text: string) =>
  terminal.locator('.xterm-rows > div').filter({ hasText: text }).last();

/**
 * Points at the start of `target`, a terminal row, and clicks there, holding the open key when `withKey`. xterm's
 * screen lies over its rows and takes the pointer, as it does for the user.
 */
async function clickRow(page: Page, target: Locator, withKey = false): Promise<void> {
  await hoverRow(page, target);
  if (withKey) await page.keyboard.down(OPEN);
  await page.mouse.down();
  await page.mouse.up();
  if (withKey) await page.keyboard.up(OPEN);
}

async function hoverRow(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('row not shown');
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
}

/** The rows of `terminal` that show anything, as text. */
async function shownRows(terminal: Locator): Promise<string[]> {
  return (await terminal.locator('.xterm-rows > div').allTextContents())
    .map((text) => text.replaceAll('\u00a0', ' ').trimEnd())
    .filter((text) => text !== '');
}

/** A shell's bare prompt, nothing typed after it: `$` on Linux's `sh`, `sh-3.2$` on macOS's. */
const isPrompt = (text: string | undefined) => text?.endsWith('$') === true;

/**
 * Runs `command` in the shell and waits until it has printed `shows` on a row of its own, with a bare prompt after it.
 * A line typed sooner echoes before the shell is ready for it: behind `clear`, its echo is wiped and its output lands
 * after the next prompt, `$ src/app.ts:3`, where the pointer at the row's start isn't on the path (T2-22, Linux CI).
 */
async function run(page: Page, terminal: Locator, command: string, shows: string): Promise<void> {
  await page.keyboard.type(command);
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => {
      const rows = await shownRows(terminal);
      return rows.at(-2) === shows && isPrompt(rows.at(-1));
    })
    .toBe(true);
}

/** Prints with `printf`, so the line typed (`src/%s:3`) isn't the line printed (`src/app.ts:3`). */
async function print(
  page: Page,
  terminal: Locator,
  format: string,
  arg: string,
  shows: string,
): Promise<void> {
  await run(page, terminal, `printf '${format}\\n' '${arg}'`, shows);
}

test('links and drops: paths open in Files or the editor, URLs in the browser, only with the key, and drops type paths', async () => {
  const { app, page } = await launchCanopy({
    data: join(work, 'data'),
    pick: repo,
    claudeConfigDir: join(work, 'claude-config'),
  });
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
  const editorCalls = () => {
    const log = join(work, 'editor.log');
    return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  };

  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(page.locator('.session[data-session-key="s1"]')).toHaveAttribute(
    'data-light',
    'idle',
  );
  // The editor: the recording script, as a custom command (ADR 0015). The e2e project has no DOM types, so the
  // page's `window.canopy` is reached as a global.
  const setSetting = (key: string, value: string) =>
    page.evaluate(
      ([k, v]) =>
        (
          globalThis as unknown as {
            canopy: { setSetting(k: string, v: string): Promise<{ kind: string }> };
          }
        ).canopy.setSetting(k, v),
      [key, value] as const,
    );
  expect((await setSetting('editor.command', join(work, 'editor.sh'))).kind).toBe('saved');
  expect((await setSetting('editor.choice', 'custom')).kind).toBe('saved');

  const tabs = page.getByRole('tablist', { name: 'Session tabs' }).getByRole('tab');
  // The shell opens in the panel under the tabs (sprint 2.10), and takes the keys.
  await page
    .getByRole('tablist', { name: 'Session tabs' })
    .getByRole('button', { name: /^Shells/ })
    .click();
  const shell = page.locator('.session-terminal[data-shell-key="s1-shell1"]');
  const shellTab = page
    .getByRole('tablist', { name: 'Shells' })
    .getByRole('tab', { name: /^Shell 1/ });
  await expect(shellTab).toHaveAttribute('aria-selected', 'true');
  // The panel opens at a third of the pane: in a small window (CI's macOS runner, sprint 2.10 close) that is fewer rows
  // than this test prints, and xterm draws only the rows on screen. Taller, and cleared, every printed row stays drawn.
  const rowsBefore = await shell.locator('.xterm-rows > div').count();
  const edge = await page.getByRole('separator', { name: 'Resize the shells' }).boundingBox();
  if (edge === null) throw new Error('no panel edge');
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2, 0, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(() => shell.locator('.xterm-rows > div').count())
    .toBeGreaterThan(rowsBefore + 10);
  await shell.click();
  // Cleared before anything is printed: only `cleared` and the prompt are left.
  await run(page, shell, 'clear && echo cleared', 'cleared');
  expect(await shownRows(shell)).toHaveLength(2);
  await print(page, shell, 'src/%s:3', 'app.ts', 'src/app.ts:3');
  await print(page, shell, '../%s', 'outside.md', '../outside.md');
  await print(page, shell, 'https://%s/docs?q=1', 'example.com', 'https://example.com/docs?q=1');
  await print(page, shell, 'src/%s', 'missing.ts', 'src/missing.ts');
  // OSC 8 links, as Claude prints its URLs (sprint 2.9 Log): one to a web page, one to a script.
  await print(
    page,
    shell,
    '\\033]8;;https://example.com/%s\\033\\\\web page\\033]8;;\\033\\\\',
    'osc',
    'web page',
  );
  await print(
    page,
    shell,
    '\\033]8;;javascript:alert(%s)\\033\\\\a script\\033]8;;\\033\\\\',
    '1',
    'a script',
  );
  await expect(row(shell, 'https://example.com/docs?q=1')).toBeVisible();

  // A path inside the folder: hovered, it says what a click does; a plain click opens nothing.
  const inside = row(shell, 'src/app.ts:3');
  await hoverRow(page, inside);
  await expect(shell.locator('.terminal-link-tip')).toHaveText(/-click to open in Files$/);
  const underlined = inside.locator('span[style*="underline"]');
  await expect(underlined).toHaveCount(0);
  // Holding the key underlines the path, and only the path; letting go takes it away.
  await page.keyboard.down(OPEN);
  await expect(underlined).toHaveText('src/app.ts:3');
  await page.keyboard.up(OPEN);
  await expect(underlined).toHaveCount(0);
  await clickRow(page, inside);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');

  // With the key: Files, the folder open, the file at its line.
  await clickRow(page, inside, true);
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
  const tree = page.getByRole('tree', { name: 'Files' });
  await expect(tree.getByRole('treeitem', { name: /^src/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const editor = page.locator('.code-view[data-loaded="true"]');
  await expect(editor.locator('.view-lines')).toContainText(/const\s+c\s+=\s+3;/);
  await expect(editor.locator('.active-line-number')).toHaveText('3');

  // A path outside: the editor gets the file, resolved; the window never reads it. Back on Claude's tab, the shell
  // still in the panel.
  await tabs.first().click();
  const outside = row(shell, '../outside.md');
  await clickRow(page, outside);
  expect(editorCalls()).toEqual([]);
  await clickRow(page, outside, true);
  await expect.poll(editorCalls).toEqual([realpathSync(join(work, 'outside.md'))]);

  // A URL: the browser, once, and only with the key.
  const url = row(shell, 'https://example.com/docs?q=1');
  await clickRow(page, url);
  await clickRow(page, url, true);
  await expect.poll(opened).toEqual(['https://example.com/docs?q=1']);

  // An OSC 8 link to a web page opens the same way; one to anything else opens nothing, and asks nothing.
  await clickRow(page, row(shell, 'web page'), true);
  await expect.poll(opened).toEqual(['https://example.com/docs?q=1', 'https://example.com/osc']);
  await clickRow(page, row(shell, 'a script'), true);
  // A window that must pass (sprint 4.4, P8): a click that opens would have opened by now.
  await page.waitForTimeout(500);
  expect(await opened()).toEqual(['https://example.com/docs?q=1', 'https://example.com/osc']);

  // A path that isn't there is no link: a click with the key does nothing.
  await clickRow(page, row(shell, 'src/missing.ts'), true);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');

  // A drop of a file from Files types its path, escaped, at the cursor (the drag's data, as the tree sets it).
  const dropped = join(realpathSync(repo), 'notes dir', 'a file.md');
  await shellTab.click();
  await shell.evaluate((element, path) => {
    const g = globalThis as unknown as {
      DataTransfer: new () => { setData(type: string, data: string): void };
      DragEvent: new (type: string, init: object) => Event;
    };
    const data = new g.DataTransfer();
    data.setData('application/x-canopy-file-path', path);
    for (const type of ['dragover', 'drop']) {
      (element as unknown as EventTarget).dispatchEvent(
        new g.DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
      );
    }
  }, dropped);
  await expect(shell.locator('.xterm-rows')).toContainText('notes\\ dir/a\\ file.md');
  await page.keyboard.press('Control+C');

  // An entry dragged from Files onto the shell's tab in the panel (P7; sprint 2.10): the path is typed there, and the
  // shell shows in the panel.
  await tabs.nth(2).click();
  await tree.getByRole('treeitem', { name: /^notes dir/ }).click();
  await tree.getByRole('treeitem', { name: /^a file\.md/ }).dragTo(shellTab);
  await expect(shellTab).toHaveAttribute('aria-selected', 'true');
  await expect(shell).not.toHaveClass(/hidden/);
  // The path is long enough to wrap, so it's counted in the terminal's whole text: the earlier drop's, and this one.
  const typed = async () =>
    ((await shell.locator('.xterm-rows').textContent()) ?? '').split('notes\\ dir/a\\ file.md')
      .length - 1;
  await expect.poll(typed).toBe(2);

  await app.close();
});
