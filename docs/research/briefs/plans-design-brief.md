# Plans — design brief

- **Produced by:** `/interview`, 2026-12-07, 4 rounds.
- **Subject:** Canopy understands a repo's plan. It shows each repo's roadmap, tasks and sprints, across its open
  branches. It starts a session on any item of the plan. It can give the sessions it runs the workflow that keeps a
  plan, and a way to ask Canopy for plans, state and new sessions.
- **Seed:** the maintainer's notes (a tab or page per repo showing the roadmap, to-dos and planned sprints, where a
  right-click starts a worktree or a session on an item) and a voice note (sessions inside Canopy talking to it: how
  to fill in the roadmap and to-dos, how to create worktrees when the user asks).
- **Next step:** `/sprint-plan 5.1 plans-view` with this brief as seed (see *Roadmap implications*).

## Terrain (what is physically here)

- **Load-bearing, shipped:**
  - Per-session hooks passed with `--settings` (ADR 0003), reporting one way to a Unix socket (ADR 0006): Canopy
    never replies on it.
  - Worktree creation at the user's request (ADR 0009).
  - Keys held until a session has started, then sent (T2-7), which can deliver a first prompt.
  - Per-repo settings (ADR 0015).
  - The window's reads and writes in a session's folder, each a named `CanopyApi` call (ADRs 0013, 0014).
- **This repo's own plan** is the model for the format: `docs/roadmap.md` (Phase overview, Execution queue, per-phase
  sprint and Tasks tables, Deferred, Changelog), sprint files under `docs/sprints/phase-<n>/`, and sprint branches
  `sprint-<phase>.<n>-<slug>`. Each sprint edits only its own roadmap rows, and reading state means reading every
  open branch (`CLAUDE.md`).
- **The workflow commands** (`/task`, `/sprint-*`, `/interview`, `/commit-message`) live in this repo's
  `.claude/commands/`. They reach no other repo; the design brief defers extracting them (decision 13).
- **Claude Code** (its reference, read 2026-12-07; each point to be confirmed by a trial, see *Pre-registered
  criteria*):
  - `--plugin-dir <dir>` loads a plugin for one session only, changing no user or project file. A plugin carries
    skills, agents, hooks and MCP servers. Its tools are named `mcp__plugin_<plugin>_<server>__<tool>`.
  - `--mcp-config` loads MCP servers from files or strings; the reference doesn't say whether such a server asks to
    be trusted.
  - MCP tool calls follow the user's permission mode: a prompt per call in default mode, the classifier's check in
    auto mode.
  - Text given with `--append-system-prompt` is recorded with the conversation on its first turn, and replaced only
    after a compaction or in a new conversation. Skills don't have this problem.
- **Neighbours:** Vibe Kanban (Apache-2.0) puts a task board at the centre and gives agents an MCP server for its
  tasks. Canopy keeps the session list at the centre and reads a plan the repo already keeps in git.

## Decisions

1. **Four steps, in this order, each usable on its own:**
   1. a read-only **plans view**;
   2. **start a session from an item**;
   3. the **workflow as a per-session plugin**;
   4. a **session API**.

   The step where agents drive the app comes last, after the others have been lived with.
2. **Plans come in through a plan source**, chosen per repo. Only one ships for now: **Canopy's plan format**, which
   is this repo's format written down as a public spec. GitHub Issues and a plain Markdown file are later sources
   (*Deferred*). The source is an interface of its own, apart from the agent adapter (ADR 0004).
   *Note, 2026-12-11 (sprint [5.13](../../sprints/phase-5/sprint-5.13-plans-several.md), #53, maintainer):* a repo's
   source may hold several roadmaps in the format: the first as before, each other with a key (`ops`) that names its
   items outside its files (`ops-1.2`) and its branches (`sprint-ops-1.2-…`). *Plans* shows a tab per plan under the
   repo's, from a spike of four layouts.
3. **The format is published:** `docs/plan-format.md` names what Canopy relies on and leaves house style free. It
   names:
   - section headings;
   - table header names;
   - the status marks (⚪ 🟡 🟢 ⏸ ✖);
   - task ids (`T<phase>-<n>`);
   - sprint ids and file paths;
   - sprint branch names.

   It gets an ADR, since others will write files to it.
4. **The view reads; it never writes the plan.** It reads the plan and starts sessions. A change to the plan goes
   through a session: Claude edits the file, so Canopy can't write on the wrong branch or race Claude's edit.
5. **Every branch, not only main.** For a branch checked out in a folder Canopy knows (a repo's folder or a worktree),
   the view reads the file in that folder, live, so Claude's uncommitted edits show as they happen. Other local
   branches are read with `git show <branch>:<path>`. Nothing is fetched.
6. **Branches combine as overlays on main.** The view shows main's plan, and each row an open branch changed or
   added appears as that branch has it, tagged with the branch. A row two branches changed differently shows both.
   *Amended 2026-12-07 (sprint 5.1, ADR 0018):* a branch's changes are measured against its merge base with the
   default branch, not against main as it is now, so an older branch doesn't seem to undo what main did since. A row
   a branch made unreadable shows as a problem, not a deletion.
7. **What the view shows per repo:**
   - phases;
   - sprints and their status (the Execution queue), with each sprint's branch and any session running on it;
   - open tasks with their next step;
   - an open sprint's progress (its Plan's boxes ticked out of total, and its last Log entry);
   - the Deferred pile with its triggers;
   - the last Changelog entries.
8. **Where the view lives is settled by a spike:** a static HTML page with a switcher, at sprint 5.1's start.
   Candidates:
   - a *Plans* view for all repos, beside *Usage*;
   - a *Plan* tab in each session;
   - a panel on the repo's row.
   *Settled 2026-12-07 (maintainer, sprint 5.1):* a *Plans* view for all repos, beside *Usage*, with a tab per repo
   that has a source on.
   *Note, 2026-12-09 (sprint [5.9](../../sprints/phase-5/sprint-5.9-plan-init.md), maintainer):* every repo has a
   tab. One with no plan says so: *Start a plan* opens a session with `/canopy:plan-init` typed when nothing is at
   its plan path, and the tab offers to turn the source on once a roadmap in the format is there. It shows no
   *Issues* section until the source is on (the issues brief's note from 5.8).
9. **Starting from an item types a prompt and doesn't send it.**
   - A sprint gets a session, in a new worktree on the format's branch name or in the repo's folder, with
     `/sprint-start <id>` typed.
   - A task gets a session with a short "Work on T<n>: …" typed.
   - Nothing runs until the user presses Enter.
   *Note, 2026-12-08 (sprint 5.5):* a task's typed prompt is the workflow's `/task start <id>`
   (`/canopy:task start <id>` with the plugin on), a step that reads the task's whole row, marks it 🟡, checks the
   other open work and weighs whether it's a sprint; in a repo with neither the plugin nor a `task` command, it is
   `Work on <id> (its row in <plan file>)`, never cut. A new worktree's folder is named from the item's id, as
   `/worktree` names it.
   *Note, 2026-12-11 (sprint [5.17](../../sprints/phase-5/sprint-5.17-coordinated-start.md), ADR 0021 amended):*
   amended for a session's asks only. A session started by `start_session` or `start_sessions` has its first
   command **sent**, once Claude is ready and the worktree's setup script has passed, since the user confirmed it
   in the window; if the script fails it's typed and not sent. *Start* in *Plans* still types its command and
   doesn't send it: the user is at the window and may edit it.
10. **The workflow ships as a plugin, opted into per repo.** A repo setting turns it on, and sessions in that repo
    start with `--plugin-dir` pointing at the plugin inside Canopy's own files. Nothing is written to the repo or to
    the user's Claude Code settings. A repo with its own commands (this one) keeps them until it moves over. This
    settles the design brief's deferred "extracting the workflow commands" (decision 13).
    *Note, 2026-12-08 (sprint 5.3):* the plugin is named `canopy` and carries the workflow as skills, invoked as
    `/canopy:<name>`. A repo's own command of the same name wins over a bare `/<name>`, so decision 9's typed command
    takes the prefixed form when the repo's *Workflow plugin* is on.
    *Note, 2026-12-11 (sprint 5.16):* this repo moved over. Its `.claude/commands/` is gone, it runs the plugin's
    skills, and its own rules for each skill are in `docs/workflow.md`, linked from `CLAUDE.md`.
11. **The session API** is an MCP server in that plugin, talking to Canopy over a local socket and identified by
    the session's `CANOPY_SESSION`. Its first version:
    - **reads plans across repos**, including repos other than the session's own;
    - **reads Canopy's state**: which sessions run where, on which branch and item, with which light;
    - **asks to start a session or worktree** on an item, with a prompt;
    - **asks to type a message into another session.**

    *Note, 2026-12-09 (sprint 5.4, [ADR 0021](../../adr/0021-session-api.md)):*
    - **every session Canopy starts gets the server**, passed with `--mcp-config`, not only those of a repo with the
      workflow plugin on;
    - a caller is identified by its `CANOPY_SESSION` **and a secret** made for each launch;
    - **the first version is read-only**: sessions, repos and any known repo's plan;
    - as the [sessions brief](sessions-design-brief.md) amends this decision, messages (5.6) replace typing into a
      session, and starting one moves to 5.7.
12. **Every action a session asks for is confirmed in Canopy's window**, whatever Claude's permission mode said.
    That covers anything that writes to disk, starts a session or types into one. The confirm names exactly what will
    happen. This guards against a session being steered by text it read (a file, an issue, a web page) into spawning
    work; the cost is a second click when Claude also asked.
    *Note, 2026-12-09 (sprint 5.4):* ADR 0021 records the rule: an action is never in the session's allow list, and
    Claude Code's own prompt doesn't count, since auto and bypass modes never show it.
    *Note, 2026-12-10 (sprint [5.11](../../sprints/phase-5/sprint-5.11-session-actions.md), ADR 0021 amended):*
    built as asks in a bar at the top of the sidebar, for `start_session`, `remove_worktree` (the safe case only) and
    `end_session`: each names its branch, folder, prompt or sessions, and nothing acts before *Confirm*. `show` and
    `rename_session` need none: neither writes, starts or types.
    *Note, 2026-12-13 (sprint [5.25](../../sprints/phase-5/sprint-5.25-docked-asks.md), planned; maintainer, from four
    spiked placements):* the bar at the sidebar's top gives way to a dock under the asking session's Claude tab, in a
    *CANOPY* frame that terminal text can't pass for, with an *asks you* pill on its card, a dot on its tab and one
    pointer line at the sidebar's top. An ask's text is trimmed (one line per row, no absolute path, details behind a
    disclosure) and still names exactly what will happen; each first command shows whole, in a scroll box with its
    length (T5-64). Held messages and those queued on a reopen dock the same way, under the session they're for.
    *Note, 2026-12-13 (sprint [7.6](../../sprints/phase-7/sprint-7.6-modes.md), ADR 0024 amended; maintainer):* this
    holds in manual, and for every batch's start in any mode. A batch the user starts with *Semi-auto for this batch*
    ticked lets its lead's cleanup, ends, restarts and adoptions in that batch run with no second *Confirm*, each
    logged and shown *done*; a new item's start and the merge still ask.

## Accepted defaults (stated with veto; not vetoed)

- **Finding the plan:** a per-repo setting, *Plan source*, either *None* or *Canopy format* with a path (default
  `docs/roadmap.md`). Canopy suggests turning it on when that file has the format's headings. Nothing is read until
  it's on.
- **Reading the format:** tables are read by their header names, and unknown columns are ignored. A row Canopy
  can't read shows as "couldn't read row N" in the view, never dropped silently.
- **Freshness:**
  - A known folder's plan is watched, and an edit shows within 2 s.
  - Other branches are re-read when the window gains focus and every 10 s, as found worktrees already are
    (ADR 0009, amended).
- **Messages to another session:**
  - The confirm shows the full text and the target.
  - A message is refused while the target waits on a permission prompt or a question, since typed text could answer
    it.
  - A message is typed, not sent.
- **Plugin trials before steps 3 and 4**, with criteria below; each behaviour they measure becomes a
  `pnpm e1 checks` scenario in the same sprint.

## Pre-registered criteria

| Step | Criterion | Pass |
|---|---|---|
| 1 | The parser reads this repo's plan on `main` and every local branch, and every sprint file | Every row read; none "couldn't read" |
| 1 | A row broken by hand | Shown as unreadable, with its line; the rest of the plan still shows |
| 1 | An edit to the plan in a known folder | In the view within 2 s |
| 1 | A commit on a branch not checked out anywhere | In the view within 10 s while the window has focus |
| 2 | From an item to a session with its prompt typed, in a new worktree | Two clicks, and under 10 s |
| 3 | `--plugin-dir` in an interactive session (trial, real `claude`) | Skills and the MCP server load with no trust prompt, and the user's own plugins and MCP servers still load |
| 3 | The plugin through `/clear`, `/compact`, `/resume` and `--resume` | Still loaded after each |
| 4 | A session asks to start a session | Nothing happens until the window's confirm; a refusal leaves no worktree, branch or session behind |
| 4 | A message to a session waiting on a permission prompt | Refused; the prompt isn't answered |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| GitHub Issues as a plan source | A user asks, or one of the maintainer's repos plans in Issues. *Settled 2026-12-09 by the [issues brief](issues-design-brief.md) and sprint 5.8 as issues shown beside the plan; a plan source made of issues stays deferred there* |
| A Markdown file as a plan source (shown, little understood) | A user asks |
| Editing the plan from the window (status, new tasks, order) | The maintainer routes plan-only changes through sessions more than a few times a week |
| Phase 3 worktree removal (already deferred) | Also fires if worktrees started from plan items pile up |

## Touchpoints (what the build must change on purpose, not drift from)

- **ADR 0018, Canopy's plan format** (sprint 5.1): the spec in `docs/plan-format.md`, and the plan source interface.
- **ADR 0013, amended** (5.1): new named reads:
  - the plan file in a known folder, whether a repo's or a worktree's, not only a session's;
  - `git show` of the plan on other local branches.
- **ADR 0015, amended:** the per-repo *Plan source* (5.1) and the workflow plugin opt-in (5.3).
- **ADR 0009:** a worktree started from a sprint is named by the format's branch name, still typed-over by the
  user (5.2).
- **A new ADR for the session API** (5.4):
  - the socket and its request/response protocol, apart from the one-way hook socket of ADR 0006;
  - how a caller is identified;
  - the confirm rule of decision 12.
- **ADR 0003 and 0004:** `--plugin-dir` is passed by the Claude adapter, beside `--settings`.
- **`CLAUDE.md`:**
  - a product rule: "a session's request to Canopy acts only after the user confirms it in the window";
  - the repo map gains `docs/plan-format.md`.
- **Design brief:** decision 13 and its Deferred row are settled by decision 10 here; Inspiration notes Vibe Kanban's
  task MCP.
- **The workflow commands:** the plugin's version must be generic, free of this repo's rules (ADRs, `pnpm e1`, its
  `CLAUDE.md`). Splitting the generic workflow from Canopy's own house rules is 5.3's main work.

## Roadmap implications

A new **Phase 5 — Plans**. Phases 1 and 3 stay as they are.

| Sprint | Ships |
|---|---|
| 5.1 plans-view | The spike for placement; the plan format's spec and ADR 0018; the plan source and its parser; the read-only view across branches; *Plan source* in Settings |
| 5.2 start-from-plan | Right-click an item → a session in the repo's folder or a new worktree, its prompt typed |
| 5.3 workflow-plugin | The generic workflow as a plugin, opted into per repo; the plugin trial and its `pnpm e1 checks` scenarios |
| 5.4 session-api | The MCP server: plans, state, start a session, message a session, each action confirmed in the window; its ADR |

**Done when:** the maintainer starts work from the plans view, and sessions keep the plan readable without
per-repo setup.

## Success measures (after two weeks of use, pre-registered)

- At least half of new sprint and task sessions start from a plan item (step 2).
- In repos with the plugin on, the view shows no unreadable rows across two weeks of Claude's edits.
- No case of two sessions unknowingly working the same item, once step 4's state API is in.
