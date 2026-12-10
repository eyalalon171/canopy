---
sprint: "5.12"
phase: 5
title: Ownership warnings and a coordinator for Canopy's notices
status: planned
planned: 2026-12-10
opened:
closed:
branch: sprint-5.12-batch-coordination
base:
depends_on: ["5.7"]
touches:
  - src/main/batch/
  - src/main/messages/
  - src/main/plans/canopy-format.ts
  - src/main/plans/read.ts
  - src/main/agents/claude/
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/plan.ts
  - src/preload/index.ts
  - src/renderer/src/
  - e2e/fake-agent/claude
  - e2e/batch-coordination.spec.ts
  - .claude/commands/worktree.md
  - plugin/skills/worktree/
  - docs/plan-format.md
  - docs/adr/
  - docs/research/briefs/sessions-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 5.12 — Ownership warnings and a coordinator for Canopy's notices

- **Phase:** 5 — Plans
- **Artifact:** a session that edits a file another open sprint branch lists in its `touches` is told at once which
  branch has it, so it can message that branch's session; and a repo's notices can go to one coordinating session,
  picked from its card in the window, instead of to each session they concern.
- **Goal:** no merge conflict lands on a file nobody knew was shared, and a batch can still run through a coordinator
  when the maintainer wants one, with no relaying by hand either way.
- **Seed:** the [sessions brief](../../research/briefs/sessions-design-brief.md), decisions 2 and 10, and step 5.7
  split in three (sprint [5.7](sprint-5.7-merge-order.md)'s *Decisions at planning*).

### Decisions at planning (maintainer, 2026-12-10)

- **Ownership is read from each sprint file's `touches:`**, already in every sprint's front matter: no new field, and
  the plan format only names a key it already allows. Tasks have no file, so only sprint branches warn.
- **The coordinator is picked in the window:** a session card's right-click, *Canopy's notices go here*, one per repo,
  marked on its card. Its notices then go to it alone, and when it ends they go to each session concerned again.
- **Order:** after 5.7 (which it builds on) and 5.11, then 5.13. Moved after 5.13 and 5.14 (maintainer,
  2026-12-10): they run beside 5.11, and this sprint needs 5.11's card menu.

## Plan

- [ ] **P1 What's owned:** for each repo, each open sprint branch's `touches` (files, and folders ending in `/`), read
  from its sprint file on that branch as *Plans* reads the file's `branch:` (ADR 0018). It's kept fresh with the plan,
  within 10 s of a commit on the branch.
- [ ] **P2 The warning:** a session's `PreToolUse` for `Edit`, `Write`, `MultiEdit` or `NotebookEdit` names a file
  inside another open branch's `touches`. Canopy then sends the editing session a notice from Canopy, through 5.6's
  delivery and log: "`<file>` is in `<id>`'s `touches` (branch `<branch>`, session `<name>`): message it if your
  change affects it." The notice says whether the editor's own sprint lists it too (an overlap its *Parallel work*
  planned) and reaches the session within its next tool call (the brief's criterion). It goes once per session, file
  and other branch. An edit through `Bash` (`sed`, a script) isn't seen, a gap the guide states.
- [ ] **P3 The coordinator:** a session card's right-click *Canopy's notices go here* makes it its repo's coordinator,
  one at a time; choosing another moves it. Its card shows the mark, and the repo's Settings page shows it with
  *Clear*. While it's set, 5.7's *clear*, *merged* and *ended* notices go to the coordinator alone, each naming the
  sessions it concerns and their ids. P2's warnings still go to the editing session, with a copy to the coordinator.
  When the coordinator ends, or the mark is cleared, notices go to each session concerned again, and the window says
  so on the repo's log. The mark is kept in memory only.
- [ ] **P3a `main` moved** (added at 5.7's close, maintainer, 2026-12-10): when `origin/<default>` moves with no
  batch branch merged (a direct commit, such as a roadmap edit), Canopy tells each open branch whose gate it moves
  under, once per new commit, through the same notices: "`main` moved to `<sha>`: bring it in" (or, when only
  Markdown came in, that its gate still counts once a check passes). 5.7 tells only of merges; a branch otherwise
  learns it needs `main` from its chip and card alone.
- [ ] **P4 The workflow:** `/worktree` step 7 (and the plugin's copy) says the split of shared files is what each
  sprint's `touches` and *Parallel work* say, and that Canopy warns on an edit inside another's `touches`.
- [ ] **P5 Docs:** ADR 0022 amended (notices to a coordinator; the ownership notice); `docs/plan-format.md` and ADR
  0018 name `touches` as a key Canopy reads; a dated note on the sessions brief's decisions 2 and 10; `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: the match of a file against `touches` (a file, a folder, outside both, the editor's own sprint also
  listing it); once per session, file and branch; the routing with and without a coordinator, and after it ends
- [ ] e2e (`e2e/batch-coordination.spec.ts`, the fake `claude`): two worktree sessions on sprint branches whose files
  list `src/a.ts` and `src/b.ts`; the first's `Edit` of `src/b.ts` gets the notice naming the second's branch before
  its next tool call ends, timed; a second edit of it gets none; a coordinator picked from the card's right-click gets
  the next *merged* notice and the other session doesn't, and after the coordinator ends the next notice goes to the
  session concerned

### Manual verification
- [ ] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo that carries this branch's workflow (`CLAUDE.md`, sprint 5.5 retro):
  two sprint sessions; one edits a file in the other's `touches` and messages it; a third session is made the
  coordinator and relays the next merge.

## Parallel work

- **After 5.7, 5.11, 5.14 and 5.13:** all on `main` before this sprint starts, so it brings nothing in by hand. It builds on
  5.7's `src/main/batch/` (notices and their routing) and its card line, and on 5.11's card right-click menu.

## Open questions

- **A warning on a planned overlap** (P2): if the editor's own `touches` also lists the file, warn once (as planned)
  or not at all. Decided at the start from how noisy a batch's first run is.
- **Tasks' ownership:** a task branch has no `touches`. It is warned when it edits a sprint's file but warns nobody
  itself, unless `/task start` records what it touches. Revisit if a conflict lands on a task's file.

## Log

- 2026-12-10 — planned; seed: the sessions brief's decisions 2 and 10, after 5.7's split; ownership from `touches`
  and a coordinator picked from its card (maintainer)
- 2026-12-10 — P3a added at 5.7's close (maintainer): a *`main` moved* notice for a direct commit to `main`, which
  5.7's notices don't cover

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
