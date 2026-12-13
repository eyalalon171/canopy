/**
 * A changed file's diff in Monaco's diff view, read-only (sprint 2.2, P4). Monaco loads the first time one is shown
 * (ADR 0012). New text for the same row updates in place and keeps the scroll position (P5).
 */
import { useEffect, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor/editor/editor.api';

import type { ChangeGroup } from '../../shared/api';
import { currentLook, useEditorFontSize } from './appearance';
import { loadMonaco, type MonacoApi } from './load-monaco';

/**
 * Each side's model address: the file's path gives the language; the side and group keep them apart. The group is a
 * list's group, or `commit-<hash>` for a commit's file (sprint 2.5).
 */
function uriOf(monaco: MonacoApi, side: string, group: string, path: string): Monaco.Uri {
  return monaco.Uri.from({ scheme: 'canopy-diff', authority: side, path: `/${group}/${path}` });
}

export interface DiffViewProps {
  /** A list's group, `commit-<hash>` for a file in a commit (sprint 2.5), or `setup-<tab>` for a setup ask (T5-63). */
  readonly group: ChangeGroup | `commit-${string}` | `setup-${string}`;
  readonly path: string;
  readonly original: string;
  readonly modified: string;
  /** Hide changes only in leading or trailing whitespace (maintainer, 2026-12-05: the default). */
  readonly ignoreWhitespace: boolean;
}

export function DiffView({ group, path, original, modified, ignoreWhitespace }: DiffViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const [monaco, setMonaco] = useState<MonacoApi>();
  const [editor, setEditor] = useState<Monaco.editor.IStandaloneDiffEditor>();
  const fontSize = useEditorFontSize();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    loadMonaco().then(
      (loaded) => {
        if (live) setMonaco(loaded);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (monaco === undefined || container.current === null) return;
    const diff = monaco.editor.createDiffEditor(container.current, {
      theme: 'vs-dark',
      readOnly: true,
      originalEditable: false,
      domReadOnly: true,
      automaticLayout: true,
      // Side by side, and one column when narrower than 900 px (trial 2026-12-05).
      renderSideBySide: true,
      useInlineViewWhenSpaceIsLimited: true,
      renderSideBySideInlineBreakpoint: 900,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      renderOverviewRuler: true,
      fontFamily: 'Menlo, Monaco, "SF Mono", monospace',
      fontSize: currentLook().editorFontSize,
      contextmenu: true,
    });
    setEditor(diff);
    return () => {
      const models = diff.getModel();
      diff.dispose();
      models?.original.dispose();
      models?.modified.dispose();
      setEditor(undefined);
    };
  }, [monaco]);

  useEffect(() => {
    editor?.updateOptions({ ignoreTrimWhitespace: ignoreWhitespace });
  }, [editor, ignoreWhitespace]);

  useEffect(() => {
    if (monaco === undefined || editor === undefined) return;
    const current = editor.getModel();
    const modifiedUri = uriOf(monaco, 'modified', group, path);
    if (current !== null && current.modified.uri.toString() === modifiedUri.toString()) {
      // The same row, read again: change only what changed, and keep where the user was.
      if (current.original.getValue() === original && current.modified.getValue() === modified) {
        return;
      }
      const view = editor.saveViewState();
      current.original.setValue(original);
      current.modified.setValue(modified);
      if (view !== null) editor.restoreViewState(view);
      return;
    }
    const next = {
      original: monaco.editor.createModel(
        original,
        undefined,
        uriOf(monaco, 'original', group, path),
      ),
      modified: monaco.editor.createModel(modified, undefined, modifiedUri),
    };
    editor.setModel(next);
    current?.original.dispose();
    current?.modified.dispose();
  }, [monaco, editor, group, path, original, modified]);

  // Settings' editor font size, applied to an open editor (sprint 2.4, P6).
  useEffect(() => {
    editor?.updateOptions({ fontSize });
  }, [editor, fontSize]);
  return (
    <div className="diff-view" data-loaded={editor !== undefined}>
      {failed && <p className="changes-message">Couldn’t load the diff view.</p>}
      <div className="diff-editor" ref={container} />
    </div>
  );
}
