# 0016 — Packaging and releases

- **Status:** Accepted (2026-12-06, maintainer)
- **Date:** 2026-12-06
- **Sprint / PR:** [4.1](../sprints/phase-4/sprint-4.1-build.md)

## Context

Phase 4's goal is that a stranger can install Canopy and start a session from the README. Until sprint 4.1 Canopy ran
only from a clone (`pnpm dev`, or `pnpm start` after a build). ADR 0007 left packaging to Phase 4. The brief settles
two things: macOS first, then Linux (decision 8), and unsigned builds plus building from source at first, with signing
and notarizing deferred until outside users ask (decision 15, Deferred).

Planning 4.1, and its trials, found:

- **The app data folder is shared.** A packaged app named `Canopy` keeps its data in `Canopy` in the app data folder
  (ADR 0008). `pnpm dev` ran as `canopy`, and on macOS's usual case-insensitive disk that is the same folder. The
  maintainer's dev Canopy and an installed one would have overwritten each other's `repos.json`, `sessions.json` and
  `settings.json`.
- **A packaged build ignored the test variables.** It ignored `CANOPY_USER_DATA_DIR` and `CANOPY_HIDE_WINDOW`, so it
  couldn't be tested without touching the user's data and screen.
- **macOS refuses an unsigned arm64 app.** From a download, one without a valid signature is reported as "damaged",
  with no way to open it. An ad-hoc signed one is refused too (`spctl --assess`: rejected), but macOS says *Apple
  could not verify "Canopy" is free of malware…* and lets the user allow it once with *Open Anyway* (the maintainer's
  install, sprint 4.1 Log).
- **An app opened from the Finder or the Dock gets launchd's minimal `PATH`.** It doesn't get the user's terminal's,
  so sessions and their status line commands miss what the user installed.
- **Only node-pty is needed at run time.** electron-vite bundles everything else into `out/`.
  - node-pty is a Node-API module. Its macOS prebuilds, and its build at install on Linux, load in Electron without a
    rebuild.
  - `spawn-helper` must be a real, executable file outside any archive.

## Decision

- **Packager:** `electron-builder` (MIT), a dev dependency pinned to an exact version and configured in
  `electron-builder.yml`.
  - `pnpm dist` runs `electron-vite build`, then `electron-builder` for the current machine, into `dist/`.
  - No native rebuild (`npmRebuild: false`).
  - node-pty is kept outside the asar archive (`asarUnpack`), without its sources or Windows prebuilds.
  - The window's packages (React, xterm.js, Monaco) are `devDependencies`, since they are bundled. `dependencies`
    holds only what the main process loads at run time: node-pty today.
- **Targets**, named `Canopy-<version>-<arch>.<ext>`:
  - macOS: a `.dmg` for Apple silicon (`arm64`) and one for Intel (`x64`). No `.zip`, no block maps: there is no
    auto-update.
  - Linux: an x64 AppImage (`x86_64`). *Amended 2026-12-18 (maintainer, T4-85): built no more by a release; see
    Releases.*
  - Windows: none (brief, Deferred).
- **Signing:** none, but every macOS build is **ad-hoc signed** (`identity: '-'`, no hardened runtime), so it opens
  once the user allows it. Developer ID signing and notarizing stay Deferred until outside users ask for them.
- **Releases:** `.github/workflows/release.yml`.
  - A pushed `v<version>` tag that matches `package.json`'s version runs `pnpm check`, builds on macOS and Ubuntu, and
    drives each build with the end-to-end tests and the fake `claude` (`pnpm e2e:packaged`).
  - Every macOS app is ad-hoc signed, also in a PR's build, where electron-builder would skip signing, and the run
    fails unless `codesign --verify --deep --strict` passes.
  - Only then are the files and a `SHA256SUMS` uploaded to a **draft** GitHub Release. The maintainer reads the draft
    and publishes it by hand.
  - *Amended 2026-12-13 (maintainer, sprint 4.4):* **a release is the tag's run alone.** The workflow has no dry run:
    a tag's run checks, builds and drives each build once, and when it fails no draft is made; the fix goes to
    `main`, and the tag is moved to it (`git tag -f`, `git push -f` of the tag), which runs it again. Before, the
    workflow was a dry run on any other start (on demand, and at first on a PR that changed packaging), and a dry run
    on `main` came before each tag: v0.5.0's suite ran three times on one commit.
  - *Amended 2026-12-18 (maintainer, T4-85, #274):* **a release builds macOS only.** No one was known to run the Linux
    AppImage, and its job's flakes on GitHub's Ubuntu runner (an app that hung on quit, a drag a step short) stopped
    v0.6.0's second run after its Mac build had passed. `electron-builder.yml` keeps the AppImage target, so
    `pnpm dist --linux` still builds one, and the Linux job comes back when someone asks for it. The local gate's Linux
    `pnpm check` and CI's Ubuntu job are #274's other part, decided in T4-88's amendment below.
  - *Amended 2026-12-18 (maintainer, T4-88, #274):* **the local gate is the Mac's alone.** `pnpm ci:report` runs
    `pnpm check` and `pnpm e2e` on the Mac and posts `ci:local (macOS)`; its Ubuntu container's `pnpm check`, the
    `ci:local (Linux)` status and `scripts/ci-linux/` went, and CI's run on a push to `main` stops on a
    `ci:local (macOS)` success naming the pushed tree. CI's Ubuntu `pnpm check` stays for contributors' PRs, a run on
    demand and a push to `main` the gate never saw. The platform branches in `src/` stay, and the maintainer's own work
    no longer checks them on Linux; the container comes back from git history with a Linux release.
  - Only the upload job may write to the repository.
- **Notices ship with the app** in `Resources/licenses/`:
  - Canopy's `LICENSE`;
  - the licences of every package bundled into the window, generated by Vite's `build.license` at each build;
  - Monaco's `ThirdPartyNotices.txt` (ADR 0012);
  - node-pty's `LICENSE`;
  - beside them, electron-builder keeps Electron's own `LICENSE` and `LICENSES.chromium.html`.
- **App data:**
  - A packaged Canopy keeps ADR 0008's folder, `Canopy`.
  - An unpackaged run (`pnpm dev`, `pnpm start`, the e2e tests without their own folder) keeps `canopy-dev`, and
    starts fresh: the old `canopy` folder is the packaged app's now (maintainer).
  - `CANOPY_USER_DATA_DIR` wins in both.
- **Test variables in a packaged build:**
  - `CANOPY_USER_DATA_DIR` and `CANOPY_HIDE_WINDOW` are honoured, so a build is checked as `out/` is.
  - `CANOPY_START_DELAY_MS` stays dev-only, as does `CANOPY_E2E_READ_MS` (sprint 4.4), which shortens main's 10 s
    reads for the specs that wait them out.
  - A packaged build never loads `ELECTRON_RENDERER_URL`.

  Whoever can set Canopy's environment can already run anything as the user, so honouring them opens nothing.
- **`PATH`:** started without a terminal (no `TERM`), Canopy reads the `PATH` of the user's login shell
  (`$SHELL -l -i -c`, 5 s at most) while Electron starts. Sessions, shells and the editor inherit it. If the shell
  fails, Canopy keeps its own.
- **Icon:** `build/icon.svg`, an arch of session lights over a trunk, chosen from a spike, is the source of
  `build/icon.png` and `build/icon.icns` (`node scripts/render-icon.ts`).

- *Noted 2026-12-08 (sprint [5.3](../sprints/phase-5/sprint-5.3-workflow-plugin.md)):* the workflow plugin ships in
  `Resources/plugin/` (`resources/plugin/` on Linux), copied from the repo's `plugin/` by `extraResources`, outside
  the asar archive: `claude` reads it as plain files with `--plugin-dir`. Its manifest's version is Canopy's, which a
  unit test holds, so a release bumps both. An unpackaged run uses the repo's `plugin/`.

## Alternatives considered

- **Electron Forge** — official, but ADR 0007 found it heavier and more opinionated. Its makers cover the same
  targets, and electron-builder handled pnpm's `node_modules` and node-pty's unpacking with no extra setup in the
  trial.
- **`@electron/packager` plus our own `.dmg` and AppImage steps** — fewer dependencies, but the `.dmg`, the AppImage,
  ad-hoc signing and the asar unpacking would be ours to maintain.
- **No signature at all** — an arm64 app would be reported as "damaged", with no way to open it from the Finder.
- **Developer ID signing and notarizing now** — the smoothest install, but an Apple Developer account, its yearly fee
  and CI secrets, before any outsider has asked (brief, Deferred).
- **A universal macOS app** — one download, but about twice the size for everyone.
- **A release made by any push to `main`** — builds nobody asked for. A tag is a deliberate act, and a draft release
  is read before anyone can download it.
- **A single-instance lock on the shared folder** instead of a separate dev folder — dev and the release couldn't run
  at once. The maintainer chose separate folders.

## Consequences

- **A first launch from a download needs one manual step on macOS.** The user picks *Open Anyway* in System Settings →
  Privacy & Security, confirms it, and gives their password or Touch ID; or removes the quarantine flag first. Later
  launches open straight away. The README says how (sprint 4.2).
- **Linux has needs of its own.**
  - The user makes the AppImage executable.
  - Hooks need an `nc` that has `-U` (OpenBSD netcat), which the README names.
  - The release workflow drives the Linux build on Ubuntu with Electron's sandbox on, after allowing the unprivileged
    user namespaces Ubuntu 24.04 restricts.
- **A new runtime dependency of the main process** goes in `dependencies` and is checked inside the packed app. A
  package the window bundles goes in `devDependencies`.
- **The Intel macOS build isn't driven by the end-to-end tests**: the macOS runner is Apple silicon. It is built from
  the same files with node-pty's x64 prebuild.
- **Revisit:**
  - if outside users ask for signed builds (Developer ID and notarizing, with CI secrets);
  - if auto-update is wanted (`.zip` and block maps, a feed, and signing);
  - if a contributor takes on Windows;
  - if electron-builder falls behind Electron.
