---
sprint: "2.9"
phase: 2
title: Terminal links
status: closed
planned:
opened: 2026-12-07
closed: 2026-12-07
branch: sprint-2.9-terminal-links
base: main
depends_on: []
touches:
  - src/renderer/src/terminal.ts
  - src/renderer/src/terminal-links.ts
  - src/renderer/src/terminal-linker.ts
  - src/renderer/src/TerminalPane.tsx
  - src/renderer/src/ShellPane.tsx
  - src/renderer/src/FilesPane.tsx
  - src/renderer/src/CodeEditor.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - src/main/terminal-links.ts
  - tools/e1-harness/src/
  - src/main/files.ts
  - src/main/index.ts
  - src/preload/index.ts
  - src/shared/api.ts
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
- [x] **P1a** **`pnpm e1 checks` gains `drop-paste`** (P6 depends on it; no turn, so no tokens): in a fresh session,
  an escaped path with a space, bracketed-pasted, shows in the prompt as typed; an image path, bracketed-pasted,
  becomes `[Image #N]`; the same image path typed stays text. Typed and cleared, never submitted. It passes on Claude
  Code 2.1.337.
- [x] **P2** **Paths are marked.** In Claude's terminal and the shells, text shaped like a file path (relative,
  absolute or `~/…`, optionally followed by `:line` or `:line:col`, without trailing punctuation or surrounding
  quotes and brackets) is underlined on hover while ⌘ is held (Ctrl off macOS). Only a path main resolves is a link.
  Claude prints paths as plain text and doesn't quote one with a space (P1), so such a path is found only when it's
  quoted or backslash-escaped. Its tooltip says what a ⌘-click will do ("⌘-click to open in Files", "… in VS Code").
  A plain click selects and focuses as before and opens nothing. OSC 8 links with a `file://` URI are treated the
  same way.
- [x] **P3** **A path inside the session's folder opens in *Files*.** A ⌘-click on a path inside the folder switches
  the session to its *Files* tab with the file open. With `:line` it's scrolled to that line with the cursor on it,
  and its parent folders in the tree are expanded. A folder opens expanded in the tree. A relative path is read
  against the session's folder. Main resolves the path under ADRs 0013 and 0014's rule, so a link through `..` or a
  symlink that leaves the folder isn't "inside". An open file with unsaved edits asks first, as opening another file
  from the tree does.
- [x] **P4** **A path outside opens in the editor.** A ⌘-click on a path that resolves outside the session's folder
  (absolute, `~/…`, or relative through `..`) opens that file in the *Open in…* editor chosen in Settings, never
  through a shell. Main resolves it again on the click and checks that it names an existing regular file (not a
  folder or a device). The window never reads the file, nor learns its path. With no editor found, or a path that
  fails the check, a short note says why and nothing runs. A `:line` suffix is dropped for the editor.
- [x] **P5** **Web links open in the browser.** A ⌘-click on an `http` or `https` URL (an OSC 8 link, as Claude prints
  them (P1); or plain text, as a shell prints them) opens it in the default browser. A new `CanopyApi` call hands it
  to main, which parses it and allows only `http:` and `https:` before `shell.openExternal`. Anything else (`file:`,
  `javascript:`, a custom scheme) is refused. xterm.js's default OSC 8 handler (`confirm` and `window.open`) is
  replaced, so no page dialog shows. The window still never navigates (ADR 0007).
- [x] **P6** **Dropping a file types its path.** Dropping one or more files from the Finder onto Claude's terminal or
  a shell types their absolute paths at the cursor, as macOS Terminal does: spaces and shell-special characters
  backslash-escaped, separated by spaces, with one trailing space. The paths come from Electron's
  `webUtils.getPathForFile` in the preload. The terminal shows it's a drop target while a file is over it. The
  drop is the user's own input, so it goes through the same path as their keys, including the hold before a
  session's first output (T2-7). It's sent as a paste (`term.paste`, bracketed when the program asked for it), so
  Claude turns a dropped image into `[Image #N]` as it does in Terminal (P1).
- [x] **P7** **Dragging from *Files* does the same, onto a tab.** A session shows one tab at a time, so *Files* and a
  terminal are never on screen together (found while building P7). A file or folder dragged from the *Files* tree and
  dropped on the *Claude* tab or a shell's tab types its absolute path into that terminal, the same way, and opens
  the tab (maintainer, 2026-12-07). A drop from the Finder on a tab does the same. A drag inside the tree still moves
  the item, as before.
- [x] **P8** **ADR 0019 — links and drops in the terminals.** What the window may hand to the machine from a
  terminal: URLs to the browser (`http`/`https` only, checked in main); paths inside the folder through the existing
  *Files* calls; files outside it to the editor (an existing regular file, never through a shell); dropped paths
  typed as input, never read. ADR 0015 gets a dated amendment, since the editor so far opened only the session's
  folder. Accepted (maintainer, 2026-12-07). The index lists it.
- [x] **P9** **The guide says how.** `docs/guide.md` covers ⌘-click on paths and links and dropping files onto a
  terminal or its tab.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:local` before the PR is marked ready; CI on the sprint PR
- [x] Unit: path detection in terminal text (relative, absolute, `~`, `:line:col`, trailing punctuation, quotes,
  brackets, URLs not taken as paths); Terminal-style escaping of dropped paths (`terminal-links.test.ts`)
- [x] Unit, against a real filesystem: main's path resolution (inside, outside, `..`, a symlink leaving the folder, a
  folder, a missing file, a device, `~`); the URL check (`http`, `https` allowed; `file`, `javascript`, a custom
  scheme, garbage refused) (`src/main/terminal-links.test.ts`)
- [x] Unit: `drop-paste` passes on the real run's fixture and fails when the paste behaviour changes
- [x] e2e, in a new `e2e/terminal-links.spec.ts`, through a shell tab (`printf` prints the text, so the fake `claude`
  needs no change): the tooltip on hover, and the underline only while the key is held; ⌘-click on a path inside the
  folder opens it in *Files* at its line, its folder expanded; on an outside path, a recording editor script gets
  the resolved file; on a URL, and on an OSC 8 `https` link, the stubbed `shell.openExternal` gets it once; an OSC 8
  `javascript:` link opens nothing; a plain click and a missing path open nothing; a drop on the shell types the
  escaped path; a real drag from *Files* onto the shell's tab opens it and types the path

### Manual verification
- [x] With the real `claude` in the hidden built app (type, read the screen, never submit): a dropped image becomes
  `[Image #1]`, a dropped path with spaces appears escaped (Log, 2026-12-07)
- [x] *Deferred until 2.9 and the sprints running beside it are on `main`* (maintainer, 2026-12-07): the
  maintainer ⌘-clicks a path Claude printed for a file it edited (opens in *Files* at the line), a
  `~/.claude/plans/…` path (opens in their editor) and a URL (opens in the browser), in Claude's tab and a shell
- [x] *Deferred, as above:* the maintainer drops a file with a space in its name from the Finder onto Claude's tab and onto a shell, and an
  image onto Claude's tab; and drags a file from *Files* onto the *Claude* tab

## Parallel work

Six other worktrees run at the same time (2026-12-07): sprints 5.1 plans-view, 1.6 lights-agents and 2.10
session-tabs, and tasks T2-16, T2-11 and T4-3. Suggested merge order: T2-11 → T4-3 → T2-16 → 1.6 → 2.9 → 5.1 → 2.10.

- **`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`:** 5.1 adds calls too. This sprint keeps its
  calls together in their own block; whoever merges second resolves.
- **`App.tsx`:** this sprint adds only the handler that opens a path in *Files*. 5.1 owns the sidebar and view
  placement, 2.10 the session's tab bar.
- **`FilesPane.tsx`, `CodeEditor.tsx`:** T2-16 adds a wrap toggle and 2.10 may change the tabs. This sprint adds
  opening a path at a line (`goTo`, `reveal`) and the drag data for P7.
- **The session's tab bar (`App.tsx`), 2.10's:** P7 adds drop handlers to the *Claude* tab and each shell's tab
  (`tabDropHandlers`, one spread each). 2.10 keeps them on whatever terminal tabs it builds.
- **`package.json`, `pnpm-lock.yaml`:** untouched in the end: the web-links addon was dropped (Log).
- **e2e:** tests go in a new `e2e/terminal-links.spec.ts`, with stubs set in that file. `e2e/app.ts` is 5.1's,
  `e2e/fake-agent/` is 1.6's.
- **`tools/e1-harness/src/`:** this sprint adds the `drop-paste` check; 1.6 may add a background-agent scenario.
  Each keeps its scenario in its own block.
- **ADRs:** a new ADR takes 0019 (5.1 has 0018). Amendments go in their own dated blocks.
- **Roadmap:** Phase 2 back to 🟡 (for 2.9 and 2.10). Otherwise only 2.9's rows and T2-12, T2-14, T2-17.
- Launching the built app uses a temporary `CANOPY_USER_DATA_DIR`, `CANOPY_HIDE_WINDOW=1` and no
  `ELECTRON_RENDERER_URL`, as `pnpm e2e` does.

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
- 2026-12-07 — opening committed; the coordinating session told of the new overlap with 1.6 in
  `tools/e1-harness/src/`.
- 2026-12-07 — **The web-links addon is dropped** (P5): its links are always underlined, so they couldn't follow ⌘ as
  paths do. Plain URLs are found by the same few-line pattern as paths (`terminal-links.ts`); OSC 8 links through
  xterm.js's `linkHandler`. No dependency is added, so `package.json` and the lockfile stay out of T2-11's and T4-3's
  way.
- 2026-12-07 — **Ctrl-click off macOS.** The Linux build has no ⌘; VS Code's terminal uses Ctrl-click there, so
  Canopy does too, and the tooltips name the key.
- 2026-12-07 — **Outside paths include relative ones through `..`** (P4): what matters is what main resolves (an
  existing regular file outside the folder), not how the path was spelled. ADR 0019 says so.
- 2026-12-07 — **P7 in today's layout:** a session shows one tab at a time, so a drag from *Files* had no terminal to
  land on. Asked: a drop on a terminal's tab types into it and opens it (maintainer, 2026-12-07), over spring-loaded
  tabs or deferring to 2.10.
- 2026-12-07 — Looked at in the hidden built app (screenshots, never committed): the tooltips name the right place,
  *Files* opens at the line after switching to another session and back, the drop outline shows. Found there: the
  underline never showed, because xterm.js calls a link's `hover` before it starts watching `decorations`; set just
  after, it does. The e2e test now checks the underline follows the key.
- 2026-12-07 — With the real `claude` (2.1.337) in the hidden built app, typed and never submitted: a drop of
  `dot.png` on Claude's tab showed `[Image #1]`; a drop of `notes dir/a file.md` then showed
  `[Image #1]/…/notes\ dir/a\ file.md` (Claude's image chip takes the trailing space, as it would in Terminal).
  Ctrl-U twice cleared the prompt.
- 2026-12-07 — `pnpm e1 checks --only paste`: `drop-paste` PASS. Its fixture keeps only the three marks it reads,
  the folder replaced with `<cwd>`.
- 2026-12-07 — `pnpm ci:local` passes with everything in (449 unit tests, 16 e2e).
- 2026-12-07 — Execution queue row renumbered #19 → #20 (maintainer, through the coordinating session: 1.6 keeps
  #19, 2.10 takes #21).
- 2026-12-07 — ADR 0019 and ADR 0015's amendment accepted (maintainer). The manual checks wait until 2.9 and the
  sprints beside it are on `main`, to be tested together (maintainer).
- 2026-12-07 — **Manual checks on `main`** (maintainer): all passed (T2-19), with every parallel sprint and task merged.

## Close

- **Outcome:** Claude's terminal and the shells mark file paths and web links. A ⌘-click (Ctrl off macOS) opens a path
  inside the session's folder in *Files* at its line, a file outside it in the *Open in…* editor, and an `http` or
  `https` link, OSC 8 or plain, in the browser. A plain click opens nothing. A file dropped on a terminal, or on its
  tab (how an entry from *Files* reaches one), types its escaped absolute path as a paste. Main resolves and checks
  everything (`src/main/terminal-links.ts`); the window finds candidates (`src/renderer/src/terminal-links.ts`,
  `terminal-linker.ts`). `pnpm e1 checks` gains `drop-paste`. The guide and README say how.
- **Tests:** `pnpm ci:local` passes after bringing `main` in (449 unit tests, 17 e2e, T2-16's `wrap.spec.ts`
  included). New: `src/main/terminal-links.test.ts`, `src/renderer/src/terminal-links.test.ts`, the `drop-paste`
  check's tests, `e2e/terminal-links.spec.ts`. `pnpm e1 checks --only paste` passes on Claude Code 2.1.337. CI on
  [#24](https://github.com/eyalalon171/canopy/pull/24) passed on `067786c`, macOS and Ubuntu
  ([run](https://github.com/eyalalon171/canopy/actions/runs/47792486430)). After 1.6 merged, `main` was brought in
  again (`71a6b16`, both sprints' harness additions kept): `pnpm ci:local` passes (471 unit tests, 19 e2e), and CI
  on demand passed on it, macOS and Ubuntu ([run](https://github.com/eyalalon171/canopy/actions/runs/47795063033)).
- **Manual verification:** with the real `claude` in the hidden built app, drops typed and read, never submitted
  (Log). The maintainer's checks are deferred until 2.9 and the sprints beside it are on `main` (T2-19).
- **ADRs written:** 0019 (links and drops in the terminals), accepted; 0015 amended (the editor opens a file from a
  terminal link), accepted.
- **Retro:**
  - Surprises: Claude Code prints URLs as OSC 8 links even with `TERM_PROGRAM` dropped, and xterm.js's default for
    them is a page `confirm`; P7 couldn't work as planned, since a session shows one tab at a time; the ⌘ underline
    never showed until the screenshot look, because xterm.js calls `hover` before it watches `decorations`.
  - Durable, applied: `/sprint-start`'s Plan step checks that both ends of a move between two parts of the window are
    on screen together; `CLAUDE.md`'s Toolchain says an e2e test of a hover or key-held effect asserts the effect in
    the DOM. `CLAUDE.md`'s product rules name ADR 0019 (the editor rule amended, and a links rule).
  - What went well: the trial at opening settled how drops must be sent before any code; the coordinating session's
    ownership notes kept the merge with T2-11, T2-16 and T4-3 to the roadmap alone.
- **Deferred:**
  - The maintainer's manual checks → T2-19 (Phase 2 Tasks).
  - A shell's paths read from its own folder after `cd` (OSC 7) → roadmap Deferred, with its trigger.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.9 terminal-links; T2-12, T2-14, T2-17
    change: 🟢
    rationale: plan done; ADR 0019 accepted
  - action: reshape
    target: 2.9 P7
    change: a drag from Files lands on a terminal's tab, which types the path and opens the tab
    rationale: a session shows one tab at a time, so Files and a terminal are never on screen together (maintainer)
  - action: add
    target: T2-19
    change: 2.9's manual checks, ⚪
    rationale: deferred to test with the parallel sprints on main (maintainer)
  - action: add
    target: Deferred
    change: a shell's paths read from its own folder after cd (OSC 7)
    rationale: the sprint's open question; paths printed after cd can miss
  ```
- **Next hint:** 2.10 session-tabs keeps `tabDropHandlers` on its terminal tabs; T2-19 once 1.6, 2.9, 5.1 and 2.10
  are on `main`.
