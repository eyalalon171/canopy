---
sprint: "7.5"
phase: 7
title: Project settings — the permission mode sessions start in, and a spend figure
status: in-progress
planned:
opened: 2026-12-14
closed:
branch: sprint-7.5-project-settings
base: origin/main
depends_on: []
touches:
  - src/main/settings-store.ts
  - src/main/settings-store.test.ts
  - src/renderer/src/SettingsView.tsx
  - src/main/usage-ledger.ts
  - src/main/usage-ledger.test.ts
  - src/main/usage-store.ts
  - src/main/usage-store.test.ts
  - src/main/canopy-session.ts
  - src/main/canopy-session.test.ts
  - src/main/agents/claude/args.ts
  - src/main/agents/claude/args.test.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/index.test.ts
  - src/main/agents/adapter.ts
  - src/main/index.ts
  - src/shared/api.ts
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

- [ ] **P1** A repo's settings page has *Permission mode*, a choice of *Your default* (no flag), *Manual*, *Accept
  edits* and *Auto*, *Your default* until changed. Kept in `settings.json` per repo path, as 7.6's repo modes are
  (ADR 0015); a value that isn't one of the four (a hand edit) reads as *Your default*, and the rest are kept.
- [ ] **P2** Every session Canopy starts or reopens in that repo, worktrees and its lead included, is launched with
  `--permission-mode <mode>` for any choice but *Your default*, which passes no flag. Canopy's own session (no repo)
  never gets one. A change applies to sessions started or reopened after it, as extra arguments do. The value is
  checked in main before it's saved and again by the adapter before it's passed (`checkPermissionMode`, beside
  `checkClaudeArgs` in `args.ts`); nothing is written to the user's settings or `~/.claude.json`.
- [ ] **P3** The project's flag goes after the user's extra arguments, so it wins over a `--permission-mode` there
  (the opening trial: the last one wins). The repo's page says so under the field when the extra arguments carry one.
- [ ] **P4** A `pnpm e1 checks` check, `permission-mode`, launches the real `claude` with each offered mode, reads the
  footer it shows (no prompt sent, no tokens), checks that a repeated flag's last value wins, and lists
  `~/.claude.json`'s keys before and after: a key added or one beyond the every-launch ones is a FAIL.

**Spend figure** (decision 11)

- [ ] **P5** A repo's settings page has *Spend figure*, a dollar amount a day, empty (none) until set: a positive
  number up to 10,000 with at most two decimals, checked in main; a refused value shows its reason by the field.
- [ ] **P6** Within one usage update of a repo's spend today (its sessions' spend since local midnight, as *Usage*
  counts it) passing its figure, *Activity* gets one row in that repo: "Spend today $X passed this project's figure,
  $Y". Once per repo per day; a figure raised past today's spend and passed again warns again. No mode, no session and
  no setting changes.

**Canopy's own session** (T7-1, #153)

- [ ] **P7** Canopy's own session's spend and time are recorded in `usage.json` under a record marked as Canopy's,
  and *Usage* shows them as a line of their own, *Canopy*, apart from every repo and outside every repo's total and
  spend figure. A resumed Canopy session keeps counting on the same line.
- [ ] **P8** What relies on Canopy's session's constant id is written in the Log before anything changes: the kept
  `id` in `canopy-session.json` (`CanopySessionStore`), the session list and `sessions.json`, the session API's
  directory, messages and the loop guard, batch and lead records, the usage ledger (P7), and the status line's
  routing (the watcher matches a report's `session_id` to the conversation it holds). The finding says why its card
  shows no context % today, and whether the fix needs any change to how the id is kept.
- [ ] **P9** Canopy's card shows its context % within one status line report, on a new launch, on a resumed one, and
  after `/clear` in it, as any session's card does.

**Docs**

- [ ] **P10** ADR 0015 amended (the permission mode per repo, the adapter's check and its place after the extra
  arguments; the spend figure), ADR 0017 amended (Canopy's session's line; the figure's daily sum), `docs/guide.md`'s
  settings and usage parts, and `CLAUDE.md`'s *Settings run only what ADR 0015 names* naming the permission mode.

## Testing

### Automated tests

- [ ] Unit: `settings-store.test.ts` (P1, P5: each value's check, a hand-edited value read as its default);
  `args.test.ts` (P2: `checkPermissionMode`); the Claude adapter's launch args (P2, P3: the flag after the extra
  arguments, none for *Your default* or Canopy's session); `usage-ledger.test.ts` (P6: the day's sum crossing the
  figure, once a day, again after a raise; P7: Canopy's record apart from every repo's total);
  `canopy-session.test.ts` (P9, as P8 finds); `checks.test.ts` (P4's verdicts).
- [ ] E2E (`e2e/project-settings.spec.ts`, new): a repo's *Permission mode* set to *Accept edits* in Settings, and a
  session started there shows `--permission-mode acceptEdits` among the fake `claude`'s extras; *Your default* shows
  none. A spend figure passed by the fake's cost logs one *Activity* row (P1, P2, P5, P6). These cross main and the
  window, so they are tested across them (`CLAUDE.md` → *A value that crosses*).
- [ ] E2E: `e2e/usage.spec.ts` (P7: the *Canopy* line), `e2e/canopy-session.spec.ts` (P9: the context % on its
  card). Each fix's test run once with the fix out, and failing.
- [ ] `pnpm e1 checks --only permission-mode` passes on Claude Code 2.1.346 (P4).
- [ ] The close, as the batch's worker: `pnpm typecheck`, `pnpm lint`, `prettier --check` and `vitest related --run`
  on the changed files, the three specs above, through the batch's lock.

### Manual verification

- [ ] In the batch's manual-check row, on a build of `main`: set a test repo's *Permission mode* to *Accept edits*,
  start a session there, and its footer says "accept edits on"; set it back to *Your default*, reopen it, and the
  footer shows your own default. Set a spend figure of $0.01, send one prompt, and *Activity* shows the warning once.
  *Usage* shows a *Canopy* line once Canopy's session has answered something, and its card shows its context %.

### Look

- [ ] The repo's settings page with both fields, the *Activity* warning row and *Usage*'s *Canopy* line, in the built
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

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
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
