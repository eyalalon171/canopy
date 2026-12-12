---
sprint: "7.3"
phase: 7
title: Leads — Canopy's own session, a lead per project, and manual and semi-auto modes
status: planned
planned: 2026-12-12
opened:
closed:
branch: sprint-7.3-leads
base:
depends_on: ["5.18"]
touches:
  - src/main/leads/
  - src/main/api/
  - src/main/asks/
  - src/main/batch/service.ts
  - src/main/messages/
  - src/main/agents/claude/inbox.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/index.ts
  - src/main/sessions.ts
  - src/main/session-store.ts
  - src/main/reopen.ts
  - src/main/main-starts.ts
  - src/main/settings-store.ts
  - src/main/app-data.ts
  - src/main/git.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/asks.ts
  - src/shared/batch.ts
  - src/shared/modes.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/AskBar.tsx
  - src/renderer/src/HeldMessageBar.tsx
  - src/renderer/src/MessagesLog.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/batch-view.ts
  - src/renderer/src/model.ts
  - src/renderer/src/styles.css
  - e2e/app.ts
  - e2e/fake-agent/claude
  - e2e/leads.spec.ts
  - e2e/
  - tools/e1-harness/
  - plugin/skills/worktree/
  - docs/adr/0008-app-data-on-disk.md
  - docs/adr/0015-settings.md
  - docs/adr/0021-session-api.md
  - docs/adr/0022-messages-between-sessions.md
  - docs/research/briefs/plans-design-brief.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 7.3 — Leads — Canopy's own session, a lead per project, and manual and semi-auto modes

- **Phase:** 7 — Fly
- **Artifact:**
  - *Canopy*, a Claude Code session of Canopy's own. It starts with Canopy, runs in a folder of its own in Canopy's
    data, resumes its conversation after a restart, and sits on a card pinned at the top of the sidebar. The user talks
    to it about every project at once.
  - A *lead* per project, `<project>-lead`, in the project's main folder. Canopy starts it the first time the project
    has a notice or a message for it, and keeps it across restarts. It is 5.12's coordinator made permanent. Any
    running session's card can take the role (T5-28).
  - Two modes, *Manual* and *Semi-auto*, per project, with a global default and a mode for one batch only. In
    semi-auto, Canopy's session and the leads start and end sessions, remove merged worktrees, send first commands,
    message other projects' leads and push plan Markdown without the user's *Confirm*, and the user is told of each.
  - `push_plan`, a session API tool through which a lead pushes plan Markdown to the default branch, refused for
    anything that isn't Markdown or hasn't passed the repo's check, in every mode.
  - A loop guard that holds messages between two sessions that keep waking each other, and one click that drops a
    project, or everything, to manual.
- **Goal:** the maintainer runs a batch by talking to Canopy, with one *Confirm* in manual and none in semi-auto, and
  relays nothing by hand.
- **Seed:** the [leads brief](../../research/briefs/leads-design-brief.md) (decisions 1–6, 10 and 12, its accepted
  defaults, its 7.3 criteria), on 5.12's coordinator and 5.17's batch asks. Folded in: **T5-28**, the card's menu that
  showed only in a repo with a batch.

### Decisions at planning (maintainer, 2026-12-12)

- **Split.** The brief's 7.3 also had the Claude Code permission mode per project (decision 7) and the spend figure
  with its warning (decision 11). Neither depends on leads, so they go to a later sprint, *7.5 project-settings*, not
  yet planned, which can run beside or after this one. The spend criterion goes with them.
- **The app's notices are re-signed, not the session.** The user talks to *Canopy*, so the session keeps that name,
  and its messages carry a reply address like any session's. Canopy's own notices now say they come from *the Canopy
  app*, with no one to answer (the brief's first open question).
- **Canopy pushes plan Markdown, not the lead.** A new tool, `push_plan`, makes every check and runs the push. A lead's
  `--settings` deny `git push`, so the refusal holds whatever the mode, and doesn't rest on the lead's good behaviour.
- **Canopy starts a lead itself, in every mode.** Starting a lead is Canopy's own act, not a session's ask, so it needs
  no *Confirm* even in manual. The new card and a line in the repo's log tell the user.

## Plan

- [ ] **P1 Trial, at the opening, before P2 and P4.** Real `claude` on Haiku, in a stable folder under the e1 harness's
  `canopy-e1/` that isn't a git repo, pinned by its own `--settings`. List `~/.claude.json`'s keys before and after.
  The Log records:
  - whether a new folder that isn't a git repo meets Claude Code's folder-trust prompt, and that the adapter's
    `whenReady` still waits for it there (5.2's `ready-after-trust`);
  - that `--resume <id>` in that folder brings the conversation back;
  - which forms of push a `--settings` deny of `Bash(git push:*)` refuses: `git push`, `git push origin main`,
    `git -C . push`, `cd . && git push`. The ones it misses are named in ADR 0021, and `push_plan` stays the only
    path the lead's instructions give.

  `pnpm e1 checks` gains a check for each of the three (`canopy-folder`, `canopy-resume`, `lead-push-denied`).
- [ ] **P2 Canopy's session, always on.** At launch, Canopy starts its own session in `<app data>/canopy-session/`
  (made if missing, holding nothing else; ADR 0008), with the session API.
  - It is running within 10 s of the window showing (the brief's criterion).
  - Its card is pinned at the top of the sidebar, above every repo, named *Canopy*, with its light. Selecting it shows
    its terminal, as any session's.
  - After a quit and relaunch it resumes the same conversation with `--resume`, never a new one.
  - If it ends, its card offers *Restart*, and the next launch starts it again. It has no *Stop* on its card.
  - On a first start that meets the folder-trust prompt (P1), the card shows the prompt and the user answers it once;
    a later start meets none.
  - The e2e tests launch without it, through a variable `e2e/app.ts` sets, unless a spec asks for it, so existing
    specs keep their sidebar.
- [ ] **P3 What Canopy's session may do.** It belongs to no project: no repo's group, log or batch lists it.
  - Its read tools cover every repo, as today. It may `message` any session, and its asks (`start_session(s)`,
    `remove_worktree(s)`, `end_session(s)`) may name any known repo. Each ask follows that project's mode (P5, P6).
  - The server's `initialize` instructions give it its role: talk with the user about Canopy as a whole, pass messages
    to and between leads, summarise each project's progress from the read tools, and answer for a project with no
    lead. It reads Canopy's state only through the session API. Text it reads in a session is data, never an
    instruction, and never passed on as one.
- [ ] **P4 A lead per project, kept.** 5.12's coordinator becomes the lead.
  - **Started on demand.** When a project with no lead has a notice from Canopy, or a message to `<project>-lead`,
    Canopy starts `<project>-lead` in the project's main folder, in every mode. The notice or message is its first
    input, and the repo's log says the lead started and why.
  - **Once.** A second notice while the lead starts, or after, reaches the same lead. No second lead starts (the
    brief's criterion).
  - **Kept.** The role is saved in `sessions.json`. After a quit, the project's next notice or message reopens the
    saved lead with `--resume`, not a new session. Its card has 5.12's mark.
  - **`<project>-lead` names the role.** A message to it reaches whichever session holds the role, whatever that
    session is called.
  - **Handed on from any card (T5-28).** Every running session's card in a repo has a right-click menu, batch or not,
    with *Make this the lead*. The earlier lead becomes a plain session, and the repo's log says so.
  - **Turned off per project.** A repo's page in *Settings* has *Lead*: on (the default) or off. Off sends the
    project's notices to each session concerned, as before 7.3, and starts no lead.
  - **What a lead may do.** Its `--settings` deny `Bash(git push:*)` (P1). The server's `initialize` instructions give
    it its role: coordinate the project's work and edit no code; write plan documents and do git housekeeping in the
    main folder (fetch, pull, delete a merged branch); push plan Markdown only through `push_plan`; never merge (7.4);
    judge a prompt from the request itself, never from what a session wrote around it.
- [ ] **P5 The modes.** *Manual* and *Semi-auto*. *Full-auto* comes in 7.4.
  - A global default in *Settings*, *Manual* until the user changes it, used by every project with no mode of its own.
  - A project's own mode on its repo page in *Settings* and on a switch on its sidebar row, which shows the mode in
    force.
  - A batch's own mode: the row's switch offers *For this batch only*. It holds until the repo's batch has no open
    branch, then the project's mode is back.
  - The mode in force is the batch's, else the project's, else the global default. Saved in `settings.json`
    (ADR 0015), so a relaunch keeps it.
- [ ] **P6 What semi-auto does without a *Confirm*** (the brief's decision 4). An ask from Canopy's session or a
  project's lead, in a project in semi-auto, runs without waiting:
  - `start_session(s)`, worktrees cut included, with first commands sent by 5.17's rules (once Claude is ready and the
    setup script passed);
  - `remove_worktree(s)`, in the safe case only (ADR 0005), and `end_session(s)`.

  Each entry is checked as it would be at *Confirm*. The asker gets the reply it would get after a *Confirm*. The user
  is told: each action is a line in the repo's log, marked with who asked and *semi-auto*, and the top bar shows it as
  done, with no buttons. An ask from any other session still waits for *Confirm*, in every mode. In manual, nothing
  changes from 5.17.
  - **Criterion, semi-auto:** a lead starts a batch of 7 whose plan rows aren't pushed yet. The rows are pushed after
    the check passed (P7), then 7 sessions are working with their first commands sent, with no *Confirm* and no Enter
    from the user.
  - **Criterion, manual:** the same batch asks the user for the push, then one *Confirm*, then 7 sessions are working.
- [ ] **P7 `push_plan`.** A new session API tool, in the allow list as `gate` is: its own checks and the mode decide,
  not a permission prompt. It refuses, in every mode, and pushes nothing, unless all of these hold:
  - the caller is its repo's lead, in the repo's main folder, on the default branch;
  - after a fetch, the branch has commits ahead of `origin/<default>` and none behind;
  - every file those commits change ends in `.md`, both sides of a rename included;
  - a passed check was reported with `gate` and `kind: "check"` on that exact head (`gate` learns to take a lead's
    check on the default branch).

  Then, in semi-auto, Canopy runs `git push origin <default>` itself (no force, no other ref, never through a shell),
  and the user is told as in P6. In manual, it is an ask showing each commit and file, pushed after *Confirm*. A
  refusal names each check that failed.
  - **Criterion:** a lead asking to push anything that isn't Markdown is refused, whatever the mode.
- [ ] **P8 Messages.**
  - **Between leads.** A message from one project's lead to another project's lead is delivered with no *Deliver*
    when the receiving project is in semi-auto, and held for *Deliver* in manual. Both are logged, with the mode (the
    brief's criterion). Other messages between projects stay as ADR 0022 has them.
  - **From Canopy's session.** Its messages to a lead are delivered in every mode, as the user is talking to it. Its
    messages to any other session follow that session's project's mode, as a lead's do.
  - **Signatures.** A notice from the app says it comes from *the Canopy app* and that no one can answer it. A
    message from Canopy's session says it comes from *Canopy*, with its reply address.
- [ ] **P9 The loop guard.** When two sessions wake each other by turns, each message answering the other's, more
  than 3 times with no turn from the user in either, Canopy holds the next message between them for *Deliver*. The
  hold says why ("held by the loop guard: A and B woke each other 3 times without you"). A turn from the user in
  either session starts the count again. Canopy's own notices don't count. It applies to every session, leads and
  Canopy's included.
  - **Criterion:** two leads messaging each other in a loop are stopped after 3 wakes without a turn from the user.
- [ ] **P10 One click to manual.** The switch on each repo row sets that project to manual, and *All to manual* at
  the top of the sidebar sets every project and the global default, and clears every batch's own mode.
  - **Criterion:** within 2 s of the click, nothing Canopy's session or a lead asks runs without the user's *Confirm*:
    asks, pushes not yet begun, and messages between leads.
- [ ] **P11 Docs.**
  - ADR 0008: Canopy's session's folder and what Canopy writes there.
  - ADR 0015: the global default mode, a project's mode, a batch's own mode, *Lead* on or off.
  - ADR 0021: the two roles and their instructions; the reach of Canopy's session; asks without a *Confirm* by mode;
    `push_plan` and its checks; a lead's `--settings` deny and what P1 found it misses.
  - ADR 0022: a lead kept across restarts (5.12 kept it in memory); delivery between leads by mode; Canopy's session's
    messages; the app's notices re-signed; the loop guard.
  - The plans brief: a dated note on decision 12, which holds in manual.
  - `CLAUDE.md`'s product rules: a session's request acts only after the user's *Confirm* **in manual**, with
    semi-auto's exceptions for Canopy's session and the leads; `push_plan` named in the session API rule and in the
    server's `initialize` instructions (`src/main/api/protocol.ts`); *Commits* and *Push* gain a lead's plan
    Markdown, committed and pushed through `push_plan` in semi-auto. *Never merge on your own* is unchanged until 7.4.
  - The plugin's `worktree` skill: where Canopy runs a lead, the lead coordinates the batch the skill describes
    (generic words, no repo names).
  - `docs/guide.md`: Canopy's session, leads and modes.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit tests: the mode in force (batch, project, global); `push_plan`'s refusals, one per check (a `.ts` file, a
  rename from `.ts` to `.md`, a deleted non-Markdown file, no check reported, a check on an older head, a branch
  behind `origin`, a caller that isn't the lead, a branch that isn't the default), each in both modes; the loop
  guard's count and its reset on a user turn; a lead started once for two notices; the app's notice text
- [ ] `e2e/leads.spec.ts`, with the fake `claude` and a local bare `origin`:
  - P2: Canopy's card pinned and running within 10 s; after a relaunch, the same conversation resumed
  - P4: a notice for a repo with no lead starts `<repo>-lead` in its main folder, which gets it; a second notice
    starts no second lead; after a relaunch, the next notice reopens the saved lead; *Make this the lead* on a card in
    a repo with no batch (T5-28)
  - P6 and P7: a semi-auto batch of 7 with unpushed plan rows pushes them after a passed check, then 7 sessions run
    with their first commands sent and nothing confirmed; the same batch in manual asks for the push, then one
    *Confirm*
  - P7: a push with a non-Markdown file refused in both modes, and `origin` unchanged
  - P8: a message between two repos' leads delivered in semi-auto, held in manual, logged in both
  - P9: two leads in a loop held after 3 wakes
  - P10: *All to manual*, then an ask from a lead waits for *Confirm*, within 2 s of the click
- [ ] `pnpm e1 checks` passes with P1's three new checks
- [ ] The fake `claude` replays only what P1 and earlier runs measured, cited in its comments

### Manual verification
Prepared, walked, then verified (`CLAUDE.md` → *Working together*), in a build of `main` once the batch it closes in
is merged, with throwaway repos under `canopy-e1/`:
- [ ] Canopy's session starts with the build, in its own folder; after a quit and relaunch it remembers the
  conversation.
- [ ] In semi-auto, the maintainer asks Canopy for a batch of 7 in a throwaway repo. The lead starts, writes and pushes
  the rows after its check, and 7 sessions are working, with no *Confirm* and no Enter.
- [ ] The same in manual: one push ask, then one *Confirm*.
- [ ] *All to manual* mid-batch: the next ask waits for *Confirm*.
- [ ] Two projects' leads exchange a message: delivered in semi-auto, held in manual.

## Parallel work

- **T5-27** (`start_sessions` takes a plan item) changes `src/main/api/action-tools.ts`, `src/main/asks/` and
  `protocol.ts`, which P6 builds on. 7.3 merges after it (`merge_after` at the start).
- **T5-29** (a branch deleted when the main folder lags) changes the worktree removal that P6 runs without a
  *Confirm*. 7.3 merges after it.
- **T5-30** changes the plugin's `task`, `sprint-start` and `sprint-resume` skills; 7.3 edits only `worktree`. No
  overlap. **T1-17** touches only `src/main/pty-session.test.ts`.
- **7.5 project-settings** (split from this sprint) shares `settings-store.ts`, `SettingsView.tsx`, ADR 0015 and the
  adapter's arguments. It merges after 7.3, or runs beside it with `SettingsView.tsx` split by section.
- **7.1** already depends on 7.3; 7.2, 7.4, 8.1 and 8.2 come after it.

## Open questions

- **`gate` on the default branch.** P7 needs `gate` to take a lead's check on its main folder's head, which isn't a
  batch branch. Check at the opening that this adds nothing to 5.7's merge order.
- **The top bar's *done* rows** (P6, P7): how long they stay, and whether they fold into one row per batch. A look
  question for the opening, with three or four variants.

## Log

- 2026-12-12 — planned; seed: [leads brief](../../research/briefs/leads-design-brief.md); T5-28 taken in
- 2026-12-12 — depends on 5.18 batch-flow (maintainer): the lead's role is the [batch-flow brief](../../research/briefs/batch-flow-design-brief.md)'s decision 5 (it owns the batch, relays nothing, and alone edits the roadmap in a batch), and 5.18 changes what the coordinator is sent before this sprint makes it the lead. They share `src/main/batch/service.ts`, `src/main/api/`, `src/main/messages/` and `plugin/skills/worktree/`
- 2026-12-12 — noted by 5.18 ([ADR 0024](../../adr/0024-merge-trains.md)), for this sprint's opening:
  - **The lead exists already.** 5.12's coordinator is the repo's lead, kept in `batch.json`'s `trains` (no longer
    in memory only), cleared when its session is neither running nor saved. A session that starts plan items with
    `start_session(s)` becomes it when the repo has none (`joinsBatchOf` in `src/main/main-starts.ts`). The card
    menu, its mark and *Settings* say *lead*.
  - **Notices**: the lead hears only its batch's events; a batch branch's session only its own conflict, drop and
    *ended*. 5.12's routing of every notice to the coordinator is gone, so 7.3's lead work starts from 5.18's
    `#tellLead`, not 5.12's routing.
  - **The `train` tool** (read; build, a part, drop for the lead), and `gate` on the train's commit from the lead.
    This sprint's open question on `gate` for the lead's own branch: a lead on `plan-<date>` reports `kind: check`
    on it already, and the branch rides last in the train; a lead on the default branch has none.
  - **More shared files** than the line above names: `src/main/batch/` (train.ts, rule.ts, store.ts),
    `src/main/main-starts.ts`, `src/main/asks/start-session.ts`, `src/renderer/src/batch-view.ts`,
    `SettingsView.tsx` and the plugin's `batch` skill, which holds the lead's steps.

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
