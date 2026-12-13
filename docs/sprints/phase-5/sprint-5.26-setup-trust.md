---
sprint: "5.26"
phase: 5
title: Setup trust — one trust answers every ask for the same text, and the change shown in the repo's settings
status: planned
planned: 2026-12-13
opened:
closed:
branch: sprint-5.26-setup-trust
base:
depends_on: []
touches:
  - src/main/index.ts
  - src/main/setup-script.ts
  - src/main/setup-script.test.ts
  - src/main/repo-store.ts
  - src/main/repo-store.test.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/ShellPane.tsx
  - src/renderer/src/RepoStartFields.tsx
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

- [ ] **P1 One trust answers every ask for that text** (T5-84). When the user picks *Trust this version* in one
  session's *Setup* tab, each other session whose setup ask waits, for the same repo and script, with the same shown
  text, runs as a check after the trust would.
  - Each such tab shows its script running within 2 s of the click, with no answer of its own. Its first command
    follows as after an answer (5.17, P4; sprint 5.21's prompt argument once setup passed).
  - An ask whose shown text differs keeps waiting, and so does one for another repo or another script.
  - A file that changed again since it was shown is checked as today: that ask stays, showing the new change.
  - The card's "⚠ setup changed" mark and the dock's line (5.25) go once its ask is answered this way.
- [ ] **P2 The change shown in the repo's settings** (T5-79). The repo's settings page, under *Setup script*, reads
  the script when the page opens:
  - unchanged since the user turned it on or last trusted it: "Trusted", and nothing else;
  - changed: "Changed since you trusted it", the change as the *Setup* tab shows it (the same component), and
    *Trust this version*;
  - a file that can't be read or shown: says so, with no *Trust this version*, as the *Setup* tab does;
  - a script turned on before T5-63, with no trusted copy: "Not yet trusted", the whole text as new, and *Trust
    this version*.
- [ ] **P3 Trust from the settings runs nothing there.** *Trust this version* on the settings page keeps the shown
  text as the trusted version, runs no script, and answers the waiting asks for that text as P1 does. The next new
  worktree's setup then runs with no ask. A file that changed since the page read it is refused ("It changed again;
  here is the new change") and the page shows the new change.
- [ ] **P4 Two `CanopyApi` calls**, each checked in main (`CLAUDE.md` → *The window reads and writes the user's
  files only as ADRs 0013 and 0014 allow*: a named call, never a path passed through):
  - one that reads a repo's setup state (off, trusted, changed with its change, or unreadable), for a listed repo
    only, its script's path from the repo's own settings;
  - one that trusts a shown text, refused unless the repo is listed, the script is its setup script, and the file
    still holds that text.

  Each in its own block, commented *5.26*, at the end of `CanopyApi`, `CHANNELS` and the preload's object
  (`docs/workflow.md` → *Every skill*).
- [ ] **P5 Docs.**
  - ADR 0015, amended: trust from the repo's settings; one trust answers each waiting ask for the same text.
  - `CLAUDE.md`'s settings rule: the sentence on T5-63 names the repo's settings beside the *Setup* tab.
  - `docs/guide.md`: the setup script's trust, in both places.

## Testing

### Automated tests
- [ ] `pnpm check` passes. The gate is the train's in a lead's batch.
- [ ] Unit tests:
  - a trust runs each waiting ask of the same repo, script and shown text, and leaves one with another text, another
    repo or another script waiting;
  - *Run once* and *Skip* answer only their own ask;
  - the settings' trust is refused when the file changed since it was read, and when the script isn't the repo's;
  - the state call: off, trusted, changed, unreadable, and a script with no trusted copy.
- [ ] `e2e/setup-trust.spec.ts`, with the fake `claude`, and each run once with its fix taken out, which must fail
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

- **In the batch of 2026-12-13 (the fourth of the day)**, beside T5-85, T5-82, 1.7, 7.3 and 7.6.
- **7.6 modes** and **7.3 leads** add to `src/main/index.ts`, `src/shared/api.ts` and `src/preload/index.ts` too:
  each keeps its own block, and the later to merge keeps both.
- **T5-82** changes the start's checks in `src/main/index.ts`; 5.26 stays in the setup code there.
- **7.6** changes `SettingsView.tsx`; 5.26 stays in `RepoStartFields.tsx`, the repo page's setup part.
- `e2e/app.ts` is 7.3's in this batch: a change there asks the lead first.

## Log

- 2026-12-13 — planned; seed: T5-84 (the second batch of 2026-12-13's retro), T5-79 (T5-63)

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
