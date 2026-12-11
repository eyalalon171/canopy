/**
 * Untitled tabs across a restart (T2-33, ADR 0008 amended): main keeps each session's untitled tabs that have text,
 * by the session's id. As the window opens, what main kept goes back to each session's row once it's listed; after
 * that, each change to a session's untitled tabs is sent to main.
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { UntitledText } from '../../shared/api';
import { untitledTexts, withRestoredUntitled } from './files-view';
import { EMPTY_FILES, type FilesState } from './FilesPane';
import type { SessionEntry } from './model';

type FilesStates = Readonly<Record<string, FilesState>>;

export function useKeptUntitled(
  sessions: readonly SessionEntry[],
  filesStates: FilesStates,
  setFilesStates: Dispatch<SetStateAction<FilesStates>>,
): void {
  /** What main keeps for each session, as last loaded or sent, as JSON: a change is sent only when it differs. */
  const sent = useRef(new Map<string, string>());
  /** What main kept, by session id, until its row is listed. */
  const waiting = useRef(new Map<string, readonly UntitledText[]>());
  /** Main answered: until then nothing is sent, so nothing kept is dropped before it's back. */
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    void window.canopy.loadUntitled().then((kept) => {
      if (!live) return;
      for (const entry of kept) {
        sent.current.set(entry.sessionId, JSON.stringify(entry.tabs));
        waiting.current.set(entry.sessionId, entry.tabs);
      }
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);

  // Each kept session's tabs go back to its row once the row is listed (a saved session's, as Canopy starts). It stays
  // waiting until the row shows them, below: before that, its row has none, and sending that would drop them.
  useEffect(() => {
    if (!loaded || waiting.current.size === 0) return;
    const found = sessions.flatMap((entry) => {
      const tabs = entry.id === undefined ? undefined : waiting.current.get(entry.id);
      return tabs === undefined ? [] : [{ entry, tabs }];
    });
    if (found.length === 0) return;
    setFilesStates((all) => {
      const next = { ...all };
      for (const { entry, tabs } of found) {
        next[entry.key] = withRestoredUntitled(all[entry.key] ?? EMPTY_FILES, tabs);
      }
      return next;
    });
  }, [sessions, loaded, setFilesStates]);

  // A session's untitled tabs, sent to main as they change; not before what main kept is back in its row.
  useEffect(() => {
    if (!loaded) return;
    for (const entry of sessions) {
      if (entry.id === undefined) continue;
      const files = filesStates[entry.key];
      const kept = waiting.current.get(entry.id);
      if (kept !== undefined) {
        const back = kept.every((tab) => files?.tabs.some((open) => open.untitled === tab.number));
        if (!back) continue;
        waiting.current.delete(entry.id);
      }
      const tabs = untitledTexts(files);
      const text = JSON.stringify(tabs);
      if (text === (sent.current.get(entry.id) ?? '[]')) continue;
      sent.current.set(entry.id, text);
      void window.canopy.keepUntitled(entry.id, tabs);
    }
  }, [sessions, filesStates, loaded]);
}
