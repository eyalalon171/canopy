---
sprint: "2.9"
phase: 2
title: Terminal links
status: in-progress
planned:
opened: 2026-12-07
closed:
branch: sprint-2.9-terminal-links
base: main
depends_on: []
touches:
  - src/renderer/src/terminal.ts
  - src/renderer/src/terminal-links.ts
  - src/renderer/src/TerminalPane.tsx
  - src/renderer/src/ShellPane.tsx
  - src/renderer/src/FilesPane.tsx
  - src/renderer/src/CodeEditor.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - src/main/terminal-links.ts
  - tools/e1-harness/src/
  - src/main/editor.ts
  - src/main/index.ts
  - src/preload/index.ts
  - src/shared/api.ts
  - package.json
  - pnpm-lock.yaml
  - e2e/terminal-links.spec.ts
  - docs/adr/
  - docs/guide.md
issues: []
---

# Sprint 2.9 — Terminal links

- **Phase:** 2 — Workspace
- **Artifact:** Claude's terminal and the shells mark file paths and web links. A ⌘-click opens a path inside the
  session's folder in *Files*, a path outside it in the *Open in…* editor, and an `http`/`https` link in the default
  browser. A file dropped from the Finder or dragged from *Files* onto a terminal types its path at the cursor.
  ADR 0019 sets out what the window may hand to the machine this way.
- **Goal:** what a terminal shows (a file Claude edited, a plan it wrote, a URL it printed) opens with one click, and
  a file reaches Claude's prompt with one drag.
- **Seed:** roadmap T2-12, T2-14 and T2-17 (maintainer, 2026-12-06 and 2026-12-07). Choices at opening (maintainer,
  2026-12-07): (a) a path outside the folder opens in the editor; links open on ⌘-click; a dropped file is typed
  absolute, escaped as Terminal escapes it; a drag from *Files* counts as a drop.

## Plan

- [x] **P1** **Trial: how Claude prints paths and links.** One short Haiku turn in a PTY with Canopy's environment
  (no `TERM_PROGRAM`) records whether Claude Code prints file paths and URLs as plain text or as OSC 8 hyperlinks,
  and in what form (relative, absolute, `~/…`, `path:line`, `path:line:col`, wrapped across lines). It also records
  what Claude's prompt does with a dropped path pasted with and without bracketed paste (an image path, one with
  spaces), checked by typing and reading the screen, never submitting. The Log keeps the findings. If the plan comes
  to depend on one of them, `pnpm e1 checks` gains a check for it in this sprint.
- [ ] **P1a** **`pnpm e1 checks` gains `drop-paste`** (P6 depends on it; no turn, so no tokens): in a fresh session,
  an escaped path with a space, bracketed-pasted, shows in the prompt as typed; an image path, bracketed-pasted,
  becomes `[Image #N]`; the same image path typed stays text. Typed and cleared, never submitted. It passes on Claude
  Code 2.1.337.
- [ ] **P2** **Paths are marked.** In Claude's terminal and the shells, text shaped like a file path (relative,
  absolute or `~/…`, optionally followed by `:line` or `:line:col`, without trailing punctuation or surrounding
  quotes and brackets) is underlined on hover while ⌘ is held. Claude prints paths as plain text and doesn't quote
  one with a space (P1), so such a path is found only when it's quoted or backslash-escaped. Its tooltip says what a ⌘-click will do ("Open in
  Files", "Open in VS Code"). A plain click selects and focuses as before and opens nothing. OSC 8 links with a
  `file://` URI are treated the same way.
- [ ] **P3** **A path inside the session's folder opens in *Files*.** A ⌘-click on a path inside the folder switches
  the session to its *Files* tab with the file open. With `:line` it's scrolled to that line with the cursor on it,
  and its parent folders in the tree are expanded. A folder opens expanded in the tree. A relative path is read
  against the session's folder. Main resolves the path under ADRs 0013 and 0014's rule, so a link through `..` or a
  symlink that leaves the folder isn't "inside". An open file with unsaved edits asks first, as opening another file
  from the tree does.
- [ ] **P4** **A path outside opens in the editor.** A ⌘-click on an absolute or `~/…` path outside the session's
  folder opens that file in the *Open in…* editor chosen in Settings, never through a shell. Main checks that the
  path is absolute after expanding `~` and names an existing regular file (not a folder or a device). The window
  never reads the file. With no editor found, or a path that fails the check, a short note in the pane says why and
  nothing runs. A `:line` suffix is dropped for the editor.
- [ ] **P5** **Web links open in the browser.** A ⌘-click on an `http` or `https` URL (an OSC 8 link, as Claude prints
  them (P1); or plain text, as a shell prints them, found by xterm.js's web-links addon, MIT) opens it in the default
  browser. A new `CanopyApi` call hands it to main, which
  parses it and allows only `http:` and `https:` before `shell.openExternal`. Anything else (`file:`, `javascript:`,
  a custom scheme) is refused. xterm.js's default OSC 8 handler (`confirm` and `window.open`) is replaced, so no page
  dialog shows. The window still never navigates (ADR 0007).
- [ ] **P6** **Dropping a file types its path.** Dropping one or more files from the Finder onto Claude's terminal or
  a shell types their absolute paths at the cursor, as macOS Terminal does: spaces and shell-special characters
  backslash-escaped, separated by spaces, with one trailing space. The paths come from Electron's
  `webUtils.getPathForFile` in the preload. The terminal shows it's a drop target while a file is over it. The
  drop is the user's own input, so it goes through the same path as their keys, including the hold before a
  session's first output (T2-7). It's sent as a paste (`term.paste`, bracketed when the program asked for it), so
  Claude turns a dropped image into `[Image #N]` as it does in Terminal (P1).
- [ ] **P7** **Dragging from *Files* does the same.** A file or folder dragged from the *Files* tree and dropped onto
  a terminal types its absolute path the same way. A drag inside the tree still moves the item, as before.
- [ ] **P8** **ADR 0019 — links and drops in the terminals.** What the window may hand to the machine from a
  terminal: URLs to the browser (`http`/`https` only, checked in main); paths inside the folder through the existing
  *Files* calls; files outside it to the editor (absolute, an existing regular file, never through a shell); dropped
  paths typed as input, never read. ADR 0015 gets a dated amendment, since the editor so far opened only the
  session's folder. Proposed, then Accepted by the maintainer in this sprint. The index lists it.
- [ ] **P9** **The guide says how.** `docs/guide.md` covers ⌘-click on paths and links and dropping files onto a
  terminal.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:local` before the PR is marked ready; CI on the sprint PR
- [ ] Unit: path detection in terminal text (relative, absolute, `~`, `:line:col`, trailing punctuation, quotes,
  brackets, URLs not taken as paths); Terminal-style escaping of dropped paths
- [ ] Unit, against a real filesystem: main's path resolution (inside, outside, `..`, a symlink leaving the folder, a
  folder, a missing file, a device, `~`); the URL check (`http`, `https` allowed; `file`, `javascript`, a custom
  scheme, garbage refused); the editor's launch for a file
- [ ] e2e, in a new `e2e/terminal-links.spec.ts`, through a shell tab (`echo` prints the text, so the fake `claude`
  needs no change): ⌘-click on a path inside the folder opens it in *Files* at its line; on an outside path, the
  editor launch is stubbed and called with the file; on a URL, `shell.openExternal` is stubbed and called once; a
  plain click opens nothing; a drag from *Files* onto the shell types the escaped path

### Manual verification
- [ ] With the real `claude` in the hidden built app (type, read the screen, never submit): a dropped path, with
  spaces, appears in Claude's prompt as P1 says it should
- [ ] The maintainer ⌘-clicks a path Claude printed for a file it edited (opens in *Files* at the line), a
  `~/.claude/plans/…` path (opens in their editor) and a URL (opens in the browser), in Claude's tab and a shell
- [ ] The maintainer drops a file with a space in its name from the Finder onto Claude's tab and onto a shell, and an
  image onto Claude's tab

## Parallel work

Six other worktrees run at the same time (2026-12-07): sprints 5.1 plans-view, 1.6 lights-agents and 2.10
session-tabs, and tasks T2-16, T2-11 and T4-3. Suggested merge order: T2-11 → T4-3 → T2-16 → 1.6 → 2.9 → 5.1 → 2.10.

- **`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`:** 5.1 adds calls too. This sprint keeps its
  calls together in their own block; whoever merges second resolves.
- **`App.tsx`:** this sprint adds only the handler that opens a path in *Files*. 5.1 owns the sidebar and view
  placement, 2.10 the session's tab bar.
- **`FilesPane.tsx`:** T2-16 adds a wrap toggle and 2.10 may change the tabs. This sprint adds opening at a line and
  revealing a path, and the drag data for P7.
- **`package.json`:** only dependencies (`@xterm/addon-web-links`). T4-3 changes scripts. **`pnpm-lock.yaml`:**
  T2-11 merges first; re-run `pnpm install` after it.
- **e2e:** tests go in a new `e2e/terminal-links.spec.ts`, with stubs set in that file. `e2e/app.ts` is 5.1's,
  `e2e/fake-agent/` is 1.6's.
- **`tools/e1-harness/src/`:** this sprint adds the `drop-paste` check; 1.6 may add a background-agent scenario.
  Each keeps its scenario in its own block.
- **ADRs:** a new ADR takes 0019 (5.1 has 0018). Amendments go in their own dated blocks.
- **Roadmap:** Phase 2 back to 🟡 (for 2.9 and 2.10). Otherwise only 2.9's rows and T2-12, T2-14, T2-17.
- Launching the built app uses a temporary `CANOPY_USER_DATA_DIR`, `CANOPY_HIDE_WINDOW=1` and no
  `ELECTRON_RENDERER_URL`, as `pnpm e2e` does.

## Open questions

- Paths printed in a shell after `cd` are read against the session's folder, so they can miss. Is it worth tracking
  the shell's directory (OSC 7, if the user's shell sends it)? Left out unless the maintainer hits it.

## Log

- 2026-12-07 — opened; seed: roadmap T2-12, T2-14, T2-17. At opening the maintainer chose: (a) outside paths open in
  the *Open in…* editor; ⌘-click; dropped paths absolute and escaped as Terminal does; drags from *Files* included.
  Canopy drops `TERM_PROGRAM` from the session's environment (`hooks.ts`), so Claude Code likely prints plain text
  rather than OSC 8 links. P1 checks.
- 2026-12-07 — P1 trial (Claude Code 2.1.337, Haiku, one turn, in a PTY with Canopy's environment: no
  `TERM_PROGRAM`). **URLs come as OSC 8 links** despite that: a reply's `https://example.com/docs?q=1` arrived as
  `ESC]8;id=…;https://example.com/docs?q=1 BEL` around the text, and so did the trust screen's docs link. xterm.js's
  default handler for these (a page `confirm`, then `window.open`) is what a click reaches today, so P5 replaces it.
  **File paths are plain text** (`src/x.ts:1`, `~/.claude/plans/demo.md`, an absolute path), never OSC 8 or
  `file://`, and a path with a space is printed unquoted. The Read tool shows `Read 1 file`, with no path. **Drops:**
  bracketed paste is on (`ESC[?2004h`). An escaped path with a space stays as text, typed or pasted. An image path
  becomes `[Image #1]` only when bracketed-pasted; typed, it stays a path. So P6 pastes, and P1a checks it after
  upgrades.

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
  ```yaml
  - action:
    target:
    change:
    rationale:
  ```
- **Next hint:**
