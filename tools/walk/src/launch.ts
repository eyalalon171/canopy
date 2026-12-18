/**
 * `pnpm walk launch <data folder> [app]` (sprint 4.5, P1 and P2): starts the check Canopy of a watched walk, **shown**,
 * for the user to drive with their own mouse and keys, and serves Claude reads of its window on `127.0.0.1`.
 *
 * - The data folder must sit inside the system's temporary folder (`os.tmpdir()`, or on macOS the user's own
 *   `DARWIN_USER_TEMP_DIR`), so a launch can never open the maintainer's own data.
 * - The app gets `CANOPY_USER_DATA_DIR` set to that folder, and none of the launching session's own variables: no
 *   `ELECTRON_RENDERER_URL` (a Canopy launched with it loads the running `pnpm dev` Canopy's page), no `CANOPY_*`
 *   (the session's socket and secret are not the check Canopy's), no `CLAUDECODE` or `CLAUDE_*` but
 *   `CLAUDE_CONFIG_DIR`.
 * - `app` defaults to the `pnpm dist` build for this machine, in this checkout's `dist/`.
 * - The read server has three routes, all `GET`: `/sessions` (the sidebar's sessions), `/text?selector=<css>` (the
 *   text and attributes of what a selector matches) and `/screenshot` (a PNG of the window). Nothing clicks, types,
 *   presses a key or evaluates a script the caller sends: the user drives the window, and Claude only reads it.
 *
 * The launch prints the server's address on its first line, and exits when the window closes.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

/** Every route the read server answers, all `GET`. A unit test holds it to these three. */
export const ROUTES = ['/sessions', '/text', '/screenshot'] as const;

/** One element a selector matched: its text and its attributes. */
export interface Matched {
  readonly text: string;
  readonly attributes: Readonly<Record<string, string>>;
}

/** One session card in the sidebar, as the window draws it (`App.tsx`'s `.session`). */
export interface SidebarSession {
  readonly key: string;
  readonly repo: string;
  readonly label: string;
  readonly light: string;
  readonly selected: boolean;
  readonly title: string;
}

/** What the read server reads from the window: reads only. */
export interface WindowReader {
  sessions(): Promise<SidebarSession[]>;
  text(selector: string): Promise<Matched[]>;
  screenshot(): Promise<Buffer>;
}

/** At most this many elements per `/text` read, and this many characters of each one's text. */
export const MAX_MATCHED = 100;
export const MAX_TEXT = 4000;

/** The real path of `path`, or of its nearest existing parent with the rest joined on. */
function realish(path: string): string {
  const absolute = resolve(path);
  if (existsSync(absolute)) return realpathSync(absolute);
  const parent = dirname(absolute);
  if (parent === absolute) return absolute;
  return join(realish(parent), absolute.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)));
}

/** The system's temporary folders, real paths: `os.tmpdir()`, and on macOS the user's own temporary folder. */
export function temporaryRoots(): string[] {
  const roots = [tmpdir()];
  if (process.platform === 'darwin') {
    try {
      roots.push(execFileSync('getconf', ['DARWIN_USER_TEMP_DIR'], { encoding: 'utf8' }).trim());
    } catch {
      // getconf is macOS's own; without it, os.tmpdir() alone.
    }
  }
  return [...new Set(roots.filter((r) => r !== '').map(realish))];
}

/**
 * The data folder's real path, or an error saying why it is refused: it must be strictly inside one of `roots`, and
 * short enough for main's hook socket (`<data>/run/hooks-<pid>.sock`, at most 103 bytes; `e2e/app.ts`).
 */
export function checkDataFolder(folder: string, roots: readonly string[]): string {
  const real = realish(folder);
  const inside = roots.some((root) => real.startsWith(root.endsWith(sep) ? root : root + sep));
  if (!inside) {
    throw new Error(
      `refused: ${real} isn't inside the system's temporary folder (${roots.join(', ')}); a walk's data folder is a throwaway one there`,
    );
  }
  const socket = join(real, 'run', 'hooks-99999.sock');
  if (Buffer.byteLength(socket) > 103) {
    throw new Error(`refused: ${real} is too long for Canopy's hook socket (${socket})`);
  }
  return real;
}

/** Whether a variable of the launching session stays out of the check Canopy's environment. */
export function isSessionVariable(key: string): boolean {
  return (
    key.startsWith('CANOPY_') ||
    key.startsWith('ELECTRON_') ||
    key === 'CLAUDECODE' ||
    (key.startsWith('CLAUDE_') && key !== 'CLAUDE_CONFIG_DIR')
  );
}

/** The check Canopy's environment: the parent's, without the session's own variables, and its data folder. */
export function launchEnv(
  parent: Readonly<Record<string, string | undefined>>,
  dataFolder: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parent)) {
    if (value !== undefined && !isSessionVariable(key)) env[key] = value;
  }
  env['CANOPY_USER_DATA_DIR'] = dataFolder;
  return env;
}

/** The `pnpm dist` build for this machine under `dist` (`scripts/e2e-packaged.ts`). */
export function defaultApp(
  dist: string,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string {
  return platform === 'darwin'
    ? join(
        dist,
        arch === 'arm64' ? 'mac-arm64' : 'mac',
        'Canopy.app',
        'Contents',
        'MacOS',
        'Canopy',
      )
    : join(dist, arch === 'arm64' ? 'linux-arm64-unpacked' : 'linux-unpacked', 'canopy');
}

function json(res: import('node:http').ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

/** The read server: `ROUTES` alone, `GET` alone, on whatever address the caller listens on. */
export function readServer(reader: WindowReader): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!(ROUTES as readonly string[]).includes(url.pathname)) {
      json(res, 404, { error: `no route ${url.pathname}; the routes are ${ROUTES.join(', ')}` });
      return;
    }
    if (req.method !== 'GET') {
      json(res, 405, { error: 'reads only: GET' });
      return;
    }
    const answer = async (): Promise<void> => {
      if (url.pathname === '/sessions') {
        json(res, 200, await reader.sessions());
      } else if (url.pathname === '/text') {
        const selector = url.searchParams.get('selector') ?? '';
        if (selector === '') {
          json(res, 400, { error: 'give ?selector=<css>' });
          return;
        }
        json(res, 200, await reader.text(selector));
      } else {
        const png = await reader.screenshot();
        res.writeHead(200, { 'content-type': 'image/png' });
        res.end(png);
      }
    };
    answer().catch((error: unknown) => {
      json(res, 500, { error: error instanceof Error ? error.message : String(error) });
    });
  });
}

const USAGE = 'usage: pnpm walk launch <data folder> [app] [--port <n>]';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

export async function main(argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: { port: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  const [folder, appArg] = positionals;
  if (values.help === true || folder === undefined || positionals.length > 2) {
    console.error(USAGE);
    return values.help === true ? 0 : 2;
  }
  let data: string;
  try {
    data = checkDataFolder(folder, temporaryRoots());
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const app = appArg === undefined ? defaultApp(join(ROOT, 'dist')) : resolve(appArg);
  if (!existsSync(app)) {
    console.error(`no app at ${app}: run \`pnpm dist\` first, or name the app`);
    return 1;
  }
  const port = Number(values.port ?? '0');
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`--port takes a port number\n${USAGE}`);
    return 2;
  }
  const { _electron: electron } = await import('@playwright/test');
  const electronApp = await electron.launch({
    executablePath: app,
    env: launchEnv(process.env, data),
  });
  const page = await electronApp.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  const reader: WindowReader = {
    sessions: () =>
      page.locator('.session').evaluateAll((cards) =>
        cards.map((card) => ({
          key: card.getAttribute('data-session-key') ?? '',
          repo: card.closest('.repo')?.querySelector('.repo-name')?.textContent ?? '',
          label: card.querySelector('.session-label')?.textContent ?? '',
          light: card.getAttribute('data-light') ?? '',
          selected: card.classList.contains('selected'),
          title: card.querySelector('.session-select')?.getAttribute('title') ?? '',
        })),
      ),
    text: (selector) =>
      page.locator(selector).evaluateAll(
        (elements, [most, chars]) =>
          elements.slice(0, most).map((element) => ({
            text: ((element as HTMLElement).innerText || element.textContent || '').slice(0, chars),
            attributes: Object.fromEntries(
              [...element.attributes].map((a) => [a.name, a.value.slice(0, chars)]),
            ),
          })),
        [MAX_MATCHED, MAX_TEXT] as const,
      ),
    screenshot: () => page.screenshot(),
  };
  const server = readServer(reader);
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  const address = server.address();
  const bound = typeof address === 'object' && address !== null ? address.port : port;
  console.log(`walk: reading the check Canopy at http://127.0.0.1:${String(bound)} (${data})`);
  const closed = new Promise<void>((done) => {
    electronApp.on('close', () => {
      done();
    });
  });
  const stop = (): void => {
    void electronApp.close();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await closed;
  server.close();
  console.log('walk: the check Canopy closed');
  return 0;
}
