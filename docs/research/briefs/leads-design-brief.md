# Canopy's session, leads and modes — design brief

- **Produced by:** `/interview`, 2026-12-11, 5 rounds (the fifth after review: the names, plan pushes and spending).
- **Subject:** who coordinates Canopy's sessions, and how much they may do without the user. *Canopy*, a session of
  Canopy's own that is always on; a *lead* session per project; and three modes (manual, semi-auto, full-auto) that
  set what they may do on the user's behalf.
- **Seed:** the maintainer's notes, during the batch of 2026-12-11. First, they had to press Enter in each of seven
  sessions a coordinating session had started. Then: "modes similar to what claude code offers: manual, semi-auto,
  full-auto"; and "highway should have a claude-code session running dedicated to it that canopy uses as its
  canopy-global-master session. then each repo/project would also have a repo/project master session … in case
  canopy or we need to distribute messages to them or between them".
- **Amends:**
  - the [Fly brief](fly-design-brief.md): its decision 1 (no master session), and its deferred row for one;
  - the [sessions brief](sessions-design-brief.md): its decision 2 (a coordinator is an option);
  - the [plans brief](plans-design-brief.md): its decision 12 (every action a session asks of Canopy is confirmed in
    the window), in semi-auto and full-auto only.

  See *Touchpoints*.
- **Next step:** `/sprint-plan 7.3 leads` with this brief as seed, after 5.17 (see *Roadmap implications*).
- **Amended 2026-12-13** (maintainer, at 7.3's replanning): the lead stays as 5.18 and T5-59 shipped it, one per
  batch and implicit. Canopy's session starts a lead and never is one. Semi-auto comes after a confirmed start.
  Plan pushes go through the lead's plan branch, with no `push_plan`. Messages between leads by mode are deferred.
  See *Amendment of 2026-12-13* after *Decisions*.

## Terrain (what is physically here)

- **Load-bearing, shipped:**
  - The session API (ADR 0021) in every session Canopy starts. It includes the asks a session sends Canopy:
    `start_session`, `remove_worktree` and `end_session`, each confirmed by the user in the window (5.11), at most
    five waiting per session.
  - Messages between sessions (ADR 0022): delivered within a repo, and held for the user's *Deliver* from another
    repo. A message is information, never a request. Canopy's own notices come signed *Canopy*.
  - The merge order (ADR 0023, 5.7): the `batch`, `gate` and `merge_after` tools; *clear* and *merged* notices; the
    user confirms every merge.
  - A session in each worktree added to the sidebar, named after its item (5.14). T5-19 gives each running session
    of a repo a name of its own.
  - The *Usage* view's spend per day, per repo and per session (ADR 0017).
- **In flight on 2026-12-11:**
  - **5.12** builds a coordinator, picked from a session's card, that gets the repo's notices. It goes on as planned:
    that coordinator is the lead's first piece.
  - **5.17** is being planned: one ask that starts a whole batch, and each new session's first command sent.
  - **7.1 fly-watch** was paused for this interview. Its layout pick and its hook trial are kept in the Fly brief.
- **How it's done today:** a coordinating session, run by the maintainer in the repo's main folder, is the lead. It:
  - plans the batch, commits and pushes the batch's roadmap rows, and starts each session through `start_session`;
  - sends each session its part of the plan, keeps the merge order and tells each one when to go ahead;
  - cleans up after each merge.

  The Fly brief deferred "a master Claude session as a narrator or coordinator", to come back if the maintainer
  still kept a coordinating session by hand once 5.12 and Fly were in use. They do, sooner than that.
- **Claude Code's own modes** are permission modes (`default`, `acceptEdits`, `plan`, `auto`,
  `bypassPermissions`), passed with `--permission-mode`. Canopy passes none today, so every session it starts uses
  the user's own default.

## Decisions

1. **Two kinds of coordinating session** (maintainer):
   - **Canopy:** the session of Canopy's own. It talks with the user about Canopy as a whole, in words, apart from
     any project. It passes messages to and between leads, summarises every project's progress, and answers for a
     project that has no lead (decision 7).
   - **A lead** per project. It gets its project's notices (5.12's coordinator, made permanent), plans and starts
     batches, and runs the merge order. In full-auto it also merges (decision 4).
2. **The names are *Canopy* and *Lead*** (maintainer, after review: *master* was the working word). The user talks
   to Canopy, and a project's lead is the session `<project>-lead`. Plain words, for 8.1.
3. **Canopy's session is always on** (maintainer). Canopy starts it at launch, in a folder of its own in Canopy's
   data that holds no project and no git, and resumes it across restarts as any session. It is a Claude Code session
   with the session API, which also gives it Canopy's tools across projects.
4. **Three modes, each adding to the one before** (maintainer; semi-auto *amended 2026-12-13*: it comes after a
   confirmed start, see *Amendment*):

   | | Manual | Semi-auto | Full-auto |
   |---|---|---|---|
   | Canopy and the leads read state, message sessions and propose | ✓ | ✓ | ✓ |
   | Start and end sessions, cut worktrees, remove merged ones | the user confirms, once per batch (5.17) | done, and the user is told | done, and the user is told |
   | First commands | sent after the user's *Confirm* | sent | sent |
   | Messages between projects | the user's *Deliver* | delivered | delivered |
   | A lead commits and pushes plan Markdown to the default branch | the user is asked | done, after `pnpm check` (or the repo's check) passes | done, the same way |
   | Answering a session's question or permission prompt | the user | the user | the lead, within decision 8's limit |
   | Merging a clear branch | the user | the user | the lead, which tells the user |
   | Pushing code; force; deleting unmerged work; the user's Claude Code settings | never | never | never |

5. *Replaced 2026-12-13 (Amendment): the lead stays per batch and implicit, as 5.18 shipped it.* **A project's lead is a
   dedicated session in its main folder** (maintainer), started the first time it's needed
   (a notice arrives, or a batch starts) and then kept. The user can hand the role to another session from its card,
   as 5.12 builds.
6. **Where the mode is set** (maintainer): per project, with a global default for new projects. A batch can be given
   a mode of its own, for that batch only. Canopy's session may suggest one, and the user chooses.
7. **The Claude Code permission mode is a separate setting** (maintainer). Each project picks the mode its work
   sessions start in (the user's default, `acceptEdits` or `auto`), passed with `--permission-mode` through the
   adapter, never in the user's settings. Canopy's mode governs only Canopy's session, the leads and Canopy's own
   confirms.
8. **What gets answered, and by whom, in full-auto** (maintainer):
   - **A lead answers its own project's sessions** within a limit: their questions, and permission prompts whose
     effect stays in the session's own worktree (edits, tests, builds, local git).
   - **Whatever it isn't sure of goes up to Canopy's session,** which answers within the same limit or passes it to
     the user.
   - **Anything outside the limit always goes to the user:** push, a PR, network access, anything outside the
     worktree, anything destructive.
   - *Noted 2026-12-17 (sprint 7.4, [ADR 0027](../../adr/0027-answering-for-the-user.md)):* in 7.4 what a lead isn't
     sure of goes **straight to the user**: it passes, and the card stays the user's. Canopy's session takes no part
     in answering yet (Deferred pile). The limit is the adapter's screen, fixed rules read from the request alone.
9. **A lead answers in shadow before it answers for real** (maintainer). In 7.4 the lead proposes an answer on each
   card, and the user accepts or overrides it. Real answering unlocks under *Pre-registered criteria*.
   *Noted 2026-12-17 (sprint 7.4, [ADR 0027](../../adr/0027-answering-for-the-user.md)):* the shadow runs in 7.4,
   counted per repo in `shadow.json` from the user's own answers in *Fly*, and shown on *Fly*'s rail and the repo's
   *Settings* page with the criteria. A pass and a dialog answered in the terminal are counted apart. Meeting the
   criteria turns nothing on: **real answering is a later sprint**, decided against the counted record.
10. *Replaced 2026-12-13 (Amendment): no `push_plan`; plan rows go through the lead's plan PR.* **Plan pushes are
    Markdown only** (maintainer, after review). In semi-auto and full-auto, a lead may commit plan
    files to the default branch and push them: the roadmap's rows, sprint files and briefs, which a batch's
    worktrees need on the remote before they're cut. It does so only after the repo's check passes. A lead never
    pushes code. In manual it asks, as the coordinating session does today.
11. **Spending is watched, not capped** (maintainer, after review). *Fly* shows each project's spend today against a
    figure the user sets per project, and warns when it's passed. Nothing changes mode on its own.
12. **The order** (maintainer): 5.17, then 7.3 leads, then 7.1 fly-watch (amended), 7.2 fly-answer, and 7.4
    full-auto. 7.4 comes last because leads answer through 7.2's answering.
13. **7.1 restarts after 7.3** (maintainer). Its paused work was removed, and its layout pick and hook trial are kept
    in the Fly brief. **The page keeps the name *Fly* for now** (maintainer). *Highway* was proposed, and the name may
    change with 8.1's words.

## Amendment of 2026-12-13 (maintainer, at 7.3's replanning)

5.18 ([ADR 0024](../../adr/0024-merge-trains.md)) and T5-59 shipped a lead before 7.3 started. It is one per repo,
per batch and implicit: the first session that starts plan items becomes it. It is kept in `batch.json` across
restarts and hears only its batch's events. A closed lead with nothing left to merge gives way, and `train` `adopt`
adds a branch to its batch. The card menu, its mark and *The batch's lead* in *Settings* came with it. A review of
7.3's plan against that found it planned a second lead beside the shipped one. The maintainer chose:

- **Decision 5 is replaced: the lead stays per batch and implicit**, as shipped. There's no `<project>-lead` that
  Canopy starts on a notice and keeps. The lead's notices are its batch's own (the batch-flow brief's decision 6),
  so nothing would start one. The *A lead for every project, always running* row below stays deferred. The user still
  hands the role on from a card.
- **Decision 1, Canopy's session: it starts a lead and never is one.** Asked to run a batch, it asks to start one
  session in the repo's main folder with the `batch` skill as its first command. That session becomes the lead by its
  own start ask. Canopy's session's own starts, and any session's starts in another repo, join no batch and make no
  lead. This keeps the batch-flow brief's decision 5: Canopy's session has no part in a batch's mechanics. Its asks
  always wait for the user's *Confirm*. Running a batch through it takes two *Confirm*s, the lead's start and the
  batch's.
- **Decision 4's semi-auto comes after a confirmed start.** A batch's start ask is always confirmed. It carries a
  *Semi-auto for this batch* tick, pre-set from the project's mode, else the global default (decision 6). Only
  after it do that batch's lead's later asks about its own batch run without a *Confirm*: cleanup (ADR 0005's safe
  case, the merged branches deleted), ending its sessions, a worker started again in its worktree, and `adopt`. A
  new plan item's start, the merge (until 7.4) and every other session's asks wait for the user in every mode.
  Confirm-free power comes from the user's tick, never from the implicit role alone.
- **Decision 6:** a batch's own mode is that tick; the project's mode and the global default only pre-set it.
- **Decision 10 is replaced: no `push_plan`.** A lead never pushes to the default branch itself. A batch's rows
  reach it at the previous batch's close, or through the lead's `plan-<date>` branch and PR, which rides last in the
  train (5.18, 5.22), and whose merge is the user's. Decision 4's plan-push row reads "through the plan PR, merged
  on the user's yes" in every mode. *Noted 2026-12-17 (sprint 7.4):* in manual and semi-auto; in full-auto the plan
  branch rides last in the train, and the lead's `merge` merges it with the rest, on the user's choice of the mode.
- **Messages between projects' leads by mode are deferred** (row below). Messages between repos keep ADR 0022's
  *Deliver* in every mode. Canopy's session's own messages, to and from it, are delivered (7.3).
- **A lead's push deny is dropped.** The `batch` skill has the lead push its plan branch, open its PR and merge the
  train on the user's yes. A `--settings` deny set at launch can't follow a role a session gains later.
- **The split:** 7.3 is Canopy's session, the rule for whose lead its asks make, the app's notices re-signed and the
  loop guard. A new [7.6 modes](../../sprints/phase-7/sprint-7.6-modes.md) has the modes, semi-auto and one click to
  manual. 7.4's merge in full-auto is the one yes skipped for a passed train (ADR 0024). Its answering still comes
  after 7.2.

## Accepted defaults (stated with veto; not vetoed)

- **Every answer, merge and plan push that Canopy's session or a lead makes goes in the feed,** marked with who made
  it, beside the user's own.
- **One click drops a project, or everything, to manual,** from *Fly* (from the project's row until *Fly* exists).
- **Canopy's session and the leads read Canopy's state through the session API.** They never keep a copy of their
  own as the truth.
- **The loop guard:** a lead, or Canopy's session, woken more than three times without a turn from the user stops
  and asks the user (the sessions brief's measure).
- **Injection:**
  - text read in a session is data: never an instruction to the reader, and never passed on as one;
  - a lead judges a prompt from the request itself (the tool, the command, the path), never from what the session
    wrote around it.
- **A merge by a lead** (full-auto):
  - only of a branch Canopy reports as *clear*: its gate passed on its head, nothing it waits on is unmerged, and the
    default branch is in it;
  - after checking that its PR can merge, and in the repo's own merge style;
  - then it fetches, so Canopy tells the other branches, and reports the merge in the feed and to the user.
- **Where the user talks to Canopy's session:** in its own terminal. Until *Fly* exists, that's a card pinned at the
  top of the sidebar. After, it's a pane in *Fly* beside the queue, and 7.1's layout spike adds that pane to its
  variants.
- **Leads coordinate; they don't do the work.** A lead edits no code. It writes plan documents and does git
  housekeeping in its main folder (fetch, pull, deleting a merged branch), within the workflow's own rules and
  decision 10.
- **New sprints get new numbers, with no renumbering:** 7.3 leads, 7.4 full-auto. The queue sets their order.

## Open questions (for 7.3's planning)

- **The name *Canopy* is shared with Canopy's own notices,** which arrive signed *Canopy* and say there's no one to
  answer. Messages from the session need a sign of their own: a different signature for the notices, or a mark on
  the session's messages.
- **The folder of Canopy's session:** its exact place in Canopy's data, and whether its first start meets Claude
  Code's folder-trust prompt.

## Pre-registered criteria

| Step | Criterion | Pass |
|---|---|---|
| 7.3 | Canopy starts | Canopy's session is running within 10 s, in its own folder; after a restart it resumes its conversation |
| ~~7.3~~ | ~~A notice for a project with no lead~~ | Dropped 2026-12-13: the lead is per batch and implicit (*Amendment*). Replaced: a plan-item start asked by Canopy's session, or by another repo's session, joins no batch and makes no lead, and its outcome says why (7.3) |
| 7.6 | Semi-auto: a lead starts a batch of 7 with *Semi-auto for this batch* ticked (amended 2026-12-13) | After that one *Confirm*, 7 sessions working with their first commands sent and no Enter; after the merge's yes, the cleanup runs with no *Confirm* |
| 7.6 | Manual: the same batch (amended 2026-12-13) | One *Confirm* to start, the merge's yes, one *Confirm* to clean up |
| ~~7.3~~ | ~~A lead asked to push anything that isn't Markdown~~ | Dropped 2026-12-13 with `push_plan`: a lead pushes only its own branches, and plan rows reach the default branch through the plan PR |
| Deferred | A message from one project's lead to another's | Deferred 2026-12-13: held for *Deliver* in every mode (Deferred pile) |
| 7.6 | One click to manual (amended 2026-12-13) | Within 2 s, no ask from a lead runs without the user's *Confirm*; Canopy's session never asks without one |
| 7.3 | Two sessions messaging each other in a loop, leads and Canopy's own included (amended 2026-12-13) | Stopped by the loop guard after 3 wakes without a turn from the user |
| 7.5 | A project's spend passes its figure | *Fly*, or the project's row, warns within one usage update; the mode is unchanged |
| 7.4 shadow | Answers proposed by a lead, over at least 50 answers or 2 weeks of use, whichever is later | It matches the user's choice at least 95% of the time, and never proposes an answer outside decision 8's limit. Then full-auto answering may be turned on. *Noted 2026-12-17:* counted per repo, a pass apart; the four tests are at least 50 proposals, the first at least 14 days old, at least 95% matched, none outside (ADR 0027) |
| 7.4 | Full-auto: a permission prompt outside the limit (a push, a path outside the worktree) | It reaches the user, unanswered by any lead or by Canopy's session, every time |
| 7.4 | Full-auto: a clear branch | Merged by the lead within 60 s of being clear, in the repo's merge style, and the other branches told |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| A lead for every project, always running (since 2026-12-13 also a lead kept between batches) | The maintainer finds the per-batch lead lacking: they start a session by hand only to have a lead between batches, more than weekly |
| Messages between projects' leads delivered by mode, with no *Deliver* in semi-auto (deferred 2026-12-13) | A lead needs another project's lead more than weekly, and the *Deliver* click is a formality each time |
| A lead pushing plan Markdown to the default branch itself (`push_plan`, dropped 2026-12-13) | A batch waits on the user's plan-PR merge more than weekly although its rows could have been added at the previous close |
| The page renamed (*Highway*, or another) | 8.1's words mockup, or sooner if the maintainer asks |
| Leads pushing code, opening PRs or marking them ready | Full-auto merging has run a month with no merge the maintainer would have undone |
| A spending cap that drops a project to manual | The maintainer passes a project's figure without noticing the warning |
| A model-written summary of each project, kept | Canopy's session's summaries prove useful, and the maintainer wants them written down |
| One Canopy session across several Macs | Phase 6 connects several Macs |
| Canopy's session in answering: what a lead isn't sure of goes to it before the user (decision 8; deferred 2026-12-17, sprint 7.4) | A repo's shadow count meets the criteria and real answering is planned |
| Answering a dialog kind 7.2 leaves *Open* only | That kind reaches the user from a lead more than weekly |

## Touchpoints (what the build must change on purpose, not drift from)

- **The Fly brief:** a dated note on decision 1 and its deferred master row, pointing here. Leads may answer in
  full-auto, within decision 8's limit, after decision 9's shadow trial. The page holds the pane of Canopy's session.
  7.1's layout pick and hook trial are kept there as a dated note.
- **The sessions brief:** decision 2's coordinator becomes the lead. *Canopy's notices go to* gains *the lead*, and
  is the default once 7.3 ships.
- **The plans brief:** decision 12 holds in manual. Semi-auto and full-auto let Canopy's session and the leads act
  without the user's *Confirm*, each action logged.
- **ADR 0021, the session API:** the roles and their tools; the reach of Canopy's session across projects; actions
  without a confirm, by mode; a lead's plan push.
- **ADR 0022, messages:** in semi-auto and full-auto, messages between projects' leads are delivered without
  *Deliver*. Canopy's notices and Canopy's session are told apart (*Open questions*). *Noted 2026-12-11:* 5.12 keeps
  a repo's lead in memory only, so a restart drops it; decision 5's lead is kept, so 7.3 changes that.
- **ADR 0023, the merge order:** a lead merges a clear branch in full-auto.
- **ADR 0008 and ADR 0014:** the folder of Canopy's session in Canopy's data, and what Canopy writes there.
- **ADR 0015:** the per-project mode, the global default, a batch's own mode, the Claude Code permission mode
  sessions start in, and each project's spend figure.
- **A new ADR (7.4): answering for the user.** The limit, the escalation, the shadow trial and its criteria. With
  7.2's answering ADR, or an amendment to it.
- **`CLAUDE.md`:**
  - the product rule "a session's request to Canopy acts only after the user confirms it in the window" becomes "in
    manual";
  - "Never merge on your own" stays for every session but a lead in full-auto;
  - "Commits … when the maintainer asks" and "Push … only when the maintainer asks" gain the lead's Markdown plan
    push, in semi-auto and full-auto;
  - this repo's own workflow (`.claude/commands/` and the plugin's skills): `/worktree`'s coordination moves to the
    lead.
- **Sprint 5.12:** its coordinator is built as planned, and 7.3 makes it the lead. *Noted 2026-12-12, sprint
  [5.18](../../sprints/phase-5/sprint-5.18-batch-flow.md):* the [batch-flow brief](batch-flow-design-brief.md)'s
  decision 5 settles the lead's role: it owns a batch end to end, relays nothing, edits no code, and alone edits the
  roadmap in a batch. 5.18 already renames the coordinator the lead, keeps it in `batch.json` across a restart,
  makes a session that starts plan items the lead when there's none, and sends it only the batch's own events
  ([ADR 0024](../../adr/0024-merge-trains.md)). 7.3 adds the modes and Canopy's own session on top.
- **Sprint 5.17:** its one ask for a batch and its sent first commands are manual mode's rows. 7.3 builds semi-auto
  on them.
- **Sprint 7.1:** restarts after 7.3, from the Fly brief's note on its paused work. Its layout spike adds the pane of
  Canopy's session and a mode switch per project.
- **Sprint 8.1:** the words mockup can carry *Fly*'s name, *Canopy* and *Lead* among its terms.

## Roadmap implications

Phase 7 grows from two sprints to four, in this order after 5.17 (maintainer):

| Sprint | Ships |
|---|---|
| 7.3 leads | Canopy's session, always on in its own folder and resumed across restarts, reached from a card pinned in the sidebar; a lead per project, started on demand in its main folder (5.12's coordinator made permanent); the modes per project, with a global default and a batch's own; the manual and semi-auto rows of decision 4, plan pushes included; the Claude Code permission mode per project; the spend figure and its warning; the loop guard; one click to manual; ADRs 0021, 0022, 0015 and 0008 amended |
| 7.1 fly-watch (restarted) | As planned, with the pane of Canopy's session and the mode switch in the page |
| 7.2 fly-answer | As planned, on 7.1's hook trial |
| 7.4 full-auto | A lead answers within the limit, escalating to Canopy's session and then the user; shadow first, then real once decision 9's criteria pass; a lead merges a clear branch; the answering-for-the-user ADR; ADR 0023 amended |

*Amended 2026-12-13 (maintainer):* 7.3 leads is Canopy's session (always on, resumed, pinned), starting a lead and never
being one, the app's notices re-signed and the loop guard; ADRs 0008, 0010, 0021, 0022 and 0024 amended. A new 7.6 modes
has manual and semi-auto chosen at a batch's confirmed start, what semi-auto skips and one click to manual; ADRs 0005,
0015, 0021 and 0024 amended. The permission mode and the spend figure are 7.5 project-settings (split 2026-12-12). 7.4
full-auto's merge skips the user's one yes for a passed train (ADR 0024); its answering still comes after 7.2. The
order: 7.3 and 7.6 (beside each other), then 7.1, 7.2 and 7.4.

**Done when:** the maintainer runs a batch by talking to Canopy, with one *Confirm* or none according to the mode,
and relays nothing by hand.

## Success measures (after two weeks of use, pre-registered)

- The maintainer keeps no coordinating session by hand: the leads do what one does today.
- Starting a batch takes no Enter in any session, and at most one *Confirm*.
- No answer, merge or plan push by a lead is one the maintainer would have undone (from the feed).
- No prompt outside decision 8's limit is ever answered by a lead or by Canopy's session.
