/**
 * Launching the built app for the end-to-end test and the screenshot script (sprint 4.2, P3): its own app data, a
 * folder of stand-in commands first on PATH, the window hidden, and every native dialog stubbed before anything is
 * clicked. Never the user's own app data, and never a running Canopy's dev server.
 *
 * The fake `claude` shows only a message's first line, as Claude Code's own preview does: a test of a notice with
 * several lines reads the rest from `messages.json` in the app data (maintainer, 2026-12-11, sprint 5.17 retro).
 */
import { delimiter, join, relative, resolve } from 'node:path';

import {
  _electron as electron,
  type ElectronApplication,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test';

import { recordLaunch } from './timings';

export const ROOT = resolve(import.meta.dirname, '..');
export const FAKE_AGENT = join(ROOT, 'e2e', 'fake-agent');
/**
 * A packaged build to drive instead of `out/` (sprint 4.1, P8): its executable, e.g.
 * `dist/mac-arm64/Canopy.app/Contents/MacOS/Canopy` or `dist/linux-unpacked/canopy`. `pnpm e2e:packaged` sets it.
 */
export const PACKAGED = process.env['CANOPY_E2E_APP'] ?? '';

/**
 * Main's 10 s reads, the batch check and the focused plan read, as a spec shortens them with `CANOPY_E2E_READ_MS`
 * (sprint 4.4, P8). A test that shows a read starts nothing waits `PAST_TWO_READS_MS` for two of them, where it waited
 * 12 s for one: a window that must pass, the one kind of fixed wait the specs keep besides a race-maker.
 */
export const E2E_READ_MS = 1_000;
export const PAST_TWO_READS_MS = 2 * E2E_READ_MS + 500;
export const SHORT_READS = { CANOPY_E2E_READ_MS: String(E2E_READ_MS) };
/**
 * The window's 3 s read of a shown session's changes, history and file tree, as a spec shortens it with
 * `CANOPY_E2E_CHANGES_MS` (T4-31): a test that waits for several git changes, each seen at the next read, waits
 * half a second for each, not 3 s.
 */
export const E2E_CHANGES_MS = 500;
export const SHORT_CHANGES = { CANOPY_E2E_CHANGES_MS: String(E2E_CHANGES_MS) };

/**
 * A window that must pass (sprint 4.4, P8), counted from `since` (a `Date.now()` taken when what it waits out began):
 * the steps a test takes meanwhile count toward it, so it waits only what is left (T4-35).
 */
export async function windowFrom(page: Page, since: number, ms: number): Promise<void> {
  await page.waitForTimeout(Math.max(0, since + ms - Date.now()));
}

/**
 * Playwright's locator assertions look again every 500 ms once their first 270 ms have passed, and every 100 ms only
 * when their timeout is under 2.5 s (playwright-core 1.66, `retryWithProgressAndBackoff`): a session API answer that
 * takes main 300 ms is seen at 770 ms (T4-35). `soon(locator)` takes the same matchers as `expect(locator)` and runs
 * each with a 2 s timeout, again until its own (5 s unless given), so a test of many short answers sees each within
 * 100 ms and still waits as long. The last try's error is the one thrown.
 */
const SOON_TRY_MS = 2_000;
export function soon(target: Locator): ReturnType<typeof expect<Locator>> {
  return retrying(
    () => expect(target) as unknown as Matchers,
    () => expect(target).not as unknown as Matchers,
  );
}

/**
 * Clicks a target still being drawn (T4-57, T4-68), such as an ask's *Confirm*: waits for it with `soon`, so it is seen
 * within 100 ms of showing, then clicks it. A bare click on a target not there yet looks again only every 500 ms after
 * its first 270 ms, as an assertion does. `eslint.config.js` flags a bare click on an ask's button.
 */
export async function clickSoon(target: Locator, timeout = 5_000): Promise<void> {
  await soon(target).toBeVisible({ timeout });
  await soon(target).toBeEnabled({ timeout });
  await target.click();
}

/**
 * `expect.poll` looking every 50 ms (T4-68): its own intervals are 100, 250 and 500 ms, then a look every second, so a
 * file main writes 0.9 s in is seen near 1.85 s. `eslint.config.js` flags `expect.poll` in a spec.
 */
export function poll<T>(
  read: () => T | Promise<T>,
  timeout = 5_000,
): ReturnType<typeof expect.poll<T>> {
  return expect.poll(read, { intervals: [50], timeout });
}

/** Matchers looked up by name. */
type Matchers = Record<string, unknown>;

/** The matchers of `make()`, each run as `soon` says; `.not` the same over `makeNot()`. */
function retrying(
  make: () => Matchers,
  makeNot?: () => Matchers,
): ReturnType<typeof expect<Locator>> {
  return new Proxy(
    {},
    {
      get: (_, name: string) => {
        if (name === 'not' && makeNot !== undefined) return retrying(makeNot);
        // Not a promise itself.
        if (name === 'then') return undefined;
        return async (...args: unknown[]): Promise<void> => {
          // A matcher's options are its last argument when it is a plain object (`{ timeout }`); otherwise it has none.
          const last = args.at(-1);
          const given =
            typeof last === 'object' &&
            last !== null &&
            !Array.isArray(last) &&
            !(last instanceof RegExp)
              ? (last as { timeout?: number })
              : undefined;
          const rest = given === undefined ? args : args.slice(0, -1);
          const deadline = Date.now() + (given?.timeout ?? 5_000);
          for (;;) {
            const timeout = Math.max(1, Math.min(SOON_TRY_MS, deadline - Date.now()));
            const matchers = make();
            const matcher = matchers[name];
            if (typeof matcher !== 'function') throw new Error(`soon() has no matcher ${name}`);
            try {
              await (matcher as (...a: unknown[]) => Promise<void>).call(matchers, ...rest, {
                ...given,
                timeout,
              });
              return;
            } catch (error) {
              if (Date.now() >= deadline) throw error;
            }
          }
        };
      },
    },
  ) as ReturnType<typeof expect<Locator>>;
}

export interface Run {
  readonly app: ElectronApplication;
  readonly page: Page;
}

export interface LaunchOptions {
  /** Canopy's app data folder: always a temporary one (`CANOPY_USER_DATA_DIR`). */
  readonly data: string;
  /** The folder the stubbed folder picker answers with. */
  readonly pick: string;
  /** Put first on PATH, so `claude` is the one there (the fake, unless a run says otherwise). */
  readonly bin?: string;
  /** Claude Code's config folder; left as it is when undefined (only a run of the real `claude` does that). */
  readonly claudeConfigDir: string | undefined;
  /** Scrollbars that take layout space, as on CI's Mac (the end-to-end test's default). */
  readonly classicScrollbars?: boolean;
  /**
   * Canopy's own session (sprint 7.3, P2), which starts with the window: off unless a spec asks for it, so every other
   * spec keeps its sidebar and its sessions. Other branches ask sprint 7.3's before touching this.
   */
  readonly canopySession?: boolean;
  readonly env?: Record<string, string>;
  /**
   * Chromium's device scale factor, whatever the screen's own (`--force-device-scale-factor`): the README's screenshots
   * take 2, so a run on a 1x display still makes 2x images (v0.6.0's first run made them at half size).
   */
  readonly scale?: number;
}

/** Launches the built app (`out/`) hidden, with its own app data and stubbed dialogs. */
export async function launchCanopy(options: LaunchOptions): Promise<Run> {
  // Main listens for hooks on `<data>/run/hooks-<pid>.sock`, and a Unix socket's path takes at most 103 bytes (104
  // with its NUL; `MAX_SOCKET_PATH` in main). Past that the app starts no window and quits, saying why on stderr
  // (sprint 5.2 Log, T1-13): a test under macOS's real temporary folder (`/private/var/…`) hit it. Said here too, as
  // a test's own error rather than Playwright's on an app that closed.
  const socket = join(options.data, 'run', 'hooks-99999.sock');
  if (Buffer.byteLength(socket) > 103) {
    throw new Error(`app data path too long for the hook socket (${socket}): use a shorter one`);
  }
  const env: Record<string, string> = {};
  // Run from a terminal inside Canopy's own `pnpm dev`, the environment names its dev server, and the window would
  // load the running Canopy's page instead of the built one (sprint 2.6 Log): drop it with Claude Code's own.
  for (const [key, value] of Object.entries(process.env)) {
    if (
      value !== undefined &&
      key !== 'CLAUDECODE' &&
      !key.startsWith('CLAUDE_CODE_') &&
      key !== 'ELECTRON_RENDERER_URL'
    )
      env[key] = value;
  }
  // Sprint 4.4, P9: each launch counted in the timing report, by its spec file.
  let spec = 'outside a test';
  try {
    spec = relative(ROOT, test.info().file);
  } catch {
    // The screenshot script launches outside a test.
  }
  recordLaunch(spec);
  const scaleArgs =
    options.scale === undefined ? [] : [`--force-device-scale-factor=${String(options.scale)}`];
  const app = await electron.launch({
    ...(PACKAGED === ''
      ? { args: ['.', ...scaleArgs], cwd: ROOT }
      : { executablePath: PACKAGED, args: scaleArgs }),
    env: {
      ...env,
      PATH: `${options.bin ?? FAKE_AGENT}${delimiter}${env['PATH'] ?? ''}`,
      CANOPY_USER_DATA_DIR: options.data,
      ...(options.claudeConfigDir === undefined
        ? {}
        : { CLAUDE_CONFIG_DIR: options.claudeConfigDir }),
      // Shells (sprint 2.1) run the plainest login shell, whatever the user's own.
      SHELL: '/bin/sh',
      // Hidden, so a run never takes the screen or the keyboard; CANOPY_E2E_SHOW=1 shows it, to watch a test.
      CANOPY_HIDE_WINDOW: env['CANOPY_E2E_SHOW'] === '1' ? '' : '1',
      // Sprint 7.3: Canopy's own session only for a spec that asks for it (`main/canopy-session.ts`).
      CANOPY_NO_SESSION: options.canopySession === true ? '' : '1',
      ...options.env,
    },
  });
  // Stub every native dialog before any click; record what they asked. Answers come from `__answers`.
  await app.evaluate(({ dialog, shell }, folder) => {
    const g = globalThis as unknown as { __asked: string[]; __answers: number[] };
    g.__asked = [];
    g.__answers = [];
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
    // Nothing a run deletes reaches the user's Trash (sprint 2.3): the file is removed and recorded instead.
    const trashed: string[] = [];
    (globalThis as unknown as { __trashed: string[] }).__trashed = trashed;
    shell.trashItem = (path: string) => {
      trashed.push(path);
      process.getBuiltinModule('node:fs').rmSync(path, { recursive: true, force: true });
      return Promise.resolve();
    };
    dialog.showMessageBox = (...args: unknown[]) => {
      const options = args.find((a) => typeof a === 'object' && a !== null && 'message' in a) as
        { message: string } | undefined;
      g.__asked.push(options?.message ?? '');
      return Promise.resolve({ response: g.__answers.shift() ?? 0, checkboxChecked: false });
    };
  }, options.pick);
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  // Scrollbars that take space, as on CI's Mac and any Mac without a trackpad, so a local run sees what CI sees.
  // Floating ones hid a layout loop until CI found it (sprint 1.4 Log).
  if (options.classicScrollbars ?? true) await page.addStyleTag({ content: CLASSIC_SCROLLBARS });
  return { app, page };
}

/** Styling a scrollbar makes Chromium draw a classic one, which takes layout space, whatever the system setting. */
const CLASSIC_SCROLLBARS =
  '::-webkit-scrollbar { width: 15px; height: 15px; background: #2b2b2b; }';

/**
 * A session card's label from the user's first prompt, which its tooltip carries on a line of its own (T5-23): the
 * card shows its name, or *Session N* for a session with none.
 */
export async function expectCardLabel(card: Locator, label: string): Promise<void> {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await soon(card.locator('.session-select')).toHaveAttribute(
    'title',
    new RegExp(`\\n${escaped}\\n`),
  );
}

/**
 * Types a line into a session's terminal and sends it with Enter (T4-49). Only the selected session's terminal shows,
 * so its row is clicked when it isn't the selected one or its terminal is hidden behind another tab (the row's click
 * shows it, T4-68), and its terminal when it hasn't the keyboard, which a shown pane takes itself: a run of lines
 * to one session takes one look each, where it took two clicks each (about 30 ms alone, more at 4 workers). Every spec
 * types this way: `eslint.config.js` flags a spec's own `type` that clicks (T4-68).
 */
export async function typeLine(page: Page, key: string, line: string): Promise<void> {
  // Runs in the window, as a string: the test's own types have no DOM.
  const before = await page.evaluate<{
    selected: boolean;
    shown: boolean;
    focused: boolean;
  }>(`(() => {
      const card = document.querySelector('.session[data-session-key=${JSON.stringify(key)}]');
      const terminal = document.querySelector('.session-terminal[data-session-key=${JSON.stringify(key)}]');
      return {
        selected: card !== null && card.classList.contains('selected'),
        shown: terminal !== null && terminal.checkVisibility({ visibilityProperty: true }),
        focused: terminal !== null && terminal.contains(document.activeElement),
      };
    })()`);
  const shown = before.selected && before.shown;
  let focused = shown && before.focused;
  if (!shown) {
    await page.locator(`.session[data-session-key="${key}"]`).click();
    // The pane takes the keyboard itself once shown (`TerminalPane`), unless its session's panel has it: a frame or
    // two, where a click on it took a look for its stability over two more (T4-68).
    focused = await page
      .waitForFunction(
        `document.querySelector('.session-terminal[data-session-key=${JSON.stringify(key)}]')?.contains(document.activeElement) === true`,
        undefined,
        { polling: 'raf', timeout: 300 },
      )
      .then(
        () => true,
        () => false,
      );
  }
  if (!focused) await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}
