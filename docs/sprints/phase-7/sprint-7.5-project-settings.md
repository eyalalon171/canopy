---
sprint: "7.5"
phase: 7
title: Project settings — the permission mode sessions start in, and a spend figure
status: closed
planned:
opened: 2026-12-14
closed: 2026-12-14
branch: sprint-7.5-project-settings
base: origin/main
depends_on: []
touches:
  - src/main/settings-store.ts
  - src/main/settings-store.test.ts
  - src/renderer/src/SettingsView.tsx
  - src/main/usage-ledger.ts
  - src/main/usage-ledger.test.ts
  - src/main/agents/claude/args.ts
  - src/main/agents/claude/args.test.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/index.test.ts
  - src/main/agents/adapter.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/hooks.test.ts
  - src/main/sessions.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/project-settings.ts
  - src/shared/activity.ts
  - src/preload/index.ts
  - src/renderer/src/UsageView.tsx
  - src/renderer/src/ActivityView.tsx
  - src/renderer/src/styles.css
  - e2e/usage.spec.ts
  - e2e/canopy-session.spec.ts
  - e2e/project-settings.spec.ts
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - docs/adr/0015-settings.md
  - docs/adr/0017-usage-over-time.md
  - docs/guide.md
  - CLAUDE.md
issues: [153]
---

# Sprint 7.5 — Project settings

- **Phase:** 7 — Fly
- **Artifact:** a repo's settings page with *Permission mode* (your default, manual, accept edits, auto), which every
  session Canopy starts or reopens in that repo starts in, and *Spend figure*, a daily dollar figure whose passing
  logs one warning in *Activity*; Canopy's own session's spend on a line of its own in *Usage*; its context % on its
  card.
- **Goal:** each project picks how its sessions start and how much a day is a lot, without Canopy touching the user's
  Claude Code settings or changing anything when the figure is passed.
- **Seed:** the [leads brief](../../research/briefs/leads-design-brief.md)'s decisions 7 and 11 and its 7.5
  criterion; roadmap row 7.5 (split from 7.3, 2026-12-12); T7-1 and #153 folded in (maintainer, 2026-12-14).

## Plan

Decided at the opening (maintainer, 2026-12-14): the modes offered are the user's default, `manual`, `acceptEdits` and
`auto`; the figure is per local day; its warning is a row in *Activity* only ("not important to me for now to see that
in my face"), nowhere else.

**Permission mode** (decision 7)

- [x] **P1** A repo's settings page has *Permission mode*, a choice of *Your default* (no flag), *Manual*, *Accept
  edits* and *Auto*, *Your default* until changed. Kept in `settings.json` per repo path, as 7.6's repo modes are
  (ADR 0015); a value that isn't one of the four (a hand edit) reads as *Your default*, and the rest are kept.
- [x] **P2** Every session Canopy starts or reopens in that repo, worktrees and its lead included, is launched with
  `--permission-mode <mode>` for any choice but *Your default*, which passes no flag. Canopy's own session (no repo)
  never gets one. A change applies to sessions started or reopened after it, as extra arguments do. The value is
  checked in main before it's saved and again by the adapter before it's passed (`checkPermissionMode`, beside
  `checkClaudeArgs` in `args.ts`); nothing is written to the user's settings or `~/.claude.json`.
- [x] **P3** The project's flag goes after the user's extra arguments, so it wins over a `--permission-mode` there
  (the opening trial: the last one wins). The repo's page says so under the field when the extra arguments carry one.
- [x] **P4** A `pnpm e1 checks` check, `permission-mode`, launches the real `claude` with each offered mode, reads the
  footer it shows (no prompt sent, no tokens), checks that a repeated flag's last value wins, and lists
  `~/.claude.json`'s keys before and after: a key added is a FAIL (it records only their count and any added name,
  never the account's own keys).

**Spend figure** (decision 11)

- [x] **P5** A repo's settings page has *Spend figure*, a dollar amount a day, empty (none) until set: a positive
  number up to 10,000 with at most two decimals, checked in main; a refused value shows its reason by the field.
- [x] **P6** Within one usage update of a repo's spend today (its sessions' spend since local midnight, as *Usage*
  counts it) passing its figure, *Activity* gets one row in that repo: "<repo> spent $X today, past its figure of
  $Y". Once per repo per day; a figure raised past today's spend and passed again warns again. No mode, no session and
  no setting changes.

**Canopy's own session** (T7-1, #153)

- [x] **P7** Canopy's own session's spend and time are recorded in `usage.json` under a record marked as Canopy's,
  and *Usage* shows them as a line of their own, *Canopy*, apart from every repo and outside every repo's total and
  spend figure. A resumed Canopy session keeps counting on the same line.
- [x] **P8** What relies on Canopy's session's constant id is written in the Log before anything changes: the kept
  `id` in `canopy-session.json` (`CanopySessionStore`), the session list and `sessions.json`, the session API's
  directory, messages and the loop guard, batch and lead records, the usage ledger (P7), and the status line's
  routing (the watcher matches a report's `session_id` to the conversation it holds). The finding says why its card
  shows no context % today, and whether the fix needs any change to how the id is kept.
- [x] **P9** Canopy's card shows its context % within one status line report, on a new launch and on a resumed one,
  as any session's card does. Reshaped by P8 (2026-12-14): it already does, so no change to how the id is kept; an
  e2e test keeps it so.

**Docs**

- [x] **P10** ADR 0015 amended (the permission mode per repo, the adapter's check and its place after the extra
  arguments; the spend figure), ADR 0017 amended (Canopy's session's line; the figure's daily sum), `docs/guide.md`'s
  settings and usage parts, and `CLAUDE.md`'s *Settings run only what ADR 0015 names* naming the permission mode.

## Testing

### Automated tests

- [x] Unit: `settings-store.test.ts` (P1, P5: each value's check, a hand-edited value read as its default);
  `args.test.ts` (P2: `checkPermissionMode`); the Claude adapter's launch args (P2, P3: the flag after the extra
  arguments, none for *Your default* or Canopy's session); `usage-ledger.test.ts` (P6: the day's sum crossing the
  figure, once a day, again after a raise; P7: Canopy's record apart from every repo's total);
  `canopy-session.test.ts` (P9, as P8 finds: none needed, P9 being an e2e test); `checks.test.ts` (P4's verdicts).
- [x] E2E (`e2e/project-settings.spec.ts`, new): a repo's *Permission mode* set to *Accept edits* in Settings, and a
  session started there shows `--permission-mode acceptEdits` among the fake `claude`'s extras; *Your default* shows
  none. A spend figure passed by the fake's cost logs one *Activity* row (P1, P2, P5, P6). These cross main and the
  window, so they are tested across them (`CLAUDE.md` → *A value that crosses*).
- [x] E2E: `e2e/usage.spec.ts` (P7: the *Canopy* line), `e2e/canopy-session.spec.ts` (P9: the context % on its
  card). Each fix's test run once with the fix out, and failing.
- [x] `pnpm e1 checks --only permission-mode` passes on Claude Code 2.1.346 (P4).
- [x] The close, as the batch's worker: `pnpm typecheck`, `pnpm lint`, `prettier --check` and `vitest related --run`
  on the changed files, the three specs above, through the batch's lock.

### Manual verification

- [ ] (Deferred to the batch's manual-check row, on a build of `main`.) In the batch's manual-check row, on a build of `main`: set a test repo's *Permission mode* to *Accept edits*,
  start a session there, and its footer says "accept edits on"; set it back to *Your default*, reopen it, and the
  footer shows your own default. Set a spend figure of $0.01, send one prompt, and *Activity* shows the warning once.
  *Usage* shows a *Canopy* line once Canopy's session has answered something, and its card shows its context %.

### Look

- [x] The repo's settings page with both fields, the *Activity* warning row and *Usage*'s *Canopy* line, in the built
  app (`CANOPY_HIDE_WINDOW=1`, a temporary `CANOPY_USER_DATA_DIR`, without `ELECTRON_RENDERER_URL`), dark
  screenshots, switching to another session and back.

## Parallel work

In Session 1's batch (2026-12-14, the second), approved by the maintainer at its start. Boundary, as given:

- **Owns** `src/main/settings-store.ts`, `src/renderer/src/SettingsView.tsx`, `src/main/usage-ledger.ts`,
  `src/main/usage-store.ts`, `src/main/canopy-session.ts` and their tests.
- **Shared with 7.1 fly-watch, which merges after this and keeps both:** `src/main/agents/claude/args.ts` and the
  adapter (`src/main/agents/adapter.ts`, `src/main/agents/claude/index.ts`). 7.1 also lists `settings-store.ts`,
  `SettingsView.tsx`, `src/shared/activity.ts` (here: one `WindowAction` value for P6, at the end of the union),
  `tools/e1-harness/src/checks-run.ts` and `checks.test.ts`; its tests that drive what this reshapes are
  `e2e/fly.spec.ts` and `e2e/modes.spec.ts` only where they read the repo's settings page.
- **Files every branch adds to** (`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`): a block of this
  sprint's own at the end of `CanopyApi`, `CHANNELS` and the preload's object, commented 7.5.
- **Own blocks in files shared with 7.1 (after this) and T5-96 (before this):** ADR 0015, `docs/guide.md`,
  `CLAUDE.md`, `tools/e1-harness/src/checks.ts`.
- **Stays out of** `e2e/fake-agent/` and `e2e/app.ts` (7.1's): the fake already shows unknown flags as extras. A
  change there goes to Session 1 as a request.
- **Also touches,** named by no other open branch: `src/renderer/src/UsageView.tsx` (P7) and
  `src/renderer/src/ActivityView.tsx` (P6's row, if its window rows need a new mark).
- **E2E:** `e2e/usage.spec.ts`, `e2e/canopy-session.spec.ts` and `e2e/project-settings.spec.ts`, never the full suite.
- **Every heavy run** through `lockf -k /tmp/canopy-batch-2026-12-14-2.lock <command>`, one at a time.
- **Merge order:** T5-96, then this, then 7.1. This branch declares `merge_after` T5-96 (ADR 0015, `docs/guide.md`,
  `CLAUDE.md`, `checks.ts`).
- **Roadmap:** no row edited here; the final text of 7.5's and T7-1's rows, a Changelog line, follow-ups and the manual
  check go to Session 1 in the end message.

## Log

- 2026-12-14 — opened; seed: the leads brief's decisions 7 and 11, roadmap row 7.5, T7-1 and #153 folded in
  (maintainer, 2026-12-14). In Session 1's batch.
- 2026-12-14 — opening trial of `--permission-mode` on Claude Code 2.1.346, screen only and nothing submitted, in a
  trusted folder under `canopy-e1/`. Each offered mode shows in the footer (`acceptEdits` "accept edits on", `auto`
  "auto mode on", `manual` "manual mode on"; `plan` and `dontAsk` too, and `default` is still taken as `manual`). With
  no flag a session takes the user's own default (auto on the maintainer's Mac). Given twice, the last wins. An
  unknown mode exits 1 with `error: option '--permission-mode <mode>' argument 'bogus' is invalid`. No mode saved
  anything: the `~/.claude.json` keys that changed (`numStartups`, `projects`, the feature-flag caches, tips) change
  on every launch, the no-flag baseline's included. `auto` showed no opt-in prompt, though this account has used auto
  before, so a first-time user's may differ: P4's check runs it, and the guide says so if it does.
- 2026-12-14 — design questions settled (maintainer): the four modes (P1); the figure per local day (P5); its warning
  a row in *Activity* only (P6).
- 2026-12-14 — #153, first read, to finish in P8: the window's `usage` action applies to any card, Canopy's included,
  and `sessionRow` doesn't hide its context %, so the gap is on main's side. The watcher routes a status line report
  by its `session_id` against the conversation it holds (`ClaudeWatcher.hook`), and Canopy's session is launched with
  the kept conversation (`--resume`) under its constant Canopy id; Canopy's session is never passed to
  `ledger.started`, so the ledger ignores its costs (T7-1's cause).
- 2026-12-14 — P8 done: what relies on Canopy's session's constant id (its Canopy id; the conversation it holds may
  differ, kept as `conversationId`):
  - `CanopySessionStore`: `next()` resumes the kept conversation under the kept `id`; `is`, `runningId`, `prompted`,
    `conversation` and `exited` act only for that id. This is the design (ADR 0010, amended in 7.3).
  - `Sessions`: the id is Canopy's key for the running session (`resumeId`), and the watcher is given the
    conversation to follow, so a resume under the same id is how a restart keeps one card.
  - The window's card: `canopyRequested` makes the card, and its `id` comes from the start, so events reach it by that
    id (the `usage` action included).
  - Session API and messages: the directory knows it as `canopy: true` by its id; a message to it names it by `Canopy`
    or the id, and messages waiting for it, and `messages.json`'s thread, stay on one id across launches. The loop
    guard's counts are in memory, per launch. Nothing in batches or leads stores it: it is never a lead.
  - `sessions.json`: it isn't saved there (its start doesn't call `saved.started`), so the reopen list never shows it.
  - The usage ledger: never told it started, so its costs and time are dropped (T7-1). P7 records it under the same id
    across launches, which a constant id makes one line.
  - The status line: routed by the conversation the watcher holds (`ClaudeWatcher.hook` compares `session_id` with it),
    not by Canopy's id, so a constant id doesn't stop the context % reaching the card.
- 2026-12-14 — #153: no fault found. A new test (`canopy-session.spec.ts`, the fake typing `usage 42 0.5`, then `usage
  17 0.6` after a relaunch's resume) passes on `main`'s code, and the saved e1 runs show the real `claude` reporting
  context at once on a `--resume` (the 2026-12-10 `resume` run: 4% 0.4 s after the relaunch, no prompt) and in a
  folder that isn't a repo (7.3's `canopy` run). The maintainer's Canopy, read-only: `canopy-session.json`'s
  `conversationId` is the one its `claude` runs `--resume` with, and the maintainer confirms its card shows a % now.
  The likely sighting is right after a `/clear` in it (its transcripts show one at 14:31 that day): a new conversation
  reports no context until its first turn, on every card, as measured in sprint 2.1. So P9 needs no code change; the
  test stays, and the PR closes #153 with this finding.

- 2026-12-14 — P1–P7 built. The mode is kept in `settings.json` under `projects.permissionModes` and the figure under
  `projects.spendFigures`, per repo path (ADR 0015 amended); `claudeArgs` puts `--permission-mode` after the extra
  arguments and before the first command's `--`; the adapter passes only `manual`, `acceptEdits` or `auto`. Canopy's
  session is now given to `ledger.started` marked `canopy`, which is T7-1's fix: `e2e/usage.spec.ts`'s new test, run
  with that line out, failed (no *Canopy* row), and passes with it. The ledger keeps the last figure passed per repo
  and day (`spendPassed` in `usage.json`, ADR 0017 amended), so a restart doesn't warn twice.
- 2026-12-14 — P4: `pnpm e1 checks --only permission-mode` PASS on Claude Code 2.1.346, twice. The first run's drive
  recorded every `~/.claude.json` key name, which carry the account's own; it now records only their count and any
  name added, and the fixture was cut from the second run with only the marks the check reads.
- 2026-12-14 — the look, in the hidden built app with a temporary data folder: the repo page's *Sessions* fields, a
  refused figure's reason, the *Activity* row and *Usage*'s *Canopy* line, switching to Canopy's session and back.
  It found two things, both fixed: Esc in the figure field closed Settings as well as undoing the draft (now it only
  undoes, as the other fields' Esc), and the *Activity* row didn't name its repo ("Spend today $3.10 passed this
  project's figure"); it now reads "weather-app spent $3.10 today, past its figure of $2.50", as P6 planned.

## Close

- **Outcome:** a repo's settings page has a *Sessions* part. *Permission mode* (*Your default*, *Manual*, *Accept
  edits*, *Auto*) starts and reopens that repo's sessions with `--permission-mode <mode>`, after the extra arguments so
  it wins, checked in main and by the adapter, never written to Claude Code's settings; *Your default* passes none,
  and Canopy's own session never gets one. *Spend figure a day*, a dollar amount, puts one row in *Activity* when the
  repo's spend today passes it ("<repo> spent $X today, past its figure of $Y"), once a day and again after a raise;
  nothing else changes. Canopy's own session's spend and time are a *Canopy* line of their own in *Usage*, in no
  repo's total or figure (T7-1). Canopy's card shows its context %, new and resumed (#153): no fault found, kept by an
  e2e test. `pnpm e1 checks` gains `permission-mode`. Branch `sprint-7.5-project-settings`.
- **Tests:** through the batch's lock, on the changed files: `pnpm typecheck`, `pnpm lint`, `prettier --check`,
  `vitest related --run` (47 files, 754 tests), and `e2e/project-settings.spec.ts`, `e2e/usage.spec.ts` and
  `e2e/canopy-session.spec.ts` (8 tests, 14 s). T7-1's test failed with its fix out. `pnpm e1 checks --only
  permission-mode` PASS. The gate is the train's.
- **Manual verification:** in the batch's manual-check row, on a build of `main` once the batch is merged (the Testing
  section's check).
- **Decisions recorded:** ADR 0015 amended (the permission mode and spend figure per repo); ADR 0017 amended (Canopy's
  line; the figure's daily comparison and `spendPassed`); `CLAUDE.md`'s *Settings run only what ADR 0015 names*;
  `docs/guide.md`'s settings, usage and activity parts.
- **Retro:**
  - *Surprises:* #153 had no fault to fix: P8's reading and a test that passes on `main` showed the card already gets
    its %, and the likely sighting was a `/clear`. T7-1 was one missing call. The first e1 run's drive wrote every
    `~/.claude.json` key name into its run, which carry the account's own; caught before the fixture was cut.
  - *The look found two bugs the specs didn't:* Esc in the figure field also closed Settings, and the *Activity* row
    didn't name its repo.
- **Deferred:** follow-ups, sent to the lead: the spend warning shows only in *Activity*, by the maintainer's choice;
  a card or the repo row could show it later. 7.1's fly-watch could read the figure. `plan` and `dontAsk` modes, not
  offered, could be added once someone asks.
- **Deviations:**
  ```yaml
  - action: reshape
    target: docs/sprints/phase-7/sprint-7.5-project-settings.md touches
    change: added src/shared/project-settings.ts, src/main/sessions.ts, src/main/agents/claude/hooks.ts and its test,
      and checks.fixture.json; dropped usage-store.ts and canopy-session.ts with their tests, which needed no change
    rationale: the launch args are built in hooks.ts and the start options pass through sessions.ts; the ledger, not
      its store, holds the new record
  - action: reshape
    target: P9
    change: no change to how Canopy's session's id is kept; an e2e test keeps its context % on its card
    rationale: P8 found it already shows
  ```
- **Next hint:** none beyond the batch's own order (7.1 next, keeping both in the shared files).
