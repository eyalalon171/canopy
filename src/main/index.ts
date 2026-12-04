/**
 * Canopy's main process: owns the window, the session PTYs and the hook socket. Security baseline in ADR 0007.
 */
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { app, BrowserWindow, dialog, ipcMain, session, type IpcMainInvokeEvent } from 'electron';

import { CHANNELS, type StartSessionRequest, type StartSessionResult } from '../shared/api';
import { defaultAdapter } from './agents';
import { findExecutable } from './find-executable';
import { listenForHooks, type HookListener } from './hook-listener';
import { PtySession } from './pty-session';
import { checkRepo } from './repos';

const sessions = new Map<string, PtySession>();
let window: BrowserWindow | undefined;
let hooks: HookListener | undefined;
const adapter = defaultAdapter();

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
function fromOurWindow(event: IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
  return window !== undefined && event.sender === window.webContents;
}

function send(channel: string, ...args: unknown[]): void {
  if (window !== undefined && !window.isDestroyed()) window.webContents.send(channel, ...args);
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
  const repo = await checkRepo(request.repoPath);
  if (repo.kind !== 'picked')
    return { kind: 'failed', reason: `${request.repoPath} isn't a git repository.` };
  const executable = await findExecutable(adapter.command);
  if (executable === undefined) {
    return {
      kind: 'failed',
      reason: `Couldn't find \`${adapter.command}\` on your PATH. Is ${adapter.name} installed?`,
    };
  }
  const sessionId = randomUUID();
  const launch = adapter.launch(sessionId, process.env);
  const pty = new PtySession(
    {
      file: executable,
      args: launch.args,
      cwd: repo.repo.path,
      env: { ...launch.env },
      cols: request.cols,
      rows: request.rows,
    },
    (data) => {
      send(CHANNELS.data, sessionId, data);
    },
  );
  sessions.set(sessionId, pty);
  void pty.exited.then(({ exitCode, signal }) => {
    sessions.delete(sessionId);
    send(CHANNELS.exit, { sessionId, exitCode, signal });
  });
  return { kind: 'started', sessionId };
}

function registerIpc(): void {
  ipcMain.handle(CHANNELS.pickRepo, async (event) => {
    if (!fromOurWindow(event) || window === undefined) return { kind: 'cancelled' };
    const picked = await dialog.showOpenDialog(window, {
      title: 'Add a repository',
      properties: ['openDirectory'],
    });
    const folder = picked.filePaths[0];
    if (picked.canceled || folder === undefined) return { kind: 'cancelled' };
    return checkRepo(folder);
  });
  ipcMain.handle(CHANNELS.startSession, async (event, request: unknown) => {
    if (!fromOurWindow(event) || !isStartRequest(request)) {
      return { kind: 'failed', reason: 'Bad request.' };
    }
    return startSession(request);
  });
  ipcMain.on(CHANNELS.write, (event, sessionId: unknown, data: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof data !== 'string') return;
    sessions.get(sessionId)?.write(data);
  });
  ipcMain.on(CHANNELS.resize, (event, sessionId: unknown, cols: unknown, rows: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') return;
    if (typeof cols !== 'number' || typeof rows !== 'number') return;
    sessions.get(sessionId)?.resize(cols, rows);
  });
}

async function killAll(): Promise<void> {
  await Promise.all([...sessions.values()].map((pty) => pty.kill()));
}

async function main(): Promise<void> {
  await app.whenReady();
  // No web permissions (camera, notifications from the page, …): the window only shows Canopy's own UI.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  const runDir = join(app.getPath('userData'), 'run');
  hooks = await listenForHooks(join(runDir, `hooks-${String(process.pid)}.sock`), (payload) => {
    const sessionId = adapter.sessionOf(payload);
    if (sessionId === undefined || !sessions.has(sessionId)) return;
    const eventName = payload['hook_event_name'];
    send(CHANNELS.hookEvent, {
      sessionId,
      eventName: typeof eventName === 'string' ? eventName : '?',
      receivedAt: Date.now(),
    });
  });
  await adapter.prepare({ runDir, socketPath: hooks.socketPath });

  registerIpc();
  window = createWindow();
  window.on('closed', () => {
    window = undefined;
  });
}

// Closing the window ends every session: Canopy owns their processes, and none may outlive it.
app.on('window-all-closed', () => {
  app.quit();
});

let quitting = false;
app.on('before-quit', (event) => {
  if (quitting) return;
  quitting = true;
  event.preventDefault();
  void killAll()
    .then(() => hooks?.close())
    .finally(() => {
      app.quit();
    });
});

void main();
