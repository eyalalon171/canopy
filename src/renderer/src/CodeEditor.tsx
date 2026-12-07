/**
 * One file in Monaco's editor (sprint 2.3, P3); ⌘S saves. Its text is the parent's when the file opens and each time
 * `load` changes (a reload from disk), replaced in place, keeping the scroll position; otherwise the editor's own.
 * Monaco loads on first use (ADR 0012).
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor/editor/editor.api';

import { currentLook, useEditorFontSize, useEditorWrap } from './appearance';
import { loadMonaco, type MonacoApi } from './load-monaco';

const BOM = '\uFEFF';

export interface CodeEditorProps {
  readonly path: string;
  readonly text: string;
  /** Changes when `text` comes from disk: only then does it replace the editor's (see `OpenFile.load`). */
  readonly load: number;
  readonly onChange: (text: string) => void;
  /** ⌘S, with the editor's text: React may not have rendered the last keystroke yet. */
  readonly onSave: (text: string) => void;
  /** Puts the cursor on this line and column, centred, once per `seq`: a terminal link's (sprint 2.9, P3). */
  readonly reveal?: { readonly line: number; readonly column: number; readonly seq: number };
}

export function CodeEditor({ path, text, load, onChange, onSave, reveal }: CodeEditorProps) {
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
      const model = created.getModel();
      created.dispose();
      model?.dispose();
      setEditor(undefined);
    };
  }, [monaco]);

  // Runs on open and on each load from disk, never for the editor's own edits coming back.
  useEffect(() => {
    if (monaco === undefined || editor === undefined) return;
    const text = latestText();
    const hasBom = text.startsWith(BOM);
    const body = hasBom ? text.slice(1) : text;
    const uri = monaco.Uri.from({ scheme: 'canopy-file', path: `/${path}` });
    const current = editor.getModel();
    if (current !== null && current.uri.toString() === uri.toString()) {
      if (bom.current === hasBom && current.getValue() === body) return;
      bom.current = hasBom;
      const view = editor.saveViewState();
      current.setValue(body);
      if (view !== null) editor.restoreViewState(view);
      return;
    }
    bom.current = hasBom;
    const model = monaco.editor.createModel(body, undefined, uri);
    editor.setModel(model);
    current?.dispose();
  }, [monaco, editor, path, load]);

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
