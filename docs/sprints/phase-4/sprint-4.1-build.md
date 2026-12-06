---
sprint: "4.1"
phase: 4
title: Build
status: closed
planned:
opened: 2026-12-06
closed: 2026-12-06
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
  - docs/research/briefs/canopy-design-brief.md
  - docs/roadmap.md
  - CLAUDE.md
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

- [x] **P1 Packaging.** `electron-builder` (MIT) is a dev dependency. `pnpm dist` runs `electron-vite build` and then
  `electron-builder` for the current machine, writing to `dist/`. Its config (`electron-builder.yml`) sets
  `productName: Canopy`, the app id, version 0.1.0 (`package.json`), and these file names: `Canopy-<version>-arm64.dmg`,
  `Canopy-<version>-x64.dmg` and `Canopy-<version>-x86_64.AppImage`. On this Mac, `pnpm dist --mac --arm64 --x64`
  makes both `.dmg` files.
- [x] **P2 Only what runs is packed.** The renderer's packages (React, xterm.js, Monaco) are bundled by electron-vite,
  so they move to `devDependencies`. The app's `node_modules` then holds node-pty alone. It sits outside the asar, with
  `spawn-helper` executable (T1-2) and without the Windows prebuilds. Each `.dmg`'s size is recorded in the Log.
- [x] **P3 Notices ship.** The app holds, generated at build time rather than written by hand, the licence of every
  package bundled into it. That includes Monaco's `LICENSE` and `ThirdPartyNotices.txt` (ADR 0012) and node-pty's.
  Electron's own `LICENSE` and `LICENSES.chromium.html` are kept. The packed `out/` still contains the `/*! @license`
  comments of the code Canopy reuses (`CLAUDE.md`).
- [x] **P4 Ad-hoc signed, opens after download.** The macOS builds are ad-hoc signed (`codesign --verify --deep`
  passes): an unsigned arm64 app is reported as "damaged". A `.dmg` given the quarantine flag a browser download gets
  is installed and opened on this Mac. The exact steps a stranger takes (e.g. *Open Anyway* in System Settings) are
  recorded in the Log for 4.2's install section.
- [x] **P5 Dev and release keep separate data.** `pnpm dev` and other unpackaged runs keep their data in
  `canopy-dev` under the app data folder. The packaged app keeps `Canopy` (ADR 0008's path). On a case-insensitive
  disk the old dev folder `canopy` *is* `Canopy`, so it becomes the release's. Dev starts fresh (maintainer).
  `CANOPY_USER_DATA_DIR` still wins in both.
- [x] **P6 The packaged app can be tested safely.** `CANOPY_USER_DATA_DIR` and `CANOPY_HIDE_WINDOW` are honoured by
  the packaged app too: today it ignores them, so it couldn't be launched without touching the user's data.
  `CANOPY_START_DELAY_MS` stays dev-only. A packaged app still never loads `ELECTRON_RENDERER_URL`.
- [x] **P7 Opened from the Finder, sessions get the user's PATH.** An app opened from the Finder or Dock gets
  launchd's minimal PATH. Sessions and their status line commands then miss what the user's terminal finds (e.g.
  `npx` in a user's own status line). Canopy reads the login shell's `PATH` once at start, as `find-executable.ts`
  already does for one command, and gives it to sessions and shells. Checked by opening the packaged app with `open`
  (temporary data, hidden window): a session sees the same `PATH` as a terminal does.
- [x] **P8 Packaged smoke test.** An e2e run (`pnpm e2e:packaged`, or an env var pointing `launch` at the packaged
  binary) drives the built app with the fake `claude`. It adds a repo, starts a session (the light turns *working*,
  then *finished*), opens a shell tab, and opens a diff in *Changes*, which shows that node-pty and Monaco both load
  from the package. It passes on this Mac against the arm64 build, and on CI's Ubuntu against the unpacked Linux build
  under `xvfb`.
- [x] **P9 Release workflow.** `.github/workflows/release.yml` runs on a pushed `v*` tag. Otherwise it runs as a dry
  run that keeps the files as workflow artifacts and makes no release: on demand (`gh workflow run Release --ref
  <branch>`, once the file is on `main`), and on a PR that changes packaging, opened ready or marked ready (maintainer,
  at the build). It:
  1. refuses a tag that isn't `v` + `package.json`'s version;
  2. runs `pnpm check`;
  3. builds both macOS `.dmg` files on macOS and the AppImage on Ubuntu;
  4. runs P8's smoke test on each runner;
  5. on a tag, uploads the files with a `SHA256SUMS` to a **draft** GitHub Release, which the maintainer publishes by
     hand.

  Only the upload job gets `contents: write`. This PR's dry run, which starts when it's marked ready at the close,
  passes before it merges.
- [x] **P10 T1-5.** `electron@45.6.1` is gone from `minimumReleaseAgeExclude` (published 2026-12-03, now past pnpm's
  age limit), and `pnpm install --frozen-lockfile` still passes.
- [x] **P11 An icon.** Canopy gets its own app icon instead of Electron's, chosen from a static HTML spike of two or
  three drawings (`CLAUDE.md`, *Spike before deciding*). It is shipped as `build/icon.icns` and `build/icon.png`.
- [x] **P12 ADR 0016** *Packaging and releases* (Proposed → Accepted by the maintainer) records:
  - electron-builder;
  - the targets;
  - unsigned with an ad-hoc signature (signing and notarizing stay Deferred);
  - the tag → draft-release flow;
  - the env vars a packaged app honours;
  - the `canopy-dev` folder.

  ADR 0008 gets a *Noted* line pointing to it, and the index lists it.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR
- [x] `pnpm ci:local` passes (the existing e2e tests are unchanged by P5/P6)
- [x] Unit tests: the user data folder chosen for packaged, unpackaged and `CANOPY_USER_DATA_DIR` runs (P5); reading
  the login shell's `PATH`, and falling back to Canopy's own when the shell fails or times out (P7)
- [x] P8's packaged smoke test passes locally (arm64) and in the release workflow's dry run (macOS and Ubuntu)
- [x] The release workflow's dry run on this PR passes, and its artifacts carry P1's file names (P9)

### Manual verification
- [x] Claude, with temporary app data and the window hidden, opens the quarantined arm64 `.dmg`'s app and starts a
  session with the fake `claude`. Then, for the keys check, with the real `claude`: type, read the screen, never
  submit (P4, P7)
- [x] The maintainer downloads the arm64 `.dmg` from the PR's dry-run artifacts and installs it following the Log's
  steps. Canopy opens with their repos, since the old dev folder is the release's now; they start a session, and the
  light follows it. Their `pnpm dev` from the main checkout is closed while they do (it shares that folder until this
  merges). Done on another Mac; opening with their repos is checked after the merge (Close)
- [x] The maintainer picks the icon from the spike (P11) and accepts ADR 0016 (P12)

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

- 2026-12-06 — T1-5 (P10): the exemption is gone and `pnpm install --frozen-lockfile` passes; pnpm's age check
  accepts `electron@45.6.1`. electron-builder 26.18.0 is pinned exactly. Its `electron-winstaller` build script
  (Windows installers) is refused in `allowBuilds`.
- 2026-12-06 — packaging trial (P1, P2). electron-builder found node-pty through pnpm's symlinked `node_modules`
  without `node-linker=hoisted`, which settles that open question. `out/main` imports only `electron`, `node:*` and
  `node-pty`, so React, xterm.js and Monaco moved to `devDependencies`. `app.asar` holds `out/` and node-pty's
  runtime files only: no sources, no Windows prebuilds (56 MB of the package's 62 MB). `spawn-helper` is unpacked and
  executable. Sizes: `Canopy-0.1.0-arm64.dmg` 116 MB, `Canopy-0.1.0-x64.dmg` 123 MB; the arm64 app is 266 MB
  unpacked. Both `.dmg` files build on this arm64 Mac in about a minute.
- 2026-12-06 — notices (P3). Vite's own `build.license` writes the window's bundled packages and their licence texts:
  xterm.js and its two add-ons, Monaco, React, react-dom and scheduler, all MIT. Main and preload bundle none, since
  node-pty stays a package. Everything goes in `Resources/licenses/`. `app.asar` still carries every `/*! @license`
  comment, Canopy's `history-graph.ts` notice and DOMPurify's included.
  **Finding about T2-4:** Monaco vendors its own DOMPurify (`esm/vs/base/browser/dompurify/dompurify.js`, 3.4.17).
  The pnpm override pins only the `dompurify` package Monaco lists as a dependency, which the window never loads. The
  shipped bundle still has 3.4.17. T2-4's analysis stands (the bypass needs `SAFE_FOR_TEMPLATES`, which Monaco never
  sets), but the override doesn't change what ships. Raised with the maintainer: it becomes a task at the close, not
  fixed here (maintainer).
- 2026-12-06 — signing (P4, so far). Both apps are ad-hoc signed (`flags=0x2(adhoc)`; `codesign --verify --deep
  --strict` passes); the hardened runtime is off. A copy of the arm64 `.dmg` was given a browser's quarantine flag,
  and the app was copied out with `ditto`, keeping the flag. `spctl --assess --type execute` then says **rejected**,
  and `syspolicy_check distribution` says "Adhoc Signed App" and "Notary Ticket Missing". So a downloaded build is
  refused until the user allows it once, by either:
  - *Open Anyway* in System Settings → Privacy & Security, after a first try;
  - `xattr -dr com.apple.quarantine /Applications/Canopy.app`.

  It wasn't opened by double-click here, which would put Gatekeeper's dialog on the maintainer's screen. The
  maintainer's install of the dry-run `.dmg` checks the real steps.
- 2026-12-06 — P5, P6: `src/main/app-data.ts` picks the folder: `CANOPY_USER_DATA_DIR`, else `canopy-dev` unpackaged,
  else Electron's `Canopy`. `CANOPY_HIDE_WINDOW` is honoured when packaged; `CANOPY_START_DELAY_MS` and
  `ELECTRON_RENDERER_URL` still aren't.
- 2026-12-06 — P7. Started without `TERM`, Canopy runs `$SHELL -l -i -c` once while Electron starts (5 s at most)
  and takes the `PATH` printed after a marker. Sessions, shells and the editor hold `process.env` by reference, so
  they all inherit it. A new e2e test reproduces a Finder launch (no `TERM`, launchd's `PATH`, a stand-in login shell
  that adds a folder) and checks the main process's `PATH`. It passes on `out/` and on the packaged app.
- 2026-12-06 — P8. `CANOPY_E2E_APP` points `launch` at a packaged executable; `pnpm e2e:packaged` finds this
  machine's build in `dist/`. The **whole** suite passes against the packaged arm64 app, more than the plan's subset:
  15/15 including P7's test. One check is skipped there: the "keys before the id is known" precondition (T2-7), which
  needs the dev-only start delay; the keys are still sent and checked.
- 2026-12-06 — P11. A static HTML spike in the scratchpad (not committed) offered three drawings: a
  crown, an arch of lights, a leaf. The maintainer chose B, the arch of session lights over a trunk.
  `build/icon.svg` is the source; `scripts/render-icon.ts` renders `icon.png` (1024 px) and `icon.icns`.
- 2026-12-06 — P9. `release.yml` is written. GitHub runs a `workflow_dispatch` workflow only once the file is on the
  default branch, so `gh workflow run Release --ref sprint-4.1-build` can't run before the merge. The maintainer chose
  a dry run on PRs that change packaging, on CI's terms (opened ready or marked ready, never on a push). This PR runs it
  when marked ready at the close, and the maintainer installs from its artifacts.
- 2026-12-06 — P12: ADR 0016 written (Proposed), ADR 0008 noted, index updated. `CLAUDE.md`'s Toolchain names
  `pnpm dist`, `pnpm e2e:packaged` and the two data folders.
- 2026-12-06 — `pnpm ci:local` passes: 389 unit tests, 15 e2e tests. `pnpm e2e:packaged` passes 15/15 against the
  rebuilt arm64 app with its icon.

- 2026-12-06 — 4.2 wrote README's Install section from the hand-off, with placeholders for the Gatekeeper wording
  and the Linux build. Its CONTRIBUTING names `canopy-dev`, `pnpm dist` and `pnpm e2e:packaged`, so 4.2 merges after
  4.1. The brief's decision 15 still said a right-click *Open* gets past Gatekeeper; 4.1 amends it, pointing to ADR
  0016 (maintainer).
- 2026-12-06 — the PR is marked ready before the close, an exception to keeping it a draft until then (maintainer).
  The close's install check needs the release dry run's `.dmg`, and that run starts only on a ready PR.
- 2026-12-06 — the PR's first runs, after merging `main` (a Changelog conflict with T2-10; a conflicting PR runs no
  `pull_request` workflows, so it was flipped draft and back to ready). CI passed. In the release dry run, macOS
  passed: both `.dmg` files, and the e2e tests against the arm64 app. On Ubuntu the AppImage built, Electron's
  sandbox ran, and 12 of 15 e2e tests passed in 6.5 min. The 3 failures:
  - the Files test pressed `Meta+s`, `Meta+ArrowDown` and `Meta+Backspace`, which are ⌘ keys. On Linux the app
    takes `Control+s`, `Control+End` (Monaco's own keys) and `Delete` (the tree), so the test now presses each
    platform's keys. The app was right.
  - the window-size test waits for animation frames, which a never-shown window on Linux doesn't paint, so it timed
    out.
  - the lights test raced: `later` ends the turn 1.5 s on, and the hidden window was slow enough that the switch to
    s2 came after it.

  Reproduced in a local Ubuntu 24.04 container (arm64, `xvfb`) against `linux-arm64-unpacked`: hidden, the lights
  test fails the same way. Shown on `xvfb`'s own screen, all 15 pass in 52 s. So the release workflow shows the window
  on Linux (`CANOPY_E2E_SHOW=1`); xvfb's screen is nobody's. `pnpm e2e:packaged` also finds an arm64 Linux build.
  `pnpm ci:local` passes on macOS with the new keys.
- 2026-12-06 — the second dry run passed: CI, and on both macOS and Ubuntu `pnpm check` and 15 of 15 e2e tests
  against the packaged app. The maintainer installed its arm64 `.dmg` on another Mac (fetched with
  `gh run download`, so without the quarantine flag): it opened and ran a session. With the flag set, macOS said
  *"Canopy" is damaged and can't be opened. You should move it to the Trash.* The app wasn't signed at all:
  electron-builder skips signing on a PR's build ("Current build is a part of pull request, code signing will be
  skipped"), so only Electron's binary had the linker's own signature, which seals no resources
  (`codesign --verify --deep --strict`: "code has no resources but signature indicates they must be present"). A tag
  build would have been signed; the local build is (`satisfies its Designated Requirement`). The e2e tests can't
  see it: Playwright starts the binary, and Gatekeeper checks only a quarantined app opened from the Finder. The
  workflow now signs on PRs too (`CSC_FOR_PULL_REQUEST`; ad-hoc, no secret) and fails the run unless
  `codesign --verify --deep --strict` passes on each `.app`.
- 2026-12-06 — the third dry run passed, with the signature check: both macOS apps are ad-hoc signed, and
  `syspolicy_check` on a quarantined copy reports only the ad-hoc signature and the missing notarization ticket.
  P4, P8 and P9 are done. The maintainer installed its arm64 `.dmg` on another Mac with the quarantine flag set
  (P4):
  1. Opening Canopy, macOS said *Apple could not verify "Canopy" is free of malware that may harm your Mac or
     compromise your privacy.*
  2. System Settings → Privacy & Security showed *Open Anyway*. Clicking it opened a second dialog, also with *Open
     Anyway*.
  3. Opening Canopy again asked for the user's password or Touch ID. Canopy then opened and worked.
  4. After quitting, it opened straight away, with no prompt.

  There they added a folder and started a session, and its light followed it. Opening with the maintainer's repos
  happens on their own Mac, after the merge, since until then `pnpm dev` keeps using that folder.
- 2026-12-06 — the keys check with the real `claude` (P4, P7). The packaged arm64 app ran hidden, with temporary app
  data, and was launched as the Finder launches it: no `TERM`, launchd's `PATH`, and the user's own login shell.
  - Its `PATH` came from the login shell and held the folder `claude` is installed in.
  - A session started Claude Code 2.1.337, which showed its first screen and the status line's usage.
  - Typed keys echoed once, in Claude's prompt. Nothing was submitted.

  The quarantined app wasn't opened by double-click: Gatekeeper's dialog would have taken the maintainer's screen, and
  their install covered it.

**For 4.2's install section** (fixed by `electron-builder.yml`):
- **Files** on the GitHub Release: `Canopy-0.1.0-arm64.dmg` (Apple silicon), `Canopy-0.1.0-x64.dmg` (Intel),
  `Canopy-0.1.0-x86_64.AppImage` (Linux x64), and `SHA256SUMS`.
- **macOS:** open the `.dmg` and drag Canopy to Applications. The first launch is refused, because the build isn't
  notarized. macOS says *Apple could not verify "Canopy" is free of malware that may harm your Mac or compromise
  your privacy.* To allow it, once (confirmed by the maintainer's install, 2026-12-06):
  1. Close the dialog without moving Canopy to the Trash.
  2. Open System Settings → Privacy & Security and click *Open Anyway*, then *Open Anyway* again in the dialog.
  3. Confirm with your password or Touch ID.

  Later launches open straight away. Or, before the first launch, run
  `xattr -dr com.apple.quarantine /Applications/Canopy.app`.
- **Linux:** `chmod +x Canopy-0.1.0-x86_64.AppImage`, then run it. Hooks need an `nc` with `-U` (OpenBSD netcat,
  e.g. Debian/Ubuntu's `netcat-openbsd`). Older distributions may need FUSE 2 (`libfuse2`) for AppImages.
- **From source:** `pnpm install`, then `pnpm dist`. The files land in `dist/`.
- **For CONTRIBUTING:** `pnpm dev` now keeps its data in `canopy-dev`, not `canopy`, so contributors start fresh once.

## Close

- **Outcome:** Canopy packages and releases itself ([PR #17](https://github.com/eyalalon171/canopy/pull/17)):
  - `pnpm dist` builds, with electron-builder (`electron-builder.yml`):
    - ad-hoc signed macOS `.dmg` files for Apple silicon and Intel;
    - a Linux x64 AppImage;
    - Canopy's icon, and the notices in `Resources/licenses/`.
  - `.github/workflows/release.yml`:
    - a pushed `v<version>` tag builds on macOS and Ubuntu, drives each build with the e2e tests, and makes a draft
      GitHub Release with `SHA256SUMS`;
    - a PR that changes packaging dry-runs it.
  - `pnpm dev` keeps its data in `canopy-dev`. A packaged app honours `CANOPY_USER_DATA_DIR` and
    `CANOPY_HIDE_WINDOW`, and, opened from the Finder, takes the login shell's `PATH` (`src/main/app-data.ts`,
    `src/main/find-executable.ts`).
  - `pnpm e2e:packaged` drives a packaged build. T1-5 is done. Version 0.1.0.
- **Tests:**
  - `pnpm ci:local` passes: 389 unit tests, 15 e2e tests.
  - `pnpm e2e:packaged`: 15/15 against the arm64 app on this Mac.
  - On PR #17 at `c2debd1`, everything passed:
    - [CI](https://github.com/eyalalon171/canopy/actions/runs/47667017282);
    - the [release dry run](https://github.com/eyalalon171/canopy/actions/runs/47667017294): `pnpm check`, then on
      macOS the signature check and 15/15 e2e against the packaged app, and on Ubuntu 15/15 against the unpacked
      AppImage build.
  - The close's commits after that run are Markdown and one comment in `e2e/canopy.spec.ts`. CI on demand on the
    close (`ae916cf`) [passed](https://github.com/eyalalon171/canopy/actions/runs/47669910975) on macOS and Ubuntu.
- **Manual verification:**
  - The maintainer installed the signed arm64 `.dmg` from a download on another Mac: *Open Anyway* twice, then a
    password or Touch ID. A session's light followed it, and the app reopened with no prompt.
  - Claude ran the keys check with the real `claude` in a Finder-style launch.
  - The maintainer chose the icon and accepted ADR 0016.
  - Deferred to after the merge: the maintainer's install on their own Mac, which opens with their repos.
- **ADRs written:** 0016 *Packaging and releases* (Accepted). 0008 noted (the dev folder). Brief decision 15
  amended (*Open Anyway*).
- **Retro:**
  - Surprised us:
    - electron-builder skips signing on a PR's build. The e2e tests can't see Gatekeeper, so only the maintainer's
      browser download found the "damaged" app. The workflow now signs on PRs and checks each signature.
    - On Linux a window never shown doesn't paint, so 2 of the 3 Linux failures were the test setup, not Canopy.
    - A PR with a merge conflict starts no workflow, and nothing says so.
    - Monaco ships its own DOMPurify, so T2-4's override never reached the build.
  - Made durable (maintainer):
    - `CLAUDE.md` Toolchain: check a release build as a stranger gets it (a browser download, opened from the
      Finder).
    - `CLAUDE.md` Toolchain: check that a PR merges cleanly before waiting on its runs.
    - `e2e/canopy.spec.ts` header: on Linux the tests run shown, on xvfb's screen.
- **Deferred:**
  - T2-4's override is ineffective → T2-11 (Phase 2 Tasks).
  - The maintainer's install on their own Mac → after the merge.
  - The `v0.1.0` tag → after 4.2 merges.
  - Every plan item is done.
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 2 Tasks, T2-11
    change: drop the DOMPurify override (Monaco vendors its own 3.4.17, which still ships), and watch for a Monaco
      release with a patched DOMPurify
    rationale: sprint 4.1 found the override never reaches the build; T2-4's analysis (Canopy isn't affected) holds
  - action: reshape
    target: T1-5
    change: done in sprint 4.1
    rationale: P10
  ```
- **Next hint:** once 4.2 merges, the maintainer tags `v0.1.0`, reads the draft release, and publishes it.
