# 0002 — Electron and TypeScript

- **Status:** Accepted
- **Date:** 2026-12-04
- **Sprint / PR:** 0.1 foundation; brief decision 7

## Context

Canopy hosts several interactive terminals (one per Claude Code session, plus shell terminals), a code editor, a file
tree and a git panel, and needs native notifications and a Dock badge. It targets macOS first, then Linux. It is open
source and should be easy to contribute to.

## Decision

Canopy is an **Electron** app written in **TypeScript**, using the same building blocks as VS Code:

- **node-pty** for the pseudo-terminals Canopy owns (it starts every session, brief decision 2);
- **xterm.js** to render them;
- **Monaco** for the editor.

## Alternatives considered

- **Tauri (Rust + system webview)** — smaller binaries and lower memory, but PTY and process code would be in Rust,
  the macOS webview is WebKit (less tested with xterm.js and Monaco), and fewer contributors know both stacks.
- **Local web app in a browser tab** — easiest to start, but no native notifications, Dock badge or window
  management, and a local server to secure.
- **Native Swift app** — best macOS integration, but no Linux and no reuse of VS Code's components.

## Consequences

- Memory: Electron's baseline is a few hundred MB; the success measure is under 800 MB with 4 sessions (brief).
- node-pty is a native module: builds need a toolchain per platform and Electron-ABI rebuilds; CI adds macOS when the
  app lands (Phase 1).
- Revisit if the memory measure can't be met, or if Electron's security model gets in the way of hosting terminals.
