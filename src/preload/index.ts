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
  startSession: (request) =>
    ipcRenderer.invoke(CHANNELS.startSession, request) as ReturnType<CanopyApi['startSession']>,
  write: (sessionId, data) => {
    ipcRenderer.send(CHANNELS.write, sessionId, data);
  },
  resize: (sessionId, cols, rows) => {
    ipcRenderer.send(CHANNELS.resize, sessionId, cols, rows);
  },
  stopSession: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.stopSession, sessionId) as ReturnType<CanopyApi['stopSession']>,
  onData: (listener) => subscribe(CHANNELS.data, listener),
  onState: (listener) => subscribe(CHANNELS.state, listener),
  onPrompt: (listener) => subscribe(CHANNELS.prompt, listener),
  onExit: (listener) => subscribe(CHANNELS.exit, listener),
};

contextBridge.exposeInMainWorld('canopy', api);
