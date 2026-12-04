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
  pickRepo: () => ipcRenderer.invoke(CHANNELS.pickRepo) as ReturnType<CanopyApi['pickRepo']>,
  startSession: (request) =>
    ipcRenderer.invoke(CHANNELS.startSession, request) as ReturnType<CanopyApi['startSession']>,
  write: (sessionId, data) => {
    ipcRenderer.send(CHANNELS.write, sessionId, data);
  },
  resize: (sessionId, cols, rows) => {
    ipcRenderer.send(CHANNELS.resize, sessionId, cols, rows);
  },
  onData: (listener) => subscribe(CHANNELS.data, listener),
  onExit: (listener) => subscribe(CHANNELS.exit, listener),
  onHookEvent: (listener) => subscribe(CHANNELS.hookEvent, listener),
};

contextBridge.exposeInMainWorld('canopy', api);
