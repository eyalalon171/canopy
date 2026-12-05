/** Loads Monaco once, on first use (ADR 0012): the diff view (2.2) and the file editor (2.3) share it. */
import type * as Monaco from 'monaco-editor/editor/editor.api';

export type MonacoApi = typeof Monaco;

let loading: Promise<MonacoApi> | undefined;

export function loadMonaco(): Promise<MonacoApi> {
  loading ??= import('./monaco').then((module) => module.monaco);
  return loading;
}
