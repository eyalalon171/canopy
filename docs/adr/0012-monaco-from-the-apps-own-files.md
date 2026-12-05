# 0012 — Monaco, from the app's own files

- **Status:** Accepted (2026-12-05, maintainer)
- **Date:** 2026-12-05
- **Sprint / PR:** [2.2](../sprints/phase-2/sprint-2.2-changes.md)

## Context

The brief (decision 7) names Monaco as the editor of Canopy's workspace: the *Changes* tab (2.2) shows each file's
diff in it, and the file editor (2.3) will use it too. Monaco is large, and its usual setup in React,
`@monaco-editor/react`, loads it from a CDN by default. The window is sandboxed (ADR 0007): it loads only Canopy's
own files, and its Content-Security-Policy allows only the app's own scripts. Nothing may leave the machine.

A trial while planning 2.2 (`monaco-editor` 0.58.0 in the built app's sandboxed window, sprint Log) found:

- Under today's CSP, Monaco's diff view, its editor worker and its icon font load from the app's own files, with no
  violation or page error.
- Side by side at 1440 px, and one column by itself when narrower (`useInlineViewWhenSpaceIsLimited`).
- With every feature and language registered, the window's script grew from ~1.1 MB to ~8 MB, and the window used
  ~84 MB more with one diff open.

## Decision

- **Package:** `monaco-editor` (MIT), pinned to an exact version (0.58.0), in `dependencies`. Upgrades are deliberate.
- **Only what viewing needs** (`src/renderer/src/monaco.ts`): the editor core (`editor/editor.api`), the diff editor,
  clipboard, context menu, find, word operations, the read-only message and the icon font, and the basic language
  definitions (Monarch rules for colours; each language's rules load when a file of it is first shown). **No language
  services** (TypeScript, JSON, CSS, HTML): they add workers and size, and IntelliSense is out of scope (brief,
  decision 6). A feature is added there by name when a sprint needs it.
- **Loaded on first use:** only a dynamic `import('./monaco')` reaches it, the first time a diff is shown. The
  window's startup script stays its size (1.09 MB); Monaco is its own chunk (5.6 MB, with a 0.69 MB worker and its
  stylesheet and font), loaded from the app's files.
- **Its worker is bundled by Vite** (`?worker`) and started by `MonacoEnvironment.getWorker`. No CDN, no loader.
- **CSP unchanged.** A future Monaco that needs it loosened is a reason to stop and write an ADR, not to loosen it.
- **Theme:** `vs-dark`, whose background is Canopy's own (`#1e1e1e`).
- **Licence:** Monaco's `LICENSE` and `ThirdPartyNotices.txt` are shipped with the app when packaging comes (Phase 4).

## Alternatives considered

- **`@monaco-editor/react`** — a convenient component, but its default loader fetches Monaco from a CDN. Pointed at
  the local package it is a thin wrapper over the few calls `DiffView.tsx` makes itself.
- **Every feature and language** (`monaco-editor`'s main entry) — simplest, but ~8 MB and language services nobody
  asked for.
- **CodeMirror 6** — smaller and modular, but the brief chose the parts VS Code is built from, and its merge view is
  further from what VS Code users read every day.
- **A diff in the terminal** (`git diff` in a shell tab) — no new dependency, but no side by side, no colours by
  language, and hard to select from.

## Consequences

- Canopy carries a 5.6 MB chunk it loads only when a diff is first opened; the first one takes a moment longer.
- Monaco upgrades are tested in the app (diff view, worker, CSP) before the pin moves; the e2e test checks a diff
  renders with no console error.
- 2.3's editor reuses `monaco.ts`, adding the features editing needs.
- If Monaco ever needs `unsafe-eval` or a remote script, this ADR is revisited instead of the CSP.
