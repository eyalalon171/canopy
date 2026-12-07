# 0019 — Links and drops in the terminals

- **Status:** Accepted (2026-12-07, maintainer)
- **Date:** 2026-12-07
- **Sprint / PR:** [2.9](../sprints/phase-2/sprint-2.9-terminal-links.md)

## Context

Claude's terminal and the shells show paths and URLs: the files Claude edited, the plans it wrote under
`~/.claude/plans/`, a pull request's link, a local server's address. Until 2.9 none of them could be clicked. And a
file reached Claude's prompt only by typing its path.

The terminals show output from programs Canopy runs, so the window is treated as untrusted (ADR 0007): whatever a link
lets it do, a script in it could do too. The window reads and writes only through named calls, naming a session and a
path inside its folder (ADRs 0013 and 0014). It never navigates. The editor opens only a session's folder, on *Open
in…* (ADR 0015).

The sprint's trial (2.9 Log, P1) found that Claude Code prints URLs as OSC 8 hyperlinks, even though Canopy drops
`TERM_PROGRAM` from its environment, and paths as plain text, a path with a space unquoted. xterm.js's own handler for
an OSC 8 link asks with a page `confirm` and then calls `window.open`. Claude's prompt turns a bracketed-pasted image
path into an image (`[Image #1]`); typed, the same path stays text.

The maintainer chose at the sprint's opening (2026-12-07): a path outside the session's folder opens in the *Open in…*
editor; links open on ⌘-click; a dropped file types its absolute path, escaped as macOS Terminal escapes it.

## Decision

- **A link opens only on ⌘-click** (Ctrl-click off macOS, as in VS Code's terminal). A plain click focuses and selects
  as before. The underline shows while the key is held, and a tooltip says what a click will do.
- **The window sends the text it found, never a resolved path.** Three named calls, each checked in main:
  - `resolveTerminalPath(session, text)`: main reads `text` as a path, absolute, `~` or `~/…` (the user's home), or
    relative to the session's folder, and follows links (`realpath`). Text over 4,096 characters or with a control
    character is nothing.
    - **Inside the session's folder**, a file or folder: its path relative to the folder, which *Files* then opens
      through ADR 0014's own calls and checks. Nothing under `.git`, as *Files* never shows it.
    - **Outside**, an existing regular file (not a folder, device or socket): only that it's one, and the editor's
      name. The window never learns the file's path.
    - Anything else, a missing file included: nothing, and the text isn't a link.
  - `openPathInEditor(session, text)`: main resolves `text` again, since the disk may have changed since the hover, and
    opens the resolved file in the chosen editor, as *Open in…* opens a folder: never through a shell (ADR 0015,
    amended). It refuses anything that isn't an existing regular file outside the folder.
  - `openLink(url)`: main parses the URL and hands it to the default browser (`shell.openExternal`) only when its
    scheme is `http` or `https` and it has a host. Every other scheme is refused: `file:`, `javascript:`, `data:`, an
    app's own. A click is a network call the user asks for, which the brief allows.
- **xterm.js's OSC 8 handler is replaced** with Canopy's: `http` and `https` go to `openLink`, `file://` URLs to the
  path calls above, and nothing else opens. No page dialog, and the window still never navigates (ADR 0007).
- **A drop types paths, and reads nothing.** A file dropped from the Finder gets its path from Electron
  (`webUtils.getPathForFile`, in the preload, which only reports the path of a file the user dropped). An entry dragged
  from *Files* carries its path. Since a session shows one tab at a time, a drop on a terminal's tab (*Claude* or a
  shell) types into that terminal and opens it (maintainer, 2026-12-07). The paths are escaped as macOS Terminal escapes them, separated by spaces, with one
  trailing space. They're sent as a paste (`term.paste`, bracketed when the program asked for it), through the same
  path as the user's keys, including the hold before a session's first output (T2-7). Neither the window nor main opens
  the file.
- `pnpm e1 checks` re-measures the paste behaviour after each Claude Code upgrade (`drop-paste`).

## Alternatives considered

- **Outside paths shown read-only in *Files*** — the file would be read into the window, which ADRs 0013 and 0014 keep
  to the session's folder. One click would need a read of anything on disk the user can read.
- **Outside paths as plain text** — no rule changes, but the plans Claude writes under `~/.claude/plans/` stay a
  copy-and-paste away.
- **Open on a plain click** — xterm.js's default. A click that only meant to focus the terminal or start a selection
  would open a browser or switch tabs.
- **Pass resolved paths to the window** — simpler to show where a link goes, but the window would learn the paths of
  files outside any session's folder.
- **xterm.js's web-links addon (MIT) for plain URLs** — tried first. Its links are always underlined, so they couldn't
  follow ⌘ as paths do. A pattern of a few lines finds them, with the same rule as paths.
- **Type a dropped path instead of pasting it** — Claude's prompt then keeps an image as text, where Terminal makes it
  an image.

## Consequences

- A script in the window could open any regular file the user can read in their editor, or any `http` or `https` URL
  in their browser. It can't read the file, run anything else, or open other schemes. Both are what a click on a link
  does anyway.
- A script in the window can learn whether a path names a regular file (one call), as anything that shows the user a
  link must. It can't learn more about it.
- Relative paths are read against the session's folder, so in a shell that has changed folder, they can miss.
- Main's rule is tested against a real filesystem and real links (`src/main/terminal-links.test.ts`); the window's
  finding of paths and URLs, and the escaping, by unit tests (`src/renderer/src/terminal-links.test.ts`); and the
  whole, end to end, through a shell with the browser and the editor stubbed (`e2e/terminal-links.spec.ts`).
