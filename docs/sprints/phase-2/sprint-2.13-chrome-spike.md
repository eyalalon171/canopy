---
sprint: "2.13"
phase: 2
title: Chrome spike
status: closed
planned: 2026-12-08
opened: 2026-12-08
closed: 2026-12-08
branch: sprint-2.13-chrome-spike
base: main
depends_on: []
touches:
  - docs/sprints/phase-2/sprint-2.13-chrome-spike.md
  - docs/roadmap.md
issues: []
---

# Sprint 2.13 — Chrome spike

- **Phase:** 2 — Workspace
- **Artifact:** a written verdict, in this file's Log and Close, on whether each Canopy session can have its own
  browser that Claude in Chrome drives, kept apart from the maintainer's own Chrome, and if so how. A follow-up sprint
  or task is planned from it, or a Deferred row if it can't be done.
- **Goal:** find out, cheaply, how to separate the browser Claude uses in a session from the maintainer's own, while
  keeping Claude in Chrome (the extension) rather than another browser tool.
- **Seed:** the maintainer's feedback, 2026-12-08: a browser per session tab, so Claude's browsing stays apart from
  their own Chrome. It must be Claude in Chrome, and spiked first (maintainer).

## Plan

Throwaway work only: scripts and browser profiles live in the scratchpad or a temporary folder, never in the repo,
and the maintainer's own Chrome profile is never opened or changed. Each answer cites the doc or the trial behind it.

- [x] **P1** **Docs first** (`CLAUDE.md`: read the reference): Claude Code's Chrome page, `/chrome`, `--chrome`,
  `claudeInChromeDefaultEnabled`, `CLAUDE_CODE_ENABLE_CFC`; how Claude Code reaches the extension (a native messaging
  host or otherwise); Electron's extension support (`session.loadExtension`, Manifest V3, native messaging). As read
  in planning (2026-12-08): Claude Code lets you choose among connected browsers with `/chrome`, keeps the choice when
  another connects, works in other Chromium browsers (Edge, Brave, Arc, Vivaldi, Opera), and groups a session's tabs
  in a tab group; the docs name no profile or window option.
- [x] **P2** **Two browsers, two sessions:** with a second Chrome instance on its own `--user-data-dir` (or a second
  Chromium browser) running the extension, signed in to the same organization, can two Claude Code sessions each
  drive a different browser at once? Is `/chrome`'s choice per session or shared, and where is it kept?
- [x] **P3** **Chosen at launch:** can a session be started already pointed at a given browser (a flag, an env
  variable, a setting passed with `--settings`), so Canopy could pick it without the user typing `/chrome`?
- [x] **P4** **Inside Canopy:** can an Electron view host the extension and reach Claude Code (the likely blocker:
  native messaging)? A minimal Electron script in the scratchpad, not Canopy itself.
- [x] **P5** **Verdict and options** written up: what works (e.g. a Canopy-launched browser per session or per repo,
  a tab inside the pane, a dedicated browser chosen once), what each costs, what it would need from Canopy (a
  process it launches: ADR 0015 names what settings may run, so a new ADR), and a recommendation. The maintainer
  picks; the follow-up is planned (`/sprint-plan` or `/task`), or a Deferred row is added.

## Parallel work

Other worktrees cut from `main` at `85fe6e0` and open at the same time (2026-12-08): T1-10, T2-18, sprints 2.11
session-cards, 5.2 start-from-plan and 5.3 workflow-plugin. Merge order (maintainer): T1-10, T2-18, 2.11, 5.2, 5.3;
this sprint is docs only and can merge at any time. Before `/sprint-close` marks the PR ready, `main` comes in if it
moved, and `gh pr view <n> --json mergeable` is checked.

- **What this sprint changes:** its own sprint file and its own rows in `docs/roadmap.md` (Execution queue #24, the
  Phase 2 Sprints table, a Changelog entry). No code, so no other sprint's tests drive anything it reshapes. The other
  worktrees edit their own rows of the same tables and the Changelog, where conflicts, if any, stay.
- **Spike files stay out of the repo:** scripts, the Electron script (P4) and browser profiles go in the session's
  scratchpad or a temporary folder.
- **The maintainer's own Chrome profile is never opened or changed.** A second Chrome runs only on its own
  `--user-data-dir` in a temporary folder. Installing anything or signing in is asked first; the maintainer does the
  sign-in in the throwaway profile themselves (maintainer, 2026-12-08, at the opening).
- **Never the maintainer's own Canopy:** P4's Electron script is a separate minimal app, launched with no
  `ELECTRON_RENDERER_URL`, and Canopy itself isn't launched.

## Open questions

- **Extension install in a fresh profile:** it comes from the Chrome Web Store and needs a sign-in per profile. Is
  that a one-time step per profile Canopy could keep, or a blocker for a browser per session? P2 finds out: the
  maintainer installs and signs in when asked.
  *Answered (P2):* once per profile; a profile quit and relaunched came back with the same `deviceId` and no new
  sign-in.
- **Per session or per repo:** if a separate browser works, is one per session needed, or is one per repo (or one
  for all of Claude) enough? Claude in Chrome already groups each session's tabs. Decided at P5, from what the trials
  cost (maintainer, 2026-12-08).
  *Answered (P5):* moot under A, one browser for all of Claude; it stays with B in Deferred.

## Log

- 2026-12-08 — planned; seed: the maintainer's feedback in a planning session (Seed). Kept to Claude in Chrome and a
  spike first (maintainer).
- 2026-12-08 — opened (planned 2026-12-08), in a worktree beside T1-10, T2-18, 2.11, 5.2 and 5.3. Plan kept as
  planned; the maintainer signs in to the throwaway profile when P2 asks; per session or per repo is decided at P5.
  Environment: Claude Code 2.1.339; Google Chrome is the only Chromium-based browser installed; Playwright's
  Chromium is cached.
- 2026-12-08 — **P1, docs and a read of the installed pieces** (Claude Code 2.1.339, Chrome 158):
  - *Claude Code's [Chrome page](https://code.claude.com/docs/en/chrome):* the link is a native messaging host
    manifest that Claude Code writes into each Chromium browser's `NativeMessagingHosts` folder, and Claude Code
    must reach `bridge.claudeusercontent.com`. With more than one browser connected, Claude asks which to use, and
    `/chrome` switches; "Claude keeps using your choice even when another browser connects". The page doesn't say
    whether the choice is per session or where it's kept, and names no profile, `--user-data-dir` or window option.
    Requirements: a direct Anthropic plan, `/login` (not an API key), and the extension signed in to the same
    account and organization. `--chrome`/`--no-chrome`, then `CLAUDE_CODE_ENABLE_CFC`, then
    `claudeInChromeDefaultEnabled` (in `~/.claude.json`) turn it on or off; none chooses a browser. The extension
    puts a session's tabs in a tab group, closed on `/clear`.
  - *Installed:* the manifest `com.anthropic.claude_code_browser_extension.json` is in Chrome's, Chromium's, Edge's
    and Brave's folders. It runs `~/.claude/chrome/chrome-native-host`, a wrapper for `claude --chrome-native-host`,
    and allows only the extension `fcoeoabgfenejglbffodgkkbkcdhcgfn`. The host running now is Claude Desktop's own
    (`Claude.app/…/chrome-native-host`, from its separate `com.anthropic.claude_browser_extension.json`), and it
    listens on `/tmp/claude-mcp-browser-bridge-<user>/<pid>.sock`.
  - *The browsers Claude sees* (this session's `list_connected_browsers`, read only): one, "Browser 1", with a
    `deviceId`, `isLocal` and `inUse`. A session picks one by `deviceId` (`select_browser`), described as the
    browser "chosen for this session", which suggests the choice is per session (P2 checks it).
  - *Undocumented, from the strings in the 2.1.339 binary:* `CLAUDE_CHROME_PAIRED_DEVICE_ID` ("Ignoring
    CLAUDE_CHROME_PAIRED_DEVICE_ID: not a browser extension device id"), `CLAUDE_CHROME_TAB_GROUP_KEY` (`chat:`
    and a lowercase UUID; ignored when one process hosts several sessions) and `CLAUDE_CHROME_PERMISSION_MODE`. The
    first looks like P3's answer, but it's undocumented, so it could change in any release without notice: if
    Canopy used it, `pnpm e1 checks` would have to cover it.
  - *[Electron's extension support](https://www.electronjs.org/docs/latest/api/extensions):* "a subset of the Chrome
    Extensions API", and arbitrary Web Store extensions are a stated non-goal. Only unpacked extensions load, and
    every launch. Missing from the list: `runtime.connectNative`/`sendNativeMessage`, `tabGroups`, `debugger`,
    `sidePanel`, `identity`; `tabs` is partial; MV3 service workers aren't mentioned. So P4 looks blocked from the
    docs alone; the script checks it.
- 2026-12-08 — **P2 and P3, trials** with two throwaway Chromes (B and C, each on its own `--user-data-dir` in the
  scratchpad; the maintainer added the extension and signed in to each) and short Haiku runs of `claude -p --chrome`
  from the scratchpad. No tab was opened in the maintainer's own Chrome.
  - *Every signed-in browser joins the account,* with a `deviceId` and a name ("Browser 1", "Browser 2", …) that is
    positional: it shifts when another browser connects, so only the `deviceId` identifies one. The link goes through
    the account's bridge: the `NativeMessagingHosts` folders in B's and C's profiles are empty, and they connected anyway.
  - *Sign-in is once per profile:* B, quit and relaunched, came back with the same `deviceId` and no new sign-in.
  - *With two or more browsers and no choice made, a session has none* and must ask before any browser action. With
    one, it uses it.
  - *An explicit choice is shared by every session:* `select_browser` (what `/chrome`'s *Choose browser* does) wrote
    `chromeExtension: {pairedDeviceId, pairedDeviceName}` into `~/.claude.json`, and the next new session started
    with that browser "picked last". The key was new, so the trial's choice was undone by deleting it
    (maintainer). One separate browser for all of Claude needs nothing more than that: a Chrome profile made for
    Claude, chosen once.
  - *`CLAUDE_CHROME_PAIRED_DEVICE_ID` pins one session, and only that one:* a run with B's id started with B `inUse`
    and opened its tab there; an unpinned run straight after still had none, and `~/.claude.json` was unchanged.
  - *Two sessions at once, two browsers:* a run pinned to B and one pinned to C, started together, each opened
    `example.com/?canopy=<letter>` in its own browser, in a tab group, in 24 s overall. Their tab ids came from
    different ranges, and the maintainer saw each tab in its own window and nothing new in their Chrome.
  - *Interactive, as Canopy runs it:* `claude --chrome` in a terminal with the variable set still had B `inUse`
    after `/clear` (one Haiku prompt that only listed the browsers). `/chrome` shows *Status: enabled* and a
    *Choose browser* item, but not which browser the session uses.
  - *macOS noticed:* during the interactive trials macOS showed "Canopy tried to access your data from other apps
    and was blocked" (*Files & Folders*). This session runs in the maintainer's Canopy, so the `claude` it started
    counted as Canopy, and `claude --chrome` looks into the browsers' folders when it starts. Every trial worked
    before the maintainer then allowed the access, so Claude in Chrome doesn't need it. A Canopy that starts
    sessions with Chrome on may show its users the same notice.
- 2026-12-08 — **P4, the extension in Electron:** a minimal script in the scratchpad (not Canopy) loaded Claude in
  Chrome 1.0.110 unpacked, copied from B's profile, into a persistent session of Electron 45.6.1, in a hidden window.
  The extension is MV3 with a module service worker, and asks for `debugger`, `tabGroups`, `sidePanel`,
  `nativeMessaging`, `offscreen`, `identity` and more. Electron loaded it with "Permission '…' is unknown" for
  `sidePanel`, `debugger`, `tabGroups`, `notifications`, `webNavigation`, `downloads`, `identity` and `favicon`. Its
  service worker then failed on its first line ("Cannot read properties of undefined (reading 'Color')", i.e.
  `chrome.tabGroups.Color`) and "Service worker registration failed", so nothing of the extension runs. Its own
  page had `runtime.connectNative`, `offscreen` and `scripting`, but no `debugger`, `tabGroups`, `sidePanel`,
  `identity`, `windows` or `tabs.create`. A browser inside Canopy's pane would mean rewriting those APIs for
  someone else's extension, which isn't Canopy's to do: blocked.
- 2026-12-08 — **P5, verdict.** A browser apart from the maintainer's own, which Claude in Chrome drives, is possible
  three ways:
  - **A. One Claude browser for every session:** a Chrome profile made for Claude, signed in once and chosen once
    with `/chrome`. Every session then uses it, each in its own tab group, and the user's own Chrome is left alone.
    It rests only on documented behaviour (P1) and needs no Canopy code (P2).
  - **B. A browser per repo or per session that Canopy launches:** each on its own `--user-data-dir` under Canopy's
    data, each session started with `CLAUDE_CHROME_PAIRED_DEVICE_ID`. P2 and P3 showed the pinning works,
    interactive and after `/clear`. But the variable is undocumented. There is no documented way to learn the
    `deviceId` of a browser Canopy started, and it isn't in the profile in plain form; the account's bridge knows
    it, and Canopy has no business using the user's sign-in token. Each profile also needs a sign-in, so per session
    would mean a sign-in each time, and per repo one per repo. And it would need a new ADR, since Canopy would run
    Chrome (ADR 0015 names what it may run).
  - **C. A browser in Canopy's pane:** blocked (P4).

  The maintainer's pick: **A now, B deferred.** A becomes T2-23, a README note; B becomes a Deferred row that comes
  back when Claude Code documents choosing a browser at launch. The macOS notice becomes T2-24. Per session or per
  repo (the open question) is moot under A, and stays with B in Deferred.

## Close

- **Outcome:** a written verdict in the Log (P1–P5), no code. A browser apart from the user's own, driven by Claude
  in Chrome, works today as **one Claude browser for every session**: a Chrome profile made for Claude, chosen once
  with `/chrome` (T2-23, a README note). **A browser per repo or per session that Canopy launches** works only
  through Claude Code's undocumented `CLAUDE_CHROME_PAIRED_DEVICE_ID`, with no documented way to learn a launched
  browser's id (Deferred). **A browser in Canopy's pane** is blocked: the extension's service worker doesn't start
  in Electron 45. Brought `main` in (T1-10, T2-18) at the close.
- **Tests:** a docs-only sprint. `pnpm ci:local` passes on the closed branch with `main` in: 530 unit tests, 21 e2e
  tests.
  - [x] CI on the PR: [#31](https://github.com/eyalalon171/canopy/pull/31), [run](https://github.com/eyalalon171/canopy/actions/runs/48080003604) passed on Ubuntu and macOS
- **Manual verification:** done in the trials. The maintainer saw each throwaway Chrome get its own session's tab,
  and nothing new in their own Chrome (P2).
- **ADRs written:** none. B would need one (Canopy running Chrome, ADR 0015), and it's deferred.
- **Retro:**
  - *Surprised us:* `/chrome`'s choice is shared by every session, saved as `chromeExtension` in `~/.claude.json`,
    so one trial's `select_browser` changed the browser of the maintainer's own new sessions until the key was
    deleted. The per-session answer came from the binary's strings, an undocumented variable, not from the docs.
    macOS counted the trial's `claude --chrome` as Canopy and blocked its reads of the browsers' folders (T2-24).
    P4 failed fast: Electron didn't know 8 of the extension's permissions, and its worker never registered.
  - *Do differently, now a rule:* a trial checks whether a call writes what every session reads before making it,
    pins the one session instead, and lists `~/.claude.json`'s keys before and after (`CLAUDE.md`, *Trial before
    any full run*).
- **Deferred:** a browser per repo or per session that Canopy launches → the roadmap's Deferred table, back when
  Claude Code documents choosing a browser at launch. The macOS notice → T2-24.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.13 chrome-spike
    change: 🟢
    rationale: the Plan is done; the verdict is A now, B deferred, C blocked
  - action: add
    target: T2-23
    change: a README note on giving Claude in Chrome its own Chrome profile, chosen once with /chrome
    rationale: A works today with no Canopy code (P2, P5; maintainer)
  - action: add
    target: T2-24
    change: the macOS "access your data from other apps" notice when claude --chrome runs under Canopy
    rationale: seen in P3's interactive trials; Canopy's users may meet it (maintainer)
  - action: add
    target: Deferred
    change: a browser per repo or per session that Canopy launches
    rationale: it rests on an undocumented variable and an id Canopy can't learn (P2, P3, P5; maintainer)
  ```
- **Next hint:** T2-23 wants a few days with a Claude profile before the README note is written.
