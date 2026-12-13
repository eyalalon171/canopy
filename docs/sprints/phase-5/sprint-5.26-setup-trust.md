---
sprint: "5.26"
phase: 5
title: Setup trust — one trust answers every ask for the same text, and the change shown in the repo's settings
status: done
planned: 2026-12-13
opened: 2026-12-13
closed: 2026-12-13
branch: sprint-5.26-setup-trust
base: main
depends_on: []
touches:
  - src/main/index.ts
  - src/main/setup-trust.ts
  - src/main/setup-trust.test.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/ShellPane.tsx
  - src/renderer/src/RepoStartFields.tsx
  - src/renderer/src/SetupDiff.tsx
  - src/renderer/src/styles.css
  - e2e/setup-trust.spec.ts
  - docs/adr/0015-settings.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 5.26 — Setup trust — one trust answers every ask for the same text, and the change shown in the repo's settings

- **Phase:** 5 — Plans
- **Artifact:**
  - *Trust this version* in one session's *Setup* tab also runs every other waiting setup ask of that repo whose
    shown text is the text trusted (T5-84).
  - A repo's settings page shows when its setup script changed since the user trusted it, with the change and
    *Trust this version* there (T5-79).
- **Goal:** a batch started after a changed setup script asks the user once, not once per worktree, and the user
  can trust a change before any worktree asks.
- **Seed:** T5-84 (the second batch of 2026-12-13's retro: three asks for one script) and T5-79 (T5-63's
  follow-up), on what T5-63 shipped (`setupAsks`, `answerSetup` and `checkAndRunSetup` in `src/main/index.ts`,
  `setupTrusted` in `repo-store.ts`, ADR 0015 amended 2026-12-13).

### Decisions at planning (maintainer, 2026-12-13)

- **T5-78 stays open**: the script still runs by its path, not from a private copy of the text shown. ADR 0015's
  threat is a pulled change, not a process racing the run.
- **Only *Trust this version* answers other asks.** *Run once* runs only the session it was given in, as today, and
  *Skip* skips only its own.

## Plan

- [x] **P1 One trust answers every ask for that text** (T5-84). When the user picks *Trust this version* in one
  session's *Setup* tab, each other session whose setup ask waits, for the same repo and script, with the same shown
  text, runs as a check after the trust would.
  - Each such tab shows its script running within 2 s of the click, with no answer of its own. Its first command
    follows as after an answer (5.17, P4; sprint 5.21's prompt argument once setup passed).
  - An ask whose shown text differs keeps waiting, and so does one for another repo or another script.
  - A file that changed again since it was shown is checked as today: that ask stays, showing the new change.
  - The card's "⚠ setup changed" mark and the dock's line (5.25) go once its ask is answered this way.
- [x] **P2 The change shown in the repo's settings** (T5-79). The repo's settings page, under *Setup script*, reads
  the script when the page opens:
  - unchanged since the user turned it on or last trusted it: "Trusted", and nothing else;
  - changed: "Changed since you trusted it", the change as the *Setup* tab shows it (the same component), and
    *Trust this version*;
  - a file that can't be read or shown: says so, with no *Trust this version*, as the *Setup* tab does;
  - a script turned on before T5-63, with no trusted copy: "Not yet trusted", the whole text as new, and *Trust
    this version*.
- [x] **P3 Trust from the settings runs nothing there.** *Trust this version* on the settings page keeps the shown
  text as the trusted version, runs no script, and answers the waiting asks for that text as P1 does. The next new
  worktree's setup then runs with no ask. A file that changed since the page read it is refused ("It changed again;
  here is the new change") and the page shows the new change.
- [x] **P4 Two `CanopyApi` calls**, each checked in main (`CLAUDE.md` → *The window reads and writes the user's
  files only as ADRs 0013 and 0014 allow*: a named call, never a path passed through):
  - one that reads a repo's setup state (off, trusted, changed with its change, or unreadable), for a listed repo
    only, its script's path from the repo's own settings;
  - one that trusts a shown text, refused unless the repo is listed, the script is its setup script, and the file
    still holds that text.

  Each in its own block, commented *5.26*, at the end of `CanopyApi`, `CHANNELS` and the preload's object
  (`docs/workflow.md` → *Every skill*).
- [x] **P5 Docs.**
  - ADR 0015, amended: trust from the repo's settings; one trust answers each waiting ask for the same text.
  - `CLAUDE.md`'s settings rule: the sentence on T5-63 names the repo's settings beside the *Setup* tab.
  - `docs/guide.md`: the setup script's trust, in both places.

## Testing

### Automated tests
- [x] `pnpm check` passes. The gate is the train's in a lead's batch.
- [x] Unit tests:
  - a trust runs each waiting ask of the same repo, script and shown text, and leaves one with another text, another
    repo or another script waiting;
  - *Run once* and *Skip* answer only their own ask;
  - the settings' trust is refused when the file changed since it was read, and when the script isn't the repo's;
  - the state call: off, trusted, changed, unreadable, and a script with no trusted copy.
- [x] `e2e/setup-trust.spec.ts`, with the fake `claude`, and each run once with its fix taken out, which must fail
  (`CLAUDE.md` → *A test of a fix*):
  - two sessions in new worktrees, the repo's script changed: *Trust this version* in one runs both (P1);
  - the settings page shows the change; its *Trust this version* runs nothing, and the next worktree's setup runs
    with no ask (P2, P3). This is the value that crosses from main to the window and back (`CLAUDE.md` → *A value
    that crosses*).

### Manual verification
In the batch's manual-check row, walked once the batch is on `main`, in one build of it, with a throwaway repo under
`canopy-e1/`:
- [ ] A batch of two started after the setup script changed: one *Trust this version* runs both worktrees' setup.
- [ ] Changing the script again shows "Changed since you trusted it" in the repo's settings; *Trust this version*
  there, then a new worktree's setup runs with no ask.

## Parallel work

- **In the batch of 2026-12-13 (the fourth of the day)**, Session 3's, beside T5-85, T5-82, 1.7, 7.3 and 7.6. The
  train's order: T5-85, T5-82, **5.26 third**, 1.7, 7.3, 7.6, the lead's `plan-2026-12-13-5` last.
- **Boundary** (the lead's start prompt, approved by the maintainer at the batch's start): the sprint file as planned
  (P1–P5). 5.26 owns the setup code (`setupAsks`, `answerSetup`, `checkAndRunSetup` in `src/main/index.ts`;
  `src/main/setup-script.ts`; `repo-store.ts`'s trust), `src/renderer/src/ShellPane.tsx`'s *Setup* tab,
  `src/renderer/src/RepoStartFields.tsx` and the new `e2e/setup-trust.spec.ts`.
- **Shared files:** `src/main/index.ts`, `src/shared/api.ts` and `src/preload/index.ts` — 5.26 adds in a block of its
  own, commented *5.26*; 7.6 and 7.3 add theirs, and the later to merge keeps both.
- **Stays out of** `SettingsView.tsx` (7.6's) and `e2e/app.ts` (7.3's: a change there asks the lead first).
  **T5-82** changes the start's checks in `src/main/index.ts`; 5.26 stays in the setup code there.
- **Also touched by others:** ADR 0015, `CLAUDE.md` and `docs/guide.md` (7.6; 7.3 and 1.7 the last two),
  `styles.css` (1.7, 7.3, 7.6): each edit kept to 5.26's own sentences and rules, so a merge keeps both.
- **T5-78 stays open:** the script still runs by its path.
- **Close:** `pnpm check`, then `e2e/setup-trust.spec.ts`, `e2e/coordinated-start.spec.ts` and
  `e2e/docked-asks.spec.ts`, not the full suite; every heavy run through `lockf -k /tmp/canopy-batch-7.lock`. No
  roadmap row or Changelog line on this branch: they go to the lead in the end message. The manual checks run in the
  batch's row T4-27 after the merge.

## Log

- 2026-12-13 — planned; seed: T5-84 (the second batch of 2026-12-13's retro), T5-79 (T5-63)
- 2026-12-13 — opened (planned 2026-12-13), in Session 3's batch, third in its train
- 2026-12-13 — read at the start: the setup code in `src/main/index.ts` holds the asks in a map with no test, so P1's
  matching and P2–P4's state and trust go in a module of their own, `src/main/setup-trust.ts`, with its tests;
  `setup-script.ts` and `repo-store.ts` already had what they need (`checkSetup`, `setupTrusted`, `trustSetup`) and
  are unchanged. A tab answered by another's trust learns it from main, so the API gets an event beside the two
  calls. No dock line exists for a setup ask (5.25 docks a session's asks and messages): the card's mark is what goes.
- 2026-12-13 — P1–P4 built: `SetupAsks.takeShown` gives every ask of the repo and script that showed the trusted text;
  `answerTrusted` in main runs each as a check (`checkAndRunSetup` with no answer, so a file changed again asks again)
  and sends the result to its tab (`onSetupAnswered`), which takes it as its own answer's. The repo's page reads
  `setupState` when it opens and trusts with `trustSetupScript`, refused with the new state when the file changed
  since. The diff moved into `SetupDiff.tsx`, shared by the tab and the page. 10 unit tests;
  `e2e/setup-trust.spec.ts`'s two tests pass, and both fail with `takeShown` answering nothing (the s3 mark stays;
  the settings' note never shows). Looked at in the hidden built app: the page's change, its refusal, *Trusted* with
  the note, and a second worktree's prompt after one trust.
- 2026-12-13 — P5: ADR 0015 amended, `CLAUDE.md`'s settings rule, and `docs/guide.md`'s setup section, which had no
  word of T5-63's trust, and its *never* line. Close: `pnpm check` (110 files, 1328 tests) and
  `e2e/setup-trust.spec.ts` (2), `e2e/coordinated-start.spec.ts` (4) and `e2e/docked-asks.spec.ts` (3) pass, each
  through the batch's lock.

## Close

- **Outcome:** draft PR #131. One *Trust this version*, in a *Setup* tab or on the repo's settings page, runs every
  other *Setup* tab of that repo and script waiting on the same shown text; the others keep waiting, and *Run once*
  and *Skip* answer only their own (T5-84). The repo's page shows *Trusted*, *Changed since you trusted it* or *Not
  yet trusted* with the change and *Trust this version*, which runs nothing there, or why the file can't be checked
  (T5-79).
- **Tests:** `pnpm check` (110 files, 1328 tests, 10 of them new in `src/main/setup-trust.test.ts`);
  `e2e/setup-trust.spec.ts` (2 tests, each failing with the fix taken out), `e2e/coordinated-start.spec.ts` and
  `e2e/docked-asks.spec.ts` pass. The batch's gate is the train's.
- **Manual verification:** in the batch's row T4-27, after the merge (the two checks under *Testing*).
- **Decisions recorded:** ADR 0015 amended (2026-12-13, sprint 5.26).
- **Retro:** the plan's P1 named "the dock's line (5.25)" for a setup ask, which 5.25 never had: a plan that names
  another sprint's UI reads its code first. Running `playwright test` alone after a build with the fix taken out ran
  that stale `out/`, and both tests failed for it: a look or a rerun after a fix-out run goes through `pnpm e2e`,
  which builds.
- **Deferred:** none new; T5-78 (run by path) stays open, as decided at planning.
- **Deviations:**
  ```yaml
  - action: changed
    target: P4
    change: a third CanopyApi member, the event onSetupAnswered, beside the two calls
    rationale: a tab answered by another's trust learns it only from main; it takes the result as its own answer's
  - action: changed
    target: touches
    change: src/main/setup-trust.ts and its test, and src/renderer/src/SetupDiff.tsx, in place of setup-script.ts and repo-store.ts and their tests
    rationale: the asks' matching, the state and the trust needed a tested module; the two files had what they needed already
  - action: dropped
    target: P1's dock line
    change: only the card's mark goes
    rationale: 5.25's dock shows no setup ask
  - action: noted
    target: P1
    change: an answered tab's script starts at 80x24, and the tab sizes it once it takes the result
    rationale: main has no size for a tab that didn't answer
  ```
- **Next hint:** the settings page reads the script when it opens; a trust given in a *Setup* tab while the page is
  open shows on its next opening.
