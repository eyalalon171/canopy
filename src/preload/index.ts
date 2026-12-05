/** Exposes `window.canopy` (shared/api.ts) and nothing else. Runs sandboxed (ADR 0007). */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

import { CHANNELS, type CanopyApi } from '../shared/api';

/** Main sends exactly the arguments each listener type declares (main/index.ts). */
function subscribe(channel: string, listener: (...args: never[]) => void) {
  const wrapped = (_event: IpcRendererEvent, ...args: unknown[]): void => {
    (listener as (...a: unknown[]) => void)(...args);
  };
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.off(channel, wrapped);
  };
}

const api: CanopyApi = {
  listRepos: () => ipcRenderer.invoke(CHANNELS.listRepos) as ReturnType<CanopyApi['listRepos']>,
  pickRepo: () => ipcRenderer.invoke(CHANNELS.pickRepo) as ReturnType<CanopyApi['pickRepo']>,
  removeRepo: (path) =>
    ipcRenderer.invoke(CHANNELS.removeRepo, path) as ReturnType<CanopyApi['removeRepo']>,
  setWorktrees: (repoPath, choice) =>
    ipcRenderer.invoke(CHANNELS.setWorktrees, repoPath, choice) as ReturnType<
      CanopyApi['setWorktrees']
    >,
  worktreeOptions: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.worktreeOptions, repoPath) as ReturnType<
      CanopyApi['worktreeOptions']
    >,
  checkWorktreeName: (repoPath, name) =>
    ipcRenderer.invoke(CHANNELS.checkWorktreeName, repoPath, name) as ReturnType<
      CanopyApi['checkWorktreeName']
    >,
  createWorktree: (request) =>
    ipcRenderer.invoke(CHANNELS.createWorktree, request) as ReturnType<CanopyApi['createWorktree']>,
  startSession: (request) =>
    ipcRenderer.invoke(CHANNELS.startSession, request) as ReturnType<CanopyApi['startSession']>,
  reopenSession: (request) =>
    ipcRenderer.invoke(CHANNELS.reopenSession, request) as ReturnType<CanopyApi['reopenSession']>,
  write: (sessionId, data) => {
    ipcRenderer.send(CHANNELS.write, sessionId, data);
  },
  resize: (sessionId, cols, rows) => {
    ipcRenderer.send(CHANNELS.resize, sessionId, cols, rows);
  },
  stopSession: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.stopSession, sessionId) as ReturnType<CanopyApi['stopSession']>,
  listSessions: () =>
    ipcRenderer.invoke(CHANNELS.listSessions) as ReturnType<CanopyApi['listSessions']>,
  forgetSession: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.forgetSession, sessionId) as ReturnType<CanopyApi['forgetSession']>,
  dismissReopen: () =>
    ipcRenderer.invoke(CHANNELS.dismissReopen) as ReturnType<CanopyApi['dismissReopen']>,
  onData: (listener) => subscribe(CHANNELS.data, listener),
  onState: (listener) => subscribe(CHANNELS.state, listener),
  onPrompt: (listener) => subscribe(CHANNELS.prompt, listener),
  onBranch: (listener) => subscribe(CHANNELS.branch, listener),
  onExit: (listener) => subscribe(CHANNELS.exit, listener),
  openShell: (request) =>
    ipcRenderer.invoke(CHANNELS.openShell, request) as ReturnType<CanopyApi['openShell']>,
  writeShell: (shellId, data) => {
    ipcRenderer.send(CHANNELS.writeShell, shellId, data);
  },
  resizeShell: (shellId, cols, rows) => {
    ipcRenderer.send(CHANNELS.resizeShell, shellId, cols, rows);
  },
  closeShell: (shellId, label) =>
    ipcRenderer.invoke(CHANNELS.closeShell, shellId, label) as ReturnType<CanopyApi['closeShell']>,
  onShellData: (listener) => subscribe(CHANNELS.shellData, listener),
  onShellExit: (listener) => subscribe(CHANNELS.shellExit, listener),
  onShellProgram: (listener) => subscribe(CHANNELS.shellProgram, listener),
  onMenu: (listener) => subscribe(CHANNELS.menu, listener),
  onUsage: (listener) => subscribe(CHANNELS.usage, listener),
  onLimits: (listener) => subscribe(CHANNELS.limits, listener),
  hasVsCode: () => ipcRenderer.invoke(CHANNELS.hasVsCode) as ReturnType<CanopyApi['hasVsCode']>,
  openInVsCode: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.openInVsCode, sessionId) as ReturnType<CanopyApi['openInVsCode']>,
  listChanges: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.listChanges, sessionId) as ReturnType<CanopyApi['listChanges']>,
  fileDiff: (request) =>
    ipcRenderer.invoke(CHANNELS.fileDiff, request) as ReturnType<CanopyApi['fileDiff']>,
  listFolder: (sessionId, path) =>
    ipcRenderer.invoke(CHANNELS.listFolder, sessionId, path) as ReturnType<CanopyApi['listFolder']>,
  readFile: (sessionId, path) =>
    ipcRenderer.invoke(CHANNELS.readFile, sessionId, path) as ReturnType<CanopyApi['readFile']>,
  saveFile: (request) =>
    ipcRenderer.invoke(CHANNELS.saveFile, request) as ReturnType<CanopyApi['saveFile']>,
  changeFile: (change) =>
    ipcRenderer.invoke(CHANNELS.changeFile, change) as ReturnType<CanopyApi['changeFile']>,
  askUnsaved: (name) =>
    ipcRenderer.invoke(CHANNELS.askUnsaved, name) as ReturnType<CanopyApi['askUnsaved']>,
  setUnsaved: (names) => {
    ipcRenderer.send(CHANNELS.setUnsaved, names);
  },
  popupMenu: (items) =>
    ipcRenderer.invoke(CHANNELS.popupMenu, items) as ReturnType<CanopyApi['popupMenu']>,
};

contextBridge.exposeInMainWorld('canopy', api);
