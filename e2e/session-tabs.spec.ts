/**
 * The session's tabs (sprint 2.10): the shells in a panel under the tabs, the same under each (T2-15), and the open
 * files as tabs above *Files*' editor (T2-13). The built app, its own app data and the fake `claude`, as in
 * `canopy.spec.ts`; the shells test moved here from there, rewritten for the panel.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';

import { launchCanopy, type Run } from './app';

/** Keys as each platform's users press them: ⌘ on macOS, Ctrl elsewhere (as in `canopy.spec.ts`). */
const KEYS =
  process.platform === 'darwin'
    ? { endOfFile: 'Meta+ArrowDown', save: 'Meta+s', undo: 'Meta+z' }
    : { endOfFile: 'Control+End', save: 'Control+s', undo: 'Control+z' };

let work = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-tabs-'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const launch = (name: string, pick: string): Promise<Run> =>
  launchCanopy({ data: join(work, name), pick, claudeConfigDir: join(work, 'claude-config') });

const asked = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { __asked: string[] }).__asked);
const answerNext = (app: ElectronApplication, response: number) =>
  app.evaluate((_e, r) => {
    (globalThis as unknown as { __answers: number[] }).__answers.push(r);
  }, response);

const session = (page: Page, key: string) => page.locator(`.session[data-session-key="${key}"]`);
const terminal = (page: Page, key: string) =>
  page.locator(`.session-terminal[data-session-key="${key}"]`);
const shellTerminal = (page: Page, shellKey: string) =>
  page.locator(`.session-terminal[data-shell-key="${shellKey}"]`);

/** Clicks a menu item by its label, as its shortcut would: synthesized keys reach the page, not the app menu. */
async function menu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, wanted) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === wanted) return item;
        const inner = item.submenu ? find(item.submenu.items) : undefined;
        if (inner !== undefined) return inner;
      }
      return undefined;
    };
    const item = find(Menu.getApplicationMenu()?.items ?? []);
    if (item === undefined) throw new Error(`no menu item ${wanted}`);
    (item.click as () => void)();
  }, label);
}

/** Answers the next right-click menu with the item `label`, as the user's click would. */
async function pickFromNextMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, wanted) => {
    const proto = Menu.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, 'popup');
    proto.popup = function (this: Electron.Menu, options?: Electron.PopupOptions) {
      if (own === undefined) Reflect.deleteProperty(proto, 'popup');
      else Object.defineProperty(proto, 'popup', own);
      const item = this.items.find((i) => i.label === wanted);
      if (item === undefined) throw new Error(`no menu item ${wanted}`);
      (item.click as () => void)();
      options?.callback?.();
    };
  }, label);
}

/** A second session on the repo runs in its own folder, so no question opens (Settings → the repo's page). */
async function secondSessionsInFolder(page: Page, repoName: string): Promise<void> {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Settings pages' })
    .getByRole('button', { name: repoName, exact: true })
    .click();
  await page.getByLabel('Second session').selectOption({ label: "The repo's own folder" });
  await expect(page.getByLabel('Second session')).toHaveValue('never');
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(page.getByRole('region', { name: 'Settings' })).toBeHidden();
}

function newRepo(name: string): string {
  const repo = join(work, name);
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  return repo;
}

async function startSession(page: Page, key: string): Promise<void> {
  await page.getByRole('button', { name: 'New session' }).first().click();
  await expect(session(page, key)).toHaveAttribute('data-light', 'idle');
}

test('shells: in a panel under every tab, hidden and resized, closed with ⌘W, asked before ending a command', async () => {
  const repo = newRepo('shells-repo');
  const { app, page } = await launch('data-shells', repo);
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await startSession(page, 's1');
  const top = page.getByRole('tablist', { name: 'Session tabs' });
  const topTab = (name: string | RegExp) =>
    top.getByRole('tab', { name, exact: typeof name === 'string' });
  const shells = page.getByRole('tablist', { name: 'Shells' });
  const shellTab = (name: string | RegExp) =>
    shells.getByRole('tab', { name, exact: typeof name === 'string' });
  const closeButton = (n: number) => page.getByRole('button', { name: `Close Shell ${String(n)}` });
  const toggle = top.getByRole('button', { name: /^Shells/ });
  const panel = page.locator('.shell-panel');

  // The top tabs are Claude, Changes, Files and (sprint 5.6) Messages; with no shell yet, the Shells toggle opens one, in the session's
  // folder, in a panel under Claude's terminal, both in view (P1).
  await expect(top.getByRole('tab')).toHaveText([/Claude/, 'Changes', 'Files', 'Messages']);
  await expect(panel).toHaveClass(/hidden/);
  await toggle.click();
  await expect(shellTab('Shell 1')).toHaveAttribute('aria-selected', 'true');
  await expect(toggle).toHaveText('Shells1');
  await expect(closeButton(1)).toBeEnabled();
  await page.keyboard.type('echo "in $(pwd)"');
  await page.keyboard.press('Enter');
  const shell1 = shellTerminal(page, 's1-shell1');
  await expect(shell1.locator('.xterm-rows')).toContainText(`in ${realpathSync(repo)}`);
  await expect(shell1).not.toHaveClass(/hidden/);
  await expect(terminal(page, 's1')).not.toHaveClass(/hidden/);

  // The same panel under Files and Changes (P1).
  await topTab('Files').click();
  await expect(page.getByRole('tree', { name: 'Files' })).toBeVisible();
  await expect(shell1).not.toHaveClass(/hidden/);
  await expect(shell1.locator('.xterm-rows')).toContainText(`in ${realpathSync(repo)}`);
  await topTab('Changes').click();
  await expect(shell1).not.toHaveClass(/hidden/);

  // ⌘J hides it and shows it again, its output kept (P2, P4).
  await menu(app, 'Toggle Shells');
  await expect(panel).toHaveClass(/hidden/);
  await expect(shell1).toHaveClass(/hidden/);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await menu(app, 'Toggle Shells');
  await expect(panel).not.toHaveClass(/hidden/);
  await expect(shell1.locator('.xterm-rows')).toContainText(`in ${realpathSync(repo)}`);
  await menu(app, 'Claude');

  // Its top edge drags to resize it; the shell gets more rows (P2, P4).
  const rowsBefore = await shell1.locator('.xterm-rows > div').count();
  const heightBefore = (await panel.boundingBox())?.height ?? 0;
  const edge = (await page.getByRole('separator', { name: 'Resize the shells' }).boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2, edge.y - 120, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await panel.boundingBox())?.height ?? 0)
    .toBeGreaterThan(heightBefore + 80);
  await expect.poll(() => shell1.locator('.xterm-rows > div').count()).toBeGreaterThan(rowsBefore);
  const resized = (await panel.boundingBox())?.height ?? 0;

  // Another session has no panel; switching back, this one's is as it was (P2).
  await secondSessionsInFolder(page, 'shells-repo');
  await startSession(page, 's2');
  await expect(panel).toHaveClass(/hidden/);
  await expect(top.getByRole('button', { name: 'Shells' })).toHaveText('Shells');
  await session(page, 's1').locator('.session-select').click();
  await expect(panel).not.toHaveClass(/hidden/);
  await expect.poll(async () => (await panel.boundingBox())?.height ?? 0).toBe(resized);

  // A running command shows on the shell's tab.
  await shell1.click();
  await page.keyboard.type('sleep 30');
  await page.keyboard.press('Enter');
  await expect(shellTab('Shell 1 · sleep')).toBeVisible();

  // ⌘T opens a shell in the panel and focuses it; ⌘W there closes it, an idle shell without a question (P3).
  await menu(app, 'New Shell');
  await expect(shellTab('Shell 2')).toHaveAttribute('aria-selected', 'true');
  await expect(closeButton(2)).toBeEnabled();
  await page.keyboard.type('echo two');
  await page.keyboard.press('Enter');
  await expect(shellTerminal(page, 's1-shell2').locator('.xterm-rows')).toContainText('two');
  await menu(app, 'Close Tab');
  await expect(shellTab('Shell 2')).toHaveCount(0);
  await expect(shellTab('Shell 1 · sleep')).toHaveAttribute('aria-selected', 'true');
  // On Claude, ⌘W closes nothing, the panel's shell included.
  await topTab(/Claude/).click();
  await menu(app, 'Close Tab');
  await expect(shellTab('Shell 1 · sleep')).toBeVisible();
  await expect(topTab(/Claude/)).toHaveAttribute('aria-selected', 'true');
  expect(await asked(app)).toEqual([]);

  // A busy shell asks first: Cancel keeps it.
  await answerNext(app, 1);
  await closeButton(1).click();
  await expect.poll(() => asked(app)).toEqual(['sleep is running in Shell 1. Close it?']);
  await expect(shellTab('Shell 1 · sleep')).toBeVisible();

  // Stop names the shells and ends them with the session; the panel goes with the last one.
  await answerNext(app, 0);
  await session(page, 's1').getByRole('button', { name: 'Stop' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'exited');
  expect((await asked(app))[1]).toBe('End this session and its shell?');
  await expect(shellTab(/^Shell 1/)).toHaveCount(0);
  await expect(panel).toHaveClass(/hidden/);

  // An exited session still gets shells, numbered on; `exit` closes its tab and the panel.
  await toggle.click();
  await expect(shellTab('Shell 3')).toHaveAttribute('aria-selected', 'true');
  await expect(closeButton(3)).toBeEnabled();
  await page.keyboard.type('exit');
  await page.keyboard.press('Enter');
  await expect(shellTab('Shell 3')).toHaveCount(0);
  await expect(panel).toHaveClass(/hidden/);

  // Quitting with a command running in a shell asks first.
  await toggle.click();
  await expect(closeButton(4)).toBeEnabled();
  await page.keyboard.type('sleep 30');
  await page.keyboard.press('Enter');
  await expect(shellTab('Shell 4 · sleep')).toBeVisible();
  const before = (await asked(app)).length;
  await answerNext(app, 1);
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await expect
    .poll(async () => (await asked(app)).slice(before))
    .toEqual(['A command is still running in a shell. Quit and end it?']);
  await expect(shellTab('Shell 4 · sleep')).toBeVisible();
  await answerNext(app, 0);
  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
});

test('files: open files as tabs, each keeping its edits, place and undo, closed with a question when unsaved', async () => {
  const repo = newRepo('files-tabs-repo');
  mkdirSync(join(repo, 'src', 'ui'), { recursive: true });
  mkdirSync(join(repo, 'src', 'main'), { recursive: true });
  // Long enough to scroll.
  const long = Array.from({ length: 200 }, (_, i) => `const line${String(i)} = ${String(i)};`);
  writeFileSync(join(repo, 'src', 'a.ts'), `${long.join('\n')}\n`);
  writeFileSync(join(repo, 'src', 'ui', 'index.ts'), 'export const ui = 1;\n');
  writeFileSync(join(repo, 'src', 'main', 'index.ts'), 'export const main = 1;\n');
  writeFileSync(join(repo, 'notes.md'), '# Notes\n');
  const { app, page } = await launch('data-files', repo);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await startSession(page, 's1');

  const top = page.getByRole('tablist', { name: 'Session tabs' });
  // Its name gains "unsaved" with the dot, so it's found by place.
  const filesTab = top.getByRole('tab').nth(2);
  await filesTab.click();
  const tree = page.getByRole('tree', { name: 'Files' });
  const item = (name: string) => tree.getByRole('treeitem', { name: new RegExp(`^${name}`) });
  const open = page.getByRole('tablist', { name: 'Open files' });
  const fileTab = (name: string | RegExp) =>
    open.getByRole('tab', { name, exact: typeof name === 'string' });
  const editor = page.locator('.code-view[data-loaded="true"] .view-lines');

  // Opening a file gives it a tab; editing it marks the tab, its tree row and the Files tab (P6, P7).
  await item('src').click();
  await item('a.ts').click();
  await expect(fileTab('a.ts')).toHaveAttribute('aria-selected', 'true');
  await expect(editor).toContainText('line0');
  await editor.click();
  await page.keyboard.press(KEYS.endOfFile);
  await page.keyboard.type('// edited');
  await expect(editor).toContainText('// edited');
  await expect(open.locator('.file-tab.dirty')).toHaveCount(1);
  await expect(filesTab.getByLabel('unsaved')).toBeVisible();
  await expect(item('a.ts').getByLabel('unsaved')).toBeVisible();

  // Another file opens beside it, with no question; the first keeps its edits, place and undo (P6, P7).
  await item('notes.md').click();
  await expect(fileTab('notes.md')).toHaveAttribute('aria-selected', 'true');
  await expect(editor).toContainText('# Notes');
  expect(await asked(app)).toEqual([]);
  await expect(open.getByRole('tab')).toHaveText(['a.ts', 'notes.md']);
  await fileTab('a.ts').click();
  await expect(editor).toContainText('// edited');
  await expect(editor).not.toContainText('line0');
  // Kept across Claude's tab too.
  await top.getByRole('tab', { name: /Claude/ }).click();
  await filesTab.click();
  await expect(fileTab('a.ts')).toHaveAttribute('aria-selected', 'true');
  await expect(editor).toContainText('// edited');
  await editor.click();
  await page.keyboard.press(KEYS.undo);
  await expect(editor).not.toContainText('// edited');
  await page.keyboard.type('// again');
  await expect(editor).toContainText('// again');

  // Two tabs of the same name show their folders (P10).
  await item('ui').click();
  await tree.getByRole('treeitem', { name: /^index\.ts/ }).click();
  // `main` sorts before `ui`, so its index.ts is the tree's first; a new tab opens right after the shown one.
  await item('main').click();
  await expect(tree.getByRole('treeitem', { name: /^index\.ts/ })).toHaveCount(2);
  await tree
    .getByRole('treeitem', { name: /^index\.ts/ })
    .first()
    .click();
  await expect(open.getByRole('tab')).toHaveText([
    'a.ts',
    'index.tsui',
    'index.tsmain',
    'notes.md',
  ]);

  // A rename in the tree renames its tab, which stays where it was (P9).
  await pickFromNextMenu(app, 'Rename…');
  await item('notes.md').click({ button: 'right' });
  await page.getByLabel('New name').fill('todo.md');
  await page.getByLabel('New name').press('Enter');
  await expect(item('todo.md')).toBeVisible();
  await expect(open.getByRole('tab')).toHaveText(['a.ts', 'index.tsui', 'index.tsmain', 'todo.md']);
  await expect(fileTab(/^index\.ts\s*main$/)).toHaveAttribute('aria-selected', 'true');

  // ⌘W closes the shown tab; the one to its right shows (P3, P8).
  await menu(app, 'Close Tab');
  await expect(fileTab(/^index\.ts\s*main$/)).toHaveCount(0);
  await expect(fileTab('todo.md')).toHaveAttribute('aria-selected', 'true');
  await expect(open.getByRole('tab')).toHaveText(['a.ts', 'index.ts', 'todo.md']);

  // Closing a tab with unsaved edits asks: Cancel keeps it, Don't Save closes it and the edits go (P8).
  await answerNext(app, 2);
  await open.getByRole('button', { name: 'Close a.ts' }).click();
  await expect.poll(() => asked(app)).toEqual(['Save your changes to “a.ts”?']);
  await expect(fileTab('a.ts')).toBeVisible();
  await answerNext(app, 1);
  await open.getByRole('button', { name: 'Close a.ts' }).click();
  await expect(fileTab('a.ts')).toHaveCount(0);
  expect(readFileSync(join(repo, 'src', 'a.ts'), 'utf8')).not.toContain('again');
  await expect(filesTab.getByLabel('unsaved')).toHaveCount(0);
  // Opened again, right after the shown tab, it's the disk's text, not the dropped edits.
  await item('a.ts').click();
  await expect(open.getByRole('tab')).toHaveText(['index.ts', 'todo.md', 'a.ts']);
  await expect(editor).toContainText('line0');
  await expect(editor).not.toContainText('again');

  // A turn that ends while Files is shown stays finished: it's seen only with Claude shown.
  const claudeTab = top.getByRole('tab').first();
  await claudeTab.click();
  await terminal(page, 's1').click();
  await page.keyboard.type('work');
  await page.keyboard.press('Enter');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await page.keyboard.type('later');
  await page.keyboard.press('Enter');
  await filesTab.click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'finished');

  // Kept per session (P6): another session's Files has no tabs.
  await secondSessionsInFolder(page, 'files-tabs-repo');
  await startSession(page, 's2');
  await filesTab.click();
  await expect(open.getByRole('tab')).toHaveCount(0);
  // A click on a session left on Files opens its Claude tab, so its finished turn is seen (T2-27); its open files
  // are still there under Files.
  await session(page, 's1').locator('.session-select').click();
  await expect(claudeTab).toHaveAttribute('aria-selected', 'true');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');
  await filesTab.click();
  await expect(open.getByRole('tab')).toHaveText(['index.ts', 'todo.md', 'a.ts']);

  expect(problems).toEqual([]);
  await app.close();
});

/** Quits through Canopy's own path, as `canopy.spec.ts` does, and waits until it's gone. */
async function quit(app: ElectronApplication): Promise<void> {
  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
}

test('files: a double-click on the tab row opens an untitled note, kept across a switch and a restart, then saved under a name (T2-33)', async () => {
  const repo = newRepo('untitled-repo');
  writeFileSync(join(repo, 'taken.md'), 'theirs\n');
  const data = join(work, 'data-untitled');
  const first = await launch('data-untitled', repo);
  const problems: string[] = [];
  first.page.on('pageerror', (error) => problems.push(error.message));
  await first.page.getByRole('button', { name: 'Add repository…' }).click();
  await startSession(first.page, 's1');
  // A prompt, so the session is saved and comes back after the restart (ADR 0010).
  await terminal(first.page, 's1').click();
  await first.page.keyboard.type('work');
  await first.page.keyboard.press('Enter');
  await expect(session(first.page, 's1').locator('.session-select')).toHaveAttribute(
    'title',
    /work on the fake task/,
  );

  const parts = (page: Page) => {
    const top = page.getByRole('tablist', { name: 'Session tabs' });
    const open = page.getByRole('tablist', { name: 'Open files' });
    return {
      filesTab: top.getByRole('tab').nth(2),
      open,
      fileTab: (name: string) => open.getByRole('tab', { name, exact: true }),
      editor: page.locator('.code-view[data-loaded="true"] .view-lines'),
    };
  };
  const one = parts(first.page);
  await one.filesTab.click();

  // With no file open, the row is there, and a double-click on it opens Untitled-1, shown and empty.
  await expect(one.open.getByRole('tab')).toHaveCount(0);
  await one.open.dblclick({ position: { x: 120, y: 10 } });
  await expect(one.fileTab('Untitled-1')).toHaveAttribute('aria-selected', 'true');
  await expect(first.page.locator('.diff-path')).toHaveText('Untitled-1');
  await one.editor.click();
  await first.page.keyboard.type('# Plan');
  await expect(one.editor).toContainText('# Plan');
  await expect(one.open.locator('.file-tab.dirty')).toHaveCount(1);
  await expect(one.filesTab.getByLabel('unsaved')).toBeVisible();
  // Edited as Markdown: the heading is coloured, where plain text has only the default colour (`mtk1`).
  await expect(one.editor.locator('.view-line span span:not(.mtk1)').first()).toBeVisible();

  // A second, beside it, numbered 2; empty, it closes with no question.
  const box = await one.open.boundingBox();
  const tabsEnd = await one.open.locator('.file-tab').last().boundingBox();
  if (box === null || tabsEnd === null) throw new Error('no tab row');
  await one.open.dblclick({
    position: { x: tabsEnd.x - box.x + tabsEnd.width + 40, y: box.height / 2 },
  });
  await expect(one.open.getByRole('tab')).toHaveText(['Untitled-1', 'Untitled-2']);
  await one.open.getByRole('button', { name: 'Close Untitled-2' }).click();
  await expect(one.open.getByRole('tab')).toHaveText(['Untitled-1']);
  expect(await asked(first.app)).toEqual([]);

  // Kept across a switch to another session and back.
  await secondSessionsInFolder(first.page, 'untitled-repo');
  await startSession(first.page, 's2');
  await one.filesTab.click();
  await expect(one.open.getByRole('tab')).toHaveCount(0);
  await session(first.page, 's1').locator('.session-select').click();
  await one.filesTab.click();
  await expect(one.fileTab('Untitled-1')).toHaveAttribute('aria-selected', 'true');
  await expect(one.editor).toContainText('# Plan');

  // Kept across a restart, with no question at quit: main keeps the text (ADR 0008 amended).
  await expect
    .poll(() => {
      try {
        return readFileSync(join(data, 'untitled.json'), 'utf8');
      } catch {
        return '';
      }
    })
    .toContain('# Plan');
  await quit(first.app);
  expect(problems).toEqual([]);
  const second = await launch('data-untitled', repo);
  second.page.on('pageerror', (error) => problems.push(error.message));
  const two = parts(second.page);
  await expect(second.page.locator('.session')).toHaveCount(1);
  await second.page.locator('.session .session-select').click();
  await two.filesTab.click();
  await expect(two.fileTab('Untitled-1')).toHaveAttribute('aria-selected', 'true');
  await expect(two.editor).toContainText('# Plan');

  // ⌘S asks for a name in the tab: a taken one is asked about, and No keeps the box for another name.
  await two.editor.click();
  await second.page.keyboard.press(KEYS.save);
  const name = second.page.getByLabel('Save as');
  await expect(name).toHaveValue('Untitled-1.md');
  await answerNext(second.app, 1);
  await name.fill('taken.md');
  await name.press('Enter');
  await expect.poll(() => asked(second.app)).toEqual(['“taken.md” already exists. Replace it?']);
  expect(readFileSync(join(repo, 'taken.md'), 'utf8')).toBe('theirs\n');
  await expect(name).toBeVisible();
  // Escape goes back to the tab, still untitled.
  await name.press('Escape');
  await expect(two.fileTab('Untitled-1')).toBeVisible();

  // A new name saves it: the tab becomes the file's, and main keeps no untitled text for it any more.
  await two.editor.click();
  await second.page.keyboard.press(KEYS.save);
  await name.fill('plan.md');
  await name.press('Enter');
  await expect(two.open.getByRole('tab')).toHaveText(['plan.md']);
  await expect(second.page.locator('.diff-path')).toHaveText('plan.md');
  await expect(two.open.locator('.file-tab.dirty')).toHaveCount(0);
  expect(readFileSync(join(repo, 'plan.md'), 'utf8')).toBe('# Plan');
  await expect
    .poll(() => readFileSync(join(data, 'untitled.json'), 'utf8'))
    .not.toContain('# Plan');

  expect(problems).toEqual([]);
  await second.app.close();
});

test('tabs: file and shell tabs reorder by dragging, and a dragged tab types nothing anywhere (T2-21)', async () => {
  const repo = newRepo('drag-repo');
  for (const name of ['one.md', 'two.md', 'three.md'])
    writeFileSync(join(repo, name), `# ${name}\n`);
  const { app, page } = await launch('data-drag', repo);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await startSession(page, 's1');

  const top = page.getByRole('tablist', { name: 'Session tabs' });
  await top.getByRole('tab', { name: 'Files', exact: true }).click();
  const tree = page.getByRole('tree', { name: 'Files' });
  const open = page.getByRole('tablist', { name: 'Open files' });
  const fileTab = (name: string) => open.getByRole('tab', { name, exact: true });
  for (const name of ['one.md', 'two.md', 'three.md']) {
    await tree.getByRole('treeitem', { name: new RegExp(`^${name}`) }).click();
    await expect(fileTab(name)).toHaveAttribute('aria-selected', 'true');
  }
  await expect(open.getByRole('tab')).toHaveText(['one.md', 'two.md', 'three.md']);

  /** The whole tab (its name and its ×) that holds the tab button `tab`. */
  const whole = (tab: ReturnType<typeof fileTab>) => tab.locator('xpath=..');

  // Held over the left half of a tab, a line shows on that side; dropped, the tab goes there. The shown tab stays.
  const source = await fileTab('three.md').boundingBox();
  const target = await whole(fileTab('one.md')).boundingBox();
  if (source === null || target === null) throw new Error('no tab boxes');
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 6, target.y + target.height / 2, { steps: 5 });
  await expect(whole(fileTab('one.md'))).toHaveClass(/tab-drop-before/);
  await expect(whole(fileTab('one.md'))).not.toHaveClass(/tab-drop-after/);
  await page.mouse.move(target.x + target.width - 6, target.y + target.height / 2, { steps: 5 });
  await expect(whole(fileTab('one.md'))).toHaveClass(/tab-drop-after/);
  await page.mouse.move(target.x + 6, target.y + target.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(open.getByRole('tab')).toHaveText(['three.md', 'one.md', 'two.md']);
  await expect(fileTab('three.md')).toHaveAttribute('aria-selected', 'true');
  await expect(open.locator('.tab-drop-before, .tab-drop-after')).toHaveCount(0);
  // Over the right half of the last tab: it goes to the end.
  const last = await whole(fileTab('two.md')).boundingBox();
  await fileTab('one.md').dragTo(whole(fileTab('two.md')), {
    targetPosition: { x: (last?.width ?? 0) - 6, y: (last?.height ?? 0) / 2 },
  });
  await expect(open.getByRole('tab')).toHaveText(['three.md', 'two.md', 'one.md']);

  // The shells' tabs the same way; the shown shell stays shown.
  await top.getByRole('button', { name: /^Shells/ }).click();
  const shells = page.getByRole('tablist', { name: 'Shells' });
  const shellTab = (name: string) => shells.getByRole('tab', { name, exact: true });
  await expect(shellTab('Shell 1')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'New shell' }).click();
  await page.getByRole('button', { name: 'New shell' }).click();
  await expect(shellTab('Shell 3')).toHaveAttribute('aria-selected', 'true');
  await expect(shells.getByRole('tab')).toHaveText(['Shell 1', 'Shell 2', 'Shell 3']);
  await shellTab('Shell 3').dragTo(shellTab('Shell 1'), { targetPosition: { x: 4, y: 4 } });
  await expect(shells.getByRole('tab')).toHaveText(['Shell 3', 'Shell 1', 'Shell 2']);
  await expect(shellTab('Shell 3')).toHaveAttribute('aria-selected', 'true');

  // A tab carries no path: dropped on a shell's terminal or a shell's tab it types nothing, and shows nothing; nor
  // does a tab move to the other strip.
  const shell3 = shellTerminal(page, 's1-shell3');
  await expect(shell3.locator('.xterm-rows')).not.toBeEmpty();
  const typedNothing = async () => {
    // A window that must pass (sprint 4.4, P8): a drop that types would have typed by now.
    await page.waitForTimeout(500);
    await expect(shell3.locator('.xterm-rows')).not.toContainText(/two\.md|shell/);
    await expect(shellTab('Shell 3')).toHaveAttribute('aria-selected', 'true');
  };
  // A pointer's drag never reaches a terminal's drop under Playwright, so it's dispatched (as in
  // `terminal-links.spec.ts`), with the data the tab's own dragstart sets.
  const dropOnTerminal = async (tab: Locator) => {
    const data = await page.evaluateHandle(
      () => new (globalThis as unknown as { DataTransfer: new () => object }).DataTransfer(),
    );
    await tab.dispatchEvent('dragstart', { dataTransfer: data });
    await shell3.dispatchEvent('dragover', { dataTransfer: data });
    await shell3.dispatchEvent('drop', { dataTransfer: data });
    await tab.dispatchEvent('dragend', { dataTransfer: data });
  };
  await dropOnTerminal(fileTab('two.md'));
  await typedNothing();
  await dropOnTerminal(shellTab('Shell 1'));
  await typedNothing();
  await fileTab('two.md').dragTo(shellTab('Shell 2'));
  await typedNothing();
  await shellTab('Shell 1').dragTo(whole(fileTab('one.md')));
  await typedNothing();
  await expect(open.getByRole('tab')).toHaveText(['three.md', 'two.md', 'one.md']);
  await expect(shells.getByRole('tab')).toHaveText(['Shell 3', 'Shell 1', 'Shell 2']);

  // Dropped on the row's blank part, past the last tab, a tab goes to the end, the line on the last tab. A drag that
  // ends there is no double-click: no untitled file opens (T2-33).
  const row = await open.boundingBox();
  const end = await whole(fileTab('one.md')).boundingBox();
  const from = await fileTab('three.md').boundingBox();
  if (row === null || end === null || from === null) throw new Error('no tab row');
  const blank = { x: end.x + end.width + 40, y: row.y + row.height / 2 };
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(blank.x, blank.y, { steps: 5 });
  // Playwright sends a drag's dragover with the next move.
  await page.mouse.move(blank.x + 1, blank.y);
  await expect(whole(fileTab('one.md'))).toHaveClass(/tab-drop-after/);
  await expect(open.locator('.tab-drop-before, .tab-drop-after')).toHaveCount(1);
  await page.mouse.up();
  await page.mouse.move(blank.x + 2, blank.y);
  await expect(open.getByRole('tab')).toHaveText(['two.md', 'one.md', 'three.md']);
  await expect(fileTab('three.md')).toHaveAttribute('aria-selected', 'true');
  await expect(open.locator('.tab-drop-before, .tab-drop-after')).toHaveCount(0);
  // The shells' row the same: its blank part sends a shell to the end. The drag starts with the focus outside the
  // panel, which once moved it on to the shell's terminal and lost the drag.
  await shellTab('Shell 3').dragTo(shells.locator('.spacer'));
  await expect(shells.getByRole('tab')).toHaveText(['Shell 1', 'Shell 2', 'Shell 3']);

  // An untitled tab drags like a file's; one being named (its Save as box) doesn't drag.
  const rowNow = await open.boundingBox();
  const lastTab = await whole(fileTab('three.md')).boundingBox();
  if (rowNow === null || lastTab === null) throw new Error('no tab row');
  await open.dblclick({
    position: { x: lastTab.x - rowNow.x + lastTab.width + 40, y: rowNow.height / 2 },
  });
  await expect(fileTab('Untitled-1')).toHaveAttribute('aria-selected', 'true');
  await expect(open.getByRole('tab')).toHaveText(['two.md', 'one.md', 'three.md', 'Untitled-1']);
  await fileTab('Untitled-1').dragTo(whole(fileTab('two.md')), { targetPosition: { x: 4, y: 4 } });
  await expect(open.getByRole('tab')).toHaveText(['Untitled-1', 'two.md', 'one.md', 'three.md']);
  await expect(fileTab('Untitled-1')).toHaveAttribute('aria-selected', 'true');
  await page.locator('.code-view[data-loaded="true"] .view-lines').click();
  await page.keyboard.press(KEYS.save);
  await expect(page.getByLabel('Save as')).toBeVisible();
  await expect(open.locator('.file-tab.naming')).not.toHaveAttribute('draggable', 'true');
  await page.getByLabel('Save as').press('Escape');
  await expect(fileTab('Untitled-1')).toBeVisible();

  expect(problems).toEqual([]);
  await app.close();
});
