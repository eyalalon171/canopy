---
sprint: "4.5"
phase: 4
title: Watched walk
status: in-progress
planned: 2026-12-18
opened: 2026-12-18
closed:
branch: sprint-4.5-watched-walk
base: main
depends_on: []
touches:
  - tools/walk/
  - package.json
  - plugin/skills/sprint-close/SKILL.md
  - docs/workflow.md
  - CLAUDE.md
issues: []
---

# Sprint 4.5 — Watched walk

- **Phase:** 4 — Public release
- **Artifact:** `pnpm walk launch` and `pnpm walk watch` in `tools/walk/`, a walk page template whose steps Claude marks
  from evidence as the user walks, and the method written in `/canopy:sprint-close` step 5 and `docs/workflow.md`
- **Goal:** In a manual walk the user only does the steps: Claude watches the check Canopy, marks each step from what it
  left behind, asks the user only about looks, and stops the walk at the first failure.
- **Seed:** the maintainer's interview of 2026-12-18 during T4-69's walk, after step 12: each step was checked only
  when the user asked, one at a time (replaces T4-80's row)

## Decisions (the interview, 2026-12-18)

1. **Claude marks** each step *Pass* or *Fail* from what it left behind: *Activity*, `messages.json`, `batch.json`, the
   sessions' transcripts, git, Canopy's files. The user marks only looks, and may override any mark.
2. **Claude reads the window, read-only**: it launches the check Canopy with Playwright, **shown**, on a temporary data
   folder and without `ELECTRON_RENDERER_URL`. The user drives it with their own mouse and keys. Claude reads its DOM
   and takes screenshots, and never clicks or types in it.
3. **The step is found from what happens**: each new event is matched to the next open step. The user doesn't report
   progress.
4. **A failure stops the walk three ways**: a red banner on the page naming the step, with the steps after it greyed;
   a Mac notification; and a chat message.
5. **After a failure Claude diagnoses** (Canopy, the step's text, or timing) and proposes *retry*, *skip with a
   follow-up row* or *end the walk*. Nothing continues until the user picks.
6. **A step's own text may be fixed mid-walk**, after Claude reads the page's current data (marks, notes, screenshots)
   so nothing the user wrote is lost, and with a notice to the user saying what changed.
7. **Before a walk, only new or risky steps are trialled** in a hidden build with real Claude. A step carried over
   from a walk that passed isn't.
8. **A look** gets Claude's screenshot and what it sees, marked *looks right, confirm?*; the user presses *Pass* or
   *Fail*.
9. **The generic method goes in the plugin's `/canopy:sprint-close` step 5**, in the user's words with no names from
   this repo; this repo's means (the launch, the files read, the page) go in `docs/workflow.md`.
10. **The tooling is in the repo**, in `tools/walk/`: a launcher, a watcher and the page's template.
11. **T4-69 pauses after step 12** (steps 1–12 passed; step 11 after a slower prompt). Its steps 13–31 are this
    sprint's first run, on the same data folder.

## Plan

- [ ] **P1** `pnpm walk launch <data folder> [app]` starts the check Canopy **shown**, with `CANOPY_USER_DATA_DIR` set to
  that folder and without `ELECTRON_RENDERER_URL` or any `CANOPY_*` session variable; it refuses a data folder outside
  the system's temporary folder, so it can never open the maintainer's own data. `app` defaults to the `pnpm dist`
  build for this machine.
- [ ] **P2** The launcher serves only reads on `127.0.0.1`: the text and attributes of a selector, the sidebar's
  sessions, and a screenshot of the window. It has no route that clicks, types, presses a key or evaluates script; a
  unit test lists its routes.
- [ ] **P3** `pnpm walk watch <data folder>` prints one line per event: a new *Activity* row (a turn's start and end, a
  call, a Window row), a message's status change in `messages.json`, a change in `batch.json`, a tool call or answer in
  a transcript of the data folder's sessions, and a repo's `HEAD` or branch change. A prompt or reply is cut to 120
  characters, and nothing from outside the data folder's sessions and repos is printed.
- [ ] **P4** A walk's steps live in a `steps.json` published beside the page. Each step has its text, its `check` (what
  in the watcher's events or the files passes it, and what fails it) and `look: true` when it needs the user's eyes.
- [ ] **P5** The page template (`tools/walk/page/`, T4-69's page with T4-67's save fix) shows each step's Claude line
  (*watching*, *✓ passed* with its evidence, *✗ failed*, *looks right, confirm?* with a screenshot). Its progress
  counts Claude's marks and the user's, and the user's mark wins over Claude's.
- [ ] **P6** A failure puts a red banner at the top naming the step and what failed, greys the steps after it, sends a
  Mac notification and a chat message with the evidence, the cause and the three choices; the banner clears only on
  the user's choice.
- [ ] **P7** A live edit of a step reads every record of the page's data first, republishes the page alone, and tells
  the user what changed; the marks, notes and screenshots read before are all there after.
- [ ] **P8** `/canopy:sprint-close` step 5 says the method in the user's words (Decisions 1–8), with no names from this
  repo; `docs/workflow.md` → *sprint-close* names `pnpm walk launch` and `watch`, the files read and the page template;
  `CLAUDE.md`'s manual-check rule says so, and that a walk's window is the one launch that is shown.
- [ ] **P9** T4-69's steps 13–31 are walked watched on its data folder: each step marked by Claude or confirmed by the
  user, each failure stopped and handled as in P6; then T4-69's row closes.

## Testing

### Automated tests
- [ ] `pnpm check` passes, and the gate `pnpm ci:report` on the sprint PR
- [ ] The launcher: its route list holds only reads; a data folder outside the temporary folder is refused; the
  launch environment has no `ELECTRON_RENDERER_URL` or `CANOPY_*` session variable
- [ ] The watcher: each kind of event from a fixture cut from a real walk's data folder, keeping only the fields it
  reads; a reply cut to 120 characters
- [ ] The page's step logic (a check against events, the user's mark winning, the steps after a failure greyed), as a
  unit test of its script

### Manual verification
- [ ] P9: T4-69's steps 13–31, walked watched
- [ ] One step made to fail on purpose stops the walk: the banner, the notification and the chat message all come, and
  *retry* clears it
- [ ] A step's text changed mid-walk keeps every mark, note and screenshot made before it

## Parallel work

- **Runs beside:** nothing else; it is the only item of Session 1's batch (batch 9, approved at its start on
  2026-12-18). Session 1 leads it from the main checkout and keeps the roadmap: this branch sends it the sprint's row,
  its Changelog line and its follow-ups (rows with no ids) in its end message.
- **Owns:** `tools/walk/`, its `pnpm walk` script in `package.json`, `plugin/skills/sprint-close/SKILL.md` (step 5),
  `docs/workflow.md` (its *sprint-close* part, and where *batch* names a walk) and `CLAUDE.md`'s manual-check and
  hidden-launch rules (the maintainer approves those edits, P8).
- **Stays out of:** `src/`, `e2e/`, every other skill, and the roadmap.
- **The batch's lock:** every heavy run (typecheck, lint, vitest, build, dist, the app's launch) goes through
  `lockf -k /tmp/canopy-batch-9.lock <command>`, one at a time.
- **The opening's trial** (open question 1) launches the main checkout's `dist/` build shown, on a data folder of its
  own under the system's temporary folder: never T4-69's `canopy-e1/d469`, which T4-69's check Canopy may still have
  open, and never the maintainer's data.
- **Manual checks:** P9 and the Testing section's manual checks are the batch's manual-check row (T4-81), walked after
  the merge with the lead watching; this sprint's close leaves them unchecked and names them.
- **The close:** `pnpm typecheck`, `pnpm lint`, `pnpm exec prettier --check` and `pnpm exec vitest related --run` on
  every changed file; no e2e spec (nothing in `src/` or `e2e/` changes); `/canopy:sprint-resume` on this branch and a
  read of the changed skill by a fresh session (`claude --plugin-dir <worktree>/plugin --model claude-haiku-5-5`,
  under `env -u` for each `CANOPY_*` variable); then the push, the draft PR and `gate` `kind: check` on its head.

## Open questions

- **Real keys in a Playwright window**: do the user's own keys reach the shown window as they do Canopy launched from
  Terminal, ⌘. and ⌘Esc included (T4-52)? Trial at the opening.
- **Two steps with the same event**: the next open step wins; when that's ambiguous, Claude asks in the chat.
- **The monitor's 30-minute limit**: the watcher is re-armed at each expiry; say in the skill that a long walk needs
  it.
- **Claude's screenshots on the page**: uploaded with the artifact's assets, or kept beside the page as files.

## Log

- 2026-12-18 — planned; seed: the maintainer's interview during T4-69's walk, after step 12
- 2026-12-18 — opened (planned 2026-12-18), in Session 1's batch 9 as its only item
