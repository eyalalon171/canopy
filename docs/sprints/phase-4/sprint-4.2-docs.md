---
sprint: "4.2"
phase: 4
title: Docs
status: in-progress          # planned (by /sprint-plan) · in-progress · closed
planned:
opened: 2026-12-06
closed:
branch: sprint-4.2-docs
base: main
depends_on: []               # 4.1's file names fill the install section; until it merges, a placeholder (Parallel work)
touches:
  - README.md
  - docs/guide.md
  - docs/images/
  - tools/screenshots/
  - e2e/fake-agent/
  - e2e/canopy.spec.ts
  - e2e/app.ts
  - tsconfig.node.json
  - CONTRIBUTING.md
  - docs/roadmap.md
issues: []
---

# Sprint 4.2 — Docs

- **Phase:** 4 — Public release
- **Artifact:** A README that tells a stranger what Canopy does today, shows it in screenshots, and takes them from
  install to a first session. A user guide in `docs/guide.md` covers the rest. The screenshots come from a committed
  script that drives the hidden built app with the fake `claude`, whose Claude tab replays a screen captured once
  from the real one. T4-1's name check is recorded.
- **Goal:** A stranger can understand, install and start a session in Canopy from the README alone.
- **Seed:** roadmap Phase 4 (*Builds, docs, screenshots, name check*; done when a stranger can install Canopy and
  start a session from the README); T4-1; the maintainer's split of Phase 4 into 4.1 build and 4.2 docs, run side by
  side (2026-12-06).

## Plan

- [ ] **P1** **The name is checked (T4-1).** The Log records what GitHub, npm and Homebrew showed for "canopy" and
  that the maintainer kept the name. T4-1 is 🟢.
- [ ] **P2** **A real Claude screen to replay.** One short turn of the real `claude` (Haiku, a small prompt in a
  throwaway demo repo, in the hidden built app with temporary app data) is captured as the terminal's bytes and
  committed as a fixture under `e2e/fake-agent/`. A new fake `claude` command replays it, and its comment cites the
  Claude Code version and this sprint's Log, as the other commands do. The fixture contains no name, email,
  organisation, account plan or path from the machine that made it. A `grep` for the user's home folder, user name,
  `/var/folders`, `/private/` and `@` finds nothing, and the Log records the check.
- [ ] **P3** **Screenshots from a script.** `pnpm exec playwright test -c tools/screenshots` builds a demo scene and
  writes the README's images to `docs/images/`. The scene has two repos, one with a worktree, about five sessions in
  different lights (at least *working*, *needs you*, *finished* and *idle*), usage bars, and the Claude tab
  replaying P2's capture. It writes five images: the window with the Claude tab, *Changes* with a diff, *Files*
  with a file open, *Settings*, and the lights legend (the *?*) open. The script launches the built app only with a temporary `CANOPY_USER_DATA_DIR`,
  `CANOPY_HIDE_WINDOW=1` and no `ELECTRON_RENDERER_URL`, through the same launch helper as `pnpm e2e` (moved to
  `e2e/app.ts`). It lies outside `pnpm e2e`'s `testDir`, so CI doesn't run it. It is typechecked and linted with the
  rest.
- [ ] **P4** **Screenshots are clean.** No image shows a path, user name or anything else from the machine that
  made it: repo names and folders are the demo's own (`/tmp`-style paths never appear in the window). Each image is
  under 500 KB. Claude looks at each one and the maintainer approves them.
- [ ] **P5** **The README describes Canopy as it is.** It says what Canopy does today and nothing it doesn't: the
  git panel is read-only (no stage, commit, push), worktrees are not removed by Canopy, and there are no
  notifications. Each feature claim matches the built app and the roadmap's 🟢 rows. Deferred work goes under one
  short *Not yet* list that links to the roadmap. The opening line, the status note and the screenshots come before
  the details.
- [ ] **P6** **Install and first session.** An *Install* section lists the requirements (macOS, Claude Code
  installed and logged in, git) and how to get Canopy. If 4.1 has merged, that means its release files by name and
  what an unsigned app needs on first open, checked against 4.1's build on this Mac. If not, a placeholder says
  builds are coming and points to building from source (CONTRIBUTING). A *First session* section takes the reader
  from opening Canopy to a session with its light: add a repo, start a session, and answer Claude Code's
  folder-trust prompt in the terminal.
- [ ] **P7** **A user guide.** `docs/guide.md` covers the lights (all eight, matching the *?* legend), sessions and
  worktrees (a second session on a repo, found worktrees, *folder gone*), the tabs (Claude, *Changes*, *Files*,
  shells), usage, *Open in…*, Settings, reopening after a restart, what Canopy never touches (your Claude Code
  settings, nothing leaves the machine), and troubleshooting (`claude` not found, a light that looks wrong, where
  the app data is). The README links to it. Every statement matches the built app.
- [ ] **P8** **Links hold.** Every relative link and image in `README.md` and `docs/guide.md` points to a file that
  exists, checked by a one-off script whose output is in the Log.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:local` passes before the PR is marked ready (the e2e test still
  passes after its launch helper moves to `e2e/app.ts` and the fake `claude` gains its replay command)
- [ ] The screenshot script runs from a fresh `pnpm build` and rewrites `docs/images/` (P3)

### Manual verification
- [ ] Claude reads the README and the guide against the built app in the hidden window (temporary app data, fake
  `claude`), switching to another session and back, and fixes every statement that doesn't match (P5, P7)
- [ ] The maintainer reads the README as a stranger would and follows *First session* in the built app. If 4.1 has
  merged, they follow *Install* with its build too (P6)
- [ ] The maintainer approves the screenshots (P4)

## Parallel work

Runs beside **4.1 build** in its own worktree (maintainer, 2026-12-06).

- **4.1 owns:** `package.json`, the lockfile, the packaging config, `pnpm-workspace.yaml` (T1-5 drops the Electron
  exemption), a new release workflow under `.github/workflows/`, ADR 0016 and its own roadmap rows. It stays out of
  `README.md`, `CONTRIBUTING.md` and `docs/` apart from its ADR, and gives 4.2 the file names for the install
  section.
- **4.2 owns:** `README.md`, the screenshots (`docs/images/`, `tools/screenshots/`), the user guide, T4-1 and its own
  roadmap rows. It stays out of `package.json`, the lockfile, the build config and the workflows. So there is no
  `pnpm screenshots` alias yet; one can follow once both have merged.
- **Install section:** written last, from 4.1's file names, or as a placeholder until 4.1 merges.
- **Shared files:** `tsconfig.node.json` (4.2 adds `tools/screenshots` to `include`; 4.1 may add a packaging config
  there), the Phase 4 Sprints table and Execution queue in `docs/roadmap.md`, and the Changelog. Expect small merge
  conflicts there and nowhere else.
- **App:** both launch Canopy only with a temporary `CANOPY_USER_DATA_DIR` and without `ELECTRON_RENDERER_URL`.
  4.2's screenshots use the hidden built app (`CANOPY_HIDE_WINDOW=1`) with the fake `claude`. P2's one capture uses
  the real `claude` in the same hidden app. Neither touches the maintainer's own Canopy.

## Log

- 2026-12-06 — opened; seed: roadmap Phase 4, T4-1, the maintainer's split into 4.1 build and 4.2 docs.
- 2026-12-06 — T4-1 trial at opening (`npm view`, `brew search` / `brew info`, `gh search repos`):
  - **Homebrew:** no `canopy` cask or formula.
  - **npm:** `canopy` is a PEG parser compiler (last published 2023). Canopy isn't published to npm
    (`"private": true`), so this doesn't clash.
  - **GitHub:** many `canopy` repos, mostly unrelated (a blockchain network, Pinecone's RAG framework, canopy-height
    models). None is a desktop app for Claude Code sessions. The nearest is a "workspace protocol for AI agent
    systems" that mentions Claude Code.
  - **Decision (maintainer):** keep Canopy.
- 2026-12-06 — decided at opening (maintainer): the Claude tab in screenshots replays a capture of the real
  `claude`, scrubbed; user docs are the README plus `docs/guide.md`; screenshots come from a committed script under
  `tools/screenshots/`.
- 2026-12-06 — review (maintainer): the screenshots add *Settings* and the lights legend (P3); plan approved.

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
