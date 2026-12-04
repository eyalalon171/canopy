/**
 * Canopy's main process: owns the window, the sessions and the hook socket. Security baseline in ADR 0007.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';

import {
  CHANNELS,
  type PickRepoResult,
  type RepoList,
  type StartSessionRequest,
  type StartSessionResult,
} from '../shared/api';
import { defaultAdapter } from './agents';
import { findExecutable } from './find-executable';
import { listenForHooks, type HookListener } from './hook-listener';
import { RepoStore } from './repo-store';
import { checkRepo } from './repos';
import { resolveRepo } from './worktrees';
import { Sessions } from './sessions';

// Tests and development runs can keep their data apart from the user's (sprint 1.2, P10). Ignored when packaged.
const dataDir = process.env['CANOPY_USER_DATA_DIR'];
if (dataDir !== undefined && dataDir !== '' && !app.isPackaged) app.setPath('userData', dataDir);

let window: BrowserWindow | undefined;
let hooks: HookListener | undefined;
let repos: RepoStore | undefined;
let loadedRepos: Promise<RepoList> | undefined;

function send(channel: string, ...args: unknown[]): void {
  if (window !== undefined && !window.isDestroyed()) window.webContents.send(channel, ...args);
}

const adapter = defaultAdapter();
const sessions = new Sessions(
  adapter,
  {
    data: (sessionId, data) => {
      send(CHANNELS.data, sessionId, data);
    },
    state: (sessionId, state) => {
      send(CHANNELS.state, { sessionId, state });
    },
    prompt: (sessionId, text) => {
      send(CHANNELS.prompt, { sessionId, text });
    },
    exit: (exit) => {
      send(CHANNELS.exit, exit);
    },
  },
  findExecutable,
);

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'Canopy',
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: fileURLToPath(new URL('../preload/index.cjs', import.meta.url)),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl !== undefined && !app.isPackaged) void win.loadURL(devUrl);
  else void win.loadFile(fileURLToPath(new URL('../renderer/index.html', import.meta.url)));
  return win;
}

/** Only our own window may call in. */
function fromOurWindow(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  return window !== undefined && event.sender === window.webContents;
}

function isStartRequest(value: unknown): value is StartSessionRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['repoPath'] === 'string' &&
    typeof v['cols'] === 'number' &&
    typeof v['rows'] === 'number'
  );
}

async function startSession(request: StartSessionRequest): Promise<StartSessionResult> {
  if (hooks === undefined) return { kind: 'failed', reason: 'The hook listener is not running.' };
  const resolved = await resolveRepo(request.repoPath);
  if (resolved === undefined) {
    return { kind: 'failed', reason: `${request.repoPath} isn't a git repository.` };
  }
  const cwd = resolved.worktree ?? resolved.repo.path;
  return sessions.start({ cwd, cols: request.cols, rows: request.rows });
}

async function confirmStop(sessionId: string): Promise<boolean> {
  if (window === undefined || !sessions.has(sessionId)) return false;
  const { response } = await dialog.showMessageBox(window, {
    type: 'question',
    buttons: ['End Session', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
    message: 'End this session?',
    detail: 'Its conversation can be resumed later.',
  });
  if (response !== 0) return false;
  await sessions.stop(sessionId);
  return true;
}

function registerIpc(): void {
  ipcMain.handle(CHANNELS.listRepos, async (event): Promise<RepoList> => {
    if (!fromOurWindow(event) || repos === undefined || loadedRepos === undefined) {
      return { repos: [] };
    }
    // Re-list so a reload of the window sees folders that went missing since.
    const loaded = await loadedRepos;
    return { ...loaded, repos: await repos.list() };
  });
  ipcMain.handle(CHANNELS.pickRepo, async (event): Promise<PickRepoResult> => {
    if (!fromOurWindow(event) || window === undefined) return { kind: 'cancelled' };
    const picked = await dialog.showOpenDialog(window, {
      title: 'Add a repository',
      properties: ['openDirectory'],
    });
    const folder = picked.filePaths[0];
    if (picked.canceled || folder === undefined) return { kind: 'cancelled' };
    const result = await checkRepo(folder);
    if (result.kind !== 'picked' || repos === undefined) return result;
    await repos.add(result.repo);
    // As saved: a repo listed already keeps its own choice.
    return { kind: 'picked', repo: (await repos.get(result.repo.path)) ?? result.repo };
  });
  ipcMain.handle(CHANNELS.removeRepo, async (event, path: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || repos === undefined) return false;
    if (sessions.runningIn(path)) return false;
    await repos.remove(path);
    return true;
  });
  ipcMain.handle(CHANNELS.startSession, async (event, request: unknown) => {
    if (!fromOurWindow(event) || !isStartRequest(request)) {
      return { kind: 'failed', reason: 'Bad request.' };
    }
    return startSession(request);
  });
  ipcMain.handle(CHANNELS.stopSession, async (event, sessionId: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') return false;
    return confirmStop(sessionId);
  });
  ipcMain.on(CHANNELS.write, (event, sessionId: unknown, data: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof data !== 'string') return;
    sessions.write(sessionId, data);
  });
  ipcMain.on(CHANNELS.resize, (event, sessionId: unknown, cols: unknown, rows: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') return;
    if (typeof cols !== 'number' || typeof rows !== 'number') return;
    sessions.resize(sessionId, cols, rows);
  });
}

async function main(): Promise<void> {
  await app.whenReady();
  // No web permissions (camera, notifications from the page, …): the window only shows Canopy's own UI.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  const runDir = join(app.getPath('userData'), 'run');
  hooks = await listenForHooks(join(runDir, `hooks-${String(process.pid)}.sock`), (payload) => {
    sessions.hook(payload);
  });
  await adapter.prepare({ runDir, socketPath: hooks.socketPath });
  repos = new RepoStore(join(app.getPath('userData'), 'repos.json'), async (path) => {
    const resolved = await resolveRepo(path);
    return resolved?.worktree === undefined ? undefined : resolved.repo;
  });
  loadedRepos = repos.load().catch((error: unknown) => ({
    repos: [],
    warning: `Couldn't load the saved repos: ${error instanceof Error ? error.message : String(error)}`,
  }));

  registerIpc();
  window = createWindow();
  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    requestQuit();
  });
  window.on('closed', () => {
    window = undefined;
  });
}

// Canopy owns its sessions' processes, and none may outlive it: with the window gone, quit.
app.on('window-all-closed', () => {
  app.quit();
});

/** Asks before quitting while a session is mid-turn or waiting on the user. */
async function confirmQuit(): Promise<boolean> {
  const busy = sessions.busyCount();
  if (busy === 0) return true;
  const options = {
    type: 'question' as const,
    buttons: ['Quit', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message:
      busy === 1
        ? '1 session is still running. Quit and end it?'
        : `${String(busy)} sessions are still running. Quit and end them?`,
    detail: 'Their conversations can be resumed later.',
  };
  const { response } =
    window === undefined
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(window, options);
  return response === 0;
}

let quitting = false;
let asking = false;

/** Quitting and closing the window are the same thing in Canopy: both ask first, then end every session. */
function requestQuit(): void {
  if (asking) return;
  asking = true;
  void confirmQuit()
    .then(async (quit) => {
      asking = false;
      if (!quit) return;
      quitting = true;
      await sessions.stopAll();
      await hooks?.close();
      app.quit();
    })
    .catch(() => {
      asking = false;
    });
}

app.on('before-quit', (event) => {
  if (quitting) return;
  event.preventDefault();
  requestQuit();
});

void main();
