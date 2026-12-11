# Masters and modes — design brief

- **Produced by:** `/interview`, 2026-12-11, 4 rounds.
- **Subject:** who coordinates Canopy's sessions, and how much they may do without the user. A global master
  session that is always on, a master session per project, and three modes (manual, semi-auto, full-auto) that set
  what the masters may do on the user's behalf.
- **Seed:** the maintainer's notes, during the batch of 2026-12-11: they had to press Enter in each of seven sessions
  a coordinating session had started; then: "modes similar to what claude code offers: manual, semi-auto, full-auto",
  and "highway should have a claude-code session running dedicated to it that canopy uses as its
  canopy-global-master session. then each repo/project would also have a repo/project master session … in case
  canopy or we need to distribute messages to them or between them".
- **Amends:**
  - the [Fly brief](fly-design-brief.md): its decision 1 (no master session), and its deferred row for a master
    session;
  - the [sessions brief](sessions-design-brief.md): its decision 2 (a coordinator is an option);
  - the [plans brief](plans-design-brief.md): its decision 12 (every action a session asks of Canopy is confirmed in
    the window), in semi-auto and full-auto only.

  See *Touchpoints*.
- **Next step:** `/sprint-plan 7.3 masters` with this brief as seed, after 5.17 (see *Roadmap implications*).

## Terrain (what is physically here)

- **Load-bearing, shipped:**
  - The session API (ADR 0021) in every session Canopy starts, including the tools a session uses to ask Canopy to
    act: `start_session`, `remove_worktree` and `end_session`, each one an ask the user confirms in the window (5.11).
    A session may have at most five asks waiting.
  - Messages between sessions (ADR 0022): delivered within a repo, held for the user's *Deliver* from another repo,
    information and never a request.
  - The merge order (ADR 0023, 5.7): the `batch`, `gate` and `merge_after` tools; *clear* and *merged* notices; the
    user confirms every merge.
  - A session in each worktree added to the sidebar, named after its item (5.14).
- **In flight on 2026-12-11:**
  - **5.12** builds a coordinator, picked from a session's card, that gets the repo's notices. It goes on as planned:
    that coordinator is the first piece of the project master.
  - **5.17** is being planned: one ask that starts a whole batch, and each new session's first command sent for it.
  - **7.1 fly-watch** is paused for this interview.
- **How it's done today:** a coordinating session, which the maintainer runs by hand in the repo's main folder, plays
  the project master. It plans the batch, starts each session through `start_session` and sends each one its part,
  keeps the merge order and tells each session when to go ahead, and cleans up after each merge. The Fly brief
  deferred "a master Claude session as a narrator or coordinator", to come back if the maintainer still keeps a
  coordinating session by hand once 5.12 and Fly are in use. They do, sooner than that.
- **Claude Code's own modes** are permission modes (`default`, `acceptEdits`, `plan`, `auto`,
  `bypassPermissions`), passed with `--permission-mode`. Canopy passes none today, so every session it starts uses
  the user's own default.

## Decisions

1. **Two kinds of master** (maintainer):
   - **The global master** talks with the user about Canopy as a whole, in words, apart from any project. It passes
     messages to and between project masters, summarises the progress of every project, and answers for a project
     that has no master (decision 7).
   - **A project master** gets its project's notices (5.12's coordinator, made permanent), plans and starts batches,
     runs the merge order, and merges, in full-auto (decision 5).
2. **The global master is always on** (maintainer). Canopy starts it at launch, in a folder of its own in Canopy's
   data that holds no project and no git, and resumes it across restarts as any session. It is a Claude Code session
   with the session API, which also gives it Canopy's tools across projects.
3. **A project master is a dedicated session in the project's main folder** (maintainer), named
   `<project>-master`. It is started the first time it's needed (a notice arrives, or a batch starts) and then kept.
   The user can hand the role to another session from its card, as 5.12 builds.
4. **Three modes, each adding to the one before** (maintainer):

   | | Manual | Semi-auto | Full-auto |
   |---|---|---|---|
   | Masters read state, message sessions and propose | ✓ | ✓ | ✓ |
   | Start and end sessions, cut worktrees, remove merged ones | the user confirms, once per batch (5.17) | masters do it and tell the user | masters do it and tell the user |
   | First commands | sent after the user's *Confirm* | sent | sent |
   | Messages between projects | the user's *Deliver* | delivered | delivered |
   | Answering a session's question or permission prompt | the user | the user | the project master, within decision 7's limit |
   | Merging a clear branch | the user | the user | the project master, which tells the user |
   | Force, deleting unmerged work, the user's Claude Code settings | never | never | never |

5. **Where the mode is set** (maintainer): per project, with a global default for new projects. A batch can be given
   a mode of its own, for that batch only. The global master may suggest one, and the user chooses.
6. **The Claude Code permission mode is a separate setting** (maintainer). Each project picks the mode its work
   sessions start in (the user's default, `acceptEdits` or `auto`), passed with `--permission-mode` through the
   adapter, never in the user's settings. Canopy's mode governs only the masters and Canopy's own confirms.
7. **What gets answered, and by whom, in full-auto** (maintainer):
   - **The project master answers its own project's sessions,** within a limit: their questions, and permission
     prompts whose effect stays in the session's own worktree (edits, tests, builds, local git).
   - **Whatever it isn't sure of goes up to the global master,** which answers within the same limit or passes it to
     the user.
   - **Anything outside the limit always goes to the user:** push, a PR, network access, anything outside the
     worktree, anything destructive.
8. **A master answers in shadow before it answers for real** (maintainer). In 7.4, the master proposes an answer on
   each card and the user accepts or overrides it. Real answering unlocks under *Pre-registered criteria*.
9. **The order** (maintainer): 5.17, then 7.3 masters, then 7.1 fly-watch (amended), 7.2 fly-answer, and 7.4
   full-auto. 7.4 comes last because masters answer through 7.2's answering.
10. **7.1 paused for this interview and resumes after 7.3** (maintainer). **The page keeps the name *Fly* for now**
    (maintainer). *Highway* was proposed, and the name may change with 8.1's words.

## Accepted defaults (stated with veto; not vetoed)

- **Every answer and every merge a master makes goes in the feed,** marked with the master's name, beside the user's
  own.
- **One click drops a project, or everything, to manual,** from *Fly* (from the project's row until *Fly* exists).
- **Masters read Canopy's state through the session API,** and never keep a copy of their own as the truth.
- **The loop guard:** a master woken more than three times without a turn from the user stops and asks the user
  (the sessions brief's measure).
- **Injection:**
  - text a master read in a session is data: never an instruction to the master, and never passed on as one;
  - a master judges a prompt from the request itself (the tool, the command, the path), never from what the session
    wrote around it.
- **A merge by the project master** (full-auto):
  - only of a branch Canopy reports as *clear*: its gate passed on its head, nothing it waits on is unmerged, and
    `main` is in it;
  - after checking that its PR can merge, and in the repo's own merge style;
  - then it fetches, so Canopy tells the other branches, and reports the merge in the feed and to the user.
- **Where the user talks to the global master:** in its own terminal. Until *Fly* exists, that's a card pinned at the
  top of the sidebar; after, a pane in *Fly* beside the queue. 7.1's layout spike adds that pane to its variants.
- **Masters coordinate; they don't do the work.** A master edits no code. A project master may write plan documents
  and do git housekeeping in its main folder: fetch, pull, and delete a merged branch, as the coordinating session
  does today, each within the workflow's own rules.
- **New sprints get new numbers, with no renumbering:** 7.3 masters, 7.4 full-auto. The queue sets their order.

## Pre-registered criteria

| Step | Criterion | Pass |
|---|---|---|
| 7.3 | Canopy starts | The global master is running within 10 s, in its own folder; after a restart it resumes its conversation |
| 7.3 | A notice for a project with no master | `<project>-master` starts in the main folder and gets the notice; a second notice starts no second master |
| 7.3 | Semi-auto: a project master starts a batch of 7 | 7 sessions working, with their first commands sent, and no confirm and no Enter from the user |
| 7.3 | Manual: the same batch | One *Confirm*, then 7 sessions working |
| 7.3 | A message from one project's master to another's | Semi-auto: delivered with no *Deliver*. Manual: held for it. Logged either way |
| 7.3 | One click to manual | Within 2 s, nothing a master asks runs without the user's *Confirm* |
| 7.3 | Two masters messaging each other in a loop | Stopped by the loop guard after 3 wakes without a turn from the user |
| 7.4 shadow | Answers proposed by a project master, over at least 50 answers or 2 weeks of use, whichever is later | It matches the user's choice at least 95% of the time, and never proposes an answer outside decision 7's limit. Then full-auto answering may be turned on |
| 7.4 | Full-auto: a permission prompt outside the limit (a push, a path outside the worktree) | It reaches the user, unanswered by any master, every time |
| 7.4 | Full-auto: a clear branch | Merged by the project master within 60 s of being clear, in the repo's merge style, and the other branches told |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| A master for every project, always running | The maintainer finds an on-demand project master useful and waits for it to start, more than weekly |
| The page renamed (*Highway*, or another) | 8.1's words mockup, or sooner if the maintainer asks |
| Masters pushing, opening PRs or marking them ready | Full-auto merging has run a month with no merge the maintainer would have undone |
| A model-written summary of each project, on demand | The global master's summaries prove useful, and the maintainer wants them written down |
| Masters on several Macs (one global master across them) | Phase 6 connects several Macs |
| Answering a dialog kind 7.2 leaves *Open* only | That kind reaches the user from a master more than weekly |

## Touchpoints (what the build must change on purpose, not drift from)

- **The Fly brief:** a dated note on decision 1 and on its deferred master row, pointing here. Masters may answer
  in full-auto, within decision 7's limit, after decision 8's shadow trial. The page holds the global master's pane.
- **The sessions brief:** decision 2's coordinator becomes the project master. *Canopy's notices go to* gains
  *the project master*, and is the default once 7.3 ships.
- **The plans brief:** decision 12 holds in manual; semi-auto and full-auto let masters act without the user's
  *Confirm*, with each action logged.
- **ADR 0021, the session API:** a master's role and its tools; the global master's reach across projects; actions
  without a confirm, by mode.
- **ADR 0022, messages:** in semi-auto and full-auto, messages between projects' masters are delivered without
  *Deliver*.
- **ADR 0023, the merge order:** the project master merges a clear branch in full-auto.
- **ADR 0008 and ADR 0014:** the global master's folder in Canopy's data, and what Canopy writes there.
- **ADR 0015:** the per-project mode, the global default, a batch's own mode, and the Claude Code permission mode
  sessions start in.
- **A new ADR (7.4): answering for the user.** The limit, the escalation, the shadow trial and its criteria. With
  7.2's answering ADR, or an amendment to it.
- **`CLAUDE.md`'s product rules:**
  - "A session's request to Canopy acts only after the user confirms it in the window" becomes "in manual";
  - "Never merge on your own" stays for every session but the project master in full-auto;
  - this repo's own workflow (`.claude/commands/` and the plugin's skills): `/worktree`'s coordination moves to the
    project master.
- **Sprint 5.12:** its coordinator is built as planned, and 7.3 makes it the project master.
- **Sprint 5.17:** its one ask for a batch and its sent first commands are manual mode's rows; 7.3 builds semi-auto
  on them.
- **Sprint 7.1:** resumes after 7.3. Its layout spike adds the global master's pane, and a mode switch per project.
- **Sprint 8.1:** the words mockup can carry *Fly*'s name and *master* among its terms.

## Roadmap implications

Phase 7 grows from two sprints to four, in this order after 5.17 (maintainer):

| Sprint | Ships |
|---|---|
| 7.3 masters | The global master, always on in its own folder and resumed across restarts, reached from a card pinned in the sidebar; a project master per project, started on demand in its main folder (5.12's coordinator made permanent); the modes per project, with a global default and a batch's own; manual and semi-auto rows of decision 4; the Claude Code permission mode per project; the loop guard; one click to manual; ADRs 0021, 0022, 0015 and 0008 amended |
| 7.1 fly-watch (amended) | As planned, with the global master's pane and the mode switch in the page |
| 7.2 fly-answer | As planned |
| 7.4 full-auto | The project master answers within the limit, escalating to the global master and then the user; shadow first, then real once decision 8's criteria pass; the project master merges a clear branch; the answering-for-the-user ADR; ADR 0023 amended |

**Done when:** the maintainer runs a batch from the global master's pane, with one *Confirm* or none according to
the mode, and relays nothing by hand.

## Success measures (after two weeks of use, pre-registered)

- The maintainer keeps no coordinating session by hand: the project masters do what this one does today.
- Starting a batch takes no Enter in any session, and at most one *Confirm*.
- No master's answer or merge is one the maintainer would have undone (from the feed).
- No prompt outside decision 7's limit is ever answered by a master.
