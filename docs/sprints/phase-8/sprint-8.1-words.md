---
sprint: "8.1"
phase: 8
title: Words — one plain vocabulary in the window, the docs and Claude's replies
status: planned
planned: 2026-12-11
opened:
closed:
branch: sprint-8.1-words
base:
depends_on: ["7.4", "5.25"]
touches:
  - src/renderer/src/
  - src/main/index.ts
  - src/main/menu.ts
  - src/main/sessions.ts
  - src/main/first-run.ts
  - src/main/agents/claude/first-run.ts
  - src/main/asks/start-session.ts
  - src/main/asks/remove-worktree.ts
  - src/main/batch/rule.ts
  - src/main/repo-store.ts
  - src/main/agents/adapter.ts
  - src/main/agents/claude/
  - src/shared/api.ts
  - src/preload/index.ts
  - e2e/
  - tools/e1-harness/
  - tools/screenshots/
  - README.md
  - docs/guide.md
  - docs/images/
  - docs/adr/
  - docs/research/briefs/canopy-design-brief.md
  - docs/research/briefs/projects-design-brief.md
  - docs/research/briefs/leads-design-brief.md
issues: []
---

# Sprint 8.1 — Words — one plain vocabulary in the window, the docs and Claude's replies

- **Phase:** 8 — Projects
- **Artifact:** the window, the README and the guide speak set C (*Project*, *Branch*, *Main*, *Snapshot*, *Back up*,
  *Get updates*, *Review request*, *Merge into main*), or whichever set the mockup picks, with git's term in each
  word's tooltip. A per-project *Claude's words* setting makes Claude use the same words, through the Claude adapter.
  An e2e test fails when a git word is back in the window's text, and an e1 check fails when Claude Code stops
  honouring the instruction.
- **Goal:** someone who has never used git reads every word in the window without looking one up, and Claude uses
  the same words when the project asks it to.
- **Seed:** the [projects brief](../../research/briefs/projects-design-brief.md): decisions 1–3 and 9, its accepted
  defaults, its pre-registered criteria for 8.1 and *8.1 trial*, and its *Touchpoints* marked 8.1.

### Decisions at planning (maintainer, 2026-12-11)

- **After 7.4** (`depends_on`). 5.12, 7.1 and 7.2 add strings to the same views. Waiting for them means one sweep
  covers every string, and no sprint after it brings a git word back. First planned after 7.2, then *amended
  2026-12-11* to after 7.4, since 7.3 and 7.4 add strings to the same views too (Canopy's session, the modes, a
  lead's answers in the feed).
- ***Fly* and *Lead* are Canopy's words** (maintainer, 2026-12-11). *Fly* is the page (Phase 7), and *Lead* is
  each project's lead session, `<project>-lead` (the [leads brief](../../research/briefs/leads-design-brief.md),
  on `main` since #77). The mockup shows both with their tooltips beside the set's words, and P3's table carries
  them. *Lead* is fixed. *Amended 2026-12-11 (maintainer):* *Fly*'s name is open in the mockup, as the leads
  brief's decision 13 and its Deferred pile leave it: it shows *Fly* beside one or two other names (*Highway* among
  them), and the pick goes in the leads brief as a dated note.

### Decisions at the amendment (maintainer, 2026-12-13)

A review found words added since the plan was written that it didn't name. The maintainer chose:

- **Still after 7.4, and after 5.25 docked-asks** (`depends_on`). v0.5.0 (T4-16) releases first, then the hardening
  batch, 5.24 batch-hygiene and 5.25. 5.25 rewrites the asks' text and moves them under the asking session's tab, so
  the sweep comes after it.
- **Canopy's own words are settled one by one at the mockup.** *Batch*, *train*, *ask*, *gate*, *Hold* and *Put
  ahead* show in the window, and a newcomer doesn't know them either. Each is shown in the mockup with one or two
  plain names beside it, for example *gate* beside *check*, and *train* beside *merge queue*. The maintainer keeps
  or renames each, and the picks go in the projects brief as a dated note. *Lead* stays fixed, as decided above, and
  *Fly*'s name is picked the same way. Whatever is kept gets a tooltip that says what it is. The code, the session
  API's tool names and the ADRs keep the current names.

## Plan

- [ ] **P1 The mockup, at the opening, before any string changes** (brief, decision 9). A static HTML page in the
  scratchpad with five views: the sidebar with two projects, their branches and each one's *Lead*, with the *Fly*
  button and a batch's row with its right-click menu (*Hold*, *Put ahead*, the train); the *New session* dialog;
  *Changes* with its history and unpushed commits; an ask, as 5.25 left it; and the first-run welcome (4.3's pane).
  A switcher moves between the interview's four sets: C, A *Documents*, B *Drafts* and D *git, explained*. The page
  shows each word's tooltip, then is rendered to screenshots with Playwright's Chromium (`CLAUDE.md`, *Spike before
  deciding*). The maintainer confirms C or picks another set, and the pick is written into the brief as a dated
  note. A second switcher shows each of Canopy's own words (*batch*, *train*, *ask*, *gate*, *Hold*, *Put ahead*)
  as it is and with one or two plain names. The maintainer keeps or renames each, and the picks go in the projects
  brief (decision at the amendment, above). It also offers *Fly*'s name among two or three, and that pick goes in
  the leads brief. The page is never merged.
- [ ] **P2 The trial for Claude's words, at the opening, before P6** (brief, *8.1 trial*). It uses one session in a
  stable folder under the e1 harness's `canopy-e1/`, with the real `claude` on Haiku. The session gets the exact
  instruction text P6 will ship, through `--append-system-prompt`, and its own `--settings`. `~/.claude.json`'s keys
  are listed before and after, and must not change. The Log records each of these:
  - Asked "save my work and put it online", Claude says *snapshot* and *back up*, not *commit* and *push*.
  - The instruction still holds after `/clear`, after `/compact` and after a `claude --resume` that passes the flag
    again. Whether a `--resume` without the flag keeps it is written down too.
  - Whether a second `--append-system-prompt` (the user's own, in *Claude's extra arguments*) is added beside
    Canopy's or replaces it. This settles the open question below.
- [ ] **P3 One table of the words, in `src/shared/`.** Each git term maps to its plain word and the tooltip that
  explains it (*"Snapshot — a commit, in git"*). Every string in the window that names one of these things takes its
  word and its tooltip from this table, so a later change of set is one file. The table also holds Canopy's own
  words, each with a tooltip that says what it is: *Fly*, *Lead*, and *batch*, *train*, *ask*, *gate*, *Hold* and
  *Put ahead*, or the names P1 picked for them. Code, file formats, the session API's tool names and the ADRs keep
  git's words and Canopy's current names (brief, *Accepted defaults*).
- [ ] **P4 The window in the words.** This covers the sidebar, the *New session* dialog and its fields, *Changes*
  and its history, *Files*, *Plans* and *Issues*, *Messages*, *Usage*, *Settings* and each project's page, the asks
  and held messages wherever 5.25 puts them, *Fly*, the cards, the menus (`src/main/menu.ts`), and main's message
  boxes and errors (`src/main/index.ts`). It also covers:
  - **4.3's first-run pane** (`src/renderer/src/FirstRunChecks.tsx`: "each in a repository", *Add repository…*, "a
    git repository"), and the labels, details and fixes main gives it (`src/main/first-run.ts`,
    `src/main/agents/claude/first-run.ts`);
  - **the asks' titles and rows**, built in main (`src/main/asks/start-session.ts`: "A new worktree of … on …";
    `src/main/asks/remove-worktree.ts`: "Remove …'s worktree on …", "Also delete its copy on origin with git push
    --delete");
  - **a batch's states and reasons** (`src/main/batch/rule.ts`: "merged into …", "no check on its head yet", "its
    head … isn't pushed", "gate running on …") and its row's menu (`src/renderer/src/batch-view.ts`: *Hold*,
    *Release*, *Put ahead — clear first once ready*);
  - **main's errors that reach a card** (`src/main/sessions.ts`: "Couldn't find `claude` on your PATH", whose
    backticks 4.3 left as they show).

  Where main builds a string that both the window shows and a session reads (a batch state's reason, which the
  `batch` tool returns), the window's copy takes the words and the session's keeps git's: sessions are developers'
  readers (brief, *Accepted defaults*), and *Claude's words* translates for the user. Notices sent to sessions keep
  git's words. *Worktree* leaves the window: a branch's folder is shown as the branch's folder (brief, decision 2).
  *Add repository…* becomes *Add project…*, a gone worktree is a branch whose folder is gone, and "commits to push"
  becomes "snapshots to back up". Each changed word carries its tooltip where it first appears in a view.
- [ ] **P5 A check that the window stays in the words.** An e2e test opens every view and dialog of P4 in the built
  app with the fake `claude`. It first launches with an empty data folder and reads 4.3's welcome. Then it shows one
  project with a branch, a session on it, *Changes* with a commit to push, *Plans*, *Settings*, an ask (a
  `start_session` and a `remove_worktree`), a batch's row with its menu, and a *Fly* card. It reads the visible text
  and fails on *repository*, *repo*, *worktree*, *commit*, *push* or *pull request*, except in a tooltip or a detail
  that explains the word (the brief's criterion). It also fails on any of Canopy's own words that P1 renamed. The
  terminals' text isn't read: it is Claude's and the shells'. The e2e specs that find elements by their old labels
  are updated in the same commit as the labels.
- [ ] **P6 *Claude's words*, a setting per project** (brief, decision 3). It is a field on the project's page in
  *Settings*, beside *Workflow plugin* and *Issues*, saved in `repos.json` as those are (ADR 0008). Existing projects
  start with it off, and 8.2 turns it on for the projects it creates. When it's on, the Claude adapter passes
  `--append-system-prompt` with the instruction P2 tested, to a new session and to a reopened one (`--resume`)
  alike. The instruction lives in the adapter (ADR 0004), and nothing reaches the user's settings (ADR 0003).
  Changing the setting reaches the next session started or reopened, and the field says so.
- [ ] **P7 The flag is Canopy's.** *Claude's extra arguments* treats `--append-system-prompt` as P2 found. If a
  second flag replaces Canopy's, the field refuses it as Canopy's own flag (`src/main/agents/claude/args.ts`), with
  the reason shown in *Settings* (brief, *Touchpoints*). If both are added, the field allows it, and the args file's
  comment says why.
- [ ] **P8 `pnpm e1 checks` gains `claude-words`.** It is one short Haiku session with the instruction, asked to save
  and put work online. It checks for the plain words in the reply, and that the instruction survives `/clear` and
  `--resume`, as P2 measured (`CLAUDE.md`: once a sprint depends on a trial, it adds a check). Its fixture is cut
  from P2's run and keeps only the fields the code reads.
- [ ] **P9 The docs in the words.** The README and `docs/guide.md` are rewritten in the words, with git's term given
  once where each word is first explained. The guide gains a short section, *The words Canopy uses*, which holds the
  table. `pnpm screenshots` is rerun, and the new images are checked against the old ones for a word left behind.
- [ ] **P10 The brief and the ADRs.** The design brief is amended for its audience (brief, decision 1) and its words
  (decision 2), and keeps git's words where they describe mechanics. ADR 0015 is amended for the per-project
  *Claude's words* setting. ADRs 0003 and 0004 are amended for `--append-system-prompt`, passed by the Claude
  adapter, with P7's rule for the user's own copy of the flag. `CLAUDE.md` is left as it is, since its rules keep
  git's words.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` passes on the sprint PR's pushed head
- [ ] P3: a unit test checks that each git term of the brief's table has a plain word and a tooltip
- [ ] P5: the e2e words test passes, and fails when one P4 string is put back as *Add repository…* (run once that
  way, `CLAUDE.md`: a test of a fix must fail without it)
- [ ] P6: an adapter test checks that the session's arguments carry `--append-system-prompt` with the instruction
  when the setting is on, for a start and a `--resume` alike, and don't carry it when the setting is off.
  `repos.json` round-trips the field, and an absent field reads as off
- [ ] P7: an args test covers the user's own `--append-system-prompt`, refused or allowed as P2 found
- [ ] P8: `pnpm e1 checks` passes `claude-words` on the Claude Code version of the day, and its replay test passes
  on the fixture

### Manual verification
- [ ] P1: the maintainer confirms set C, or picks another set, from the mockup's screenshots before any string
  changes (brief's criterion), and keeps or renames each of Canopy's own words
- [ ] P2: the trial's results are in the Log, and `~/.claude.json`'s keys are unchanged (brief's criterion)
- [ ] P4: the maintainer looks through the built app's views (hidden window, fake `claude`, screenshots), the
  empty-data welcome, an ask and a batch's menu included, switching to another session and back, and finds no
  *repository*, *repo*, *worktree*, *commit*, *push* or *pull request* outside a tooltip or detail that explains it
  (brief's criterion)
- [ ] P6: with *Claude's words* on for one project, the maintainer asks Claude in a new session there to "save my
  work and put it online", and it says *snapshot* and *back up*. The same request in a project with the setting off
  gets git's words
- [ ] P9: the README and guide read in the words, and the screenshots show them

## Parallel work

- **The sweep touches every view**, so `touches` names `src/renderer/src/` as a folder, against the batch rule that
  a sprint's `touches` names files (`docs/workflow.md` → *batch*). Run it alone, or beside work outside the
  renderer and the main files listed. In a batch, the lead lists the files at the opening.
- **8.2 create** comes after it (`depends_on` 8.1) and writes its welcome and dialog from P3's table.
- **5.25 docked-asks** merges first (`depends_on`): it rewrites the asks' text in `src/main/asks/` and their place
  in the window. P4 sweeps what it left.
- **Any sprint or task open at the opening that adds window strings** (7.5, 5.19, 5.20 if planned by then) is named
  here then. Each one merged before 8.1 is swept, and each one after takes its words from P3's table, kept by P5.

## Open questions

- **A user's own `--append-system-prompt`** in *Claude's extra arguments*: refused as Canopy's own flag (the brief's
  default), or allowed if P2 shows the two are joined? P7 follows the trial.
- **Does the instruction reach a session's subagents** (Task tool)? If P2 sees a subagent's reply that reaches the
  user in git's words, it is noted, and a task is opened only if it shows in use.
- **Session names and the session API** keep `repo` (brief, *Accepted defaults*). If the API's replies show a
  project's name where a session reads it, nothing changes. Revisit only if P2 shows Claude echoing the API's
  `repo` to the user in a project with the setting on.

## Log

- 2026-12-11 — planned; seed: the projects brief (`docs/research/briefs/projects-design-brief.md`), the 8.1 row of
  the Execution queue. Depends on 7.2 (maintainer), amended the same day to 7.4.
- 2026-12-13 — amended (maintainer's choices above). It now runs after 7.4 and after 5.25, since 5.25 rewrites
  the asks' text. Canopy's own words (*batch*, *train*, *ask*, *gate*, *Hold*, *Put ahead*) join the mockup and the
  table, each kept or renamed at P1. P4's sweep gains 4.3's first-run pane, the asks' titles, a batch's states and
  menu, and main's strings that reach the window. P5's e2e check reads the empty-data welcome, an ask and a batch's
  menu. *After 7.2* is corrected to 7.4, and the leads brief is on `main` (#77).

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
