---
sprint: "4.2"
phase: 4
title: Docs
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned:
opened: 2026-12-06
closed: 2026-12-06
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

- [x] **P1** **The name is checked (T4-1).** The Log records what GitHub, npm and Homebrew showed for "canopy" and
  that the maintainer kept the name. T4-1 is 🟢.
- [x] **P2** **A real Claude screen to replay.** One short turn of the real `claude` (Haiku, a small prompt in a
  throwaway demo repo, in the hidden built app with temporary app data) is captured as the terminal's bytes and
  committed as a fixture under `e2e/fake-agent/`. A new fake `claude` command replays it, and its comment cites the
  Claude Code version and this sprint's Log, as the other commands do. The fixture contains no name, email,
  organisation, account plan or path from the machine that made it. A `grep` for the user's home folder, user name,
  `/var/folders`, `/private/` and `@` finds nothing, and the Log records the check.
- [x] **P3** **Screenshots from a script.** `pnpm exec playwright test -c tools/screenshots` builds a demo scene and
  writes the README's images to `docs/images/`. The scene has two repos, one with a worktree, about five sessions in
  different lights (at least *working*, *needs you*, *finished* and *idle*), usage bars, and the Claude tab
  replaying P2's capture. It writes five images: the window with the Claude tab, *Changes* with a diff, *Files*
  with a file open, *Settings*, and the lights legend (the *?*) open. The script launches the built app only with a temporary `CANOPY_USER_DATA_DIR`,
  `CANOPY_HIDE_WINDOW=1` and no `ELECTRON_RENDERER_URL`, through the same launch helper as `pnpm e2e` (moved to
  `e2e/app.ts`). It lies outside `pnpm e2e`'s `testDir`, so CI doesn't run it. It is typechecked and linted with the
  rest.
- [x] **P4** **Screenshots are clean.** No image shows a path, user name or anything else from the machine that
  made it: repo names and folders are the demo's own (`/tmp`-style paths never appear in the window). Each image is
  under 500 KB. Claude looks at each one and the maintainer approves them.
- [x] **P5** **The README describes Canopy as it is.** It says what Canopy does today and nothing it doesn't: the
  git panel is read-only (no stage, commit, push), worktrees are not removed by Canopy, and there are no
  notifications. Each feature claim matches the built app and the roadmap's 🟢 rows. Deferred work goes under one
  short *Not yet* list that links to the roadmap. The opening line, the status note and the screenshots come before
  the details.
- [x] **P6** **Install and first session.** An *Install* section lists the requirements (macOS, Claude Code
  installed and logged in, git) and how to get Canopy. If 4.1 has merged, that means its release files by name and
  what an unsigned app needs on first open, checked against 4.1's build on this Mac. If not, a placeholder says
  builds are coming and points to building from source (CONTRIBUTING). A *First session* section takes the reader
  from opening Canopy to a session with its light: add a repo, start a session, and answer Claude Code's
  folder-trust prompt in the terminal.
- [x] **P7** **A user guide.** `docs/guide.md` covers the lights (all eight, matching the *?* legend), sessions and
  worktrees (a second session on a repo, found worktrees, *folder gone*), the tabs (Claude, *Changes*, *Files*,
  shells), usage, *Open in…*, Settings, reopening after a restart, what Canopy never touches (your Claude Code
  settings, nothing leaves the machine), and troubleshooting (`claude` not found, a light that looks wrong, where
  the app data is). The README links to it. Every statement matches the built app.
- [x] **P8** **Links hold.** Every relative link and image in `README.md` and `docs/guide.md` points to a file that
  exists, checked by a one-off script whose output is in the Log.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:local` passes before the PR is marked ready (the e2e test still
  passes after its launch helper moves to `e2e/app.ts` and the fake `claude` gains its replay command)
- [x] The screenshot script runs from a fresh `pnpm build` and rewrites `docs/images/` (P3)

### Manual verification
- [x] Claude reads the README and the guide against the built app in the hidden window (temporary app data, fake
  `claude`), switching to another session and back, and fixes every statement that doesn't match (P5, P7)
- [x] The maintainer reads the README as a stranger would and follows *First session* in the built app. If 4.1 has
  merged, they follow *Install* with its build too (P6)
- [x] The maintainer approves the screenshots (P4)

## Parallel work

Runs beside **4.1 build** in its own worktree (maintainer, 2026-12-06).

- **4.1 owns:** `package.json`, the lockfile, the packaging config, `pnpm-workspace.yaml` (T1-5 drops the Electron
  exemption), a new release workflow under `.github/workflows/`, ADR 0016 and its own roadmap rows. It stays out of
  `README.md`, `CONTRIBUTING.md` and `docs/` apart from its ADR, and gives 4.2 the file names for the install
  section.
- **4.2 owns:** `README.md`, the screenshots (`docs/images/`, `tools/screenshots/`), the user guide, T4-1 and its own
  roadmap rows. It stays out of `package.json`, the lockfile, the build config and the workflows. So there is no
  `pnpm screenshots` alias yet; one can follow once both have merged.
- **Install section:** written from 4.1's file names (sent 2026-12-06), so **4.2 merges after 4.1**.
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
- 2026-12-06 — `e2e/app.ts`: the launch code moved out of `e2e/canopy.spec.ts` unchanged, with two options for the
  screenshot script (no classic scrollbars, and a `claude` folder of its own). `pnpm e2e`: 14 passed.
- 2026-12-06 — P2 capture, Claude Code 2.1.337, `--model haiku --permission-mode default` through a wrapper first on
  PATH, in the hidden built app (1280×800 window, temporary app data). The page recorded every byte `onData` brought
  the Claude tab. Accepting the folder-trust prompt for the demo folder (`/tmp/weather-cli`) wrote that folder's
  trust into the user's own Claude Code config, as any first run in a folder does. Three short turns:
  - the first stopped at a Bash permission (`node --version`), a plainer screen than wanted;
  - the second reached *Overwrite file* with a diff, but the script waited for *make this edit* and saved nothing;
  - the third, waiting for either, saved 25,548 characters: *Do you want to overwrite cli.ts?* with the diff.
- 2026-12-06 — P2 scrub, into `e2e/fake-agent/screens/edit-permission.ans`:
  - removed the plan name from the banner (*Haiku 5.5 · Claude Team* → *Haiku 5.5*);
  - the folder `/private/tmp/weather-cli` → `~/code/weather-cli`;
  - removed the terminal queries (`ESC[c`, `ESC[>0q`, `ESC[?u`, OSC 7501) and modes (focus reporting, bracketed paste,
    `?2031`), which xterm would answer into the fake's input.
  - The banner showed no name or email. Every line feed already had a carriage return before it (`\r\r\n`), so the
    fake's terminal adding one changes nothing. `.gitattributes` there keeps git from converting line ends.
  - `grep -c` on the fixture for the home folder, the user name, `/var/folders`, `/private/`, `/tmp/`, `/Users/`,
    `Team` and `@`: 0 each.
- 2026-12-06 — the fake `claude` gained `prompt <text>`, `usage <percent> <dollars>` and `screen <name>`. P3's script
  writes all five images. Claude looked at each: demo repos and commits only, no path or name from this machine. The
  *Claude* page and the repo pages of Settings show paths (the `claude` found, the repo's folder), so the script shoots
  *General*. The mouse rests on the sidebar's empty space, since a hovered pane shows its scrollbar. Sizes: 205–480 KB.
  The repo tints differ from run to run, because they come from each demo folder's random path.
- 2026-12-06 — P5, P7: README and guide written from the built app (the screenshot run switches between sessions,
  tabs and Settings) and the code for what the scene doesn't show (labels, shortcuts, the new-session dialog, Files'
  menu, Settings' fields, the reopen bar, the missing-`claude` message). Corrected on that check: how *Changes* groups
  files, *Remove* waiting for a repo's sessions to stop, and the missing-`claude` message. P6's *Install* is the
  placeholder until 4.1 merges.
- 2026-12-06 — P8: a one-off link check (relative links, images and `#anchors` against GitHub's heading slugs) over
  `README.md` and `docs/guide.md`: 28 ok, broken: 0.
- 2026-12-06 — `pnpm check` passes: typecheck, lint, format, 379 tests. `pnpm e2e` after the fake's new commands:
  14 passed.
- 2026-12-06 — the maintainer approved the five screenshots and the README, including two wording choices: the
  status reads *early*, not *pre-alpha*, and says the maintainer runs Canopy every day. Their read-through of *Your
  first session*, and *Install* from 4.1's build, are still to come (P6).
- 2026-12-06 — `pnpm ci:local` at `e00e1f2` passes: `pnpm check`, then `pnpm e2e` 14 passed.
- 2026-12-06 — 4.1 sent the install inputs (its Log at `27cd2ae`, *For 4.2's install section*), checked against its
  branch: `electron-builder.yml` names `Canopy-${version}-${arch}`, dmg for arm64 and x64, an x64 AppImage, and
  `SHA256SUMS` made with `sha256sum`. README *Install* now lists them, with the first open of an unsigned app on
  macOS (*Open Anyway*, or `xattr -dr com.apple.quarantine`; right-click → *Open* no longer works) and Linux's `nc -U`
  and `libfuse2`. Two points are still unconfirmed and carry an HTML comment in the README: the macOS dialog's wording
  (the maintainer installs 4.1's dry-run `.dmg`) and the Linux build (first built on CI when 4.1's PR is ready).
  CONTRIBUTING: development data in `canopy-dev`, and `pnpm dist` and `pnpm e2e:packaged`. **4.2 now merges after
  4.1**, since both describe 4.1's build.
- 2026-12-06 — macOS first open confirmed (4.1's message): the maintainer installed the release dry run's arm64
  `.dmg` on another Mac, with a browser download's quarantine flag. macOS said Apple could not verify "Canopy" is
  free of malware; *Privacy & Security* showed *Open Anyway*, which opened a second dialog with *Open Anyway*; the
  next open asked for the password or Touch ID, and Canopy worked; after quitting it opened with no prompt. README
  *Install* now says so, and its macOS comment is gone. The Linux one stays until 4.1's PR builds the AppImage on CI.
- 2026-12-06 — Linux build confirmed on CI (4.1's message, checked with `gh run view`): the Release dry run on 4.1's
  PR #17 (run 47667017294, head `c2debd1`) built `Canopy-0.1.0-x86_64.AppImage` on ubuntu-latest and passed, and 4.1
  reports its end-to-end tests ran against the unpacked Linux build, 15 of 15. No one has run it on a Linux desktop
  yet, so the README's Linux steps stay as written; its last HTML comment is gone.
- 2026-12-06 — 4.1 merged (PR #17, `0448b74`); `main` merged in. Conflicts: the roadmap (4.1's rows and Changelog
  kept beside 4.2's) and `e2e/canopy.spec.ts`, whose launch code 4.2 had moved to `e2e/app.ts`: 4.1's packaged-build
  option (`CANOPY_E2E_APP`) moved there too, and its keys per platform and its new test stay in the spec. The brief's
  decision 15 was already amended on `main`. `pnpm ci:local` passes: `pnpm check` with 389 tests, then `pnpm e2e` 15
  passed. `pnpm e2e:packaged` not run here: no `dist/` build in this worktree.
- 2026-12-06 — `pnpm dist` built both `.dmg` files (`Canopy-0.1.0-arm64.dmg`, `-x64.dmg`), and `pnpm e2e:packaged`
  against the arm64 app passed 15 of 15, so the shared launch helper drives a packaged build too. The maintainer
  read *Your first session* and *Install*: fine. The README's header shows 4.1's icon (`build/icon.png`), at the
  maintainer's yes.


## Close

- **Outcome:** a README that shows Canopy as it is today (`README.md`): the window, what it does and what it doesn't
  yet, install from 4.1's builds with the first open of an unsigned app on macOS and the Linux AppImage's needs, a
  first session, and 4.1's icon in its header. A user guide (`docs/guide.md`): sessions and worktrees, all eight
  lights, the tabs, shortcuts, usage, *Open in…*, Settings, reopening, what Canopy never does, troubleshooting. Five
  screenshots (`docs/images/`) from a committed script (`tools/screenshots/`) that drives the hidden built app with the
  fake `claude`, whose *Claude* tab replays one scrubbed screen of the real `claude`
  (`e2e/fake-agent/screens/edit-permission.ans`). The e2e launch code is shared in `e2e/app.ts`. T4-1: the name is
  kept. CONTRIBUTING describes the screenshot script, `pnpm dist`, `pnpm e2e:packaged` and `canopy-dev`.
- **Tests:** `pnpm ci:local` on the tree with `main` merged in: `pnpm check` (389 tests), then `pnpm e2e` 15 passed.
  `pnpm e2e:packaged` against `pnpm dist`'s arm64 app: 15 passed. Link check over the README and the guide: 0 broken.
  CI on [PR #18](https://github.com/eyalalon171/canopy/pull/18): green at `a05013b`
  ([run 47672066941](https://github.com/eyalalon171/canopy/actions/runs/47672066941): macOS and Ubuntu).
- **Manual verification:** confirmed. The maintainer approved the screenshots, the README and its two wording
  choices, and read *Your first session* and *Install*. macOS first open confirmed on the maintainer's install of
  4.1's dry-run `.dmg`; the Linux AppImage built and passed its e2e on 4.1's CI, not yet run on a Linux desktop.
- **ADRs written:** none. The sprint made no hard-to-reverse decision; brief decision 15 was amended in 4.1.
- **Retro:**
  - *Surprises:* the e2e spec conflicted on merge: 4.2 moved its launch code to `e2e/app.ts` while 4.1 changed it
    for packaged builds, and neither sprint's split named `e2e/`. The macOS first-open steps changed twice before a
    real install of the dry-run `.dmg` settled them. The real-`claude` capture took three runs (a Bash permission
    instead of an edit, then a regex that missed *overwrite*); each was a short Haiku turn, so the trial-first habit
    kept them cheap.
  - *Durable:* `/sprint-worktree` step 6 now names shared code (tests and their helpers, shared config) with one owner
    per file. `CLAUDE.md`'s repo map lists `tools/screenshots/`.
- **Deferred:**
  - Tagging `v0.1.0` and publishing the release → T4-2 (Phase 4 Tasks); Phase 4 stays 🟡 until then.
  - A `pnpm screenshots` script, left out while 4.1 owned `package.json` → T4-3.
  - The AppImage on a Linux desktop: no task; Linux is stated as less tested in the README.
  - Every plan item is done.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 4.2 docs
    change: 🟢 in the Phase 4 Sprints table and the Execution queue
    rationale: every plan item done and verified
  - action: add
    target: T4-2
    change: tag v0.1.0, read the draft release, publish it; Phase 4 stays 🟡 until then
    rationale: the phase's exit is a stranger installing from the README, which needs a published release
  - action: add
    target: T4-3
    change: a pnpm screenshots script
    rationale: left out while 4.1 owned package.json (Parallel work)
  ```
- **Next hint:** after 4.2 merges, T4-2: the maintainer tags `v0.1.0`, checks the draft release's files against the
  README's *Install*, and publishes it.
