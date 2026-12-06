---
sprint: "4.1"
phase: 4
title: Build
status: in-progress
planned:
opened: 2026-12-06
closed:
branch: sprint-4.1-build
base: main
depends_on: []
touches:
  - package.json
  - pnpm-lock.yaml
  - pnpm-workspace.yaml
  - electron-builder.yml
  - build/
  - scripts/
  - electron.vite.config.ts
  - .github/workflows/release.yml
  - src/main/index.ts
  - src/main/find-executable.ts
  - e2e/
  - docs/adr/0016-packaging-and-releases.md
  - docs/adr/0008-app-data-on-disk.md
  - docs/adr/README.md
  - docs/roadmap.md
issues: []
---

# Sprint 4.1 — Build

- **Phase:** 4 — Public release
- **Artifact:** `pnpm dist` builds an unsigned Canopy for the machine it runs on. A `v*` tag builds a draft GitHub
  Release holding a macOS `.dmg` for Apple silicon, one for Intel, and a Linux x64 AppImage, each smoke-tested with the
  fake `claude` before upload. ADR 0016.
- **Goal:** a stranger can download a Canopy build and start a session, without cloning the repo.
- **Seed:** roadmap Phase 4 (*Builds*); brief decisions 8 (macOS, then Linux) and 15 (unsigned builds and build from
  source); ADR 0007 (packaging in Phase 4) and ADR 0012 (Monaco's notices shipped with the app); T1-5.

## Plan

- [ ] **P1 Packaging.** `electron-builder` (MIT) is a dev dependency. `pnpm dist` runs `electron-vite build` and then
  `electron-builder` for the current machine, writing to `dist/`. Its config (`electron-builder.yml`) sets
  `productName: Canopy`, the app id, version 0.1.0 (`package.json`), and these file names: `Canopy-<version>-arm64.dmg`,
  `Canopy-<version>-x64.dmg` and `Canopy-<version>-x86_64.AppImage`. On this Mac, `pnpm dist --mac --arm64 --x64`
  makes both `.dmg` files.
- [ ] **P2 Only what runs is packed.** The renderer's packages (React, xterm.js, Monaco) are bundled by electron-vite,
  so they move to `devDependencies`. The app's `node_modules` then holds node-pty alone. It sits outside the asar, with
  `spawn-helper` executable (T1-2) and without the Windows prebuilds. Each `.dmg`'s size is recorded in the Log.
- [ ] **P3 Notices ship.** The app holds, generated at build time rather than written by hand, the licence of every
  package bundled into it. That includes Monaco's `LICENSE` and `ThirdPartyNotices.txt` (ADR 0012) and node-pty's.
  Electron's own `LICENSE` and `LICENSES.chromium.html` are kept. The packed `out/` still contains the `/*! @license`
  comments of the code Canopy reuses (`CLAUDE.md`).
- [ ] **P4 Ad-hoc signed, opens after download.** The macOS builds are ad-hoc signed (`codesign --verify --deep`
  passes): an unsigned arm64 app is reported as "damaged". A `.dmg` given the quarantine flag a browser download gets
  is installed and opened on this Mac. The exact steps a stranger takes (e.g. *Open Anyway* in System Settings) are
  recorded in the Log for 4.2's install section.
- [ ] **P5 Dev and release keep separate data.** `pnpm dev` and other unpackaged runs keep their data in
  `canopy-dev` under the app data folder. The packaged app keeps `Canopy` (ADR 0008's path). On a case-insensitive
  disk the old dev folder `canopy` *is* `Canopy`, so it becomes the release's. Dev starts fresh (maintainer).
  `CANOPY_USER_DATA_DIR` still wins in both.
- [ ] **P6 The packaged app can be tested safely.** `CANOPY_USER_DATA_DIR` and `CANOPY_HIDE_WINDOW` are honoured by
  the packaged app too: today it ignores them, so it couldn't be launched without touching the user's data.
  `CANOPY_START_DELAY_MS` stays dev-only. A packaged app still never loads `ELECTRON_RENDERER_URL`.
- [ ] **P7 Opened from the Finder, sessions get the user's PATH.** An app opened from the Finder or Dock gets
  launchd's minimal PATH. Sessions and their status line commands then miss what the user's terminal finds (e.g.
  `npx` in a user's own status line). Canopy reads the login shell's `PATH` once at start, as `find-executable.ts`
  already does for one command, and gives it to sessions and shells. Checked by opening the packaged app with `open`
  (temporary data, hidden window): a session sees the same `PATH` as a terminal does.
- [ ] **P8 Packaged smoke test.** An e2e run (`pnpm e2e:packaged`, or an env var pointing `launch` at the packaged
  binary) drives the built app with the fake `claude`. It adds a repo, starts a session (the light turns *working*,
  then *finished*), opens a shell tab, and opens a diff in *Changes*, which shows that node-pty and Monaco both load
  from the package. It passes on this Mac against the arm64 build, and on CI's Ubuntu against the unpacked Linux build
  under `xvfb`.
- [ ] **P9 Release workflow.** `.github/workflows/release.yml` runs on a pushed `v*` tag, and on demand
  (`gh workflow run Release --ref <branch>`) as a dry run that keeps the files as workflow artifacts and makes no
  release. It:
  1. refuses a tag that isn't `v` + `package.json`'s version;
  2. runs `pnpm check`;
  3. builds both macOS `.dmg` files on macOS and the AppImage on Ubuntu;
  4. runs P8's smoke test on each runner;
  5. on a tag, uploads the files with a `SHA256SUMS` to a **draft** GitHub Release, which the maintainer publishes by
     hand.

  Only the upload job gets `contents: write`. A dry run on the sprint branch passes before the PR is marked ready.
- [ ] **P10 T1-5.** `electron@45.6.1` is gone from `minimumReleaseAgeExclude` (published 2026-12-03, now past pnpm's
  age limit), and `pnpm install --frozen-lockfile` still passes.
- [ ] **P11 An icon.** Canopy gets its own app icon instead of Electron's, chosen from a static HTML spike of two or
  three drawings (`CLAUDE.md`, *Spike before deciding*). It is shipped as `build/icon.icns` and `build/icon.png`.
- [ ] **P12 ADR 0016** *Packaging and releases* (Proposed → Accepted by the maintainer) records:
  - electron-builder;
  - the targets;
  - unsigned with an ad-hoc signature (signing and notarizing stay Deferred);
  - the tag → draft-release flow;
  - the env vars a packaged app honours;
  - the `canopy-dev` folder.

  ADR 0008 gets a *Noted* line pointing to it, and the index lists it.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] `pnpm ci:local` passes (the existing e2e tests are unchanged by P5/P6)
- [ ] Unit tests: the user data folder chosen for packaged, unpackaged and `CANOPY_USER_DATA_DIR` runs (P5); reading
  the login shell's `PATH`, and falling back to Canopy's own when the shell fails or times out (P7)
- [ ] P8's packaged smoke test passes locally (arm64) and in the release workflow's dry run (macOS and Ubuntu)
- [ ] The release workflow's dry run on the sprint branch passes, and its artifacts carry P1's file names (P9)

### Manual verification
- [ ] Claude, with temporary app data and the window hidden, opens the quarantined arm64 `.dmg`'s app and starts a
  session with the fake `claude`. Then, for the keys check, with the real `claude`: type, read the screen, never
  submit (P4, P7)
- [ ] The maintainer downloads the arm64 `.dmg` from the dry run's artifacts and installs it following the Log's
  steps. Canopy opens with their repos, since the old dev folder is the release's now; they start a session, and the
  light follows it. Their `pnpm dev` from the main checkout is closed while they do (it shares that folder until this
  merges)
- [ ] The maintainer picks the icon from the spike (P11) and accepts ADR 0016 (P12)

## Parallel work

Runs beside **4.2 docs** (worktree `canopy-4.2`, branch `sprint-4.2-docs`), opened at the same time.

- **4.1 owns:** `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, the packaging config (`electron-builder.yml`,
  `build/`), `.github/workflows/release.yml`, the `src/main/` and `e2e/` changes above, ADR 0016 (and ADR 0008's
  *Noted* line, the index row), and its own roadmap rows (4.1, T1-5).
- **4.1 stays out of:** `README.md`, `CONTRIBUTING.md`, screenshots and every other part of `docs/`.
- **4.2 owns:** `README.md`, the screenshots, user docs, T4-1 and its own roadmap rows; it stays out of
  `package.json`, the lockfile, the build config and the workflows.
- **Handed to 4.2** (written here in the Log, and told to the maintainer, once fixed):
  - the file names (P1);
  - the macOS install steps for an unsigned build (P4);
  - what Linux needs: `chmod +x` on the AppImage, an `nc` that has `-U` (OpenBSD netcat), and FUSE if the AppImage
    asks for it;
  - `pnpm dist` for building from source;
  - the `canopy-dev` folder, for CONTRIBUTING.

  4.2 writes its install section last, or leaves a placeholder until 4.1 merges.
- **Shared roadmap lines:** both sprints add an Execution queue row (15 and 16) and a row in Phase 4's new Sprints
  table, and both turn Phase 4 🟡. The second to merge resolves those few lines; an identical Phase 4 row merges by
  itself.
- **Local state:** the app launches only with a temporary `CANOPY_USER_DATA_DIR` and without
  `ELECTRON_RENDERER_URL`, hidden (`CANOPY_HIDE_WINDOW=1`); never `pnpm dev`. Until P6 lands the packaged app ignores
  both variables, so it is not launched before then. `dist/` is per worktree; no ports are shared.

## Open questions

- Linux under CI: Ubuntu 24.04 limits unprivileged user namespaces, which Electron's sandbox uses. It's unclear
  whether the smoke test needs `--no-sandbox` there (for the test only, never in the shipped app) or the
  `chrome-sandbox` helper set up. To settle at P8.
- Does electron-builder collect node-pty correctly from pnpm's symlinked `node_modules`, or does it need
  `node-linker=hoisted` for the build? To settle at P1/P2; a trial first.

## Log

- 2026-12-06 — opened; seed: roadmap Phase 4 *Builds*, brief decisions 8 and 15, T1-5. Planning found that the
  packaged `Canopy` and `pnpm dev`'s `canopy` share one app data folder (case-insensitive disk; both paths resolve on
  the maintainer's Mac). It also found that a packaged build ignores `CANOPY_USER_DATA_DIR` (`src/main/index.ts`),
  hence P5 and P6. Maintainer's choices:
  - macOS for both chips plus a Linux AppImage;
  - a tag builds a draft release;
  - dev gets its own folder and starts fresh;
  - version 0.1.0.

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
