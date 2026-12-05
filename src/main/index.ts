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
  type CreateWorktreeResult,
  type PickRepoResult,
  type ReopenSessionRequest,
  type RepoList,
  type SavedSessionList,
  type StartSessionRequest,
  type StartSessionResult,
  type WorktreeOptions,
} from '../shared/api';
import { defaultAdapter } from './agents';
import { findExecutable } from './find-executable';
import { listenForHooks, type HookListener } from './hook-listener';
import { currentBranch } from './git';
import { checkReopen } from './reopen';
import { isWorktreeChoice, RepoStore } from './repo-store';
import {
  addFromFolder,
  checkWorktreeName,
  createWorktreeFor,
  isCreateWorktreeRequest,
  sessionFolder,
  worktreeOptions,
} from './repos';
import { SessionStore } from './session-store';
import { Sessions } from './sessions';
import { resolveRepo } from './worktrees';

// Tests and development runs can keep their data apart from the user's (sprint 1.2, P10). Ignored when packaged.
const dataDir = process.env['CANOPY_USER_DATA_DIR'];
if (dataDir !== undefined && dataDir !== '' && !app.isPackaged) app.setPath('userData', dataDir);

let window: BrowserWindow | undefined;
let hooks: HookListener | undefined;
let repos: RepoStore | undefined;
let loadedRepos: Promise<RepoList> | undefined;
/** The sessions remembered across restarts (sprint 1.5). */
let saved: SessionStore | undefined;

/** Saving a session is best effort: a failed write never stops the session itself. */
function remember(write: Promise<void> | undefined): void {
  write?.catch((error: unknown) => {
    console.error('Canopy: could not save sessions.json:', error);
  });
}

function send(channel: string, ...args: unknown[]): void {
  if (window !== undefined && !window.isDestroyed()) window.webContents.send(channel, ...args);
}

/** Each running session's repo and folder, and the branch last read there. */
const running = new Map<string, { repoPath: string; folder: string; branch: string | undefined }>();

/**
 * At a turn's end: re-reads the session's branch (Claude can switch branches during a turn), tells the window if it
 * changed, and saves the session's branch and age.
 */
async function turnEnded(sessionId: string): Promise<void> {
  const entry = running.get(sessionId);
  if (entry === undefined) return;
  const branch = await currentBranch(entry.folder);
  if (running.get(sessionId) !== entry) return;
  if (branch !== entry.branch) {
    entry.branch = branch;
    send(CHANNELS.branch, { sessionId, branch });
  }
  await saved?.turnEnded(sessionId, branch, Date.now());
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
      if (state === 'turn_ended') remember(turnEnded(sessionId));
    },
    prompt: (sessionId, text) => {
      send(CHANNELS.prompt, { sessionId, text });
      remember(saved?.prompted(sessionId, text, Date.now()));
    },
    exit: (exit) => {
      running.delete(exit.sessionId);
      send(CHANNELS.exit, exit);
      remember(saved?.exited(exit.sessionId, Date.now()));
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
    (v['folder'] === undefined || typeof v['folder'] === 'string') &&
    typeof v['cols'] === 'number' &&
    typeof v['rows'] === 'number'
  );
}

async function startSession(request: StartSessionRequest): Promise<StartSessionResult> {
  if (hooks === undefined) return { kind: 'failed', reason: 'The hook listener is not running.' };
  if (repos === undefined) return { kind: 'failed', reason: 'The repo list is not loaded.' };
  const place = await sessionFolder(repos, request.repoPath, request.folder);
  if (place.kind === 'refused') return { kind: 'failed', reason: place.reason };
  const started = await sessions.start({
    cwd: place.folder,
    cols: request.cols,
    rows: request.rows,
  });
  if (started.kind !== 'started') return started;
  running.set(started.sessionId, {
    repoPath: request.repoPath,
    folder: place.folder,
    branch: place.branch,
  });
  remember(
    saved?.started({
      id: started.sessionId,
      agent: adapter.id,
      repoPath: request.repoPath,
      folder: place.folder,
      branch: place.branch,
      startedAt: Date.now(),
    }),
  );
  return { ...started, folder: place.folder, branch: place.branch };
}

function isReopenRequest(value: unknown): value is ReopenSessionRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['sessionId'] === 'string' &&
    typeof v['cols'] === 'number' &&
    typeof v['rows'] === 'number'
  );
}

/** Reopens a saved session with the agent's resume, in its saved folder (sprint 1.5, P4). */
async function reopenSession(request: ReopenSessionRequest): Promise<StartSessionResult> {
  if (hooks === undefined) return { kind: 'failed', reason: 'The hook listener is not running.' };
  if (repos === undefined || saved === undefined) {
    return { kind: 'failed', reason: 'The saved sessions are not loaded.' };
  }
  const check = await checkReopen(
    {
      repos,
      saved,
      agent: adapter.id,
      running: (id) => running.has(id) || sessions.has(id),
      openElsewhere: (id) => adapter.openElsewhere(id),
    },
    request.sessionId,
  );
  if (check.kind === 'refused') return { kind: 'failed', reason: check.reason };
  const started = await sessions.start({
    cwd: check.folder,
    cols: request.cols,
    rows: request.rows,
    resumeId: check.session.id,
  });
  if (started.kind !== 'started') return started;
  running.set(started.sessionId, {
    repoPath: check.session.repoPath,
    folder: check.folder,
    branch: check.branch,
  });
  remember(
    saved.started({
      id: started.sessionId,
      agent: adapter.id,
      repoPath: check.session.repoPath,
      folder: check.folder,
      branch: check.branch,
      startedAt: Date.now(),
    }),
  );
  return { ...started, folder: check.folder, branch: check.branch };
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
    if (repos === undefined) return { kind: 'refused', reason: 'The repo list is not loaded.' };
    return addFromFolder(repos, folder);
  });
  ipcMain.handle(CHANNELS.removeRepo, async (event, path: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || repos === undefined) return false;
    // Not while a session runs in the repo's folder or one of its worktrees.
    if (sessions.runningIn(path) || [...running.values()].some((s) => s.repoPath === path)) {
      return false;
    }
    await repos.remove(path);
    remember(saved?.forgetRepo(path));
    return true;
  });
  ipcMain.handle(CHANNELS.setWorktrees, async (event, path: unknown, choice: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || !isWorktreeChoice(choice))
      return false;
    return repos?.setWorktrees(path, choice) ?? false;
  });
  ipcMain.handle(
    CHANNELS.worktreeOptions,
    async (event, path: unknown): Promise<WorktreeOptions | undefined> => {
      if (!fromOurWindow(event) || typeof path !== 'string' || repos === undefined)
        return undefined;
      return worktreeOptions(repos, path);
    },
  );
  ipcMain.handle(CHANNELS.checkWorktreeName, async (event, path: unknown, name: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || typeof name !== 'string') {
      return 'Bad request.';
    }
    if (repos === undefined) return 'The repo list is not loaded.';
    return checkWorktreeName(repos, path, name);
  });
  ipcMain.handle(
    CHANNELS.createWorktree,
    async (event, request: unknown): Promise<CreateWorktreeResult> => {
      if (!fromOurWindow(event) || !isCreateWorktreeRequest(request) || repos === undefined) {
        return { kind: 'refused', reason: 'Bad request.' };
      }
      return createWorktreeFor(repos, request);
    },
  );
  ipcMain.handle(CHANNELS.startSession, async (event, request: unknown) => {
    if (!fromOurWindow(event) || !isStartRequest(request)) {
      return { kind: 'failed', reason: 'Bad request.' };
    }
    return startSession(request);
  });
  ipcMain.handle(CHANNELS.reopenSession, async (event, request: unknown) => {
    if (!fromOurWindow(event) || !isReopenRequest(request)) {
      return { kind: 'failed', reason: 'Bad request.' };
    }
    return reopenSession(request);
  });
  ipcMain.handle(CHANNELS.stopSession, async (event, sessionId: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') return false;
    return confirmStop(sessionId);
  });
  ipcMain.handle(CHANNELS.listSessions, (event): SavedSessionList => {
    if (!fromOurWindow(event) || saved === undefined) return { sessions: [] };
    // Without the running ones: a reloaded window has lost those rows, and they can't be reopened while they run.
    const sessions = saved.list().filter((s) => !running.has(s.id));
    return saved.warning === undefined ? { sessions } : { sessions, warning: saved.warning };
  });
  ipcMain.handle(CHANNELS.forgetSession, async (event, sessionId: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string' || running.has(sessionId)) {
      return false;
    }
    await saved?.forget(sessionId);
    return true;
  });
  ipcMain.handle(CHANNELS.dismissReopen, async (event) => {
    if (!fromOurWindow(event)) return;
    await saved?.dismiss(running.keys());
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
  // Loaded before the window opens, so no session can start (and save) before what's on disk is read.
  const sessionStore = new SessionStore(join(app.getPath('userData'), 'sessions.json'));
  await sessionStore.load().then(
    () => {
      saved = sessionStore;
    },
    (error: unknown) => {
      // Without the file's contents, saving would write over them: run without remembering sessions.
      console.error('Canopy: could not load sessions.json:', error);
    },
  );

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
      // Sessions still running are remembered as open, to offer reopening next time (sprint 1.5).
      await saved?.closing(running.keys(), Date.now()).catch(() => undefined);
      await sessions.stopAll();
      await saved?.flush();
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
