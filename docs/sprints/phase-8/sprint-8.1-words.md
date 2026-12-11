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
depends_on: ["7.4"]
touches:
  - src/renderer/src/
  - src/main/index.ts
  - src/main/menu.ts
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

- **After 7.2** (`depends_on`). 5.12, 7.1 and 7.2 add strings to the same views. Waiting for them means one sweep
  covers every string, and no sprint after it brings a git word back. *Amended 2026-12-11:* after 7.4, since 7.3
  and 7.4 add strings to the same views too (Canopy's session, the modes, a lead's answers in the feed).
- ***Fly* and *Lead* are Canopy's words** (maintainer, 2026-12-11). *Fly* is the page (Phase 7), and *Lead* is
  each project's lead session, `<project>-lead` ([leads brief](../../research/briefs/leads-design-brief.md), on PR
  #77). The mockup shows both with their tooltips beside the set's words, and P3's table carries them. *Lead* is
  fixed. *Amended 2026-12-11 (maintainer):* *Fly*'s name is open in the mockup, as the leads brief's decision 13
  and its Deferred pile leave it: it shows *Fly* beside one or two other names (*Highway* among them), and the pick
  goes in the leads brief as a dated note.

## Plan

- [ ] **P1 The mockup, at the opening, before any string changes** (brief, decision 9). A static HTML page in the
  scratchpad with three views: the sidebar with two projects, their branches and each one's *Lead*, with the *Fly*
  button; the *New session* dialog; and *Changes* with its history and unpushed commits. A switcher moves between the interview's four sets: C, A
  *Documents*, B *Drafts* and D *git, explained*. The page shows each word's tooltip, then is rendered to screenshots
  with Playwright's Chromium (`CLAUDE.md`, *Spike before deciding*). The maintainer confirms C or picks another
  set, and the pick is written into the brief as a dated note. It also offers *Fly*'s name among two or three, and
  that pick goes in the leads brief. The page is never merged.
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
  words, *Fly* and *Lead*, each with a tooltip that says what it is. Code, file formats, the session API's
  tool names and the ADRs keep git's words (brief, *Accepted defaults*).
- [ ] **P4 The window in the words.** This covers the sidebar, the *New session* dialog and its fields, *Changes*
  and its history, *Files*, *Plans* and *Issues*, *Messages*, *Usage*, *Settings* and each project's page, the asks
  and held messages in the top bar, *Fly*, the cards, the menus (`src/main/menu.ts`), and main's message boxes and
  errors (`src/main/index.ts`). *Worktree* leaves the window: a branch's folder is shown as the branch's folder
  (brief, decision 2). *Add repository…* becomes *Add project…*, a gone worktree is a branch whose folder is gone,
  and "commits to push" becomes "snapshots to back up". Each changed word carries its tooltip where it first appears
  in a view.
- [ ] **P5 A check that the window stays in the words.** An e2e test opens every view and dialog of P4 in the built
  app with the fake `claude`: one project with a branch, a session on it, *Changes* with a commit to push, *Plans*,
  *Settings*, an ask in the top bar and a *Fly* card. It reads the visible text and fails on *repository*, *repo*,
  *worktree*, *commit*, *push* or *pull request*, except in a tooltip or a detail that explains the word (the brief's
  criterion). The terminals' text isn't read: it is Claude's and the shells'. The e2e specs that find elements by
  their old labels are updated in the same commit as the labels.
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
  changes (brief's criterion)
- [ ] P2: the trial's results are in the Log, and `~/.claude.json`'s keys are unchanged (brief's criterion)
- [ ] P4: the maintainer looks through the built app's views (hidden window, fake `claude`, screenshots), switching
  to another session and back, and finds no *repository*, *repo*, *worktree*, *commit*, *push* or *pull request*
  outside a tooltip or detail that explains it (brief's criterion)
- [ ] P6: with *Claude's words* on for one project, the maintainer asks Claude in a new session there to "save my
  work and put it online", and it says *snapshot* and *back up*. The same request in a project with the setting off
  gets git's words
- [ ] P9: the README and guide read in the words, and the screenshots show them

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
  the Execution queue. Depends on 7.2 (maintainer).

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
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
