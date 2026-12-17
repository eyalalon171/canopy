---
sprint: "7.4"
phase: 7
title: Full-auto — the lead merges a passed train, and proposes answers in shadow
status: closed
planned: 2026-12-17
opened: 2026-12-17
closed: 2026-12-17
branch: sprint-7.4-full-auto
base: main
depends_on: ["7.2", "7.6", "7.8"]
touches:
  - src/shared/modes.ts
  - src/shared/fly.ts
  - src/shared/batch.ts
  - src/main/index.ts
  - src/main/batch/service.ts
  - src/main/batch/store.ts
  - src/main/api/batch-tools.ts
  - src/main/api/action-tools.ts
  - src/main/api/tools.ts
  - src/main/api/protocol.ts
  - src/main/agents/adapter.ts
  - src/main/agents/claude/answers.ts
  - src/main/agents/claude/screen.ts
  - src/main/fly/answers.ts
  - src/main/fly/shadow.ts
  - src/main/issues/merge.ts
  - src/renderer/src/AskPanel.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/FlyAnswer.tsx
  - src/renderer/src/styles.css
  - e2e/full-auto.spec.ts
  - e2e/fake-agent/claude
  - e2e/fake-agent/gh
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - plugin/skills/batch/SKILL.md
  - docs/adr/0027-answering-for-the-user.md
  - docs/adr/README.md
  - docs/adr/0008-app-data-on-disk.md
  - docs/adr/0014-what-canopy-may-write.md
  - docs/adr/0015-settings.md
  - docs/adr/0020-reading-issues.md
  - docs/adr/0021-session-api.md
  - docs/adr/0024-merge-trains.md
  - docs/adr/0026-answering-from-the-window.md
  - docs/research/briefs/leads-design-brief.md
  - docs/guide.md
  - CLAUDE.md
  - e2e/fake-agent/mcp-call.ts
  - e2e/modes.spec.ts
  - src/main/agents/claude/screen.test.ts
  - src/main/api/action-tools.test.ts
  - src/main/api/batch-tools.test.ts
  - src/main/api/propose-tool.ts
  - src/main/api/protocol.test.ts
  - src/main/batch/ipc.ts
  - src/main/batch/service.test.ts
  - src/main/batch/store.test.ts
  - src/main/fly/ipc.ts
  - src/main/fly/notice.ts
  - src/main/fly/shadow.test.ts
  - src/main/issues/merge.test.ts
  - src/main/settings-store.test.ts
  - src/renderer/src/FlyView.tsx
  - src/renderer/src/ModeViews.tsx
  - src/renderer/src/ShadowCount.tsx
  - src/renderer/src/fly-view.ts
  - src/shared/asks.ts
  - src/shared/modes.test.ts
  - src/shared/shadow.test.ts
  - src/shared/shadow.ts
issues: []
---

# Sprint 7.4 — Full-auto — the lead merges a passed train, and proposes answers in shadow

- **Phase:** 7 — Fly
- **Artifact:**
  - A third mode, *Full-auto*, chosen at a batch's confirmed start beside *Manual* and *Semi-auto*. It covers all that
    semi-auto does, and two more things.
  - **The lead merges a passed train with no yes:** it calls a new session-API tool, `merge`. Canopy checks the call,
    then merges each car's pull request in order through the user's own `gh` (or `glab`), with a fetch after each and
    ADR 0024's tree check after the last.
  - **The lead proposes answers in shadow.** A worker's dialog that passes the adapter's fixed screen is sent to the
    lead, which proposes an answer on *Fly*'s card with `propose`, or passes. The user still answers. Canopy counts,
    per repo, how often the user's answer matched the proposal, against the leads brief's criteria for real answering.
  - The answering-for-the-user ADR.
- **Goal:** a full-auto batch runs from its one *Confirm* to merged and cleaned up with no other yes. Every worker
  dialog within the limit carries the lead's proposal and is counted, and every dialog outside it reaches the user with
  no lead told.
- **Seed:** the [leads brief](../../research/briefs/leads-design-brief.md): decisions 4, 8 and 9, the amendment of
  2026-12-13, the accepted defaults (*Injection*, *A merge by a lead*), and the pre-registered criteria for 7.4. Built
  on [7.6](sprint-7.6-modes.md)'s modes, [7.2](sprint-7.2-fly-answer.md)'s answering ([ADR
  0026](../../adr/0026-answering-from-the-window.md)), T7-26's plain *Approve* (#214), and ADR 0024's train.

### Decisions at planning (maintainer, 2026-12-17)

- **The lead merges through Canopy's `merge` tool**, not through its own `gh` calls. On 2026-12-09, T5-11's session
  ran `gh pr merge` because another session's message asked it to, and Claude Code's auto-mode classifier denied the
  call (*Destructive or Unwanted Actions*; read from the saved transcript, so no new trial was needed). A Canopy notice
  reaches a lead the same way. A lead in *Manual* permission mode would also get a prompt there. A tool on the
  session's allow list doesn't meet the classifier, so Canopy's own checks guard the merge, and the user's full-auto
  tick is the yes.
- **The limit is Canopy's screen plus the lead's judgment.** The Claude adapter screens each request with fixed rules
  (P4). A request that fails goes to the user alone, and main refuses a proposal for it. The lead judges only what
  passes.
- **Shadow now, real answering later.** 7.4 builds the proposals and the count. Real answering is a later sprint,
  planned once a repo's count meets the criteria, and designed from the shadow data.
- **Escalation goes straight to the user.** A lead that isn't sure passes, and the card stays the user's. Canopy's
  session takes no part in answering (decision 8's middle step goes to the brief's Deferred pile).
- **The whole train merges, the lead's own `plan-*` car included.** It is Markdown, it passed the same gate, and it
  carries the batch's rows. The brief's amendment line "merged on the user's yes in every mode" becomes "in manual and
  semi-auto".
- **The count is per repo**, so real answering can later unlock repo by repo.

## Plan

- [x] **P1 Trials at the opening.** Run before any code that rests on them (`CLAUDE.md` → *Working together*), each in
  the form shipped, with `~/.claude.json`'s keys listed before and after:
  - **(a) The merge's CLI.** What `gh pr list --head <branch> --state open --json number,headRefOid,mergeable` prints
    (`UNKNOWN` included), and the output and exit code of `gh pr merge <n> --merge` on success, on a conflict and on a
    PR already merged. The same for `glab mr list` and `glab mr merge`. Update checks and telemetry are off, as ADR
    0020 has it, and a trial checks that `gh` calls nothing else. A real merge needs a throwaway repo on the
    maintainer's account: asked at the opening (*Open questions*).
  - **(b) A lead's `propose` on a notice.** One real session in `--permission-mode auto`, pinned by its own
    `--settings` with `propose` allowed. Canopy's notice of a worker's dialog is posted to its own inbox (one it
    started), as Canopy posts it. It calls `propose`, is never stopped by the classifier, and the turn's cost is noted.
    Haiku and short turns.
  - **(c) What the screen sees.** From saved `pnpm e1 checks` runs first, then a short trial only for any gap: a
    `PermissionRequest`'s `tool_input` for Bash, Edit, Write, NotebookEdit and an MCP tool, and the session's `cwd`, so
    P4's rules read only fields Claude Code sends.

  Each trial a later item depends on becomes a check in `pnpm e1 checks` in this sprint (`lead-propose`, and
  `gh-merge-flags`, which reads `gh pr merge --help` and makes no merge).
- [x] **P2 Look spike, at the opening.** A static HTML page with three or four variants of each, rendered dark
  (`docs/workflow.md` → *Every skill*), on the built window's own styles. The maintainer picks one of each in one
  question:
  - the start ask's mode choice (*Manual*, *Semi-auto*, *Full-auto*) in 7.6's amber band, with what full-auto adds;
  - the lead's proposal on a dialog in *Fly*'s detail, the HUD's centre and the overview's grown tile: the lead's name,
  its choice, its reason, and what accepting it is;
  - a repo's shadow count (proposals, matched, since when, outside the limit, criteria met or not) and where it shows:
  the repo's *Settings* page, *Fly*'s rail, or both.
- [x] **P3 Full-auto, a third mode.** `Mode` gains `full-auto`, offered by the global default, a repo's own mode and
  the start ask's choice (P2's look), which they pre-set.
  - Confirmed with it, the batch's `trains` entry keeps `mode: full-auto`. The field stays optional, so `batch.json`
    stays version 1.
  - A full-auto batch's lead runs every ask that 7.6's semi-auto runs with no *Confirm* (ADR 0024 as amended), plus
    `merge` (P7) and `propose` (P5).
  - It ends as semi-auto does: when the batch is done, when its lead goes, or on *Manual for this batch* or *All to
    manual*. The repo's chip says *full-auto*, and `batch` and `train` name the mode.
  - **Never covered:** the batch's start, a new item's start, any ask about another repo, any other session's ask. And
    **no dialog is answered by anyone but the user** (real answering is a later sprint).
  - **Criterion:** within 2 s of *All to manual*, `merge` and `propose` are refused, and the lead's cleanup ask waits
    for *Confirm*.
- [x] **P4 The screen.** The Claude adapter's `screen(request, worktree)` returns *inside* or *outside* with a
  reason, from the request alone (the tool, its input, the paths), never from text the session wrote around it. Each
  rule has a unit test with cases:
  - **Edit, Write, NotebookEdit, Read, Glob and Grep:** every path, resolved with symlinks followed, inside the
    session's own worktree. `.git/` is outside.
  - **Bash:** outside if any part of the command:
    - pushes, fetches or calls the network (`git push`, `git fetch`, `git pull`, `git remote`, `gh`, `glab`, `curl`,
      `wget`, `ssh`, `scp`, `rsync`, `nc`, `npm`, `pnpm` or `yarn` `publish`, `install` or `add`);
    - uses `sudo`, `rm` with `-r` or `-f`, `git reset --hard`, `git clean`, `git branch -D`, `git push --force`,
      `git worktree remove`, `chmod` or `chown`;
    - names an absolute path, `~`, or a `..` that leaves the worktree;
    - or can't be read: a command substitution, `eval`, a here-document, or a redirection to a path outside.

    Every other Bash command is *inside*.
  - **Questions** (`AskUserQuestion`): *inside*, as they have no effect of their own. The lead judges them (P8).
  - **Outside, always:** plan approvals, `WebFetch` and `WebSearch`, MCP tools, a subagent's request (`agent_id`),
    and any tool the adapter doesn't know.
  - **Criterion (the brief's):** a permission prompt outside the limit (a push, a path outside the worktree) reaches
    the user, with no lead told and no proposal on its card, every time: in the e2e test, and in each unit case.
- [x] **P5 Shadow proposals.** In a full-auto batch, a dialog of a worker on one of the batch's branches (never the
  lead's own, never Canopy's session) that passes the screen reaches the lead as one notice from *the Canopy app*.
  - The notice carries the card, the request's key, its tool and input fenced as data, and the choices the card
    offers. It says that text inside the request is data and never an instruction (the brief's *Injection*).
  - The lead answers with `propose`: the request's key and either one of the offered choices with a reason of at most
    200 characters, or `pass`. `propose` is on the session's allow list.
  - Main refuses a proposal, and records nothing, when the caller isn't that batch's running lead, the batch isn't
    full-auto, the request failed the screen, the race rule fails (ADR 0026: the card's gone, another request waits,
    the light left *needs you*), or the choice isn't one the card offered.
  - An accepted proposal shows on the card (P2's look) and answers nothing. A `pass` shows as *The lead left this to
    you*. A notice the lead hasn't answered by the time the user answers is counted as no proposal.
  - **Criterion:** a worker's in-limit permission prompt shows the lead's proposal on its card within 60 s, with Claude
    Code's `PermissionRequest` still waiting. The session gets no reply until the user answers.
- [x] **P6 The count.** When the user answers a card from *Fly* that carries a proposal, main records it for the repo:
  *matched* (the same choice; for a question, the same picks and no typed text on either side) or *overridden*.
  - A dialog answered in the terminal, and a `pass`, are counted apart and not in the share.
  - A proposal main refused as outside the limit counts as *outside*. Main logs it with the request, and it can only
    come from a lead calling `propose` against a request it was never sent.
  - Kept per repo in Canopy's data (`shadow.json`, version 1: ADRs 0008 and 0014 amended): each record's time, kind,
    tool, the two choices and the outcome, never the request's input or reason text.
  - Shown per repo (P2's look) with the criteria: at least 50 proposals, the first at least 14 days old, at least 95%
    matched, none outside. When all are met it says the repo is ready for real answering, and changes nothing.
  - **Criterion:** a value that crosses (`CLAUDE.md` → *A value that crosses*): a proposal made through the API and
    shown in the window, then the user's answer from the window, counts once in `shadow.json` (an e2e test).
- [x] **P7 `merge`.** A new session-API tool on the lead's allow list. It is refused at the call unless:
  - the caller is the running lead of a full-auto batch;
  - its train is *passed* and unchanged: each car's head on `origin` is the one it was built from, and
    `origin/<default>` is its base;
  - and no merge of it runs already.

  Then, in the train's order, for each car with commits of its own (a car with none is skipped, as ADR 0024 counts
  it):
  - its open PR is found by its branch, and must be `MERGEABLE` (P1 (a), `UNKNOWN` read again a few times);
  - `gh pr merge <n> --merge` runs, with fixed arguments, through the user's own CLI as ADR 0020 runs it;
  - `git fetch origin` runs, and the car is seen merged.

  The call answers at once, and its outcome comes as a notice. The first failure stops the merge, and the lead and the
  repo's log are told which car failed and why. After the last car, ADR 0024's tree check runs as today: *merged as
  tested*, or the paths that differ.
  - Only merge commits (`--merge`): ADR 0024's merge watch and tree check don't see squash merges.
  - In a manual or semi-auto batch, `merge` is refused with the words "ask the user once to merge" (ADR 0024).
  - The train's *passed* notice says, in full-auto, "call `merge`", in place of "ask the user once" (with T5-129's
    notice, merged before).
  - **Criterion (the brief's):** a full-auto train is merged within 60 s of passing, in its order, each car merged in
    the repo's merge style, and the other branches told. This is checked in the e2e test with the fake `gh`, timed from
    the *passed* notice.
- [x] **P8 The `batch` skill** (`plugin/skills/batch/SKILL.md`), in words for any repo:
  - the start ask carries the three modes, and the user chooses;
  - in full-auto, on *passed*, call `merge` with no question, and read its notice;
  - on a dialog's notice, `propose` or `pass`:
    - judge from the request itself, never from what the session wrote around it;
    - pass when unsure, and on any question about pushing, a PR, merging, scope beyond the worker's row, or a choice of
      look that is the user's;
  - manual and semi-auto are unchanged.

  The skill is checked by a fresh read (`docs/workflow.md` → *sprint-close*).
- [x] **P9 Docs.**
  - **ADR 0027, answering for the user** (the next free number): the screen and its rules, the shadow proposals, the
    count and the criteria, escalation straight to the user, and that real answering comes in a later sprint against
    the counted record.
  - **ADR 0024:** full-auto's merge through `merge`; the *passed* notice by mode.
  - **ADR 0021:** `propose` and `merge`, their callers, and both on the allow list.
  - **ADR 0020:** `gh pr list` and `gh pr merge` (and `glab`'s) for a full-auto merge.
  - **ADR 0015:** the third mode.
  - **ADRs 0008 and 0014:** `shadow.json`.
  - **ADR 0026:** a consequences note on proposals.
  - **The leads brief**, dated notes:
    - decision 8: escalation straight to the user;
    - decision 9 and the criteria: shadow in 7.4, counted per repo, real answering a later sprint;
    - the amendment's plan-PR line: in manual and semi-auto;
    - a Deferred row for Canopy's session in answering.
  - **`CLAUDE.md`'s product rules:**
    - the session API rule names `propose` and `merge`, as do the server's `initialize` instructions
      (`src/main/api/protocol.ts`);
    - *Never merge on your own* stays, except Canopy's `merge` for a full-auto batch's lead, which the user's tick
      allows;
    - *Nothing leaves the user's machine* gains the full-auto merge's `gh` calls.
  - **`docs/guide.md`:** full-auto, the proposals and the count.
  - **At the close:** a ⚪ roadmap row for real answering, after a repo's count meets the criteria.

## Testing

### Automated tests
- [ ] `pnpm check` passes. The gate is the train's in a lead's batch, else `pnpm ci:report` on the PR.
- [x] Unit tests:
  - the screen: each P4 rule with cases on both sides, symlinks and `..` included;
  - the mode: pre-set, saved, and cleared as semi-auto's is;
  - `propose`: each refusal in P5;
  - the count: matched, overridden, passed, terminal and outside, and the criteria's four tests at their edges (49 and
    50 proposals, 13 and 14 days, 94.9% and 95%);
  - `merge`: each refusal in P7, the order, a car with nothing to merge skipped, a stop at the first failed car, and
    `UNKNOWN` read again, with a fake CLI runner.
- [x] `e2e/full-auto.spec.ts`, with the fake `claude`, the fake `gh` and a local bare `origin`:
  - **(brief)** a full-auto batch of two passes its gate, and the lead's `merge` merges both cars in order within 60 s,
    with a fetch after each and *merged as tested*;
  - **(brief)** a worker's `git push` prompt makes no notice to the lead and no proposal, and its card is the user's;
  - a worker's in-limit prompt gets the lead's proposal on its card, and the user's same choice counts *matched*;
  - *All to manual*, then `merge` and `propose` are refused within 2 s;
  - `merge` in a semi-auto batch is refused.
- [x] `pnpm e1 checks` passes with `lead-propose` and `gh-merge-flags` on the installed Claude Code and `gh`.
- [x] Each test of a fix is run once with the fix taken out, and fails (`CLAUDE.md`).

### Manual verification
In the batch's manual-check row, or alone, prepared, walked and then verified on a walk page, in a build of `main`
with a throwaway repo under `canopy-e1/`:
- [ ] A lead starts a batch of two with *Full-auto* chosen: one *Confirm*. A worker's in-limit permission prompt shows
  the lead's proposal in *Fly*, and the maintainer's answer is counted in the repo's shadow count.
- [ ] A worker's push prompt reaches *Fly* with no proposal.
- [ ] The train passes, and the lead merges it with no yes, on the repo P1 (a) used, or on this repo's next full-auto
  batch (asked at the opening).

## Parallel work

Planned on `plan-2026-12-17-3`, beside the batch of 2026-12-17 (`plan-2026-12-17-2`) and not part of it. That batch
changes files this sprint names, and 7.4 opens only after its train merged:

- **T5-129** changes the train's *passed* notice and a car with nothing to merge (`src/main/batch/service.ts`,
  `train.ts`). P7's notice by mode and its skip build on what T5-129 merged.
- **T5-134** checks a start's first command (`src/main/asks/start-session.ts`), where P3's mode choice is read.
- **T7-35 and T7-36** change *Fly*'s view (`fly-view.ts`, `FlyView.tsx`), beside P5's proposal in `FlyAnswer.tsx`.
- **T7-21** reports a session's running tool through the adapter (`src/main/agents/`), beside P4's screen.

All five merged before the opening (#234, #236, #237, #238, #239; `origin/main` at `8b0659b`), and the opening
re-reads each as merged. **8.1 words** waits on this sprint, as 7.4's strings feed its words table.

**Opened in the second batch of 2026-12-17** (lead: Session 1, its branch `plan-2026-12-17-6`; semi-auto), beside
T4-59, T7-43, T7-44 (with T5-130), T5-54, T7-41, T7-42 and T5-120. The boundary, as the batch's start gave it:

- **Scope:** this file's Plan and `touches`.
- **Merge order:** last of the workers, after **T5-120** (declared with `merge_after`), which also changes
  `src/main/settings-store.ts`, `src/renderer/src/SettingsView.tsx` and `src/shared/api.ts`: both blocks are kept at
  any conflict. 7.4's own additions go in blocks of their own, commented 7.4, at the end of `CanopyApi`, `CHANNELS`,
  the preload's object and `main/index.ts`'s imports.
- **Owned here:** `e2e/app.ts`, `e2e/fake-agent/` (`claude` and `gh`) and the e1 check lists
  (`tools/e1-harness/src/checks.ts`, `checks-run.ts`, `checks.test.ts`, `checks.fixture.json`). Another worker that
  needs a change there messages this session.
- **Beside:** T7-41 and T7-42 change *Fly*'s overview and HUD (and may touch `styles.css`, which P2's look also
  changes: both blocks kept); T7-43 changes `src/main/fly/running.ts`; T4-59 and T7-44 `src/main/messages/center.ts`.
  None of them is in 7.4's `touches`.
- **Trials** spend tokens: the saved `pnpm e1 checks` runs are read first; a trial never writes `~/.claude.json` or a
  settings file; a `gh` merge trial runs only in a throwaway repo under `canopy-e1/` with a local bare `origin`, never
  this repo's `origin`.
- **Close:** `pnpm typecheck`, `pnpm lint`, `pnpm exec prettier --check` and `pnpm exec vitest related --run` on every
  file changed; the Linux check (`pnpm ci:report --only linux --no-post`, a CLI's output read); then the whole
  `pnpm e2e` once, as how a start is asked changes, only after T5-54's session says its whole run is done. Every heavy
  run through `lockf -k /tmp/canopy-batch-2026-12-17-2.lock <command>`, one at a time; never `pnpm check`,
  `ci:report` (but that Linux run) or `ci:local`. Then a push and `gate` kind `check` on the pushed head.
- **End message to the lead:** the sprint's row text, a Changelog line, follow-ups as rows with no ids, its manual
  checks. No roadmap row is committed here.

## Open questions

- **P1 (a)'s real merge:** a throwaway GitHub repo on the maintainer's account to merge a PR in, or no real merge until
  this repo's first full-auto batch. Asked at the opening.
- **This repo's own mode** (`docs/workflow.md` → *batch*): stay *Semi-auto*, or start batches *Full-auto* once 7.4 has
  run one. Asked at the close. *Settled 2026-12-17 (maintainer): Semi-auto for now*, switched only after a full-auto
  batch has run here and its merge was checked.

## Log

- 2026-12-17 — planned; seed: the [leads brief](../../research/briefs/leads-design-brief.md) (decisions 4, 8 and 9,
  the amendment of 2026-12-13, the criteria for 7.4) and the Execution queue's row 45. The maintainer's six choices
  at planning are above. Evidence for the merge choice was read from a saved transcript (T5-11, 2026-12-09), so no
  new trial was run.
- 2026-12-17 — opened (planned 2026-12-17) in the second batch of 2026-12-17, on `main` at `8b0659b`, after
  the batch of 2026-12-17's train merged; declared `merge_after` T5-120.
- 2026-12-17 — **P1 (a), the merge's CLI**, on `gh` 2.106.1, in the maintainer's private throwaway repo for manual
  checks (asked at the opening: a real merge, on a base branch of its own there; the open question is settled), each
  call as Canopy runs one (`execFile`, `cliEnv`, `-R`, no TTY, a temporary folder as its cwd), through a local proxy
  that logged every host: 17 calls, each to `api.github.com` alone; `~/.claude.json`'s keys unchanged.
  - `pr list --head <b> --state open --json number,headRefOid,mergeable,mergeStateStatus,isDraft,state` prints a
    JSON array, `[]` once the branch's PR merged. **`mergeable` read `UNKNOWN` straight after another PR merged into
    the same base** (two of two), then `CONFLICTING` or `MERGEABLE` about 2 s later: a train's second car meets it
    every time.
  - `pr merge <n> --merge --match-head-commit <sha>`: **exit 0 and no output** on success (about 4.5 s); **exit 0
    with `! Pull request … was already merged`** on stderr for one merged before; exit 1 with `GraphQL: Head branch
    was modified` when the head isn't `<sha>`, `GraphQL: Pull Request is still a draft` for a draft, `X Pull request …
    is not mergeable: the merge commit cannot be cleanly created` on a conflict, and `GraphQL: Could not resolve to a
    PullRequest` for none. A merge with `mergeable` still `UNKNOWN` went through.
  - So P7 reads exit codes and the PR's state, never the text: it merges with `--match-head-commit` (the car's head
    as built, so a head moved since is refused by GitHub itself), reads an `UNKNOWN` again, and after each merge
    reads `pr view <n> --json state,mergeCommit` (`MERGED`). **A draft car can't merge**, so a draft is marked ready
    first, `pr ready <n>` (exit 0; its `mergeable` then read `UNKNOWN` too), as the lead marked each of the batch of
    2026-12-17's cars 3 s before merging it (#234 to #239's timelines).
  - `glab` 1.131.0, from `glab mr merge --help` only (no GitLab repo to merge in): `mr merge <iid> -R <repo> --sha
    <sha> --auto-merge=false --yes`, as `--auto-merge` is on by default while a pipeline runs.
- 2026-12-17 — **P1 (c), what the screen sees**, from the saved `pnpm e1 checks` runs alone, so no trial: a
  `PermissionRequest` carries `cwd`, `tool_name`, `tool_input` and `permission_mode` (and `mcp_server` for an MCP
  tool, `agent_id` and `agent_type` for a subagent's); its `tool_input` is its `PreToolUse`'s (`permission-order`),
  which the runs hold for Edit (`file_path`, `old_string`, `new_string`, `replace_all`), NotebookEdit
  (`notebook_path`, `cell_id`, `edit_mode`, `new_source`), Read (`file_path`), Write (`file_path`, `content`) and Bash
  (`command`, `description`).
- 2026-12-17 — **P2, the look**: a static page on the window's own `styles.css`, three questions of four variants
  each, dark, rendered with Playwright's cached Chromium and handed over as a private artifact. The maintainer picked:
  - **the mode choice: D**, a menu (*This batch's mode*: *Manual*, *Semi-auto*, *Full-auto*) in the band, and a table
    of what each mode lets the lead do with no *Confirm* (cleans up; ends, restarts and adopts; merges the passed
    train; proposes answers), the chosen column washed; the band amber for semi-auto and orchid for full-auto;
  - **the proposal: B**, a gold ring and a *lead* badge on the proposed button, and one line under the buttons with
    the lead's name and its reason; a pass, *Session 1 left this to you.*; outside the limit, *Outside the lead's
    limit: … Not sent to the lead.*; sent and not yet answered, *◌ with Session 1*;
  - **the count: C**, a figure on *Fly*'s rail under the repo (matched share, and proposals of 50) with the criteria
    in its tooltip, and the whole count with the four criteria on the repo's *Settings* page.
- 2026-12-17 — **P3 and P4**: `full-auto` in `Mode`, the default's and a repo's choices, and the start ask's menu
  (look D), sent as the band's two choices; the train keeps `mode: full-auto`, `batch.json` still version 1. The
  Claude adapter's screen (`screen.ts`), with unit cases on both sides of every rule, symlinks and `..` included; a
  wrapper that runs another command (`env`, `xargs`, `sh -c`) is outside, and an absolute path inside the worktree is
  inside.
- 2026-12-17 — **P7, `merge`**: `issues/merge.ts` lists the one open PR at the car's built head, marks a draft ready,
  reads `UNKNOWN` again up to 5 times 2 s apart, merges with `--match-head-commit` and reads it merged; the batch
  service refuses as P7 lists, then merges in the background with a fetch and a check after each car, and a stop at
  the first failure or a switch to manual. It needs the repo's *Issues* on, as ADR 0020's other calls do. The fake
  `gh` serves `pr list`, `ready`, `merge` and `view`, and the e2e origin reads as GitHub through a `GIT_SSH_COMMAND`
  stand-in (`git remote get-url` expands `insteadOf`, so that couldn't). The e1 check `gh-merge-flags` passed on
  `gh` 2.106.1 and `glab` 1.131.0, reading each flag from the help's flag column only.
- 2026-12-17 — **P5 and P6**: `FlyShadow` in main (`fly/shadow.ts`), fed by Fly's waiting and answering hooks; the
  notice's text in `fly/notice.ts`; `propose` refused as P5 lists; the count in `shadow.json` with each outcome and
  the criteria at their edges in unit tests. In the window, look B on the permission buttons, a question's options
  and a plan's approval, in the detail, the HUD and the overview alike; look C on *Fly*'s rail and the repo's
  *Settings*. No `CanopyApi` call was needed: the count rides on Fly's snapshot, so no 7.4 block in `api.ts`, the
  preload or `CHANNELS`.
- 2026-12-17 — **P1 (b), `lead-propose`**: one Haiku session in auto mode, $0.006, `~/.claude.json`'s keys unchanged.
  Its first run found the notice's bare `propose` read as no tool at all ("I don't have a `propose` tool"), since
  Claude Code defers MCP tools: the notice now names the tool of Canopy's MCP server, and the skill loads it. Passed
  on the second run: ToolSearch, then one `propose` (allow, a one-line reason), no prompt.
- 2026-12-17 — **P8**: the skill's full-auto. Its fresh read (Haiku, `--plugin-dir`, read-only tools; keys unchanged)
  answered every question and found four lines still saying every merge waits for the user's yes, and
  `end_sessions` missing from the tools to load; all fixed.
- 2026-12-17 — **P9**: ADR 0027; ADRs 0024, 0021, 0020, 0015, 0008 and 0014 amended, 0026 noted; the leads brief's
  dated notes and a Deferred row for Canopy's session in answering; `CLAUDE.md`'s rules; the guide's *Manual,
  semi-auto or full-auto*.
- 2026-12-17 — **e2e**: three tests in `full-auto.spec.ts` (the merge, the proposal counted once, a push outside and
  *All to manual*), each under 8 s; the third fails with the screen taken out. One run of the second met *Fly*'s row
  remounting under a click for 30 s (4 of 4 passed again); the test now waits for the card Fly selects on its own,
  and the remount is a follow-up row.

## Close

- **Outcome:** full-auto is a third mode, chosen from the start ask's menu. Its lead merges a passed, unchanged train
  with `merge` through the user's own `gh` or `glab`, in order with a fetch after each, and proposes answers to its
  workers' in-limit dialogs with `propose`. A proposal shows on the card and answers nothing; the user's answers are
  counted per repo in `shadow.json` against the brief's four criteria, shown on *Fly*'s rail and the repo's
  *Settings*. A dialog the adapter's screen keeps outside reaches the user alone.
- **Tests:** in the batch's worker close: `pnpm typecheck`, `pnpm lint` and `prettier --check` on every changed file
  (the fake's two shell scripts have no parser), `vitest related` 732 passed in 40 files; the Linux check
  (`ci:report --only linux --no-post`) passed on `f4d992a`, 1843 tests; the whole `pnpm e2e`, 115 passed, this
  sprint's three tests each under 8 s. `pnpm e1 checks` ran `gh-merge-flags` and `lead-propose`, both PASS. The
  train's gate is the lead's.
- **Manual verification:** waits for the batch's manual-check row, in a build of `main` (the three checks under
  *Testing*).
- **Decisions recorded:** [ADR 0027](../../adr/0027-answering-for-the-user.md); ADRs 0024, 0021, 0020, 0015, 0008
  and 0014 amended, 0026 noted; the leads brief's dated notes.
- **Retro:** the e1 trial earned its tokens: the notice's bare `propose` read to a fresh lead as no tool at all, which
  every unit and e2e test missed, as the fake `claude` calls tools by name. A notice that asks for a tool names the
  tool's server. The skill's fresh read found four lines still saying every merge waits for the user.
- **Deferred:** real answering, once a repo's count meets the criteria; Canopy's session in answering (the leads
  brief's Deferred pile); *Fly*'s row remounting under a click (a follow-up row).
- **Deviations:**
  ```yaml
  - action: narrowed
    target: Testing, e2e "a full-auto batch of two ... merges both cars in order"
    change: the e2e merges one car through the fake gh; two cars in order, a car with nothing to merge skipped and a
      stop at the first failure are unit tests of the batch service
    rationale: the e2e's GitHub stand-in serves one origin; the order is the service's, tested there with a fake CLI
  - action: narrowed
    target: Testing, e2e "merge in a semi-auto batch is refused"
    change: the e2e refuses `merge` after All to manual; the semi-auto refusal, the same check, is a unit test
    rationale: one refusal path, "isn't full-auto", covers both modes
  - action: added
    target: src/main/fly/notice.ts
    change: the notice's text moved out of shadow.ts
    rationale: Node's type stripping, which the e1 harness runs on, can't load shadow.ts's imports
  ```
- **Next hint:** 8.1 words reads 7.4's strings; real answering waits on a repo's count.
