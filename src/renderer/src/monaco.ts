/**
 * Monaco as Canopy loads it (ADR 0012): imported only by `import('./monaco')`, the first time a diff is shown, so
 * the window's startup script stays small. The editor core, the features a read-only diff needs, and the basic
 * language definitions for colours (each language's rules load when a file of it is first shown). No language
 * services. Everything comes from the app's own files: the worker is bundled by Vite, nothing from a CDN.
 */
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/features/diffEditor/register';
import 'monaco-editor/features/codicon/register';
import 'monaco-editor/features/clipboard/register';
import 'monaco-editor/features/contextmenu/register';
import 'monaco-editor/features/find/register';
import 'monaco-editor/features/wordOperations/register';
import 'monaco-editor/features/readOnlyMessage/register';
import 'monaco-editor/languages/definitions/register.all';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';

self.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

export { monaco };
