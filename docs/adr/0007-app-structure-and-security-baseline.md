# 0007 — App structure: React, electron-vite, and a sandboxed window

- **Status:** Accepted
- **Date:** 2026-12-04
- **Sprint / PR:** [1.1](../sprints/phase-1/sprint-1.1-shell.md), maintainer's choices at Phase 1 planning

## Context

[ADR 0002](0002-electron-and-typescript.md) chose Electron and TypeScript. Phase 1 needs a UI framework for the
window, a build setup for Electron's three parts (main process, preload, window), and rules for what the window may
do. The window shows terminals whose output comes from programs Canopy runs, so it must not be able to reach the
machine except through what Canopy offers.

## Decision

- **React** for the window's UI: the framework most contributors know, with mature wrappers for xterm.js and Monaco.
- **electron-vite** to build and run all three parts (Vite underneath; hot reload in `pnpm dev`). Packaging is added
  in Phase 4 (electron-builder or similar).
- **Layout:** `src/main/` (main process), `src/preload/`, `src/renderer/` (React), `src/shared/` (types both sides
  use). Agent-specific code in `src/main/agents/<agent>/` (ADR 0004).
- **Security baseline**, for every window:
  - `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; the preload is CommonJS because a sandboxed
    preload must be.
  - The window reaches the main process only through `window.canopy` (`src/shared/api.ts`): named IPC channels,
    each handler checking that the call came from Canopy's own window and that its arguments have the right types.
  - No remote content: the window loads only Canopy's own files (the Vite dev server in `pnpm dev`); navigation and
    new windows are refused; a Content-Security-Policy allows only the app's own scripts.
  - Web permission requests (camera, notifications from the page, …) are refused. Native notifications come from the
    main process (sprint 1.3).

## Alternatives considered

- **Svelte** — less code, but fewer contributors and ready-made wrappers.
- **No framework** — smallest, but Phase 2's workspace would need our own component plumbing.
- **Electron Forge** — official and complete, but heavier and more opinionated; its Vite support has lagged.
- **`nodeIntegration` in the window** — simpler wiring, but any script injected into the page would own the machine.

## Consequences

- A capability the window needs is added to `CanopyApi` and validated in main, never by loosening the baseline.
- React's rules of hooks are enforced by `eslint-plugin-react-hooks`.
- Revisit electron-vite if it falls behind Electron or Vite releases.
