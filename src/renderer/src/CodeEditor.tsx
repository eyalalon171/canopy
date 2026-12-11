/**
 * One file in Monaco's editor (sprint 2.3, P3); ⌘S saves. Its text is the parent's when the file opens and each time
 * `load` changes (a reload from disk), replaced in place, keeping the scroll position; otherwise the editor's own.
 * Monaco loads on first use (ADR 0012).
 *
 * Each open file keeps its own Monaco model, and with it its undo history, and its scroll and cursor are kept when
 * another file shows (sprint 2.10, P7): the models outlive the editor, so leaving *Files* keeps them too, until the
 * file's tab closes (`forgetFile`).
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor/editor/editor.api';

import { currentLook, useEditorFontSize, useEditorWrap } from './appearance';
import { loadMonaco, type MonacoApi } from './load-monaco';

const BOM = '\uFEFF';

/** Per open file, by its model's URI: the `load` its text came from, its byte-order mark, and its view when hidden. */
const kept = new Map<
  string,
  { load: number; bom: boolean; view?: Monaco.editor.ICodeEditorViewState | null }
>();

/** A file's model URI: one per session (`scope`) and path. */
function uriOf(monaco: MonacoApi, scope: string, path: string): Monaco.Uri {
  return monaco.Uri.from({ scheme: 'canopy-file', authority: scope, path: `/${path}` });
}

/** Drops a closed tab's model, its undo history with it (sprint 2.10, P8). */
export function forgetFile(scope: string, path: string): void {
  void loadMonaco().then((monaco) => {
    const uri = uriOf(monaco, scope, path);
    kept.delete(uri.toString());
    monaco.editor.getModel(uri)?.dispose();
  });
}

export interface CodeEditorProps {
  /** The session the file is in: two sessions' files of the same path are different models. */
  readonly scope: string;
  readonly path: string;
  readonly text: string;
  /** Changes when `text` comes from disk: only then does it replace the editor's (see `OpenFile.load`). */
  readonly load: number;
  readonly onChange: (text: string) => void;
  /** ⌘S, with the editor's text: React may not have rendered the last keystroke yet. */
  readonly onSave: (text: string) => void;
  /** Puts the cursor on this line and column, centred, once per `seq`: a terminal link's (sprint 2.9, P3). */
  readonly reveal?: { readonly line: number; readonly column: number; readonly seq: number };
  /** The language to colour it as, when its path doesn't say: an untitled tab's Markdown (T2-33). */
  readonly language?: string;
}

export function CodeEditor({
  scope,
  path,
  text,
  load,
  onChange,
  onSave,
  reveal,
  language,
}: CodeEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const [monaco, setMonaco] = useState<MonacoApi>();
  const [editor, setEditor] = useState<Monaco.editor.IStandaloneCodeEditor>();
  const fontSize = useEditorFontSize();
  const wrap = useEditorWrap();
  const [failed, setFailed] = useState(false);
  // The latest callbacks, for Monaco's handlers, which are registered once.
  const save = useEffectEvent((value: string) => {
    onSave(value);
  });
  const change = useEffectEvent((value: string) => {
    onChange(value);
  });
  const latestText = useEffectEvent(() => text);
  // Monaco keeps a byte-order mark out of its text; it's put back on each change so a save writes it.
  const bom = useRef(false);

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
    const created = monaco.editor.create(container.current, {
      theme: 'vs-dark',
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontFamily: 'Menlo, Monaco, "SF Mono", monospace',
      fontSize: currentLook().editorFontSize,
      wordWrap: currentLook().editorWrap ? 'on' : 'off',
      // Monaco's own suggestions come from words in the file; with no language services they are noise.
      quickSuggestions: false,
      wordBasedSuggestions: 'off',
    });
    const value = () => (bom.current ? BOM : '') + created.getValue();
    created.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      save(value());
    });
    const changed = created.onDidChangeModelContent(() => {
      change(value());
    });
    setEditor(created);
    return () => {
      changed.dispose();
      // The model stays for when *Files* shows again; its view is kept with it.
      const model = created.getModel();
      const entry = model === null ? undefined : kept.get(model.uri.toString());
      if (entry !== undefined) entry.view = created.saveViewState();
      created.dispose();
      setEditor(undefined);
    };
  }, [monaco]);

  // Runs when a file shows and on each load from disk, never for the editor's own edits coming back.
  useEffect(() => {
    if (monaco === undefined || editor === undefined) return;
    const text = latestText();
    const hasBom = text.startsWith(BOM);
    const body = hasBom ? text.slice(1) : text;
    const uri = uriOf(monaco, scope, path);
    const key = uri.toString();
    const current = editor.getModel();
    const showing = current !== null && current.uri.toString() === key;
    if (!showing && current !== null) {
      const was = kept.get(current.uri.toString());
      if (was !== undefined) was.view = editor.saveViewState();
    }
    let model = monaco.editor.getModel(uri);
    const entry = kept.get(key);
    if (model === null || entry === undefined) {
      model?.dispose();
      model = monaco.editor.createModel(body, language, uri);
      kept.set(key, { load, bom: hasBom });
    } else if (entry.load !== load) {
      // From disk: replaced in place, keeping the view.
      entry.load = load;
      entry.bom = hasBom;
      if (model.getValue() !== body) {
        if (showing) {
          const view = editor.saveViewState();
          model.setValue(body);
          if (view !== null) editor.restoreViewState(view);
        } else {
          model.setValue(body);
        }
      }
    }
    bom.current = kept.get(key)?.bom ?? hasBom;
    if (!showing) {
      editor.setModel(model);
      const view = kept.get(key)?.view;
      if (view !== undefined && view !== null) editor.restoreViewState(view);
      editor.focus();
    }
  }, [monaco, editor, scope, path, load, language]);

  // After the text is in (the effect above), a terminal link's line, once.
  const revealed = useRef<number>(undefined);
  const line = reveal?.line;
  const column = reveal?.column;
  const seq = reveal?.seq;
  useEffect(() => {
    if (editor === undefined || line === undefined || seq === undefined) return;
    if (revealed.current === seq) return;
    revealed.current = seq;
    const position = { lineNumber: line, column: column ?? 1 };
    editor.setPosition(position);
    editor.revealPositionInCenter(position);
    editor.focus();
  }, [editor, path, load, line, column, seq]);

  // Settings' editor font size, applied to an open editor (sprint 2.4, P6).
  useEffect(() => {
    editor?.updateOptions({ fontSize });
  }, [editor, fontSize]);

  // Settings' *Wrap long lines* (T2-16), at the editor's width.
  useEffect(() => {
    editor?.updateOptions({ wordWrap: wrap ? 'on' : 'off' });
  }, [editor, wrap]);
  return (
    <div className="code-view" data-loaded={editor !== undefined}>
      {failed && <p className="changes-message">Couldn’t load the editor.</p>}
      <div className="diff-editor" ref={container} />
    </div>
  );
}
