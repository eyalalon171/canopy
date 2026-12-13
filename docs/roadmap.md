# Roadmap

The single source of truth for the plan. Where things go is in [`CLAUDE.md`](../CLAUDE.md#where-things-go); the
design behind it is the [design brief](research/briefs/canopy-design-brief.md).

Status: ⚪ planned · 🟡 in progress · 🟢 done · ⏸ on hold · ✖ dropped.
Task ids: `T<phase>-<n>`, never reused. Sources: `#<issue>`, `brief <section>`, `sprint <id>`, `maintainer` (told in
a session).

## Phase overview

| # | Phase | Ships | Done when | Status |
|---|---|---|---|---|
| 0 | Foundation | Public-repo files, maintainer workflow, toolchain and CI; the status-detection spike (E1) | E1 has a verdict; a stranger can read the repo and contribute | 🟢 |
| 1 | Radar | Electron shell; repos; start sessions in the repo folder or a new worktree; session list with status lights; per-session Claude terminal; notifications, Dock badge, mute; reopen with `--resume` after restart | The maintainer stops opening VS Code windows to run sessions | 🟡 |
| 2 | Workspace | File tree, editor (Monaco), git panel (its read side; actions on hold), extra terminals, Open in VS Code, session and plan usage and usage over time, Settings | The maintainer stops opening them to look at the work | 🟢 |
| 3 | Worktree lifecycle | Squash-aware merge detection, safe removal with carry-over (ADR 0005). On hold (maintainer, 2026-12-06; Deferred). The per-repo setup script moved to sprint 5.2 (maintainer, 2026-12-08) | Worktrees are created and removed without leaving Canopy | ⏸ |
| 4 | Public release | Builds, docs, screenshots, name check | A stranger can install Canopy and start a session from the README | 🟢 |
| 5 | Plans | A view of each repo's plan across its open branches, in a documented format; sessions started from plan items; the workflow as a per-repo plugin; a session API, each action confirmed in the window ([plans brief](research/briefs/plans-design-brief.md)) | The maintainer starts work from the plans view, and sessions keep the plan readable without per-repo setup | 🟡 |
| 6 | Phone | Canopy controlled from a phone over the user's own VPN (Tailscale Serve): a web app each Canopy serves, paired by QR code per Mac, showing every session's light, answering prompts, sending prompts, starting and stopping sessions; opt-in push; several Macs in one list ([phone brief](research/briefs/phone-design-brief.md)). After Phases 7 (Fly) and 8 (Projects); it carries Fly's queue and answers ([Fly brief](research/briefs/fly-design-brief.md), decision 7) | The maintainer, away from the desk, learns from the phone that a session needs them and unblocks it from the phone, on any of their Macs | ⚪ |
| 7 | Fly | A *Fly* page in the window that drives every session: one queue of what needs the user (prompts, questions and plan approvals with their options; turns ended with the last reply; Canopy's own asks; branches clear to merge), answered in place, beside each session's progress ([Fly brief](research/briefs/fly-design-brief.md)); *Canopy*, a session of Canopy's own, and a *lead* per project, in three modes ([leads brief](research/briefs/leads-design-brief.md)). Before Phase 6 | The maintainer answers every session from Fly without looking for the session that waits | 🟡 |
| 8 | Projects | One plain vocabulary for developers and non-programmers alike (*Project*, *Branch*, *Snapshot*, *Back up*, *Review request*, *Merge into main*), in the window and, per project, in what Claude says; *Create a project* under `~/Canopy/`, with an optional GitHub or GitLab copy; first-run help ([projects brief](research/briefs/projects-design-brief.md)). After Phase 7, before Phase 6 | The newcomer walk passes: from the README alone, on a fresh macOS account, a project is created, Claude builds a page, and it's snapshotted and backed up | ⚪ |

## Execution queue

The order sprints are worked in. Parallel sprints are fine; this is priority, not a lock.

| # | Sprint | Status | Notes |
|---|---|---|---|
| 1 | [0.1 foundation](sprints/phase-0/sprint-0.1-foundation.md) | 🟢 | Repo files, commands, roadmap, ADRs 0001–0005, toolchain, CI |
| 2 | [0.2 status-spike](sprints/phase-0/sprint-0.2-status-spike.md) | 🟢 | E1: can hooks injected per session report every state within 2 s? Criteria in the brief; depends on 0.1 |
| 3 | [1.1 shell](sprints/phase-1/sprint-1.1-shell.md) | 🟢 | Electron + React + electron-vite; one Claude session in a terminal with hooks injected; T1-1, T1-2, T1-4 |
| 4 | [1.2 lights](sprints/phase-1/sprint-1.2-lights.md) | 🟢 | Claude adapter (ADR 0004) with the ADR 0003 rule; several sessions, list grouped by repo with six lights (incl. *background*); stop with confirm; scrollback across switches; repos saved (ADR 0008); end-to-end window test; quitting asks while sessions run; T1-3 |
| 5 | [1.4 worktree-start](sprints/phase-1/sprint-1.4-worktree-start.md) | 🟢 | A second session on a repo offers a new worktree (from the default branch) or an existing one (brief D4); per-repo ask/always/never setting; adding a worktree's folder adds its repo; list rows show branch and age; ADR 0009. Moved ahead of 1.3 (maintainer, 2026-12-04) |
| 6 | [1.5 resume](sprints/phase-1/sprint-1.5-resume.md) | 🟢 | Sessions with a conversation are saved (`sessions.json`) and come back as rows after a quit or crash; "Reopen all" bar and per-row Reopen run `claude --resume <id>` in the session's own folder; a gone folder shows "folder gone"; ADR 0010. Moved ahead of 1.3 (maintainer, 2026-12-05) |
| 7 | 1.3 notify | ⏸ | macOS notifications for "needs you", Dock badge, per-session mute, Focus. Not yet planned. On hold (maintainer, 2026-12-05): the lights are enough for now; it comes back when there's demand (Deferred) |
| 8 | [2.1 tabs](sprints/phase-2/sprint-2.1-tabs.md) | 🟢 | Tabs in each session's pane (Claude, then shells, later Changes and Files); shells in the session's folder that end with it; Open in VS Code; a Session menu with shortcuts; each session's context and cost as bars, and the plan's 5-hour and weekly limits, from a status line (ADR 0011); sessions followed through `/resume` and `/clear` |
| 9 | [2.2 changes](sprints/phase-2/sprint-2.2-changes.md) | 🟢 | A Changes tab: uncommitted changes against `HEAD`, grouped as VS Code does, each file's diff in Monaco, read-only; ADRs 0012 (Monaco) and 0013 (what the window may read); depends on 2.1 |
| 10 | [2.3 files](sprints/phase-2/sprint-2.3-files.md) | 🟢 | A Files tab: tree of the session's folder (new, rename, move, delete to the Trash) and light edits in Monaco with ⌘S; ADR 0014 (what Canopy may write); manual checks last, T2-2's included; depends on 2.2 |
| 11 | [2.4 settings](sprints/phase-2/sprint-2.4-settings.md) | 🟢 | A Settings view in the main window (⌘, or a gear in the sidebar): worktree defaults, the *Open in…* editor (VS Code, Cursor, Zed or a command), terminal and Monaco text, which `claude` and extra flags; one page per repo with its worktree choice, which leaves the sidebar. `settings.json`, ADR 0015. Folded in at its opening: worktrees found in a repo's git shown greyed in the sidebar until added; T1-8, T2-7, T2-8. Later: repos and worktree groups collapse in the sidebar, remembered across restarts (maintainer) |
| 12 | [2.5 git history](sprints/phase-2/sprint-2.5-git-history.md) | 🟢 | In the *Changes* tab: whether the branch's commits are pushed (commits to push and to pull, or not published, against the last fetch: nothing is fetched), shown in the tab and a branch line, and the history as a graph under the changes, as VS Code's *Graph* (its *Auto* refs); a commit opens to its files and their diffs. Read-only; ADR 0013 amended |
| 13 | [2.6 look](sprints/phase-2/sprint-2.6-look.md) | 🟢 | Picked from a prototype: one soft button style across the window (the main action in blue), on colour variables; each repo on a faint tint of its own, from its path; the selected session with its own shade; the lights explained in tooltips and a *?* legend (T2-5); a repo's *New session* as a +, so long names keep their room |
| 14 | [2.7 harness](sprints/phase-2/sprint-2.7-harness.md) | 🟢 | `pnpm e1 checks`: the E1 harness re-measures every Claude Code behaviour Canopy depends on beyond E1's transitions (`--resume`, `/resume`, `/clear`, `/compact`, the status line's JSON, ADR 0003's amendments) and replays the light-related ones through Canopy's rule; run after each Claude Code upgrade with `run` and `merge`. A compacting session shows *working* (maintainer). T1-7, T2-1 |
| 15 | [4.1 build](sprints/phase-4/sprint-4.1-build.md) | 🟢 | `pnpm dist` and a release workflow: a `v*` tag builds a draft GitHub Release with macOS `.dmg` files (Apple silicon, Intel) and a Linux x64 AppImage, unsigned with an ad-hoc signature, each smoke-tested with the fake `claude`; `pnpm dev` moves to its own `canopy-dev` data folder; the packaged app finds the login shell's PATH; an icon; ADR 0016; T1-5. Beside 4.2 |
| 16 | [4.2 docs](sprints/phase-4/sprint-4.2-docs.md) | 🟢 | A README that shows Canopy as it is today, with screenshots from a committed script (the hidden built app, the fake `claude` replaying a real Claude screen), install and a first session; a user guide in `docs/guide.md`; T4-1. Runs beside 4.1 build, whose file names fill the install section (a placeholder until it merges) |
| 17 | [2.8 lights-usage](sprints/phase-2/sprint-2.8-lights-usage.md) | 🟢 | Each session's light as a thick bar down its sidebar row's left edge (spike choice), and a pill naming it in the header; a *Usage* view of spend and session time per day, split by light, with totals per repo and per session, from a new `usage.json` (ADR 0017). Cost is Claude Code's own estimate, its increase counted per conversation so `/clear` and `/resume` don't break it; `pnpm e1 checks` gains `statusline-cost`. Before T4-2 |
| 18 | [5.1 plans-view](sprints/phase-5/sprint-5.1-plans-view.md) | 🟢 | Placement from a spike (a *Plans* view beside *Usage*); the plan format written down (`docs/plan-format.md`, ADR 0018); a per-repo *Plan source*; a read-only view of each repo's phases, sprints, open tasks, sprint progress, Deferred and Changelog, with each open branch's rows over the default branch's; ADR 0013 amended. Seed: the plans brief |
| 19 | [1.6 lights-agents](sprints/phase-1/sprint-1.6-lights-agents.md) | 🟢 | A background agent's light stays *background* through its own hooks (they carry `agent_id`), *needs you* at its prompt and *background* again once answered; an Esc before the first registry read ends the turn (a registry still `idle` 1 s after the last hook); ADR 0003 amended; `pnpm e1 checks` gains `background-agent` and `esc-early`. T1-9, T1-6. Beside 5.1, 2.9 and 2.10 |
| 20 | [2.9 terminal-links](sprints/phase-2/sprint-2.9-terminal-links.md) | 🟢 | ⌘-click a path in Claude's terminal or a shell: inside the session's folder it opens in *Files* (at its line), outside it in the *Open in…* editor; ⌘-click an `http`/`https` link to open the browser; drop a file from the Finder or *Files* onto a terminal to type its escaped absolute path; ADR 0019. T2-12, T2-14, T2-17 |
| 21 | [2.10 session-tabs](sprints/phase-2/sprint-2.10-session-tabs.md) | 🟢 | Picked from a spike: the shells move into a panel under the session's tabs, as VS Code's terminal panel, shown under *Claude*, *Changes* and *Files* alike (⌘J, resizable); files open in *Files* as tabs above the editor, each keeping its unsaved edits and place, every file a tab; T2-13, T2-15. Merges after 1.6, 2.9 and 5.1 |
| 22 | [2.11 session-cards](sprints/phase-2/sprint-2.11-session-cards.md) | 🟢 | From a spike: two-line session cards (label; branch, context bar, age), cost only in the header; worktree titles that stand out from the repo's tint; a gone worktree that can't be missed; an open PR's badge from the status line's `pr`; a tick on the context bar where the session auto-compacts; `pnpm e1 checks` gains `statusline-pr` and `autocompact-point` |
| 23 | [2.12 artifacts](sprints/phase-2/sprint-2.12-artifacts.md) | 🟢 | From its opening trial: a badge on the card (a small orange page) that opens the session's latest published artifact, its address kept in main; an artifact's watch no longer lit as *background*, which a registry read racing the turn's `Stop` had caused; ADR 0003 amended; `pnpm e1 checks` gains `artifact-watch`, live only with `--live-artifacts` |
| 24 | [2.13 chrome-spike](sprints/phase-2/sprint-2.13-chrome-spike.md) | 🟢 | A spike, no code: can each session get its own browser that Claude in Chrome drives, apart from the maintainer's own Chrome (a second profile or browser, `/chrome` per session, an Electron view)? A verdict and a follow-up plan |
| 25 | [5.2 start-from-plan](sprints/phase-5/sprint-5.2-start-from-plan.md) | 🟢 | A *Start* on each sprint and open task row in *Plans* (hover, or a right-click menu of places): a session in a new worktree on the format's branch name, the repo's folder or the worktree on that branch, its prompt typed and not sent, once the adapter says Claude is ready (after the trust prompt); *Sprints start in* and *Tasks start in* in Settings, a new worktree by default; a per-repo *Setup script* run in a *Setup* tab of each new worktree Canopy makes (off Phase 3's hold). Beside 2.11, 2.13, 5.3 |
| 26 | [5.3 workflow-plugin](sprints/phase-5/sprint-5.3-workflow-plugin.md) | 🟢 | The eight workflow commands as a generic plugin shipped in Canopy, turned on per repo (*Workflow plugin*, off by default) with `--plugin-dir`; a trial at the opening; `pnpm e1 checks` gains `plugin-loads` and `plugin-survives`. This repo keeps its own commands. Beside 2.11, 2.13, 5.2 |
| 27 | [5.5 task-start](sprints/phase-5/sprint-5.5-task-start.md) | 🟢 | From T5-6: *Start* on a task types `/task start <id>`, a new workflow step that reads the whole row, marks it 🟡, checks the other open work and offers a sprint when it's bigger; *Start* names worktree folders as `/worktree` does. Runs beside T5-5, which merges first |
| 28 | [5.8 issues](sprints/phase-5/sprint-5.8-issues.md) | 🟢 | From the issues brief: an *Issues* section in *Plans*, read through the user's `gh` or `glab` once the repo's *Issues* setting is on; links both ways with the plan's rows; *Add to plan*. Before 5.4, and can run beside it |
| 29 | [5.4 session-api](sprints/phase-5/sprint-5.4-session-api.md) | 🟢 | From the sessions brief: an MCP server Canopy passes to every session it starts, read-only for now (sessions, repos, any repo's plan); sessions from the plan named after their item; each session's inbox learned for 5.6. Can run beside 5.8 |
| 30 | [2.14 seen-light](sprints/phase-2/sprint-2.14-seen-light.md) | 🟢 | A finished turn stays green once seen: bright until looked at, a green ring (*Seen*) after, grey only before any turn. After 2.12, which edits the same light and card files |
| 31 | [5.9 plan-init](sprints/phase-5/sprint-5.9-plan-init.md) | 🟢 | A `/canopy:plan-init` skill that drafts a roadmap in the plan format from a repo, and *Start a plan* in *Plans* for a repo with none. After 5.8, which edits the same view |
| 32 | [5.6 messages](sprints/phase-5/sprint-5.6-messages.md) | 🟢 | From the sessions brief: a `message` tool in the session API, delivered to the receiver's inbox (it wakes) within one repo, held in the window from another repo or while the receiver waits on a prompt, queued for a closed session and asked on reopen; a per-repo log and a mark on the card; `SendMessage` off in Canopy's sessions; ADR 0022; `inbox-post` in `pnpm e1 checks`. Merges last of its batch, after 2.14 and T2-26 |
| 33 | [5.10 message-names](sprints/phase-5/sprint-5.10-message-names.md) | 🟢 | From T5-13: one name for a session with none (*Session N*, numbered by the window and kept in main) in the sidebar, the log, the sessions tool and the `from-name`; the reply line gives the sender's id; a session's *Messages* tab shows only its messages, as a chat (spike D); ADR 0022 amended. Beside T4-10 |
| 34 | [5.7 merge-order](sprints/phase-5/sprint-5.7-merge-order.md) | 🟢 | From the sessions brief, split in three (5.7, then 5.11 session-actions, 5.12 batch-coordination): a batch's merge order kept by Canopy, dynamic within each branch's constraints (`depends_on`, a declared *merges after*, its gate on its head, `main` unchanged since), with a hold and a put-ahead in the window; merges seen when `origin/<default>` moves after the close step's fetch; *clear*, *merged* and *ended* notices; waiting marks on the cards; tools `batch`, `gate`, `merge_after` |
| 35 | [5.11 session-actions](sprints/phase-5/sprint-5.11-session-actions.md) | 🟢 | From 5.7's split: a session asks Canopy to start a session, remove a merged worktree (the safe case only, never forced) or end a session, each waiting in the sidebar's top bar for the user's *Confirm*; `show` and `rename_session` with no confirm. Its names, labels and the session in each added worktree went to 5.14 (maintainer, 2026-12-10). 5.7 merged first |
| 36 | [5.14 session-names](sprints/phase-5/sprint-5.14-session-names.md) | 🟢 | Split from 5.11 (maintainer, 2026-12-10): sessions in worktrees named after their item or `<repo>-<branch>`; a label only from the user's own prompt (a trial first, for machine-made prompts); a session started in each added worktree (per repo, on by default), its item's command typed. Beside 5.11, merged after it |
| 37 | [5.13 plans-several](sprints/phase-5/sprint-5.13-plans-several.md) | 🟢 | From #53: several roadmaps per repo in *Plan source*, each shown in *Plans* with its own branches' changes; a key per extra plan in its ids, branches and session names (ADR 0018 amended); *Start*, the session API and the workflow plugin across plans. After 5.7, which changed the plan format. Moved ahead of 5.12 (maintainer, 2026-12-10): beside 5.11 and 5.14, merged after both |
| 38 | [5.12 batch-coordination](sprints/phase-5/sprint-5.12-batch-coordination.md) | 🟢 | From 5.7's split: a session editing a file in another open sprint branch's `touches` is told which branch has it; a repo's notices go to a coordinator session picked from its card; a *`main` moved* notice for a direct commit to `main` (from 5.7's close). After 5.11 (its card menu), 5.14 and 5.13 |
| 39 | [5.17 coordinated-start](sprints/phase-5/sprint-5.17-coordinated-start.md) | 🟢 | From the maintainer's batch of 2026-12-11 and the leads brief's manual mode: one ask starts a batch (`start_sessions`), removes merged worktrees (`remove_worktrees`) or ends sessions (`end_sessions`), one *Confirm* with a tick per row; an ask's first command sent once Claude is ready and setup passed, a notice when it isn't; the *Setup* tab hidden, closed on success, a mark on the card; `start_session`'s folders as *Start*'s. After 5.12, before 7.3 (maintainer) |
| 40 | [5.16 one-workflow](sprints/phase-5/sprint-5.16-one-workflow.md) | 🟢 | This repo's `.claude/commands/` replaced by the `canopy` plugin's skills, through *Workflow plugin*; a ledger of every line the commands had and the skills didn't, each moved to a skill (generic) or a new `docs/workflow.md` (this repo's own, linked from `CLAUDE.md`). From Deferred (maintainer). After 5.12 and 5.15; merges after 5.17, T5-20 and T5-23 (maintainer, 2026-12-11) |
| 41 | [5.18 batch-flow](sprints/phase-5/sprint-5.18-batch-flow.md) | 🟢 | From the [batch-flow brief](research/briefs/batch-flow-design-brief.md), (A): a batch merges as a train (one local commit of `origin/main` with each ready branch merged in, gated once by the lead with `pnpm ci:report --train`, merged in order with no regate, its tree checked); notices to the session that acts on them, the lead only the batch's own; three asks a batch; a `batch` skill for the lead, who alone edits the roadmap in a batch; a worker's close is `pnpm check`, a push and *ready*; T5-33, T5-36 and T5-42; ADR 0024. Before 7.3 |
| 42 | [7.3 leads](sprints/phase-7/sprint-7.3-leads.md) | 🟢 | From the leads brief as amended 2026-12-13: *Canopy*, a session of Canopy's own (always on in its own folder, resumed, a card pinned in the sidebar), which starts a repo's lead (a session in its main folder running the `batch` skill) and never is one; a start from Canopy's session or another repo's session joins no batch and makes no lead; the app's notices re-signed; the loop guard. The lead stays per batch and implicit (5.18, T5-59); `push_plan` and the lead started on demand dropped (maintainer, 2026-12-13). Depends on 5.18 and 5.25; merges after 5.24. Beside 7.6. Closed 2026-12-13, #130 |
| 43 | [7.1 fly-watch](sprints/phase-7/sprint-7.1-fly-watch.md) | ⚪ | From the [Fly brief](research/briefs/fly-design-brief.md): the layout spike and the hook trial re-run; the *Fly* page with its queue (*Not yet*, *Later*), cards, last replies, feed and plan progress; *Open* on each card; Canopy's asks, held and queued messages answered on their cards by 5.25's component, and Fly's count in place of 5.25's pointer; no card per *clear* branch or for a turn a message started; *setup failed* cards; Claude's task tools on by default (ADR 0015 amended). After 7.3, 7.6, 5.25 and 5.19 (amended 2026-12-13, maintainer). Before Phase 6 |
| 44 | [7.2 fly-answer](sprints/phase-7/sprint-7.2-fly-answer.md) | ⚪ | From the Fly brief: every dialog kind answered by a hook's reply (the 2026-12-11 trial), no typed keys; a permission prompt's Allow, Deny and session rules, never auto mode; a question's options and a typed answer; a plan approval; prompts sent from a card; the send and the answer's transport (ADR 0006 or 0021) decided by trials at its opening; the race rule; the answering ADR; `pnpm e1 checks` per kind. After 7.1 |
| 45 | 7.4 full-auto | ⚪ | From the leads brief: a lead answers its sessions within the worktree limit, escalating to Canopy's session and then the user, in shadow until the brief's criteria pass; its merge skips the user's one yes for a passed train (ADR 0024); the answering-for-the-user ADR. After 7.2 and 7.6. Not yet planned |
| 46 | [8.1 words](sprints/phase-8/sprint-8.1-words.md) | ⚪ | From the [projects brief](research/briefs/projects-design-brief.md): a mockup of four sets of words at the opening, with Canopy's own words (*batch*, *train*, *ask*, *gate*, *Hold*, *Put ahead*) each kept or renamed there; set C across the window (4.3's first-run pane, the asks and a batch's states included), README, guide and screenshots, from one table of the words, kept by an e2e test that reads the empty-data welcome too; *Claude's words* per project through the adapter, after a trial, with an e1 check; *Fly*'s name among the mockup's choices. After 7.4 and 5.25 docked-asks (maintainer, 2026-12-13) |
| 47 | [8.2 create](sprints/phase-8/sprint-8.2-create.md) | ⚪ | From the projects brief, built on 4.3 first-run: *Create a project* (`~/Canopy/<name>/main/`, branches beside it, a README, `.gitignore` and first snapshot, an optional private GitHub or GitLab copy offered when `gh` or `glab` is found); 4.3's pane grown into the welcome, its checks gaining a git name and email and `glab`, every fix copied and never run; the layout stored, or found in the projects folder (maintainer). After 8.1, and after T1-18 (maintainer, 2026-12-13). Then Phase 6 |
| 48 | [5.15 deep-ids](sprints/phase-5/sprint-5.15-deep-ids.md) | 🟢 | From #65: sprint ids with further levels (`2.4.1`, `2.4.1.2`), each its own sprint with its own branch; shown under the sprint it extends in *Plans* (layout from a spike); *Start*, `depends_on` and the session API take them; the workflow plugin takes a given deeper id; the plan format and ADR 0018 noted |
| 49 | 7.5 project-settings | ⚪ | Split from 7.3 at its planning (maintainer, 2026-12-12), from the leads brief's decisions 7 and 11: the Claude Code permission mode each project's sessions start in (`--permission-mode` through the adapter, never the user's settings), and a spend figure per project with a warning when today's spend passes it, the mode unchanged. After 7.6 (shares `settings-store.ts`, `SettingsView.tsx`, ADR 0015), or beside it with `SettingsView.tsx` split by section. Not yet planned |
| 50 | 5.19 activity | ⚪ | From the batch-flow brief, (C): the per-turn records built from hooks in the Claude adapter (the prompt's first line, the whole last reply kept in memory, tools with counts, files, duration, spend, how it ended), no model and no transcript read; every session-API call logged by Canopy's server; an *Activity* view beside *Usage* and *Plans*, kept 30 days, prompt and reply clipped on disk; a new ADR. 7.1's feed and last replies read its records (maintainer, 2026-12-13), so it goes before 7.1: after 5.18, beside or after 7.3 with a declared `merge_after`. Not yet planned |
| 51 | 5.20 canopy-issues | ⚪ | From the batch-flow brief, (D): a session that finds a bug in Canopy offers to file it through the user's `gh` after a *Confirm*, as a prefilled link, or not at all; Canopy's own self-checks from local facts; in this repo a Canopy bug found in use is an issue first; ADR 0020 amended. After 5.18, beside 7.3 with a declared `merge_after`. Not yet planned |
| 52 | [5.21 prompt-argument](sprints/phase-5/sprint-5.21-prompt-argument.md) | 🟢 | From T5-50: an ask's first command passed as `claude`'s own prompt argument once the setup script passed, never typed; a failed setup still types it unsent; ADR 0015 amended; e1's `prompt-argument`. In the batch of 2026-12-12 (third). Closed 2026-12-12, #105 |
| 53 | [5.22 lead-branch](sprints/phase-5/sprint-5.22-lead-branch.md) | 🟢 | From T5-51, T5-52, T5-48: the lead's `plan-*` branch rides in its train from any worktree; a found worktree gets a row and no session; a *running* gate report withdrawn; ADRs 0024 and 0015 amended. In the batch of 2026-12-12 (third), after 5.23. Closed 2026-12-12, #104 |
| 54 | [5.23 skills-restore](sprints/phase-5/sprint-5.23-skills-restore.md) | 🟢 | From T5-44, T5-47, T5-49: what 5.16 weakened in the skills put back; a batch's workers commit and push on the start's *Confirm*; which checks a skills sprint in a batch runs before its merge. In the batch of 2026-12-12 (third). Closed 2026-12-12, #102 |
| 55 | [4.3 first-run](sprints/phase-4/sprint-4.3-first-run.md) | 🟢 | The fourth batch of 2026-12-12 (maintainer), before v0.5.0: a newcomer's first run walked in the built app with an empty data folder, small rough edges fixed and bigger ones sent as rows; first-run checks that `claude` is installed and signed in and that `git` and `gh` are there, ahead of 8.2's welcome |
| 56 | [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) | 🟢 | From T5-69, T5-70, T5-71, T5-72, T5-73, T5-76, before v0.5.0 (T4-16): `train` `adopt` an ask the user confirms, with the lead's boundary and its place, which on *Confirm* sends the worker the boundary and the batch's rules; `batch` names the lead, and a new lead is told; no *ended* notices after the lead's own end ask, and *bring `main` in* only to a branch with commits of its own, once per train; a deleted branch with no session leaves the train; a start offers to delete `origin`'s merged copy of its name, or takes `-2`; the `batch` skill's lessons; CLAUDE.md and ADRs 0005, 0021 and 0024 amended. Merges before 5.25. Done 2026-12-13 in the second batch of 2026-12-13 (#126); T5-80 folded in (P13): a train car that merged `main` in merges with no *`main` moved* notice |
| 57 | [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) | 🟢 | From T5-75 with T5-64 folded in: asks, held messages and messages queued on a reopen dock under the Claude tab of the session they're for, in a *CANOPY* frame, with an *asks you* pill, a tab dot and one pointer line at the sidebar's top; trimmed text with no absolute path; each first command whole in a scroll box with its length; one answering component Fly's cards mount. Before v0.5.0 (T4-16, maintainer 2026-12-13), after 5.24, and before 7.1 and 7.3. Done 2026-12-13 in the second batch of 2026-12-13 (#125); T5-81 folded in (P13): a changed setup script's diff hides with its session |
| 58 | [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) | 🟢 | Split from 7.3 (maintainer, 2026-12-13): *Manual* and *Semi-auto*, chosen by a tick on a batch's start ask, pre-set from the repo's mode or a global default; in a semi-auto batch its lead's later asks about its own batch (cleanup in ADR 0005's safe case, ending its sessions, a worker started again, `adopt`) run with no *Confirm*, logged and shown done; the start, a new item's start and the merge are always asked; one click to manual. Depends on 5.24 and 5.25. Beside 7.3. Closed 2026-12-13, #135 |
| 59 | [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) | 🟢 | From T5-84 and T5-79: *Trust this version* in one worktree's *Setup* tab runs every other waiting setup ask of that repo for the same text; a repo's settings page shows a changed setup script with its change and *Trust this version*, which runs nothing there; ADR 0015 amended. In the batch of 2026-12-13 (third), before v0.5.0 (T4-16). Closed 2026-12-13, #131 |
| 60 | [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) | 🟢 | From T1-19 with T5-83 folded in, and the spike of 2026-12-13 (look F): the sidebar dragged from 150 to 360 px, kept across restarts; below 180 px each card has two lines, light, name and dot marks, then the context % and the merge label, with no worktree headings; the *asks you* pill a red dot at every width. In the batch of 2026-12-13 (third), merging before 7.3 and 7.6. Closed 2026-12-13, #132 |
| 61 | [4.4 ci-diet](sprints/phase-4/sprint-4.4-ci-diet.md) | 🟡 | The next batch, before Phase 7 goes on (maintainer, 2026-12-13): the gate and the release run each test once where it counts, deterministic and in parallel; best alone in its batch or beside work that doesn't touch `e2e/`, such as T5-95 |

## Phases

### 0 — Foundation

| Sprint | Status | Focus |
|---|---|---|
| [0.1 foundation](sprints/phase-0/sprint-0.1-foundation.md) | 🟢 | LICENSE, README, CONTRIBUTING, Code of Conduct, SECURITY, GitHub templates; `CLAUDE.md`, roadmap, sprint template, adapted commands; ADRs 0001–0005; pnpm + TypeScript + ESLint + Prettier + Vitest; CI |
| [0.2 status-spike](sprints/phase-0/sprint-0.2-status-spike.md) | 🟢 | Pre-registered experiment E1 (brief): hook signals per state, the `AskUserQuestion` gap, `--settings` merge behaviour, stuck lights; verdict decides ADR 0003 |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 1 — Radar

| Sprint | Status | Focus |
|---|---|---|
| [1.1 shell](sprints/phase-1/sprint-1.1-shell.md) | 🟢 | Electron shell, add a repo, one Claude session in xterm.js with hooks over the socket; ADR 0007 (React, electron-vite, security baseline) |
| [1.2 lights](sprints/phase-1/sprint-1.2-lights.md) | 🟢 | Claude adapter and the ADR 0003 rule; several sessions, list grouped by repo, lights (replacing 1.1's debug line); repos saved; an end-to-end window test |
| 1.3 notify | ⏸ | Notifications, Dock badge, mute. On hold until there's demand (Deferred) |
| [1.4 worktree-start](sprints/phase-1/sprint-1.4-worktree-start.md) | 🟢 | Offer a new or existing worktree for a second session on a repo; per-repo ask/always/never setting; a worktree's folder resolves to its repo; list rows show branch and age of the last change |
| [1.5 resume](sprints/phase-1/sprint-1.5-resume.md) | 🟢 | Reopen with `--resume` after restart, each session in its own folder (worktree included); ended sessions kept too; ADR 0010 |
| [1.6 lights-agents](sprints/phase-1/sprint-1.6-lights-agents.md) | 🟢 | Lights for a background agent and an early Esc in the ADR 0003 rule, each re-measured by `pnpm e1 checks`; T1-9, T1-6 |
| [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) | 🟢 | The sidebar dragged narrower or wider and kept; a compact look below 180 px (light, name, marks; context % and merge label); the *asks you* pill a dot; T1-19, T5-83 |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T1-1 | Answer Claude Code's folder-trust prompt safely: it defaults to "No, exit"; Canopy must never confirm it blindly (ask the user, or select "Yes" and verify before confirming) | 🟢 sprint 1.1 | sprint 0.2 Log | Canopy sends no keys; the user answers in the terminal | |
| T1-2 | Packaging: restore node-pty's `spawn-helper` execute bit (macOS prebuilds ship without it; spawns fail with "posix_spawnp failed") | 🟢 sprint 1.1 | sprint 0.2 Log | Fold into the Electron build or a postinstall check | |
| T1-3 | Interrupt handling in the Claude adapter: Esc fires no hook; Esc before any output restores the prompt with no "Interrupted" line — the registry rule covers both | 🟢 sprint 1.2 | sprint 0.2 Log, ADR 0003 | Ported: `src/main/agents/claude/state.ts`, shared with the harness | |
| T1-4 | Permission mode: sessions may start in auto mode (fewer prompts); decide whether Canopy passes `--permission-mode`, shows the mode, or leaves it to the user's settings | 🟢 sprint 1.1 | sprint 0.2 Log | Decided 2026-12-04: leave it to the user's settings; no `--permission-mode` passed | |
| T1-5 | Drop `electron@45.6.1` from `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` once it's past pnpm's age limit | 🟢 | sprint 1.1 close | Done in sprint 4.1 (P10) | |
| T1-6 | Esc within ~250 ms of sending a prompt, before Canopy's first registry read, can leave the light *working* until the next hook | 🟢 sprint 1.6 | sprint 1.2 Log | Done: a registry `idle` held for 1 s after the last hook ends a working turn (ADR 0003, amended); `esc-early` re-checks it | |
| T1-7 | Add the `--resume` trial to the E1 harness (`pnpm e1`): the id is kept in hooks and registry, an unknown id exits 1, a second resume runs silently under the same id. *Reshaped 2026-12-05 (sprint 2.1 close):* also `/resume` and `/clear` inside a session (`SessionEnd` with `reason`, `SessionStart` with the new id, the registry's id changing), and the status line's JSON (`context_window`, `cost`, `rate_limits`) | 🟢 sprint 2.7 | sprint 1.5 close; sprint 2.1 close | Done: `pnpm e1 checks`, with every other measured signal; run after each Claude Code upgrade | |
| T1-8 | After the user answers a question (picking an option) the light can turn red again and stay red while Claude works, until the turn ends. Suspected: the `permission_prompt` notification arrives ~6 s after `PermissionRequest`, so after a quick answer it sets *needs you* again | 🟢 sprint 2.4 | maintainer | Done: the cause was an approved slow tool, not a late notification; the registry's `waiting` → `busy` now ends *needs you* (ADR 0003, amended) | |
| T1-9 | A session whose turn ended while a background agent runs shows *working* (a solid pulsing dot) instead of *background* (a pulsing ring). Suspected: the agent's own tool calls fire `PreToolUse` and `PostToolUse` in the parent session, which `hookState` reads as *working*. The hooks reference says a hook fired inside a subagent carries `agent_id` and `agent_type`, and `Stop`'s `background_tasks` lists a running agent with `type: subagent`. No saved E1 run has a background agent | 🟢 sprint 1.6 | maintainer | Done: a subagent's hooks (`agent_id`) leave *background*, and its answered prompt returns there (ADR 0003, amended); `background-agent` re-checks it | |
| T1-10 | A permission prompt can show *working* while its dialog is on screen: hooks are async, and a prompt's `PreToolUse` can arrive after its `PermissionRequest` (70 ms after, in a full `pnpm e1 checks` run on 2026-12-07), so `needs you` turns `working`. Esc on it still ends the turn. `esc-on-dialog` fails when it happens, with `main`'s rule too | 🟢 | sprint 1.6 Log | Done 2026-12-08, #28: `PermissionRequest` carries no `tool_use_id`, but its `tool_name` and `tool_input` equal its `PreToolUse`'s (79 of 79 prompts in the saved runs; 2 flipped, 58 and 72 ms late). `advance` remembers the asked call while *needs you* and skips its late `PreToolUse` once (ADR 0003, amended); `permission-order` in `pnpm e1 checks` asserts the race | |
| T1-11 | Make `pnpm e1 watch` (the live light for a session driven by hand) run the adapter's rule: it still calls `hookState` and `combinedState` per signal, so it has no `advance` (sprint 1.6), no held idle (T1-6) and no registry `previous` (T1-8, sprint 2.4), and shows a background agent as *working* | 🟢 | sprint 1.6 close | Done 2026-12-09, #37: `watch.ts` feeds each conversation to `LiveLight` (`tools/e1-harness/src/live-light.ts`), which keeps the light through `advance` and polls as the adapter does (a baseline per polling stretch, `previous`, the held idle); polled live, every saved checks session matches `replayLight`. Follow-up, if wanted: `replayLight` on `LiveLight` too, once `checks.ts` is free | |
| T1-12 | Re-measure Claude Code's signals after the upgrade from 2.1.337 to 2.1.339 (the last `pnpm e1 checks` run was 2026-12-07), before the parallel worktrees for 2.11, 2.13, 5.2, 5.3, T1-10 and T2-18 start on them | 🟢 | maintainer | Done 2026-12-08: 2.1.339 draws the `AskUserQuestion` dialog with its hints swapped (`↑/↓ to navigate · Enter to select · Esc to cancel`), which stalled every `pnpm e1 run` round; the harness's pattern takes both orders. Then E1 passed for `command+registry` (hooks alone miss Esc, as before), `merge` passed, and all 18 checks passed, `esc-early` a WARN (the race didn't happen). `statusline-cost-switch` passed (T2-18) and `esc-on-dialog` passed (T1-10) | |
| T1-13 | When Canopy's startup fails, say why and quit, instead of hanging with no window: `main()` runs as `void main()`, so a rejection (sprint 5.2's was the hook socket's path past 103 bytes, from an app data folder with a long path) leaves the app running with nothing on screen and nothing logged | 🟢 | sprint 5.2 Log | Done 2026-12-09, #35: `main()`'s rejection names the step and the error on stderr and in an error box (not in a hidden run), then exits with 1; `e2e/startup.spec.ts` starts the built app with a too-long `CANOPY_USER_DATA_DIR` and sees it quit | |
| T1-14 | The e1 harness README's checks table lacks 5.2's and 5.3's checks (`ready-*`, `plugin-*`), and still says nine scenarios run at once | 🟢 | sprint 5.4 close (maintainer) | Done 2026-12-09, #44: rows for `ready-after-trust`, `plugin-loads`, `plugin-survives` and 5.8's `issues-cli`; seventeen scenarios at once (eighteen with `--live-artifacts`); what the new scenarios touch. *Running it*'s "~15 short turns" for `checks` left as is | |
| T1-15 | A worktree dismissed from the sidebar stays hidden after it's removed, and so does a new worktree later made at the same path ([#43](https://github.com/eyalalon171/canopy/issues/43)): the dismissed mark is kept by path in `repos.json` (`repoWorktrees` in `src/main/repos.ts`) and never dropped | 🟢 | #43 (maintainer, 2026-12-10) | Done 2026-12-10, #60: `repoWorktrees` drops a dismissed mark once git no longer lists its worktree, so one made again at the path shows as new (or is added at once); added marks stay, a gone one shown until hidden (maintainer). The mark is dropped only if Canopy reads the list while the worktree is gone. Checked on `main` 2026-12-10 (maintainer): a found worktree dismissed, removed and made again at its path showed again | |
| T1-16 | A resize can reach a terminal that is ending and throw an uncaught `ioctl(2) failed, EBADF` in main (node-pty's `UnixTerminal.resize` ← `PtySession.resize` ← `Sessions.resize` ← the resize IPC): `PtySession.resize` (`src/main/pty-session.ts`) checks only `#exited`, which node-pty's `onExit` sets after the terminal's descriptor is closed. Electron then shows its *JavaScript error in the main process* box, even for a hidden run: on 2026-12-11 one reached the maintainer's screen from a look script in T2-21's worktree, which opened three shells, switched sessions and back, and closed the app with the shells still running | 🟢 | maintainer, 2026-12-11 (T2-21's look script) | Done 2026-12-11, #76: `PtySession` stops at node-pty's `close`, which can come before `onExit`, and catches a resize's error; a hidden run writes an uncaught error to stderr, not Electron's box. Its unit test failed without the fix (`EBADF`) | |
| T1-17 | T1-16's race test (`src/main/pty-session.test.ts`, *ignores writes and resizes once the terminal has closed, before the exit*) fails when the child's exit wins the race: in sprint 5.17's first `pnpm ci:local` on 2026-12-11, `isRunning` was already false at node-pty's `close` (it passed 6 runs in 6 alone, and in that day's `pnpm check`). It asserts that the race happened, so a run that misses it fails, rather than trying again until it lands | 🟢 | maintainer, 2026-12-11 (sprint 5.17 close) | Done 2026-12-12, #88: the race test starts a new child, up to 5, when the exit wins, and fails naming the race when none lands; it still fails with `EBADF` on `PtySession` before T1-16 | |
| T1-18 | Claude's folder-trust prompt shows while the session's light says *Idle*, so a newcomer isn't told Claude waits on them (seen with the real `claude` in sprint 4.3's walk) | 🟢 | sprint 4.3 (2026-12-12) | Done 2026-12-13, #123: the folder-trust prompt lights *needs you*, read from its words in the output until the first hook (ADR 0003 amended, the one exception to screen reading, chosen by the maintainer); the `trust-needs-you` check in `pnpm e1 checks`; the e2e fake draws the prompt with `CANOPY_FAKE_CLAUDE_TRUST=ask`. On Claude Code 2.1.346 `SessionStart` fires at startup in a trusted folder (2.1.339 sent none, sprint 5.2) | |
| T1-19 | Make the sidebar narrower by dragging its right border (today it is a fixed 240 px), the width kept across restarts; below some width its cards take a compact look. What a compact row shows is to decide: the light and a short name only; the light and name with the marks (*asks you*, PR, setup changed) as small dots; or lights only, the name in a tooltip. The worktree and repo headings need a compact form too | 🟢 sprint 1.7 | maintainer (2026-12-13) | A UI spike: a static page with a switcher of three or four compact looks at a few widths, as screenshots, then one question; likely a sprint once a look is chosen. T5-83 (the pill cutting a card's name) may fold into it | |

### 2 — Workspace

| Sprint | Status | Focus |
|---|---|---|
| [2.1 tabs](sprints/phase-2/sprint-2.1-tabs.md) | 🟢 | Tabs per session (Claude, shells), extra shells in the session's folder, Open in VS Code, session and plan usage, following `/resume` and `/clear` |
| [2.2 changes](sprints/phase-2/sprint-2.2-changes.md) | 🟢 | The read side of the git panel: changed files and their diff in Monaco |
| [2.3 files](sprints/phase-2/sprint-2.3-files.md) | 🟢 | A Files tab: the session's folder as a tree (open, new, rename, move, delete to the Trash) and light edits in Monaco, saved with ⌘S; ADR 0014 (what Canopy may write) |
| [2.4 settings](sprints/phase-2/sprint-2.4-settings.md) | 🟢 | Settings, app-wide and per repo, in the main window; the sidebar's worktree choice moves there; ADR 0015 (`settings.json`). Found worktrees in the sidebar, which collapse with their repos; T1-8, T2-7, T2-8 |
| [2.5 git history](sprints/phase-2/sprint-2.5-git-history.md) | 🟢 | The branch's push status and a history graph in the *Changes* tab, a commit's files and their diffs; read-only |
| [2.6 look](sprints/phase-2/sprint-2.6-look.md) | 🟢 | Soft buttons everywhere and a tint per repo in the sidebar, from a prototype; the lights explained (T2-5) |
| [2.7 harness](sprints/phase-2/sprint-2.7-harness.md) | 🟢 | `pnpm e1 checks`: every measured Claude Code signal Canopy depends on, re-checked after upgrades; a compacting session shows *working*; T1-7, T2-1 |
| [2.8 lights-usage](sprints/phase-2/sprint-2.8-lights-usage.md) | 🟢 | A light that takes the row (an edge bar) and a header pill; spend and session time over time in a *Usage* view, local only; ADR 0017 |
| [2.9 terminal-links](sprints/phase-2/sprint-2.9-terminal-links.md) | 🟢 | Paths and web links clickable in the terminals (⌘-click), files dropped onto a terminal typed as paths; ADR 0019; T2-12, T2-14, T2-17 |
| [2.10 session-tabs](sprints/phase-2/sprint-2.10-session-tabs.md) | 🟢 | Shells in a panel under the tabs (⌘J); open files as tabs in *Files*, each keeping its edits and place; T2-13, T2-15 |
| [2.11 session-cards](sprints/phase-2/sprint-2.11-session-cards.md) | 🟢 | Two-line session cards, titles that stand out, a gone worktree made plain, a PR badge and a compaction tick; from a spike |
| [2.12 artifacts](sprints/phase-2/sprint-2.12-artifacts.md) | 🟢 | A published artifact's badge on the card, and a watch that isn't lit as *background*; from a trial |
| [2.13 chrome-spike](sprints/phase-2/sprint-2.13-chrome-spike.md) | 🟢 | Spike: a browser per session for Claude in Chrome, apart from the maintainer's own |
| [2.14 seen-light](sprints/phase-2/sprint-2.14-seen-light.md) | 🟢 | Three lights after a turn: *finished* (bright green, not seen), *seen* (a green ring) once looked at, *idle* (grey) only before any turn; reopened sessions with turns seen, `/clear` grey |

The git panel's actions (stage, commit, push, pull, switch branch) are on hold (maintainer, 2026-12-06; Deferred).

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T2-1 | Trial `/compact` inside a session with Canopy's hooks: does it keep the session id and send no `SessionEnd`? Canopy assumes so (ADR 0003, amended) | 🟢 sprint 2.7 | sprint 2.1 close | Done: it does (trial, sprint 2.7 Log), and a compacting session now shows *working*; `compact-keeps-id` re-checks it | |
| T2-2 | Run 2.2's manual checks of *Changes* with a real Claude session: the count follows Claude's edits; a worktree session shows that worktree's changes; narrowing switches the diff to one column, and copy works; a binary and a renamed file show sensibly | 🟢 sprint 2.3 | sprint 2.2 close | Done: all four passed with a real Claude session (maintainer, 2026-12-05, sprint 2.3) | |
| T2-3 | Fix a race in the e2e tests: the reopen and restart tests quit as soon as the light was *idle*, which a session already is before its prompt reaches Canopy, so `sessions.json` could be missing (failed once on CI's macOS, likely 2.1's flaky run too). A `turn` helper now waits for the prompt's label first | 🟢 | sprint 2.2 CI run | Done; watch the next CI runs | |
| T2-4 | Clear GitHub's two DOMPurify alerts (high, medium): DOMPurify comes in through Monaco (since 2.2). The bypass needs `SAFE_FOR_TEMPLATES`, which Monaco never sets, so Canopy isn't affected, but the alerts stay open | 🟢 | sprint 2.3 close | Done in #11: Monaco 0.58.0 still pins 3.4.17, so a pnpm override pins 3.5.1 (`pnpm-workspace.yaml`); check the alerts close after the merge, and drop the override once Monaco ships a patched DOMPurify | |
| T2-5 | Make the lights' meanings easy to recall: the maintainer forgot that green means *finished, not seen yet* (sprint 2.3). A small legend, or clearer tooltips | 🟢 sprint 2.6 | sprint 2.3 close | Done: each light's tooltip says what it means, and a *?* beside the sidebar's title opens a legend of all eight | |
| T2-6 | Fix what a fresh setup hit: `pnpm dev` failed with "Electron uninstall" on every fresh clone (Electron 45 downloads its binary lazily, and electron-vite doesn't trigger it), so `postinstall` runs `install-electron`; CONTRIBUTING covers getting the `.nvmrc` Node and pnpm (Node 25+ has no Corepack); an e2e race (typing into a session before it started); and e2e runs with the window hidden (`CANOPY_HIDE_WINDOW=1`), so it no longer takes the screen and keyboard | 🟢 | maintainer | Done in #11 | |
| T2-7 | Keys typed into a session before it has started are dropped: `TerminalPane` forwards input only once the session's id is known. Hold them and send them once it is, as early output already is | 🟢 sprint 2.4 | #12 | Done: held until the session's first output, then sent; checked with the real `claude` | |
| T2-8 | Shift+Enter in Claude's tab submits the prompt instead of starting a new line: xterm.js sends a plain `CR`. Send `ESC CR`, which Claude Code reads as a new line (trial, sprint 2.4 Log) | 🟢 sprint 2.4 | maintainer | Done: Claude's tab only; shells keep a plain Enter | |
| T2-9 | Check *Open in…* with Cursor, Zed and a custom command on a machine that has them: the editor is found, shown as found in Settings, and opens the session's folder | ⚪ | sprint 2.4 close | Finding them is unit-tested only; neither was installed for 2.4's checks | |
| T2-10 | Run a `/compact` in a real session once 2.7 has merged: the light is blue until it ends, then back | 🟢 | sprint 2.7 close | Done: the maintainer saw it in their own Canopy after the merge (2026-12-06) | |
| T2-11 | Drop T2-4's DOMPurify override: Monaco vendors its own DOMPurify (3.4.17, `esm/vs/base/browser/dompurify/`), which still ships, so the override pins only a copy the window never loads. T2-4's analysis holds: the bypass needs `SAFE_FOR_TEMPLATES`, which Monaco never sets | 🟢 | sprint 4.1 close | Done 2026-12-07, #20: the build still bundles Monaco's vendored 3.4.17, as it did with the override. Follow-up: upgrade Monaco once a release vendors a patched DOMPurify (0.58.0 is still the latest, 2026-12-07), and check the alerts | |
| T2-12 | Clickable file paths in Claude's terminal and the shells, opening the file in *Files*: xterm.js's `registerLinkProvider` marks paths, and one inside the session's folder opens with no rule change. Paths outside the folder (`~/.claude/…`, other repos) are barred by ADRs 0013 and 0014. Options: (a) open them in the *Open in…* editor; (b) show them read-only in *Files*, an ADR amendment; (c) leave them as plain text | 🟢 sprint 2.9 | maintainer | Done: (a), a ⌘-click (Ctrl off macOS) opens a path inside the folder in *Files* at its line, and a file outside it in the *Open in…* editor; ADR 0019 | |
| T2-13 | Several files open at once in *Files*, as tabs above the editor with one visible, so a file is a click away rather than found again in the tree (2.3 chose one file at a time). Each tab keeps its unsaved edits and scroll position, with a dirty dot as VS Code does; a closing tab with unsaved edits asks | 🟢 sprint 2.10 | maintainer | Done: every opened file a tab (no preview tab), each with its own editor model, so edits, place and undo survive switching | |
| T2-14 | Clickable web links (`http`, `https`) in Claude's terminal and the shells, opened in the default browser: xterm.js's web-links addon (MIT) finds them, and a new `CanopyApi` call, checked in main to allow only `http` and `https`, hands them to the browser. A click is a network call the user asks for | 🟢 sprint 2.9 | maintainer | Done: ⌘-click opens `http` and `https` links, OSC 8 (as Claude prints them) and plain, checked in main; no addon, the pattern is Canopy's own | |
| T2-15 | Rethink the + tab for shells. Options: (a) one *Shells* tab with its own row of shell tabs inside, as *Files* could have for open files (T2-13); (b) keep shells as top-level tabs, the + named *New shell* with a menu (shell or command); (c) a split panel under Claude's terminal holding the shells, as VS Code's terminal panel | 🟢 sprint 2.10 | maintainer | Done: (c), a panel under the tabs, shown under all three; ⌘J, a *Shells* toggle, resizable | |
| T2-16 | Wrap long lines in *Files*' editor, as a toggle or a setting | 🟢 | maintainer | Done 2026-12-07, #21: a setting, *Wrap long lines* under Settings → Terminal → Editor, off by default; *Files* only, diffs unwrapped (maintainer). Tested in `e2e/wrap.spec.ts` | |
| T2-17 | Drop a file onto Claude's tab or a shell to type its path at the cursor, as macOS Terminal does | 🟢 sprint 2.9 | maintainer | Done: the absolute path, escaped as Terminal does, typed as a paste (an image becomes an image in Claude's prompt); a drop on a terminal's tab too, which is how a file from *Files* reaches one | |
| T2-18 | `pnpm e1 checks`' `statusline-cost-switch` failed on 2026-12-07: after `/resume <id>` the status line reported 0.00398 for a conversation whose last report was 0.000124. Usage counts each report's increase per conversation (ADR 0017), so a jump is counted as spend | 🟢 | sprint 1.6 Log | Done 2026-12-08, #27: the harness raced, Claude Code didn't change. The report of a turn's full cost comes 0.3–0.6 s after `Stop`, and on 2026-12-07 the conversation's `/exit` 1 s after `Stop` beat it. The harness now waits for that report before `/exit`, and the check calls a lost one a WARN. Usage already counts a lost last report once, on the resume (ADR 0017) | |
| T2-19 | Run 2.9's manual checks once it and the sprints beside it are on `main`: ⌘-click a path Claude printed for a file it edited (*Files* at the line), a `~/.claude/plans/…` path (the editor) and a URL (the browser), in Claude's tab and a shell; drop a file with a space in its name from the Finder onto Claude's tab and a shell, and an image onto Claude's tab; drag a file from *Files* onto the *Claude* tab | 🟢 | sprint 2.9 close | Done 2026-12-07 on `main`: every check passed (maintainer) | |
| T2-20 | Run 2.10's manual checks once it and the sprints beside it are on `main`: a test watcher in the shells' panel while Claude works, under each of the three tabs; ⌘J, the panel's resize and a switch to another session and back; several files open in *Files* with unsaved edits, then closed (the question) and renamed in the tree | 🟢 | sprint 2.10 close | Done 2026-12-07 on `main`: every check passed (maintainer) | |
| T2-21 | Reorder file tabs and shell tabs by dragging them, as VS Code does. A dragged tab carries no path today, so a drop on a terminal must still ignore it | 🟢 | sprint 2.10 close | Done 2026-12-11, #78: file and shell tabs drag to a new place in their row, or to its end from its blank part; a dragged tab carries no path. Also fixed: a shell's tab didn't drag with the focus outside the panel | |
| T2-22 | `e2e/terminal-links.spec.ts` is flaky on Linux: in the v0.2.0 Release run (2026-12-07), the first time it ran on Linux, hovering `src/app.ts:3` in a shell never showed the link's tooltip (`.terminal-link-tip` stayed hidden); the job's rerun passed. Again 2026-12-08 in PR #30's dry run (sprint 5.3), the same line, and again its rerun passed. CI runs the end-to-end tests on macOS only, so only the Release workflow meets it | 🟢 | maintainer | Done 2026-12-09, #51: the test typed ahead of `clear`, which wiped the printf's echo, so `src/app.ts:3` printed after the next prompt (`$ src/app.ts:3`) and the pointer at the row's start was on the `$`; found with temporary logging in Linux-only CI run 48371235533. The test now waits for the shell after `clear` and each print; with `clear` slowed, main's test failed 3/3 and the fix passed 3/3 (Linux container) | |
| T2-23 | A Claude browser apart from your own (sprint 2.13): the README says how to give Claude in Chrome its own Chrome profile, signed in once and chosen once with `/chrome`, so every session's browsing stays out of your Chrome. Canopy needs no code for it | ⚪ | sprint 2.13 | Make a lasting Chrome profile for Claude, pick it with `/chrome`, live with it a few days, then write the README note | |
| T2-24 | macOS showed "Canopy tried to access your data from other apps and was blocked" while `claude --chrome` ran under Canopy (sprint 2.13). `claude --chrome` looks into the browsers' folders when it starts, and macOS counts it as Canopy, so Canopy's users may see the same notice when a session starts with Chrome on | ⚪ | sprint 2.13 | With Canopy's access to other apps' data off, start a session with Chrome on and watch for the notice; `fs_usage` names the path read. Then decide: a README note, or nothing | |
| T2-25 | Run 2.11's manual checks once it and the sprints beside it are on `main`: in your own sidebar, worktree titles stand out from the repo's tint and the cards under them, in a repo with several worktrees; a real session that opens a PR (`gh pr create` in a throwaway repo) shows the badge within one reply, its state in the tooltip, and a click opens it; a worktree removed with `git worktree remove` outside Canopy reads as missing at a glance | 🟢 | sprint 2.11 close | Done 2026-12-08 on `main`: every check passed (maintainer) | |
| T2-26 | The compaction tick misses a lowered % set in the user's settings files (`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` in their `env`): Canopy reads only its own launch environment, since ADR 0011 names only `statusLine` in those files. A window size set there still shows right, as it's derived from the reports | 🟢 | sprint 2.11 close | Done 2026-12-09, #47: Canopy reads `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` from the same settings files as `statusLine`, before its launch environment (ADR 0011 amended; e1 check `settings-env`) | |
| T2-27 | A click on a session in the sidebar opens its *Claude* tab: today each session keeps the tab it was left on, so a session left on *Files* opens there, and its finished turn isn't marked seen (a turn is seen only with *Claude* shown) | 🟢 | maintainer | Done 2026-12-09, #36: the `select` action opens the session's *Claude* tab, keeping its shells, panel and open files, so a click on its row marks a finished turn seen; a test in `model.test.ts` and a step in `e2e/session-tabs.spec.ts` | |
| T2-28 | Run 2.12's manual check once it's on `main`: a real session that publishes an artifact shows the badge within a second of the publish, its title in the tooltip, and a click opens it; the light settles on *finished* (or *idle* once seen), and a session with a background shell still shows *background* | 🟢 | sprint 2.12 close | Done 2026-12-09: checked on `main` by the maintainer: a real session's artifact showed the badge within a second, its title on hover, and a click opened it; the light settled on *finished*, then *idle* once seen, and a background shell still showed *background* | |
| T2-29 | Tell `/resume` from `/clear` in the light: the adapter reports a `SessionStart`'s source to the window, so a session that `/resume`s a conversation with turns stays *seen*, and a `/clear` in a reopened session before any prompt goes *idle*. Today the window sees the same `idle` for both, and nothing for a `/clear` from `idle` (sprint 2.14, the gaps accepted at its opening) | 🟢 | sprint 2.14 close | Done 2026-12-10, #61: the adapter reports each conversation's start (new or resumed), and the light reads it; `resume-clear-before-prompt` in `pnpm e1 checks`. T2-30 reads the rule next. Checked on `main` 2026-12-10 (maintainer): a reopened session was a green ring and `/clear` before any prompt made it grey; `/resume` of a conversation with turns turned a fresh session's grey to a ring | |
| T2-30 | The session API's light in the window's words: `list_sessions` reports main's *turn ended*, not *finished* or *seen*, so a session reading the others can't tell a turn the user has looked at. Pass the window's light, if sessions reading each other need it | 🟢 | sprint 2.14 close | Done 2026-12-10, #62: the window reports each running session's light at rest (*idle*, *finished*, *seen*) with main's state it came from, kept by main while that state holds; the sessions tool answers in the window's words, *finished* until the window says. Checked on `main` 2026-12-10 (maintainer): the sessions tool said `finished` for a turn not looked at, `seen` once looked at, `idle` after `/clear` | |
| T2-31 | Run 2.14's manual checks once it's on `main`: in your own sidebar for a day, a session started and never prompted is grey, one that finished and was looked at is a green ring, and a new turn makes it bright again; after a quit and reopen, a reopened session with a conversation is a green ring, and after a turn in it `/clear` makes it grey | 🟢 | sprint 2.14 close | Done 2026-12-09: checked on `main` by the maintainer, in a Canopy run beside their own: a session never prompted was grey; a finished turn not looked at was bright green and turned to a green ring once its *Claude* tab showed; a new turn made it bright again; after a restart, a reopened session with a conversation was a green ring, and after a turn in it `/clear` made it grey. The day of use is left to daily work | |
| T2-32 | A *Usage credits* bar above the 5-hour and week bars when a plan has usage credits on ([#55](https://github.com/eyalalon171/canopy/issues/55)) | ⚪ | #55 (maintainer, 2026-12-10) | Parked 2026-12-10 (maintainer): Claude Code reports no usage credits. The status line reference (read 2026-12-10) names only `five_hour`, `seven_day` and a gateway's `spend_limit` under `rate_limits`, and the saved e1 runs (2.1.339–2.1.341, 472 status lines) carry only the first two. `pnpm e1 checks`' `statusline-windows` WARNs on a window the reference doesn't name; when one appears, read it and build from it ([#58](https://github.com/eyalalon171/canopy/pull/58)). A live `pnpm e1 checks --only statusline-windows` on 2026-12-10 passed: `rate_limits` held `five_hour` and `seven_day` only | |
| T2-33 | Double-click the blank part of *Files*' tab strip (beside the open files' tabs) to open a new untitled file and edit it, as VS Code does: mostly notes for that session | 🟢 | maintainer, 2026-12-11 | Done 2026-12-11, #75: a double-click on the strip's blank part opens *Untitled-<n>*, edited as Markdown; ⌘S turns the tab into a name box (`Untitled-<n>.md`, checked as the tree's new-file name and again in main, a taken name asked about); kept across a switch and a restart in `untitled.json` (ADR 0008 amended, accepted by the maintainer); closing or removing the session asks only when it has text. Not yet tried by the maintainer in the built app: try it on `main` after the merge | |
| T2-34 | *Usage*, per session: its active time (every light but *idle*) and its time neither *idle* nor *needs you* (*working* and *background*), beside its spend; hovering a day's bar or a session's split shows the time in each light | 🟢 | batch-flow brief, (B) (maintainer, 2026-12-12) | Done 2026-12-12, #94: *Active* (every light but idle) and *Working* (working and background) beside each session's and each repo's spend; a hover card in the DOM on a day's bar in either chart and on a table's split (hovered, or focused with Tab) lists the spend, each light's time, then active, working and in all, in place of the native tooltips; the tables stack, the name column taking what's left with an ellipsis. Looked at in the built app at 1280 and 1000 px; `e2e/usage.spec.ts` asserts the columns and the card, and fails with the card taken out. The chart bars aren't tab stops (up to 90 a chart) | |
| T2-35 | Canopy has no light theme: the window is dark only, while sprint plans ask for looks "in light and dark" (5.25's hidden look took dark screenshots only) | 🟢 | sprint 5.25 (2026-12-13) | Decided 2026-12-13 (maintainer): plans ask for dark screenshots only, since Canopy is dark only (`docs/workflow.md` → *Every skill*); a light theme that follows the system is in Deferred | |

### 3 — Worktree lifecycle

On hold (maintainer, 2026-12-06): worktrees are removed by hand until the Deferred trigger fires. The per-repo setup
script, left out of 2.4's Settings, moved to sprint 5.2 (maintainer, 2026-12-08).

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 4 — Public release

| Sprint | Status | Focus |
|---|---|---|
| [4.1 build](sprints/phase-4/sprint-4.1-build.md) | 🟢 | Unsigned builds for macOS (both chips) and Linux (AppImage), a tag-driven draft release, a packaged smoke test; ADR 0016 |
| [4.2 docs](sprints/phase-4/sprint-4.2-docs.md) | 🟢 | README, screenshots from a script, install and first session, a user guide; T4-1 |
| [4.3 first-run](sprints/phase-4/sprint-4.3-first-run.md) | 🟢 | A newcomer's first run walked and smoothed; first-run checks of `claude` (installed, signed in), `git` and `gh`; #109 |
| [4.4 ci-diet](sprints/phase-4/sprint-4.4-ci-diet.md) | 🟡 | The maintainer's CI interview (2026-12-13): a release is the tag's run alone; the full e2e suite only in the local gate and the release run; no retries, each flake a row; parallel e2e workers, one `pnpm check` per tree, the Linux check native on arm64, a Markdown-only change skipping `ci:report`; nothing on GitHub for a push the gate checked; the tests timed against a budget, fewer app launches, checks moved down to unit tests, waits not timers |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T4-1 | Check the name "Canopy" for clashes on GitHub, npm and Homebrew | 🟢 sprint 4.2 | brief, accepted defaults | Done at 4.2's opening: no Homebrew cask or formula; npm's `canopy` is an unrelated parser and Canopy isn't on npm; nothing on GitHub is a Claude Code session app. Name kept (maintainer) | |
| T4-2 | Tag `v0.1.0`, read the draft release and publish it | 🟢 | sprints 4.1, 4.2 | Done: v0.1.0 published 2026-12-06 with hand-written notes; its files matched the README's *Install*, and a browser download opened from the Finder (maintainer) | |
| T4-3 | A `pnpm screenshots` script for the README's screenshots | 🟢 | sprint 4.2 | Done 2026-12-07, #22: `pnpm screenshots` builds the app and rewrites `docs/images/`; CONTRIBUTING and CLAUDE.md's repo map name it | |
| T4-4 | Recheck the 19 Dependabot alerts dismissed on 2026-12-06 (15 on `tar` 7, 3 on `minimatch` 9 and 10, 1 on `glob` 7): all come in through `electron-builder` 26.18.0 and `node-gyp`, at build time only. The packaged app holds only `out/` and `node-pty` (`npmRebuild: false`), and the build extracts only archives fetched over HTTPS from trusted sources | ⚪ | maintainer | At the next `electron-builder` update: once it takes `tar` 8, update and check that the alerts close; until then nothing to do | |
| T4-5 | Tag `v0.2.0`, read the draft release and publish it | 🟢 | maintainer | Done: v0.2.0 published 2026-12-07 with hand-written notes (1.6, 2.9, 2.10, 5.1, T2-16); its files matched `SHA256SUMS`, and a browser download opened from the Finder (maintainer). The Linux build passed on a rerun (T2-22) | |
| T4-6 | Tag `v0.3.0`, read the draft release and publish it | 🟢 | maintainer | Done: v0.3.0 published 2026-12-09 with hand-written notes (2.11, 5.2, 5.3, 5.5, T5-5, T1-10); its files matched `SHA256SUMS`, and a browser download opened from the Finder (maintainer). The README's screenshots were rerun first, and the workflow plugin's manifest carries the version too | |
| T4-7 | Move to `tar` 8 for Dependabot alerts #26 and #27 (high: a crafted archive exhausts the heap in an async extract; fixed in 8.0.0). `tar` 7.5.24 comes only from the build tools (`electron-builder` 26.18.0 and its `node-gyp`), never ships in the app (`pnpm why tar --prod` is empty), and both still require `^7.5.7`, so Dependabot's security update fails on each push to `main` (2026-12-09) | ⏸ waiting on electron-builder | Dependabot (maintainer) | Wait for a stable `electron-builder` on `tar` 8, then update it and run `pnpm dist` and a Release dry run (`gh workflow run Release --ref <branch>`). 2026-12-09: only `electron-builder` 27.0.0-alpha.17 has `tar` 8 (electron-userland/electron-builder#10683 asks for it on 26.x); `node-gyp` 13.2.0 has it, but `@electron/rebuild` 4.2.1 still takes `node-gyp` 12. A `tar` 8 override was not tried: 8 is a new API with no Node streams, and `node-gyp` 12 pipes a download into `tar.extract()`. The alerts are dismissed as a tolerable risk, build-time only (maintainer); a new `tar` alert reopens this | |
| T4-8 | CI's macOS job waits 0–10 min for a runner from GitHub's free pool (on 2026-12-09 queued jobs on several PRs were cancelled after ~15 min with none), and reruns what `pnpm ci:local` already ran on the maintainer's Mac. Reshaped (option 1, maintainer, 2026-12-09): the macOS gate for the maintainer's sprint and task PRs is `pnpm ci:local` on the PR's pushed head with a clean tree, posted to that commit as a `ci:local (macOS)` status by a committed script; GitHub keeps the Ubuntu `pnpm check` on PRs, and its macOS job moves to pushes to `main` and runs on demand; Release's PR dry run gives way to a local `pnpm dist` + `pnpm e2e:packaged` | 🟢 | sprint 5.4 close (maintainer) | Done 2026-12-09, #50: `pnpm ci:report` is the gate for sprint and task PRs. On the pushed head, one run at a time, it runs `pnpm ci:local` in a throwaway worktree (its own frozen install, a scrubbed environment, `.nvmrc`'s Node) and `pnpm check` in a new Ubuntu 24.04 container (Docker, x64 emulated), and posts `ci:local (macOS)` and `ci:local (Linux)`. CI runs no job for a PR from this repo's own branches: its Ubuntu job runs on a fork's PR, a push to `main` and on demand; its macOS `e2e` job on a push to `main`, on demand (`e2e` input: macOS, Linux under xvfb, both or none) and on a PR labelled `macos-e2e`. Release runs on a tag or on demand, its dry run on `main` before each tag. Follow-up: the e2e tests on 2 Playwright workers, after a trial | |
| T4-9 | Every merge to `main` queues CI's macOS `e2e` job on GitHub's scarce free runners: slow, often dropped after 15 min with no runner, and mostly cancelled by the next merge (cancel-in-progress). Since T4-8 nobody waits on it. Decided (maintainer, 2026-12-09): it leaves pushes and runs nightly on a `schedule`, on the latest `main`, only if `main` changed since the last nightly run; still on demand, on the `macos-e2e` label and before each release tag. The Ubuntu `check` on each push to `main` stays | 🟢 | maintainer | Done 2026-12-09, #52: CI's macOS `e2e` job runs nightly (03:17 UTC) on `main` behind a `changed` job that compares its head with the last successful nightly run's `headSha` (`gh run list`), so a failed or dropped night is retried; on demand and on the `macos-e2e` label as before; the nightly run has its own concurrency group, and `check` still runs on each push to `main`. `pnpm ci:report`'s macOS run checks out a shared clone (`git clone --shared --no-checkout`, then the SHA) in its temporary folder, not a worktree, so Canopy no longer lists each run (maintainer). Follow-up: after the merge, check that the first night runs `e2e` and a night with no merge skips it | |
| T4-10 | `pnpm ci:report`'s Linux run downloads every package again on each run: 5m15s of its 6m36s on sprint 5.6's gate (PR #54). The Dockerfile's `npm_config_store_dir` seems ignored by pnpm 11, so the store lands inside the container, not in the `canopy-ci-cache-<platform>` volume (which keeps Electron, Node, node-gyp and pnpm's metadata, but no store) | 🟢 | maintainer | Done 2026-12-09, #56: pnpm 11 reads `--store-dir` or `pnpm_config_store_dir`, not `npm_config_store_dir`; `LINUX_SCRIPT`'s install names `--store-dir` in the volume. Trial on `main`'s head: the volume holds `pnpm-store/v11` (424M); a cold install 50s (442 downloaded), a warm one 6s (0 downloaded); the whole run 119s cold, 71s warm, so no image layer is needed | |
| T4-11 | Tag `v0.4.0`, read the draft release and publish it | 🟢 | maintainer | Done: v0.4.0 published 2026-12-10 with hand-written notes (5.4, 5.6, 5.8, 5.9, 5.10, 2.12, 2.14, T2-26, T2-27, T5-7, T5-8, T1-13; #43 as a known issue). Before the tag: CI's macOS e2e and the release workflow's dry run on demand on `main`, both green (the nightly macOS run never started that night, T4-9), and the README's screenshots rerun for the *Messages* tab and the repo row's ✉. A browser download matched `SHA256SUMS` and opened from the Finder (maintainer) | |
| T4-12 | CI's nightly macOS run (T4-9) hasn't tested a night yet. 2026-12-10's 03:17 UTC schedule started at 18:09 UTC, about 15 h late: `changed` passed, and `e2e` was cancelled after 15 min with no runner and no steps. 2026-12-11's hadn't started by 14:44 UTC. Each sprint and task PR's `pnpm ci:report` already runs `pnpm ci:local` (check and e2e) on macOS, so what only the nightly adds is a clean image and CI's scrollbars | 🟢 | T4-9's follow-up (maintainer) | Done 2026-12-12 (maintainer): the schedule stays. 2026-12-11's run started at 19:32 UTC, about 16 h late, and its `e2e (macos-latest)` job ran and passed in about 10 min, so a late night still tests `main`; a night GitHub drops runs again the next | |
| T4-13 | `pnpm ci:report` runs its macOS and Linux steps one after the other, as the e2e tests are timing-sensitive. Overlap the Linux container's `pnpm check` with macOS's install and `pnpm check`, then run the macOS e2e suite alone once Linux has finished: about 1.5–2 min saved a gate (Linux about 1.5–2 min, macOS 3–5 min) | 🟢 | T5-27's gate (maintainer, 2026-12-12) | Done 2026-12-12, #111: `pnpm ci:report` runs Linux's build, install and `pnpm check` beside macOS's install and `pnpm check`, then macOS's `pnpm e2e` alone once Linux has finished; a run that throws is posted as `error`. The fourth batch's train gate was its first real run | |
| T4-14 | Real-git unit tests sit at vitest's 5000 ms default in `pnpm ci:report`'s x64-emulated Linux container when the machine is loaded: on 2026-12-12 T5-34's gate (6fc1120) timed out twice in `src/main/plans/service.test.ts` (*reads every plan of a repo … keyed one live*, sprint 5.13), once beside `src/main/api/action-tools.test.ts` (*remove_worktrees*), while another real-git test took 4750 ms; the macOS run passed both times. T5-34 (#93) gave those two files' git tests `{ timeout: 30_000 }`, as `src/main/batch/service.test.ts` has; the other real-git test files still run on the default | 🟢 | T5-34's gate (maintainer, 2026-12-12) | Done 2026-12-12, #101: `useTempRepo` sets its file's test and hook timeouts to 30 s (`vi.setConfig`), so every real-git test file has them, new ones too; checked by a throwaway 6 s test that passes with it and fails without, and a file without `useTempRepo` keeps 5 s. The four files' own `GIT_TESTS` are now redundant (T4-18) | |
| T4-15 | Make the README and guide ready for strangers before v0.5.0: the README's opening and quick start (install, the *Workflow plugin*, a first batch run by a lead), `docs/guide.md` read through as a newcomer and fixed where it assumes this repo's history, and the screenshots retaken with *Plans* and a lead's card (`pnpm screenshots`) | 🟢 | the third batch of 2026-12-12 (maintainer) | Done 2026-12-12, #103: the README's opening and a quick start from install to a first batch (*Workflow plugin*, a plan, `/canopy:batch`, the train); `docs/guide.md` read as a newcomer (full contents, demo-repo examples, `/canopy:batch`, T5-45 and T5-46 brought in); every screenshot retaken, with a new `plans.png` of a lead's card and its workers; `pnpm screenshots` running again | |
| T4-16 | Release v0.5.0 once the third batch of 2026-12-12 and its manual checks are done: the version bumped, `pnpm screenshots` run and its images checked (it had stopped working on `main` unseen until T4-15), the Release workflow's dry run on `main` (the Intel build and the Linux AppImage), the `v0.5.0` tag, the draft release read and published, and a build downloaded in a browser and opened from the Finder (CLAUDE.md → *Toolchain*) | 🟢 | the third batch of 2026-12-12 (maintainer) | Done: v0.5.0 published 2026-12-13 with hand-written notes (a lead's batch merged as a train, semi-auto, Canopy's own session, asks confirmed in the window, trusted setup scripts, the resizable sidebar, first-run checks; T5-94, T5-95 and #70 as known issues). Before the tag: the README's screenshots rerun, the version 0.5.0, and the Release workflow's dry run and CI's macOS e2e on `main`. Their first runs were red on a test that lost its race on GitHub's runners (T4-29, #143); in the second, the dry run was green and CI's e2e red on a semi-auto timing race (T5-95), and the maintainer tagged with it known. The tag's run passed and drafted the release; a browser download opened from the Finder (maintainer). The same commit's tests ran three times that evening: sprint 4.4 | |
| T4-17 | `src/main/agents/claude/index.test.ts` › *stays a finished turn when the registry ends it just before a Stop that lists only the watch* failed once in `pnpm check` while the third batch of 2026-12-12's other workers were testing (expected `[working, turn_ended]`, got `[working]`); it passed three runs alone and the full rerun | 🟢 | T4-15's check (2026-12-12) | Done 2026-12-12, #112: the test waits for the `busy` baseline read and the turn end (a pass-through spy on the real registry read), with every read 40 ms late so each run meets the slow read: the old test failed 5 of 5 that way, the new one passed 10 of 10 | |
| T4-18 | After T4-14, the four real-git test files' own `GIT_TESTS` timeouts (`plans/service`, `batch/service`, `batch/train`, `api/action-tools` tests) are redundant, and `docs/workflow.md` → *batch*'s rerun of the Linux half on real-git timeouts may no longer be needed | 🟢 | T4-14 (2026-12-12) | Done 2026-12-12, #112: the four files' own 30 s dropped (`useTempRepo`'s reaches tests at a file's top and in a `describe`); `docs/workflow.md` → *batch*: the Linux rerun stays, once, and a second timeout is a failure with a task row | |
| T4-19 | A security pass before v0.5.0. It's a review with no code edits of what a stranger runs: the session API's socket and secret (ADR 0021), the window's IPC path checks (ADRs 0013, 0014), the setup script and an ask's first command (ADR 0015), and worktree removal (ADR 0005). Each finding goes to the batch's lead as a row. A serious one goes straight to the maintainer and stays out of the public repo until it's fixed | 🟢 | the fourth batch of 2026-12-12 (maintainer) | Done 2026-12-12, a review on `main` (e3c0dc8) with no code change: nothing serious (no other local user and no repo content can run code, read files or reach the network without the user acting); the socket, secret, IPC sender checks and git argument checks hold. Six follow-ups: T5-60 to T5-64, T4-22 | |
| T4-20 | Update the dependencies before v0.5.0: Electron 45.6.1 → 45.7.0, `@playwright/test` 1.65 → 1.66, and the patch releases of `vite`, `eslint` and `typescript-eslint`. No major versions (TypeScript 7 and `@types/node` 26 wait). Only `package.json` and `pnpm-lock.yaml` change | 🟢 | the fourth batch of 2026-12-12 (maintainer) | Done 2026-12-12, #114: Electron 45.7.0, `@playwright/test` 1.66, vite 8.4.2, eslint 10.17, typescript-eslint 8.75 (their newest non-major releases); `pnpm check` and the full `pnpm e2e` pass | |
| T4-21 | Run the fourth batch of 2026-12-12's manual checks once the whole batch is on `main`, in one `pnpm dist` build of it, prepared, walked and then verified (CLAUDE.md → *Working together*), with its own data folder. **T4-20:** the build opens from the Finder, reports Electron 45.7.0, and a session's terminal and *Files* work as before. **4.3:** (a) launched with an empty data folder, the pane *Welcome to Canopy* lists four checks, all ✓ (Claude Code installed with its version, signed in, git, GitHub CLI (optional)), *All set.*, *Check again* and *User guide*; (b) launched from a terminal with `env PATH=$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin SHELL=/usr/bin/false CANOPY_USER_DATA_DIR=<new folder> <the build's executable>`, the `gh` row shows a yellow mark, *Not found on your PATH* and `brew install gh` with a *Copy* that copies it; (c) *Add repository…* turns the pane to *Click + beside a repository…*, and + starts a session that shows Claude's folder-trust prompt in a new folder. **T5-56:** in a throwaway repo under `canopy-e1/` with a bare `origin`, a task branch pushed, merged into `origin/main` and fetched: a session's `remove_worktree` shows *Also delete the branch* and *Also delete its copy on origin* (only while `origin` has it at the merged commit), both unticked; ticking only the second removes the folder, keeps the local branch, and `git ls-remote origin` no longer lists it; with `remove_worktrees` on two branches, only the row ticked leaves `origin`. **T5-57:** a lead's batch of two merged gets no *merged (n of m)* notice, only one *Train merged as tested*. **T5-59:** with a closed lead whose batch is all merged, another session's `start_sessions` for a plan item makes it the lead and its branch joins; with a running lead, the outcome says it joined no batch and why; `train` `adopt` on that branch makes it batched and its session is told. **T5-55:** a `start_sessions` of two entries runs each first command. T4-13, T4-17, T4-18 and T4-19 have none: the train's gate ran T4-13's `ci:report` | 🟢 | the fourth batch of 2026-12-12 (lead) | Done 2026-12-13 on a `pnpm dist` build of `main` (941e904): every check passes. T4-20: Electron 45.7.0 in the build's framework, terminal, *Files* and the shell work; launched from a terminal with its own data folder rather than the Finder, which would share the installed Canopy's (a stranger's Finder open is T4-16's release check). 4.3 (a), (b), (c) as written. T5-55: both first commands sent 8 s after start, as the setup script passed. T5-57: one *Train merged as tested*, no per-branch notice. T5-56: against a GitHub `origin`; one removal with only the origin tick kept the local branch and deleted the copy, and of two rows only the ticked one's copy left. T5-59: the closed lead gave way ("…closed with nothing of its batch left to merge"), the next start said "it joined no batch: Session 2 leads this repo's batch…", and `adopt` batched the branch and told its session. Follow-ups T5-71 to T5-76 | |
| T4-22 | `shellEnv` (the shells and the setup script, `src/main/shells.ts`) keeps an inherited `CANOPY_API_SOCKET`, `CANOPY_API_SECRET` and `CANOPY_USER_STATUSLINE`, which `claudeEnv` drops: a Canopy started inside a Canopy session hands the outer session's API identity to its shells | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #118: `shellEnv` drops an inherited `CANOPY_API_SOCKET`, `CANOPY_API_SECRET` and `CANOPY_USER_STATUSLINE`, as `claudeEnv` does; its test fails with the fix taken out | |
| T4-23 | *Start*'s "Couldn't find `claude` on your PATH" shows its backticks as typed (`src/main/sessions.ts`) | 🟢 | sprint 4.3 (2026-12-12) | Done 2026-12-13, #118: the message reads "Couldn't find claude on your PATH. Is Claude Code installed?", with no backticks | |
| T4-24 | `src/main/worktree-local-files.test.ts` (T5-45) still sets its own 30 s (`GIT = { timeout: 30_000 }`) beside `useTempRepo`, which T4-18 dropped from the four other real-git files | 🟢 | the fourth batch of 2026-12-12 (T4-17) | Done 2026-12-13, #118: `GIT = { timeout: 30_000 }` dropped; `useTempRepo` alone sets the timeouts | |
| T4-25 | Run the hardening batch of 2026-12-13's manual checks once the whole batch is on `main`, in one `pnpm dist` build of it, prepared, walked and then verified, each session's transcript read with `pnpm transcript` (CLAUDE.md → *Working together*). **T4-22:** in the built app launched from inside a Canopy session, a session's *Shell* tab shows no `CANOPY_API_SOCKET`, `CANOPY_API_SECRET` or `CANOPY_USER_STATUSLINE` in `env`. **T4-23:** with `claude` off the PATH, *Start* says it can't find it, with no backticks. **T5-62:** in a throwaway repo under `canopy-e1/` with a committed link `g` to `.git`, *Files* shows `g` as a link it doesn't follow, which won't expand; a new file named `.GIT/config` is refused; a session's `show` of `g/config` is refused. **T5-60:** `remove_worktree` of a worktree with a `--skip-worktree` edit is refused, naming the file. **T5-61:** a file written in a worktree while its removal ask waits: *Confirm* ends the session, then refuses with the reason, and the folder stays. **T5-63:** a repo's setup script turned on, then edited: *Start* on a task shows "⚠ setup changed" on the card, the *Setup* tab opens on the diff, and Claude waits; *Run once* runs it and the next start asks again; *Trust this version* runs it and the next start runs with no ask; *Skip* shows "Setup · skipped" and Claude starts with the command typed, not sent. **T1-18:** a session in a new repo Claude Code never trusted, in one stable folder under `canopy-e1/`: the trust prompt shows and the light is *Needs you* within about 0.5 s; *Yes, I trust this folder* turns it *Idle*; in a second such repo, *No, exit* ends the session. **T5-74:** `pnpm transcript <data folder> --last 5` after the walk lists each session of its `sessions.json`, and one left on an ask shows its ⏸ line | 🟢 | the hardening batch of 2026-12-13 | Done 2026-12-13 on a `pnpm dist` build of `main` (50a326e): every check passes. T4-22: the Shell tab's zsh had no `CANOPY_` variable, though the build was launched from a Canopy session. T5-62: `show` refused `g/config` and `.GIT/config`, and nothing was written into `.git`. T5-60: refused at once, naming `README.md`. T5-61: *Confirm* ended the race-check session, then refused on `late.txt`, the folder kept. T5-63: v1 ran with no ask; a changed script asked with its diff; *Run once* ran it without trusting it; *Skip* trusted nothing; *Trust this version* saved the new text, and the next start ran with no ask. T1-18: *Needs you* at the trust prompt, `trust-a` trusted on *Yes*, `trust-b` not on *No, exit*. T4-23: the message with no backticks, once `claude` was off both the PATH and the login shell's (`SHELL=/bin/sh`: Canopy asks the login shell, sprint 4.1). T5-74: `pnpm transcript` listed the saved session with its ⏸ question. Follow-up T5-81 | |
| T4-26 | Run the second batch of 2026-12-13's manual checks once the whole batch is on `main`, in one `pnpm dist` build of it, prepared, walked and then verified, each session's transcript read with `pnpm transcript` (CLAUDE.md → *Working together*), in throwaway repos under `canopy-e1/` with a bare `origin` and a data folder of their own. **5.24:** a lead's `train` `adopt` of a branch started outside its batch, with a boundary and `after`, shows the ask with both; *Decline* leaves it a train of one with an empty *Messages* tab; a second ask, confirmed, lists it `batched` in its place, and its *Messages* tab shows the boundary and the four rules. The session whose `start_sessions` made it the lead shows *You are now this repo's lead*, and `batch` from a worker names it as `lead`. The lead ends two sessions a third waits on: the third gets nothing, and the lead's outcome names it. A cleanup removes a batched worktree at its base commit with its branch: `train` no longer lists it. A plan item whose branch `origin` still has, merged: with the tick the worker's first push goes through; without it the session is on `…-2` and *Plans* shows it on its item. **T5-80:** a train whose car's head moved past the build with its tree unchanged (a merge of `origin/main` in) merges with no *`main` moved … not by the train* notice, then *merged as tested*. **T5-77:** in a repo with `ln -s .git g` and `ln -s ../.git/config src/cfg`, *Files* shows both with the tooltip "A link into .git: not followed", and a click opens neither; a link outside the folder still says "A link to outside the session's folder: not followed"; *New file* `.GIT/x` shows "Nothing can go in .git." above the tree, and no file appears. **5.25:** a lead asks `start_sessions` for two items with long first commands: the pointer shows while another session is selected; *Show* lands on the lead's Claude tab with the ask docked, each first command readable to its end and no path from the maintainer's machine shown; *Confirm* starts both, and the pill and the dot go; a message from a session in another repo docks under its receiver with *Deliver*; 5.24's adopt ask (its boundary whole, under *Boundary*) and the start row's origin tick dock too; the start row's clash line sits behind its *Details*, and the tick's label names the merged copy. **T5-81:** a changed setup script's diff shows only in its own session's view: after a switch to another session it isn't there, and back in its own session it is, with *Run once*, *Trust this version* and *Skip*. | 🟢 | the second batch of 2026-12-13 (5.24, T5-77, 5.25) | Done 2026-12-13 on a `pnpm dist` build of `main` (5d9ac19), with a data folder of its own: every check passes. T5-77: both links into `.git` said "A link into .git: not followed" after a still hover, `ext` the outside text, and `.GIT/x` was refused. 5.25 and 5.24: the pointer, pill and dot showed and went on *Confirm*; each first command scrolled to its end with no path from the machine; the lead was told it leads, and a worker's `batch` named it. T5-80: the second car merged `origin/main` in after the first merged (its head moved, its tree the train's), and the lead got no *`main` moved* notice, only *merged as tested*. The origin tick deleted T1-5's merged copy and its first push went through; T1-6 started on `…-2`. The lead's end of T1-3 and T1-4 told the waiting T1-5 nothing and named it in the outcome; T1-3 removed with its branch left the batch, the lead told once. Adopt: a decline changed nothing and told the worker nothing; a confirm batched it after T1-5 and sent it the boundary and the four rules. A message from another repo docked with *Deliver*. T5-81: the changed setup's diff showed only in its own session's view. The first launch listed the repos by a `/var` path and its start failed: T5-85 | |
| T4-27 | Run the batch of 2026-12-13 (third)'s manual checks once the whole batch is on `main`, in one `pnpm dist` build of it, prepared, walked and then verified, each session's transcript read with `pnpm transcript` (CLAUDE.md → *Working together*), in throwaway repos under `canopy-e1/` with a bare `origin`, a plan and *Workflow plugin* on, and a data folder of their own, before T4-16. **T5-85:** with a data folder whose `repos.json` lists a repo by a `/var/folders/…` path, a session in a new worktree, from *New session* and from a plan item's *Start*, starts there; the worktree shows once in the sidebar with its session in its row and no gone row; a second session's `start_session` with `where: worktree` on that branch names the first in its *beside* line; a `remove_worktree` of it (merged and clean) lists the session under *Ends first*, ends it, removes the folder and leaves no gone row. **T5-82:** *Start* in *Plans* on a task whose branch `origin` has, merged, opens the menu (not a start) with "origin has … already, merged (at …)" and the tick, off; ticked, *Create and start* deletes `origin`'s copy, the session is on the plan's own name and its first push goes through; a task whose copy on `origin` is unmerged gets no tick and starts on `…-2`. **5.26:** with a setup script turned on and trusted, then changed, a batch of two shows ⚠ setup changed on both cards, and one *Trust this version* in either *Setup* tab runs both, the other card's mark going within 2 s; changed again, Settings → the repo → *Setup script* reads "Changed since you trusted it" with the diff, its *Trust this version* runs nothing and reads "Trusted", and a new worktree's setup then runs with no ask. **1.7:** the sidebar dragged to its narrowest during a batch shows every session's light, name (at least five letters), context % and merge label; a card's right-click menu has *Stop*, *New session* and *Hold*; a quit and relaunch keeps the width; a double-click on the border brings back 240 px with the worktree headings; at 240 px an asking card shows its whole name with a red dot. **7.3:** Canopy's card is pinned and running within 10 s, after a folder-trust prompt answered once in its card on its first start; after a quit and relaunch it resumes the same conversation with no click and no prompt; asked to run a batch of two tasks in the throwaway repo, one *Confirm* starts the lead in the repo's folder with `/canopy:batch`, and the lead's one *Confirm* starts the two workers, with no Enter; asked again while that lead runs, it messages the lead, or its start ask's row names the running lead. **7.6:** a lead starts a batch of two with *Semi-auto for this batch* ticked in the amber band: one *Confirm*, the repo row's amber semi-auto chip, and "1 batch semi-auto · All to manual" in the sidebar; after the merge's yes, the lead's `remove_worktrees` runs with no *Confirm*, its done line under the lead and "Semi-auto, no Confirm: …" in *Messages*; the same batch with the tick off asks to clean up; *All to manual* mid-batch makes the next cleanup ask wait, and Settings → General → Batches reads *Manual*; under 180 px the chip is an amber A and the line reads "All manual", both still working. **T5-28:** right-click a running card in a repo with `origin` and no branches: the menu shows. | 🟢 | the batch of 2026-12-13, third (lead) | Done 2026-12-13: walked in one `pnpm dist` build of `main` (57eeef6), 32 steps on a walk page, 25 passed, 5 failed, 2 skipped. Passed: 7.3 (Canopy's card running and resumed, a lead started with one *Confirm*, the running lead messaged both ways), 7.6 (the band, a semi-auto cleanup with no *Confirm*, the chip and line, the pre-set, *All to manual*), 5.26 (one trust runs both tabs; the settings page trusts and runs nothing; new worktrees then run with no ask), 1.7 (150 px compact look, its menu, width kept, double-click, the red dot), T5-82 (all three), T5-85 for *New session* and Plans' *Start*, *beside* and *Ends first*. Failed: T5-28 (no menu with no batch), T5-89 (a removed worktree's group stays, *folder gone*), T5-92 (a lead's `start_sessions` worktrees shown twice), and T5-93 (a done batch's lead stays the lead unnamed, so Canopy's session started a second lead) at two steps | |
| T4-28 | Run the fourth batch of 2026-12-13's manual checks once the whole batch is on `main`, in one `pnpm dist` build of it, on a walk page, prepared, walked and then verified, each session's transcript read, in a throwaway repo under `canopy-e1/` listed by its `/var/folders` path with found worktrees *add*, a bare `origin`, a plan and *Workflow plugin* on, and a data folder of its own, before T4-16. **T5-92:** a lead's `start_sessions` makes two worktrees: each shows once, with its session in its row, and no struck heading; a `start_session` with `where: worktree` on one branch joins that row. **T5-89:** its `remove_worktree` (merged, clean) takes the heading and the ended cards from the sidebar, with no refresh, confirmed and semi-auto. **T5-93:** a batch of one, merged and its worktree and branch removed: the lead hears *Your batch is done: you are no longer this repo's lead…*, the log says *This batch is done: <lead> is no longer this repo's lead.*, and its card loses the lead mark; then another session starts a plan item, and its ask shows the *Semi-auto* band, and on *Confirm* it becomes the lead and its worker joins its batch; asked for a batch then, Canopy's session starts that lead. **T5-91:** a lead closed with a branch still in its batch and removed from the list, then another session starts an item: the log shows only *<new> is now this repo's lead*. **T5-28 and T5-93's widening:** in a repo with a bare `origin` and only a session on `main`, right-click its running card at 240 px: *Make this the repo's lead*; picked, the session hears *You are now this repo's lead*, the log notes it, its card shows the lead mark and its menu offers *No lead*; below 180 px the compact menu has the item; a task started from that lead joins its batch | 🟢 | the batch of 2026-12-13, fourth (lead) | Done 2026-12-13: walked in one `pnpm dist` build of `main` (`934abae`) on a walk page, 18 steps, all passed. T5-28 and the widening: a lead taken from the card menu before any batch, its mark, *No lead* and the compact menu. T5-92: each asked worktree listed once in its `/var` spelling, a *beside* session joining its row. T5-89: a semi-auto and a confirmed removal each took the worktrees and their ended sessions at once. T5-93: two batches' leads each heard *Your batch is done…* with the log's line, semi-auto and manual; Canopy's session then started the next lead, whose start showed the band and whose workers joined its batch. T5-91: a takeover from a removed lead logged only *now this repo's lead*; the *lead is gone* line came at the removal itself, true then, with a branch still in the batch | |
| T4-29 | `e2e/plans.spec.ts`'s *a plan opened before the saved repos load* fails on GitHub's macOS runners (the v0.5.0 dry runs, and every nightly since at least 2026-12-13): with no `TERM`, main takes the login shell's PATH, whose `path_helper` puts the real `git` ahead of the test's slow one, so the race never happens | 🟢 | T4-16's dry runs (2026-12-13) | Done 2026-12-13, #143: the test launches Canopy with `TERM` set, as `e2e/issues.spec.ts` does; run with `TERM` unset, it failed without the fix and passes with it | |
| T4-30 | Run the fifth batch of 2026-12-13's manual checks once the whole batch is on `main`, in one `pnpm dist` build of it, on a walk page, prepared, walked and then verified, each session's transcript read, in a throwaway repo under `canopy-e1/` with a bare `origin`, a plan and a data folder of its own. **T5-87:** a worktree holding `.venv/`, `.ruff_cache/` and `.mypy_cache/` is removed by one cleanup ask with no extra ask. **T5-88:** a merged branch already deleted on `origin` reads "already gone on origin" in the cleanup's outcome, not as a failure. **T5-90:** with a repo's settings page open, *Trust this version* in a worktree's *Setup* tab shows on the page at once. **T5-95:** a semi-auto lead ends a worker's session, then removes its worktree with no *Confirm*. **T5-86:** what its worker found, as its end message says. **T5-66:** `pnpm e1 checks --only` the new `gh` telemetry check passes. **4.4:** after its merge, the push's CI run on `main` stops at once, naming the gated tree (P3); the next release is one tag run (P1). Final text from each worker's manual check at the batch's close | ⚪ | the fifth batch of 2026-12-13 | Walk it once the batch is on `main` | |

### 5 — Plans

From the [plans brief](research/briefs/plans-design-brief.md): 5.1 plans view, 5.2 start from a plan item, 5.3 the
workflow as a per-repo plugin, 5.4 the session API, in that order.

| Sprint | Status | Focus |
|---|---|---|
| [5.1 plans-view](sprints/phase-5/sprint-5.1-plans-view.md) | 🟢 | A read-only view of each repo's plan across its open branches; the plan format and ADR 0018; *Plan source* per repo |
| [5.2 start-from-plan](sprints/phase-5/sprint-5.2-start-from-plan.md) | 🟢 | *Start* on a sprint or task row, or a right-click menu of places: a session in a new worktree on the plan's branch name (an existing branch checked out), the worktree on it or the repo's folder, its prompt typed once Claude is ready, never sent; *Sprints/Tasks start in* in Settings; a per-repo setup script in a *Setup* tab of each new worktree; `ready-after-trust` in `pnpm e1 checks` |
| [5.3 workflow-plugin](sprints/phase-5/sprint-5.3-workflow-plugin.md) | 🟢 | The workflow as a generic plugin named `canopy`, its steps as skills (`/canopy:sprint-start`), shipped in Canopy and turned on per repo with `--plugin-dir`; its trial and e1 checks |
| [5.5 task-start](sprints/phase-5/sprint-5.5-task-start.md) | 🟢 | *Start* on a task types `/task start <id>` (or `/canopy:task start <id>`, or an uncut fallback in a repo without the workflow); the new step reads the row, marks it 🟡, runs `/worktree`'s overlap check and offers a sprint when the task is bigger; worktree folders named from the item's id; slugs without trailing filler words |
| [5.4 session-api](sprints/phase-5/sprint-5.4-session-api.md) | 🟢 | The session API, read-only: an MCP server in every Canopy session (sessions, repos, plans across repos), sessions named `<repo>-<id>`, the inbox learned at `SessionStart`; an ADR ([sessions brief](research/briefs/sessions-design-brief.md)) |
| [5.8 issues](sprints/phase-5/sprint-5.8-issues.md) | 🟢 | Open GitHub and GitLab issues in *Plans* through `gh` and `glab`, per repo and off by default; rows and issues linked both ways; *Add to plan*; `/task add #<n>` fills the row; an ADR ([issues brief](research/briefs/issues-design-brief.md)) |
| [5.9 plan-init](sprints/phase-5/sprint-5.9-plan-init.md) | 🟢 | `/canopy:plan-init` drafts a first roadmap from what a repo has, asks before writing, commits nothing; *Start a plan* in *Plans* for a repo with none |
| [5.6 messages](sprints/phase-5/sprint-5.6-messages.md) | 🟢 | Messages between sessions through Canopy: the `message` tool, delivery to the inbox, the same-repo / other-repo rule, the hold during a prompt, the queue and its question on reopen, a per-repo log, the card's mark; `SendMessage` denied per session; ADR 0022 ([sessions brief](research/briefs/sessions-design-brief.md)) |
| [5.10 message-names](sprints/phase-5/sprint-5.10-message-names.md) | 🟢 | One name for a session with none, shared by main and the window; a reply line that gives the sender's id; a session's *Messages* tab with only its messages, as a chat; the repo row's ✉ keeps the repo's log (T5-13) |
| [5.7 merge-order](sprints/phase-5/sprint-5.7-merge-order.md) | 🟢 | A batch's merge order kept by Canopy, worked out as the branches go; *clear* and *merged* notices; waiting marks; a hold and a put-ahead; the close steps fetch after a merge ([sessions brief](research/briefs/sessions-design-brief.md), decision 9 amended) |
| [5.11 session-actions](sprints/phase-5/sprint-5.11-session-actions.md) | 🟢 | Session requests confirmed in the window: `start_session`, `remove_worktree` (safe case only), `end_session`; `show` and `rename_session` |
| [5.14 session-names](sprints/phase-5/sprint-5.14-session-names.md) | 🟢 | Split from 5.11: sessions in worktrees named after their work; labels only from the user's prompt; a session in each added worktree |
| [5.12 batch-coordination](sprints/phase-5/sprint-5.12-batch-coordination.md) | 🟢 | Ownership warnings from each sprint's `touches`; a lead session for a repo's notices, picked from its card; a *`main` moved* notice |
| [5.13 plans-several](sprints/phase-5/sprint-5.13-plans-several.md) | 🟢 | Several roadmaps per repo, a key per extra plan; *Plans*, *Start*, the session API and the workflow plugin across them (#53) |
| [5.15 deep-ids](sprints/phase-5/sprint-5.15-deep-ids.md) | 🟢 | Sprint ids with further levels (`2.4.1`): read, nested under their parent in *Plans*, started and tracked like any sprint (#65) |
| [5.17 coordinated-start](sprints/phase-5/sprint-5.17-coordinated-start.md) | 🟢 | Manual mode's one ask per batch: `start_sessions`, `remove_worktrees` and `end_sessions`, each row ticked in one *Confirm*; first commands sent from an ask after `whenReady` and a passed setup, with a notice to the asker when not; *Start* in *Plans* still typed; the *Setup* tab out of the way with a card mark; one folder rule; `pnpm e1 checks`' `prompt-sent`; ADRs 0009 and 0021 amended. After 5.12 |
| [5.16 one-workflow](sprints/phase-5/sprint-5.16-one-workflow.md) | 🟢 | `.claude/commands/` gone; this repo runs the plugin's skills through *Workflow plugin*; this repo's own rules in `docs/workflow.md`, one section per skill, which `conventions.md` learns to follow from `CLAUDE.md`; generic lessons into the skills, by a ledger. After 5.12 and 5.15 |
| [5.18 batch-flow](sprints/phase-5/sprint-5.18-batch-flow.md) | 🟢 | From the [batch-flow brief](research/briefs/batch-flow-design-brief.md), (A): a batch merges as a train, gated once by the lead and merged in order with its tree checked; notices to the session that acts on them; three asks a batch; a `batch` skill; a worker's close in a batch; T5-33, T5-36, T5-42; ADR 0024 |
| [5.21 prompt-argument](sprints/phase-5/sprint-5.21-prompt-argument.md) | 🟢 | An ask's first command as `claude`'s prompt argument, not typed (T5-50) (#105) |
| [5.22 lead-branch](sprints/phase-5/sprint-5.22-lead-branch.md) | 🟢 | The lead's plan branch in its train from any worktree; no session in a found worktree; a gate report withdrawn (T5-51, T5-52, T5-48) (#104) |
| [5.23 skills-restore](sprints/phase-5/sprint-5.23-skills-restore.md) | 🟢 | The skills' weakened details back; workers commit and push on the start's *Confirm*; a batch's skill checks placed (T5-44, T5-47, T5-49) (#102) |
| [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) | 🟢 | `adopt` as an ask with a boundary; who leads; quieter notices; a deleted branch leaves the train; a start checks origin; the batch skill's lessons (T5-69, T5-70, T5-71, T5-72, T5-73, T5-76) + T5-80: a train car that merged `main` in merges with no *`main` moved* notice (#126) |
| [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) | 🟢 | Asks, held and queued messages docked under the session they're for, in a *CANOPY* frame; trimmed text; first commands whole (T5-75, T5-64) + T5-81: a changed setup script's diff hides with its session (#125) |
| [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) | 🟢 | One *Trust this version* answers every waiting setup ask for the same text; a changed setup script shown and trusted in the repo's settings; T5-84, T5-79 |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T5-1 | Run 5.1's manual checks once it and the sprints beside it are on `main`: turn *Plan source* on for this repo and compare the *Plans* view with `docs/roadmap.md`, and each open sprint or task branch's rows over it; with a Claude session editing the roadmap in a worktree, see the view follow the edit without a commit; switch to another session and back, and open and leave *Settings* and *Usage*: the view keeps its repo, scroll and folded sprints | 🟢 | sprint 5.1 close | Done 2026-12-07 on `main` (maintainer), except a branch's rows over main's and the view following an uncommitted edit in a worktree: not run by hand (tested in `e2e/` and `service.test.ts`). A problem the maintainer meets in daily use becomes a task | |
| T5-2 | Run 5.3's manual checks once it's on `main`: in a throwaway repo with a plan in the format and *Workflow plugin* on, `/canopy:task add …` adds a row the *Plans* view shows within 2 s and `/canopy:sprint-plan` writes a sprint file it reads with no "couldn't read" rows; with it off, a new session has no `canopy:` skills; a session in this repo (off) still runs its own commands | 🟢 | sprint 5.3 (maintainer) | Done 2026-12-08 on `main`: every check passed (maintainer) | |
| T5-3 | Run 5.2's manual checks once it's on `main`: in this repo's *Plans* view, *Start* on a planned sprint makes a worktree on `sprint-<id>-<slug>` with `/sprint-start <id>` typed once the trust prompt is answered, within 10 s, and Enter opens the sprint; a task's *Start* with *Tasks start in* set to each of the three choices; with a setup script on (`pnpm install` and the `.env` links `/worktree` makes), a new worktree's *Setup* tab installs and ends with 0 while Claude waits with its prompt typed; switch sessions and back, and open and leave *Settings*: *Show session* stays right | 🟢 | sprint 5.2 (maintainer) | Run 2026-12-08 in part (maintainer): *Start* on a task (T1-11) made its worktree on its branch and a session there with the prompt typed and not sent, and switching sessions and *Settings* kept *Show session* right. Finished 2026-12-09 (maintainer): *Start* on a planned sprint, *Tasks start in* set to each choice, and the setup script. Found T5-5 and T5-6 | |
| T5-4 | `e2e/plans.spec.ts`'s start-from-plan test timed out once (2026-12-08, about one run in ten, locally) waiting for sprint 1.3's row as *Plans* first opened, with a prewritten repos file; every other run passed | 🟢 | sprint 5.2 Log (maintainer) | Done 2026-12-12, #101: the cause was main's first `plans()` answer coming before the repos file loaded (the load runs git per repo): no repo, and before sprint 5.12 nothing read it again with the window hidden; 5.12's live check of a repo not read yet fixed it in passing. Trial: 60 launches with main's answer logged, an empty first answer in 14 of 20 three-repo runs, each followed by the plan within 2 s. A new e2e test forces the race (a `git` first on PATH holds the load 5 s) and fails without 5.12's step | |
| T5-5 | *Start* in the *Plans* view shows nothing while it works: the few seconds it takes to make a worktree and start a session pass with no sign the click was taken (T5-3). The *New session* dialog's button already says *Creating…* | 🟢 | T5-3 (maintainer) | Done 2026-12-08, #33: a row's *Start* is a disabled *Starting…* with a spinner until the session shows or the start fails, every other *Start* and right-click waiting; the right-click menu says *Starting…*; a failure shows on the row, or in the menu when chosen there. e2e holds `git worktree add` in a `post-checkout` hook and asserts the busy state in the DOM | |
| T5-6 | *Start* on a task types `Work on <id>: <its text>`, cut at 200 characters (`startPrompt`, `src/main/plans/start.ts`), so Claude gets part of the task and none of its *Next step*; nothing marks the row 🟡, which `/task close` requires; nobody weighs whether it's a sprint; nothing checks the other open work, as `/worktree` does; and its worktree is named apart from `/worktree`'s, with a slug cut mid-title (`../<repo>-task-t1-11-make-pnpm-e1-watch-the` where `/worktree` makes `../<repo>-t1-11`) (T5-3) | 🟢 sprint 5.5 | T5-3 (maintainer) | [5.5 task-start](sprints/phase-5/sprint-5.5-task-start.md) | |
| T5-7 | The *Plans* view's tasks show the done and dropped ones too, folded under a toggle as done sprints are (today `openTasks` keeps only ⚪, 🟡 and ⏸) | 🟢 | maintainer | Done 2026-12-09, #38: a "N done or dropped" toggle folds them, as done sprints fold; a row a branch changed stays out of the fold. The race the e2e step met is T5-8 | |
| T5-8 | *Plans* can miss an edit to the plan: in `src/main/plans/service.ts`, `#readAll` takes the files' signatures after reading the plan, so an edit landing in between is stored with its new signature over the old rows, and the 1 s live check never rereads it. Found by T5-7 (2026-12-09): `e2e/plans.spec.ts`'s "shows within 2 s" step failed 2 of ~10 runs when steps ran before the edit. May also explain T5-4 | 🟢 | T5-7 (maintainer) | Done 2026-12-09, #46: each live file's signature is taken before the read, and a file first seen in a read and written since it began is kept unsettled, so the next live check reads it again; two unit tests edit the roadmap during a read and fail without the fix, and `e2e/plans.spec.ts` passed 25 loop runs before the fix and 25 after. T5-4 is not this race and stays open | |
| T5-9 | Run 5.8's manual checks once it's on `main`: this repo with *Issues* on lists what GitHub lists, and a closed issue a row names shows closed after a refresh; a GitLab repo lists what GitLab lists; *Add to plan* then Enter fills a row from the issue with *Source* `#<n>`, and the issue then shows "→ <id>"; a host `gh` or `glab` isn't logged in to shows the fixing command, no dialog | 🟢 | sprint 5.8 (maintainer) | Done 2026-12-09: checked on `main` by the maintainer: this repo's issues matched GitHub's, a closed issue a row named showed closed after *Refresh*, a self-hosted GitLab repo matched GitLab's, and *Add to plan* then Enter added a row with *Source* `#<n>` and the issue showed "→ <id>". The not-logged-in step wasn't run with the real `gh`; `e2e/issues.spec.ts`'s logged-out mode covers it | |
| T5-10 | Run 5.4's manual checks once it's on `main`: in a session Canopy started, ask Claude which other sessions are running and on which branches, and see it answer from the API with no permission prompt, matching the sidebar; ask it for another repo's plan, and see the rows match that repo's *Plans* view; start a sprint from *Plans*, and see its name in `/status` is `<repo>-<id>` | 🟢 | sprint 5.4 close (maintainer) | Done 2026-12-09: checked on `main` by the maintainer: a session answered which sessions run on which branches from the `canopy` server with no prompt, matching the sidebar; a session in another repo read this repo's plan, matching *Plans*; a sprint started from *Plans* was named `<repo>-<id>` in `/status` | |
| T5-11 | `e2e/session-api.spec.ts` is flaky on CI's macOS: on PR #44 (2026-12-09) line 130 expected the sprint session's light `working` and `api sessions` answered `turn ended`; 5.4's own PR had a failed run before its green one. The fake `claude`'s `work` sends `UserPromptSubmit` but never sets the registry `busy`, which the real one does within 0.11 s, so when starting the second session takes over 1 s the held idle (T1-6, `HELD_IDLE_MS`) rightly ends the first one's turn | 🟢 | T1-14's CI run (maintainer) | Done 2026-12-09, #45: the fake's `work` sets registry `busy` before its hook, the order of all 152 typed prompts in the saved E1 runs; `session-api.spec.ts` with a 1.5 s pause failed without it and passed with it. Follow-up for a later task: the fake's `prompt <text>` has the same missing `busy`, and its `done` leaves the registry `busy` after the turn | |
| T5-12 | Run 5.9's manual checks once it's on `main`: in a throwaway repo, *Start a plan* in *Plans*, turn the plugin on, press Enter and answer the questions: a `docs/roadmap.md` that the tab offers to turn on and then reads with no "couldn't read" rows, and nothing committed; in a repo with a plan, `/canopy:plan-init` refuses and points at `/canopy:task` | 🟢 | sprint 5.9 close (maintainer) | Done 2026-12-09: checked on `main` by the maintainer: in a throwaway repo, *Start a plan* offered to turn the plugin on, opened a session with `/canopy:plan-init` typed and not sent, and after its questions wrote a `docs/roadmap.md`, uncommitted, that *Plans* offered to turn on and read with no "couldn't read" rows; a second `/canopy:plan-init` there refused and pointed at `/canopy:task` | |
| T5-13 | An unnamed session has no name that main, the window and the message tool agree on (5.6's manual checks, 2026-12-09). (a) A message's reply address fails: the line *To answer, use Canopy's message tool with to "…"* gives the sender's name cleaned for the `from-name` attribute (`attribute()` in `src/main/agents/claude/inbox.ts`: anything but letters, digits, `.`, `_` and `-` becomes `-`), while the message tool (`find()` in `src/main/messages/center.ts`) accepts only a session's id or its exact name or label; a reply to `Tell-the-other-canopy-session-through-` was refused and went through only by id. (b) The *Messages* log, the sessions tool and the `from-name` call a session with no name or label `session-<8 hex>` (`displayName()` in `center.ts`), while the sidebar calls it *Session 2* (`sessionLabel()` in `model.ts`, numbered by the window). (c) The log has no headers or *From*/*To* labels, so which side sent is unclear. (d) A session's *Messages* tab shows its whole repo's log, as 5.6's spike chose; in use, a tab in a session reads as that session's own | 🟢 sprint 5.10 | sprint 5.6 manual checks (maintainer) | [5.10 message-names](sprints/phase-5/sprint-5.10-message-names.md) | |
| T5-14 | Run 5.10's manual checks once it's on `main`: in one repo, a session whose first prompt's label ends in `…` tells *Session 2* (no prompt yet) something and asks for an answer; *Session 2* answers by the reply line's `to` and it arrives, shown as *Message from @Session-2*; the sidebar, the log and the sessions tool all call it *Session 2*; each session's *Messages* tab shows only its own messages, as a chat, and the repo row's ✉ all of them | 🟢 | sprint 5.10 close (maintainer) | Done 2026-12-10: checked on `main` by the maintainer, in a dev Canopy beside their own with a fresh data folder: *Session 2*, never prompted, answered *Session 1* (a label ending in `…`) by the reply line's id with no refusal, shown as *Message from @Session-2*; the sidebar, the repo log and the sessions tool all called it *Session 2*; each session's *Messages* tab showed only its own messages as a chat, and the repo row's ✉ all of them | |
| T5-15 | `/canopy:plan-init` offers `/canopy:interview` first, before drafting a plan: recommended when the repo has little to plan from (the weather repo of 5.9's checks had a README and nothing else), offered every time (maintainer, 2026-12-10) | 🟢 | maintainer, after T5-12 | Done 2026-12-10, #59: `/canopy:plan-init` asks every time, before proposing, whether to interview first, recommending it when the repo has little to plan from; on a yes it follows the interview skill in the same session (maintainer, 2026-12-10) and drafts the plan from its brief (phases, `Done when`, `brief <section>` sources, Deferred with triggers); the interview's hand-off points at plan-init in a repo with no plan. A one-turn Haiku trial in a README-only repo recommended the interview. Manual check deferred to after the merge (maintainer): in a README-only repo, the interview, its brief, and a roadmap drafted from it, nothing committed. Checked on `main` 2026-12-10 (maintainer): in a README-only repo, *Start a plan* asked whether to interview first, recommending it, before proposing anything; the interview ran in the same session, wrote a brief, and the roadmap drafted from it was uncommitted and read by *Plans* with no "couldn't read" rows | |
| T5-16 | `/worktree` spends most of its machine time re-testing `main`: step 6 runs `pnpm check` in every new worktree, one after another. Measured from the coordinating session's run of 2026-12-10 (7 worktrees, 16 min from the ask to ready): `git worktree add`, the links and `pnpm install` for all 7 took 30 s, the seven `pnpm check` runs 4m09s, Claude's own turns about 1.5 min, and the rest was the maintainer's answers. A single worktree took 28–42 s, mostly the check | 🟢 | maintainer, 2026-12-10 | Done 2026-12-10, #66: step 6 of `/worktree` and of the plugin's worktree skill keeps only the clean-tree and branch checks | |
| T5-17 | A waiting session's card squeezes its context bar: 5.7's waiting mark (*waits on T1-1 to merge*, *needs `main`*; `waitingMark()` in `src/renderer/src/batch-view.ts`, drawn in `App.tsx`) sits on the card's second line before the context bar, which shrinks and loses its percentage and age. Found in 5.7's manual check on `main` (2026-12-10, maintainer) | 🟢 | sprint 5.7 manual checks (maintainer) | Done 2026-12-10, #68: the waiting mark on a third line of the card, shown only while the branch waits (variant A of four, picked from a static mockup; maintainer), so the bar keeps its % and age; code spans as code in the *Messages* tab and the repo log. The batch e2e checks the % and age stay in the card, and fails without the fix | |
| T5-18 | A *clear* notice is sent again when nothing about the branch changed: in 5.7's manual check on `main` (2026-12-10), T1-1 was told *Clear to merge* three times for the same head `9bda543`, the last right after the maintainer's *Put ahead* on T1-2, another branch, and one after a *Release* of its own hold. 5.7's plan sends each notice once per event | 🟢 | sprint 5.7 manual checks (maintainer) | Done 2026-12-10, #67: *clear* is told once per head, so a hold and its release, or another branch put ahead and back, send nothing again (maintainer: a release doesn't re-send; ADR 0023 amended). Unit tests and the batch e2e fail without the fix and pass with it | |
| T5-19 | Two running sessions of a repo can share a name: in 5.14's manual check on `main` (2026-12-11), the session Canopy started in T1-3's worktree and one the maintainer started there by hand were both `app-T1-3`, so another session's `message` to that name reached both (its Claude sent one to each id). `rename_session` refuses a name another running session in the repo has (5.11), but a name given in a worktree (5.14's P2) doesn't check | 🟢 | sprint 5.14 manual check (maintainer) | Done 2026-12-11, #74: a running session's name, on a start or a reopen, takes `-2`, `-3`… when another running session in the repo has it (`freeName`, from `rename_session`'s list); `message`'s refusal for a shared name lists the ids and branches. Not covered: two starts in one repo at the same instant | |
| T5-20 | A *merges after* on an item's id never clears once that item's session ends: on 2026-12-11 T2-21 declared it merges after `T2-33`, and after T2-33 merged (#75) and its worktree was removed, `batch` kept T2-21 *waiting on T2-33*, though its gate had passed with `main` in. `#resolve` in `src/main/batch/service.ts` finds a branch for an item only among the batch's branches, or for a sprint id through the plan's sprint rows; a task id such as `T2-33` resolves to nothing, so it stays unmet. A sprint id has the same hole while the main checkout lags `origin`: the plan is `keptPlan`, read from the main folder's files, so after 5.15 merged (#80) and its branch was deleted, 5.12 stayed *waiting on 5.15* with a green gate until its session dropped the declaration (the main checkout was still at 7d5d045). A declaration that names the branch (`task-t5-19-unique-names`) clears through `#refMerged` | 🟢 | coordinating session, 2026-12-11 (T2-21's and 5.12's merges) | Done 2026-12-11, #82: an item outside the batch resolves to its local and `origin` branches, each checked with `#refMerged`, and else is met when the plan as `origin/<default>` has it (`git show`, not the main folder's files) marks it 🟢 or ✖, for a branch deleted after its merge (maintainer, 2026-12-11). Two tests in `service.test.ts` fail without it. An item outside the batch whose branch has no commits of its own counts as merged, as a declared branch name already did | |
| T5-21 | Run 5.15's manual check once it's on `main`: in a throwaway repo under `canopy-e1/` with a plan that has `2.1`, `2.1.1` and `2.1.1.1` and *Workflow plugin* on, *Plans* shows them nested, with no problem rows; *Start* on `2.1.1` makes `sprint-2.1.1-<slug>`, and `/canopy:sprint-start 2.1.1` there passes its worktree-mode check and writes `sprint-2.1.1-<slug>.md` | 🟢 | sprint 5.15 close (maintainer) | Done 2026-12-11: in the build from `main` at 4a5c601, *Start* on `2.1.1` made `app-2.1.1` on `sprint-2.1.1-csv`, and `/canopy:sprint-start 2.1.1` passed its worktree check and wrote `sprint-2.1.1-csv.md`; the plan read the three levels with no problem rows (maintainer, checked by the coordinating session) | |
| T5-22 | Run 5.12's manual checks once it's on `main`: in a throwaway repo carrying `main`'s workflow, with Canopy's *Plan source* on, two sprint sessions in worktrees whose sprint files list different `touches`; one edits a file in the other's `touches` and is told once, naming that branch and its session, and a second edit of it tells nothing; a third session, made the repo's lead from its card's right-click menu (*Canopy's notices go here*), shows *📣 Canopy's notices come here* and gets the next merge's notice in place of the session it concerns; when it ends, the repo's log says so and notices go to each session again | 🟢 | sprint 5.12 close (maintainer; placed by the coordinating session) | Done 2026-12-11: in the same build, an edit of `farewell.txt` from 1.1 was told once, naming `sprint-1.2-farewell` and `app-1.2`; a lead picked from its card got 1.1's *merged* notice, naming 1.2's session and id, and 1.2 got none; when the lead ended, the log said so and *`main` moved* reached each session (maintainer, checked by the coordinating session from the message log). A first run never merged, as its steps left out a commit | |
| T5-23 | An unnamed lead goes by two names: in T5-22's check, the repo's log said notices "now go to Session 4 alone", while the *merged* notice was addressed to its label (*Merge sprint-1.1-greeting into main…*); the first lead was *Session 3* in one line and its label when it ended. The notice also reads "For 1.2 (`sprint-1.2-farewell`) (session `app-1.2`, …)", two parentheses in a row | 🟢 | maintainer, 2026-12-11 (T5-22's check) | Done 2026-12-11, #84: a session with no Canopy name is *Session N* for good (`shownName()`), its number saved in `sessions.json`, its label on the card's tooltip and still taken by `to` and `end_session`; a notice names its session in one parenthesis; ADR 0022 amended. Its look in a real run (a lead with a label, in the log and its notices) is left to the batch's manual checks with T5-24 | |
| T5-24 | Run 5.17's manual checks once 5.17, T5-23 and 5.16 are all on `main`, in one build of it, prepared, walked and then verified: a session asks for a batch of seven sessions in new worktrees, each with a first command, as one ask whose one *Confirm* gets seven sessions working with no Enter pressed and no *Setup* tab in the way; in a repo whose setup script fails, the prompt is typed and not sent, the *Setup* tab opens with its exit code, the card shows *setup failed*, and the asker (or the lead) is told; *Start* in *Plans* still types its command and waits for Enter; once the batch's branches merge, one `remove_worktrees` removes their worktrees, a dirty one refused by name first; the folders are named `<repo>-<id>` | 🟢 | maintainer, 2026-12-11 (sprint 5.17 close: deferred until the batch is on `main`) | Done 2026-12-11, in a throwaway repo and a build of `main` at `91cf822`: one `start_sessions` ask of seven, confirmed once, sent each first command with no Enter (all seven answered within 2 s); a setup that failed (exit code 3) left its command typed and not sent, marked the card and told the asker; `remove_worktrees` refused a dirty worktree by name, then removed six in one ask and ended their sessions; *Start* in *Plans* still typed its command and waited; a branch named by the format got its folder as `<repo>-<id>`. Also checked: T5-20 (a *merges after* on a task met once its branch is in `origin/main`, with its session removed and the main folder's plan still ⚪) and T5-23 (*Session N* in the lead line, one parenthesis in the *merged* notice, sent to the lead alone). Findings: T5-27 to T5-30 | |
| T5-25 | Run 5.16's manual checks with T5-24, in the same build of `main`, prepared, walked and then verified: with *Workflow plugin* on for this repo, a session Canopy starts runs `/canopy:sprint-resume`, which reads `docs/workflow.md` and names `pnpm ci:report` (first); `/canopy:task list` reads every open branch; `/canopy:commit-message` uses `CONTRIBUTING.md`'s prefixes; `/canopy:sprint-plan 9.1 trial` stops at its review with a `<phase>.<n>` id and no file written; *Start* on a task in *Plans* types `/canopy:task start <id>`; the maintainer reads `docs/workflow.md` and #85's ledger, and no rule they rely on is missing | 🟢 | maintainer, 2026-12-11 (sprint 5.16 close: deferred until the batch is on `main`) | Done 2026-12-11, with *Workflow plugin* on in a build of `main`: `/canopy:task list` read `docs/workflow.md` and every branch; `/canopy:commit-message` drafted a `roadmap:` message from `CONTRIBUTING.md` and committed nothing; `/canopy:sprint-plan 9.1 trial` took the `<phase>.<n>` id and wrote nothing; *Start* typed `/canopy:task start <id>` and the session ran it. The maintainer read `docs/workflow.md` and #85's ledger, with no rule missing. `/canopy:sprint-resume 5.16` met a closed sprint and stopped before reading `docs/workflow.md`: T5-31 | |
| T5-26 | `CLAUDE.md`'s rule *A sprint that changes a workflow skill runs its manual checks on the branch's copy* says "the maintainer's Canopy passes the main checkout's `plugin/`". That holds only for an unpackaged run (`pnpm dev`): a packaged Canopy passes the plugin bundled in its resources (`src/main/workflow-plugin.ts`), so its sessions run the skills of the build they came from, not `main`'s, until it is rebuilt | 🟢 | sprint 5.16 handoff (maintainer, 2026-12-11) | Done 2026-12-12: the rule says a session runs the skills of the Canopy that started it: a packaged Canopy's from its build until it is rebuilt, `pnpm dev`'s from the main checkout once pulled; a branch's are still checked with `claude --plugin-dir <worktree>/plugin` | |
| T5-27 | `start_sessions` (and `start_session`) take a `branch` but no plan item, and say nothing of the plan's branch names: asked for a session per task T1-1 to T1-7, a session passed `task/T1-1` to `task/T1-7`, so the branches stayed out of the batch (`merge_after` refused, no lead menu) and the folders were `app-task-T1-1`, not `<repo>-<id>` | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12, #87: `start_session` and each `start_sessions` entry take an `item` (`T1-3`, keyed `ops-T1-3`), whose branch and folder main names from the plan as *Start* does, so it joins the batch in `<repo>-<id>`; refused when not open, with a `branch`, or its branch already exists; the tools' descriptions and the `initialize` instructions say so. Unit tests and an e2e start from a real roadmap, each failing without it. Left out: checking out an item's existing branch with no worktree, and the started session's item in `sessions` | |
| T5-28 | A card's right-click menu, where the lead is picked, shows only in a repo with a batch, and otherwise nothing happens: a batch exists only once a session is on a `task-*` or `sprint-*` branch (`inBatch`), not for every repo with an `origin` as this row once said; T4-27's walk found it again | 🟢 | T5-24 check (maintainer, 2026-12-11); T4-27 (2026-12-13) | Done 2026-12-13, #138: main marks a listed repo with an `origin` remote (`Repo.origin`); the card menu (*Make this the repo's lead*, *No lead*) shows on every running card of such a repo, batch or not; `setCoordinator` takes a lead in a repo with an `origin` before its first batch. Unit tests of `cardMenu`, the origin flag and a lead with no batch; an e2e right-click; each fails with the fix out | |
| T5-29 | A worktree removal that also deletes the branch runs `git branch -d`, which compares with the main folder's checked-out branch: in the T5-24 check `task-t1-4-line-4` was in `origin/main`, the main folder lagged, and git refused ("not fully merged"), so the branch was kept | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12, #90: a ticked branch goes once its head is in `origin/<default>` and no worktree has it, by `git update-ref -d` on the checked head, whatever the main folder has checked out; one merged only by its pull request is kept, saying so; ADR 0021 amended. Manual check: T5-38 | |
| T5-30 | `/canopy:task start` compares a branch with the local default branch: in the T5-24 check, a worktree cut from `origin/main` read T1-4's merged commits as its own (`git log main..HEAD`, `main` lagging), called itself stacked on T1-4 and declared it merges after T1-4, already merged | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12, #89: `task` (`start` and `close`), `sprint-start` and `sprint-resume` compare with `origin/<default>` after a fetch, the local default only with no remote or when it is ahead (its unpushed commits named), diverged → ask; `task start` lists the branch's own commits and counts none already in `origin/<default>`. Gate passed on 416b8f2 (`ci:local (macOS)` 5m04s, `ci:local (Linux)` 2m13s). Follow-ups: T5-35 its manual check, deferred until the batch is on `main`; T5-36 the `worktree` skill | |
| T5-31 | Check that `/canopy:sprint-resume` reads `docs/workflow.md` (T5-25's first step): run on 5.16, closed, it stopped before reading the file, so the check didn't show it | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12 by the lead, on 5.18 still open: `/canopy:sprint-resume 5.18`, run once in its worktree with the branch's `plugin/` (Claude Code 2.1.346, read-only tools), read `conventions.md`, then `docs/workflow.md`'s *Every skill* and *batch*, and named `pnpm ci:report` and both `ci:local (macOS)` / `ci:local (Linux)` statuses. It said it read *sprint-close* too but read only that section's first lines, so it likely took the status names from `CLAUDE.md` | |
| T5-32 | `start_session` and `start_sessions` with `where: worktree` start a second session in a worktree that already has one running: in the batch of 2026-12-12 each of five worktrees, already with a session, got another from one `start_sessions` ask, and two sessions in one folder can commit each other's files (`src/main/asks/start-session.ts` finds the worktree by its branch and checks for no session there) | 🟢 | batch of 2026-12-12 (maintainer) | Done 2026-12-12, #91: a `where: worktree` confirm names each session already running there (several in one folder stay allowed, maintainer), and `start_sessions` refuses two entries in one worktree; the `worktree` skill starts a batch in Canopy with one `start_sessions` call, an `item` each, not `git worktree add` and a second ask. Its manual check: T5-39 | |
| T5-33 | A batch branch whose only lead over `origin/<default>` is the local default branch's unpushed commits counts as seen ahead, so a PR that carries those commits marks it merged: in the batch of 2026-12-12, four task branches cut from an unpushed `main` (`32ec74d`), none with a commit of its own, read as merged once the plan PR #86 carried `32ec74d` in. Canopy sent false *merged* notices, met the *merges after* waiting on them, and keeps `merged` in each one's `told` (`src/main/batch/service.ts`), so their real merges send none | 🟢 | batch of 2026-12-12 (maintainer) | Done 2026-12-12, sprint 5.18 (#96): ahead only by a commit in neither `origin/<default>` nor the local default branch; `merged` leaves `told` when a merged branch moves ahead again. Count a branch as seen ahead only once it has commits that neither `origin/<default>` nor the local default branch has; clear `told`'s `merged` when a merged branch moves ahead again. A unit test of a branch cut from an unpushed default branch | |
| T5-34 | A session's header note *Another session is running in this folder; both edit the same files* is set once, when the session starts or reopens (`sharesFolder`, `src/renderer/src/model.ts`, from `runningIn`), and never updated: in the batch of 2026-12-12 it stayed on `canopy-T5-27-2` after the folder's other session ended, and a session already in a folder never gets it when a second joins | 🟢 | batch of 2026-12-12 (maintainer, from T5-27's session) | Done 2026-12-12, #93: the stored flag is gone; `sharesFolder(model, entry)` in `model.ts` works the note out from the sessions running now, so it clears when the other ends and shows on the first session when a second joins (a model test both ways, an e2e check). Its gate also gave the plans service's and `remove_worktrees`' real-git tests 30 s, which went over 5 s in `ci:report`'s emulated Linux container; the rest of the real-git tests are T4-14 | |
| T5-35 | Run T5-30's manual check once the batch is on `main`, prepared, walked and then verified: in a throwaway repo whose local `main` lags `origin/main` (a task merged on `origin/main` and not pulled), with a task and a sprint worktree cut from `origin/main`, `/canopy:task start` names no merged commit as its own and declares no merge after the merged task, and `/canopy:sprint-resume` lists only the sprint's own commit; once with the bundled skills to show the bug, once with `claude --plugin-dir <main checkout>/plugin` | ✖ folded into T5-40 | maintainer, 2026-12-12 (T5-30 close, #89: deferred until the batch is on `main`) | Rebuild the repo under `canopy-e1/origin-default` (a bare `origin`, T1-1 merged from a second clone, worktrees `-t1-2` and `-1.1` cut from `origin/main`), then the three steps | |
| T5-36 | The `worktree` skill still compares with the local default branch, as T5-30 fixed in `task`, `sprint-start` and `sprint-resume`: step 3's overlap check runs `git diff --stat <default>...<branch>`, and step 4 cuts each worktree outside Canopy with `git worktree add … <default>`, so a main folder that hasn't pulled gives merged work as open and new branches that lack it | 🟢 | T5-30 (maintainer, 2026-12-12) | Done 2026-12-12, sprint 5.18 (#96): `worktree` compares and cuts with `origin/<default>` after the fetch, and points to `/canopy:batch` inside Canopy. In `plugin/skills/worktree`, compare and cut with `origin/<default>` after the fetch step 1 already makes, the local default when it is ahead (its unpushed commits named) or there is no remote, as T5-30's skills say. Merges after T5-32, which rewrites the same file. `pnpm check` | |
| T5-37 | Run T5-27's manual check once the batch is on `main`, in one build of it, prepared, walked and then verified: in a throwaway repo under `canopy-e1/` with a plan of open tasks, a session asked to start a session for each of three of them calls `start_sessions` with `item`s, unprompted, not branch names of its own; the one ask shows *For T1-n: …* on each row; *Confirm* makes `<repo>-t1-n` on `task-t1-n-<slug>`, and `batch` lists each branch with its item; an item that's done is refused with its reason | ✖ folded into T5-40 | T5-27 close (maintainer: deferred until the batch is on `main`) | With the batch's other manual checks, in one build of `main` | |
| T5-38 | Run T5-29's manual check once the batch is on `main`, in one build of it, prepared, walked and then verified: in a throwaway repo under `canopy-e1/` whose main folder's `main` lags `origin/main`, with a task's branch merged on `origin/main`, a session's `remove_worktree` with *Also delete the branch* ticked removes the worktree and deletes the branch; a branch merged only by a squashed pull request (*Issues* on) is removed and its branch kept, saying why | ✖ folded into T5-40 | T5-29 close (maintainer: deferred until the batch is on `main`) | With the batch's other manual checks, in one build of `main` | |
| T5-39 | Run T5-32's manual check once the batch is on `main`, in one build of it, prepared, walked and then verified: in a throwaway repo under `canopy-e1/` with a plan of open tasks, `/canopy:worktree` for three of them, in a session Canopy started, makes no `git worktree add` but one `start_sessions` ask with an `item` and a one-line first command (launch line and boundary) per id, after asking to push what the worktrees need; *Confirm* gives each worktree one session, its command sent and its setup script run; a `where: worktree` ask for a worktree that has a session names it on its row (*A session runs here already: …*), and two entries for one worktree are refused | ✖ folded into T5-40 | T5-32 close (maintainer: deferred until the batch is on `main`) | With the batch's other manual checks, in one build of `main` | |
| T5-40 | Run the batch of 2026-12-12's manual checks, now that it's all on `main`, in one build of it, prepared, walked and then verified, as the four folded rows say: T5-30's (`/canopy:task start` and `/canopy:sprint-resume` compare with `origin/main` when the local `main` lags), T5-27's (`start_sessions` with `item`s), T5-29's (a merged branch deleted whatever the main folder has checked out) and T5-32's (one session per worktree; the `worktree` skill's `start_sessions` path) | 🟢 | batch-flow brief, decision 12 (maintainer, 2026-12-12) | Done 2026-12-12 (maintainer): all four pass, in one `pnpm dev` build of `main` with its own data folder, in `canopy-e1/origin-default` and `canopy-e1/checks`, the clone of a private throwaway GitHub repo kept for manual checks (its `main` a template, each batch on a `batch-<date>` branch made its default). T5-30: `task start` named no merged commit as its own and declared no *merges after*; `sprint-resume` listed only the sprint's commit. T5-29: a branch in `origin/<default>` deleted with the main folder 3 behind; one squash-merged by its PR removed through `gh` and, ticked, kept saying why. T5-27: `item`s unprompted, *For T1-n* rows, `<repo>-t1-n` folders with one session each and setup run, `batch` with items, a done item refused. T5-32: the `worktree` skill asked to bring origin in and push, cut nothing itself, one `start_sessions` ask; a `where: worktree` row named the session running there (its first ask confirmed by mistake, that session ended by hand, the ask run again and declined); two entries for one worktree refused. Found: T5-41, T5-42. Not walked: T5-35's run on the old skills (every session ran `main`'s) | |
| T5-41 | A `start_sessions` entry's first command typed and never sent: in T5-40's check, of three entries started together (328, 604 and 579 characters), T1-5's stayed typed in Claude's input with no Enter taken, so its `/canopy:task start` ran only when the maintainer pressed Enter; the other two were sent. `typePrompt` (`src/main/agents/claude/typing.ts`) writes Enter 10 ms after the last 128-character piece, and nothing checks that the prompt was submitted | 🟢 | T5-40 check (maintainer, 2026-12-12) | Done 2026-12-12, #95: a sent prompt's Enter is now confirmed by the session's `UserPromptSubmit`; when none comes within 2 s and the registry still says *idle*, `typePrompt` presses Enter once more (a typing test and a sessions test, each failing with the fix taken out). The trial didn't reproduce the lost Enter: three real sessions started at once with ~600-character slash commands, run twice, all sent, so the cause is still unknown. `pnpm e1 checks`' `prompt-sent` now sends three entries together, and a `held` case whose first Enter is dropped and must be sent by the second | |
| T5-42 | `/canopy:task start` lists the running sessions with Claude Code's `ListAgents` (`plugin/skills/task/SKILL.md`, the step that reads the other open work), which Canopy denies its sessions: in T5-40's check the session said the session-listing tool wasn't available and went by the worktrees alone | 🟢 | T5-40 check (maintainer, 2026-12-12) | Done 2026-12-12, sprint 5.18 (#96): in Canopy, `task start` lists sessions with `sessions`, matched by folder; `ListAgents` outside. In Canopy, list them with the session API's `sessions` and match by folder; `ListAgents` outside it. Worded for any repo, in the skill. Folded into 5.18's P9, which rewrites the same file (maintainer, 2026-12-12) | |
| T5-43 | Run the batch of 2026-12-12 (second, 5.18 beside T5-34, T5-41 and T2-34)'s manual checks in one build of `main`, prepared, walked and then verified: 5.18's app-level ones (a batch of three run by a lead with `/canopy:batch`: one *Confirm*, the train stopped on a conflict and resolved, one gate, the merges in order, *as tested*, one `remove_worktrees`, no relay in the messages log); T5-41's (several `start_sessions` entries with long first commands, each sent with no Enter by hand); T5-34's (the shared-folder note shows on the first session when a second starts there, and clears when it ends); T2-34's (*Usage*'s *Active* and *Working* columns and the hover card, with real sessions' time) | 🟢 | the batch's closes (maintainer, 2026-12-12) | Done 2026-12-12, walked by the maintainer in `canopy-e1/checks` on `batch-2026-12-12-2` (Claude Code 2.1.346): 5.18 passed — one *Confirm* started three workers, each sent the lead one end message and nothing was relayed, the train stopped on T1-7 and T1-8's conflict in `greet.js` and T1-8 resolved it, one gate, one yes for the merges in order, *merged as tested*, and the cleanup asked about an ignored file before one `remove_worktrees` of all four worktrees; but the lead's `plan-<date>` branch, cut in a worktree of its own, rode outside the train (T5-51), and Canopy started a session in that worktree (T5-52). T5-34 and T2-34 passed. T5-41 failed: one of three first commands stayed typed with both Enters lost, though the registry read *idle* (T5-50). Remote branches stay after the cleanup, and the lead's retro didn't read Canopy's log (T5-44) | |
| T5-44 | Restore what sprint 5.16 weakened when the repo's commands became the plugin's skills (an audit of the eight old `.claude/commands` against today's, 2026-12-12: nothing missing outright, about a dozen details weaker): `task` no longer reaches the shared-files list or the built-app look for a UI change, which sit only under `docs/workflow.md`'s *worktree*; `task` and `sprint-close` still give the order before T5-27 (the done row, then CI; `sprint-close`'s CI at step 14 after its Close commit, with the draft PR made only there); `sprint-start`'s and `sprint-plan`'s test for an interview lost *touches or supersedes recorded decisions*; `sprint-plan` reads no `plan-*` branch for overlap; the CI watch no longer names the Monitor tool; `claude --version` and the ADR index first are gone; the skill's *Decisions recorded* against the template's *ADRs written* | 🟢 sprint 5.23 | skills audit (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.23 (#102) | |
| T5-45 | A worktree Canopy makes (`start_sessions`, T5-32) gets no links to the main folder's `.claude/settings.local.json` and `.env*`, which the old `/worktree` made ("one source of truth"): this repo's `.canopy/setup.sh` only installs, so the batch of 2026-12-12's sessions ran without the maintainer's local permission settings. Nor is the new worktree checked clean and on its branch | 🟢 | skills audit (maintainer, 2026-12-12) | Done 2026-12-12, #100: every worktree Canopy makes (*New session*, *Start*, `start_session(s)`) links the repo folder's `.claude/settings.local.json` and top-level `.env*` (regular files, where git ignores the path and nothing is there; never read or copied), then is checked on its branch with a clean `git status`, else the start is refused naming what was found and the worktree is left; ADR 0009 amended. Link, not copy (maintainer, at its start): copy is T5-54 | |
| T5-46 | `remove_worktree` refuses a worktree with any ignored entry beyond its rebuildable list (`src/main/asks/remove-worktree.ts`), even when the main folder holds an identical copy, which ADR 0005 counts as safe: in the batch of 2026-12-12's cleanup, T5-41's `tools/e1-harness/runs/` was copied and checked identical, and Canopy still refused until the originals went to the Trash, a second ask | 🟢 | batch cleanup (maintainer, 2026-12-12) | Done 2026-12-12, #99: `remove_worktree` compares an ignored entry beyond the rebuildable ones with the same path in the main folder, as ADR 0005's step 2 says (a file byte for byte, a folder entry by entry, a link by its target, never followed); an identical copy passes and the ask names it, anything else is refused as before; ADR 0005 note; three tests, each failing with the fix taken out | |
| T5-47 | In a lead's batch, the user's one *Confirm* at the start also covers each worker's commits and pushes on its own branch and its draft PR, so a worker asks only for a real choice (the batch-flow brief's decision 7). In the second batch of 2026-12-12 the workers asked about 30 times to commit, push or gate, and 5.18's finished steps waited 3 h for an OK to commit (`docs/batches/2026-12-12.md`) | 🟢 sprint 5.23 | batch retro (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.23 (#102) | |
| T5-48 | A branch can sit as *gating* with no gate running: `gate` takes `running`, `passed` or `failed`, and nothing withdraws a *running* report. T2-34 showed *gating* for 3.5 h in the second batch of 2026-12-12, after it reported a run that never started, and again before the user's OK | 🟢 sprint 5.22 | batch retro (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.22 (#104): a lead on `main` names its `plan-<date>` branch, cut in a worktree of its own, with `train` `own`, and it rides last in its train inside the *merged as tested* check; a found worktree gets a row and no session, *Add* included, and *Start a session in a new worktree* is removed; `gate` `withdrawn` clears a *running* report, which also drops once the branch's head moves; ADR 0024 amended | |
| T5-49 | `docs/workflow.md` under `batch`: in a batch, a sprint that changes skills checks before its merge only what needs the sprint open and the branch's skills (e.g. `sprint-resume` on it, a read of the skills in a session with the branch's `plugin/`); anything that needs the built app goes in the batch's manual-check row. The lead read CLAUDE.md's two rules the other way in the second batch of 2026-12-12 | 🟢 sprint 5.23 | batch retro (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.23 (#102) | |
| T5-50 | A `start_sessions` entry's first command is typed into Claude's input and Enter pressed by machine (`src/main/asks/first-command.ts`, `typePrompt`), a race against an input box Canopy can't see: in T5-43's check on 2026-12-12, with T5-41's fix in, one of three first commands stayed typed though the registry read *idle*, so both Enters were lost. Pass it as `claude`'s own `prompt` argument instead, once the setup script passed; a failed setup still types it unsent. Not a message from the lead: a message is information, and the command stays the one the user confirmed | 🟢 sprint 5.21 | T5-43 check (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.21 (#105): an ask's first command is `claude`'s own prompt argument, last after `--`; with a setup script the session is held, with no process, until the script passes; a failed setup types it unsent; a one-word prompt is refused at the ask; ADR 0015 amended; e1's `prompt-argument` | |
| T5-51 | A lead's `plan-<date>` branch rides in its train only when the lead's own session is on it (`src/main/batch/service.ts`), but the `batch` skill lets the lead cut it in a worktree of its own: in T5-43's check the lead did, its PR merged after the train outside the tree check, and the train's cars were the three workers only | 🟢 sprint 5.22 | T5-43 check (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.22 (#104): a lead on `main` names its `plan-<date>` branch, cut in a worktree of its own, with `train` `own`, and it rides last in its train inside the *merged as tested* check; a found worktree gets a row and no session, *Add* included, and *Start a session in a new worktree* is removed; `gate` `withdrawn` clears a *running* report, which also drops once the branch's head moves; ADR 0024 amended | |
| T5-52 | Canopy starts a session in a worktree it finds when *found worktrees* is *add*, a lead's own `plan-<date>` worktree included: in T5-43's check a session with no prompt sat idle there for 3 h until the cleanup ended it | 🟢 sprint 5.22 | T5-43 check (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.22 (#104): a lead on `main` names its `plan-<date>` branch, cut in a worktree of its own, with `train` `own`, and it rides last in its train inside the *merged as tested* check; a found worktree gets a row and no session, *Add* included, and *Start a session in a new worktree* is removed; `gate` `withdrawn` clears a *running* report, which also drops once the branch's head moves; ADR 0024 amended | |
| T5-53 | Run the third batch of 2026-12-12's manual checks in one build of `main`, once the whole batch is on it, prepared, walked and then verified (CLAUDE.md → *Working together*), in a throwaway repo under `canopy-e1/`: **5.21**, a lead's `start_sessions` of three entries with long first commands, in a repo with a setup script: each Claude tab says it waits on setup, then each command runs with no key typed and no Enter by hand; one entry whose setup fails starts Claude with the command typed, not sent; **5.22**, a batch of two whose lead stays on `main` in the repo's folder and cuts its plan branch in a worktree with the `batch` skill's step 2: `train` `own` accepted, no session starts in the plan worktree even with *found worktrees* on *add*, `train` read lists the plan branch last, the lead reports its check with `branch`, and the train builds, gates and merges *as tested*; the repo's Settings page no longer shows *Start a session in a new worktree*; **5.23**, a worker in that batch commits and pushes with no ask and asks only for a real choice; **T5-45**, with `.env` ignored and a `.env` and `.claude/settings.local.json` in the repo folder, a new worktree from *Start* or `start_sessions` has both as links to them (`ls -la`), an empty `git status`, on its branch (git also reads `~/.config/git/ignore`); a `.git/hooks/post-checkout` that writes a file gets the start refused; **T5-46**, a merged worktree holding an ignored folder the main folder holds identically: `remove_worktree` asks once and names it under *Ignored, and the same in the repo's own folder*; with one byte changed in the main folder's copy it's refused, naming the folder; **T4-15**, the README on GitHub: the quick start reads in order, `plans.png` shows under its step, and the guide's contents links land. T4-14 and T5-4 have none (tests only) | 🟢 | the third batch of 2026-12-12 (lead) | Done 2026-12-12, walked by the maintainer in `canopy-e1/checks` on `batch-2026-12-12-3`, in a `pnpm dist` build of `main` (024554b) with its own data folder: a lead on that branch in the repo's folder ran `/canopy:batch` for T1-2, T1-4 and T1-12. 5.22 passed (no *Start a session in a new worktree*; no session in the lead's plan worktree with *found worktrees* on *add*; `train` `own` accepted and the plan branch rode last, inside *merged as tested*); 5.21 passed (each session held until its 8 s setup passed, then its command ran with no key typed; T1-12's failing setup left it typed and unsent, and the lead was told); 5.23 passed (the workers committed, pushed and opened draft PRs with no ask); T5-45's links and its unclean-worktree refusal passed; T5-46 passed (refused on a differing `runs/`, one ask on an identical one); T4-15's README passed. **Failed: T5-45 with T5-46**, every worktree Canopy made was refused at the cleanup over its own `.claude/settings.local.json` link (T5-58) | |
| T5-58 | `remove_worktree` refuses every worktree Canopy made in a repo with a local `.claude/settings.local.json`: T5-45 links it inside the ignored `.claude/`, and T5-46 compares that folder entry by entry, a link by its target, so the link doesn't match the main folder's file; the top-level `.env` link passes. Found by T5-53 on 2026-12-12, where the lead had to delete three links before its cleanup | 🟢 | T5-53 (maintainer, 2026-12-12) | Done 2026-12-12, #106: `sameIn` takes a link that resolves to the main folder's own entry at the same path, as T5-45 links `.claude/settings.local.json`; any other link still differs. Two unit tests and `session-actions.spec.ts`'s removal test fail without it; ADR 0005 noted | |
| T5-59 | A stale lead leaves a new lead's workers out of its train, silently. A lead stays the repo's lead while its session is closed but saved (`src/main/batch/service.ts`, `#checkRepo`), and `join` lets in only a start the recorded lead asked for. In the fourth batch of 2026-12-12, the third batch's lead (Session 4, closed) was still recorded: six of seven entries joined nothing and no outcome said so. Only the seventh joined, after Session 4 left the saved sessions mid-ask. Nothing can add a branch to a batch afterwards, so the five that mattered were ended, removed and started again: three more asks | 🟢 | the fourth batch of 2026-12-12 (maintainer) | Done 2026-12-12, #115: (1) a closed lead with nothing left to merge gives way to the next asker; (2) a start that joins no batch says why in its outcome; (3) `train` `adopt`, which lets the lead add an open sprint or task branch of its repo to its batch (ADR 0024 amended, the `initialize` instructions, `CLAUDE.md`) | |
| T5-60 | `remove_worktree` deletes a tracked file's local edit hidden by `git update-index --skip-worktree` or `--assume-unchanged`: `git status` doesn't list it, so every check passes, and `git worktree remove` without `--force` deletes it (tried with plain git in a throwaway repo) | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #121: the first check reads `git ls-files -v` and refuses a tracked file on disk tagged `S` or lower case, naming it; one a sparse checkout left off the disk passes. Unit and e2e tests | |
| T5-61 | `remove_worktree`'s *Confirm* checks again before it ends the sessions running there: a session or its background job can write an ignored file between that check and `git worktree remove`, which deletes it | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #121: *Confirm* ends the sessions there first, then checks again; refused, they stay ended, and the ask's *Ends first* line says so. ADR 0005 note; a unit test of the order, an e2e test of the refusal | |
| T5-62 | ADR 0014's "`.git` is never read or written" checks only the names in the path: `.GIT/hooks/…` (macOS disks ignore case) and a committed link to `.git` both reach `.git/hooks`, and the link's `config` was read and listed (tried with `FileWorkspace` in a temp repo). The same check is in `show.ts` and the setup script's path check. It still takes the user's own save, or a compromised window | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #120: `.git` refused whatever its case, and a path or link that resolves into it (by device and inode), in Files, `show`, folder plan reads, and the plan and setup-script paths; ADR 0014 amended. Follow-up T5-77 | |
| T5-63 | Once a repo's setup script is on, Canopy runs whatever the file holds in each new worktree, with no new *Confirm* after its content changes (a pulled change from a contributor, say) | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #122: Canopy keeps the text of the setup script the user turned on (`setupTrusted` in `repos.json`). A file holding anything else runs nothing until the user answers in the *Setup* tab, which shows the change as a diff and offers *Run once*, *Trust this version* or *Skip* (*Skip* types an ask's first command, not sent); a `repos.json` from before asks once. A script that resolves into `.git` is refused (T5-62's check). ADR 0015 amended; `CLAUDE.md`'s setup-script rule names the trusted version. Follow-ups T5-78, T5-79 | |
| T5-64 | The `start_sessions` ask folds a first command longer than 160 characters, and *Confirm* works while it's folded, so most of an 8 KiB prompt can go unread; `start_session`'s single ask shows it in full | 🟢 sprint 5.25 | T4-19 (2026-12-12) | Done 2026-12-13 in sprint 5.25 (#125), P4: each first command shows whole, in a fixed-height scroll box | |
| T5-65 | The cleanup's `git push --delete` (T5-56) runs with `GIT_TERMINAL_PROMPT=0` and a 120 s timeout, but an ssh remote whose key needs a passphrase (no agent) can still prompt on the terminal Canopy was started from (`pnpm dev`) and wait out the timeout | ⚪ | T5-56 (2026-12-12) | Trial a removal with a passphrase-locked key; decide on `-o BatchMode=yes` without overriding the user's `core.sshCommand` | |
| T5-66 | Nothing re-measures that `gh` run with Canopy's environment sends no telemetry, so a `gh` upgrade that renames `GH_TELEMETRY` goes unseen | 🟡 | T5-56 (2026-12-12) | A `pnpm e1 checks` check: `GH_TELEMETRY=log` with Canopy's environment shows no payload | |
| T5-67 | e1 no longer re-measures that a prompt typed in 128-character pieces isn't taken as a paste (only `prompt-sent` did, by sending, removed by T5-55); a failed setup still types the first command that way | ⚪ | T5-55 (2026-12-12) | A no-token `prompt-typed` check that reads the input box | |
| T5-68 | `src/main/asks/first-command.ts`'s world still declares `typeInto(…, send)`, always `false` since T5-55 | 🟢 | T5-55 (2026-12-12) | Done 2026-12-13, #118: `FirstCommandWorld.typeInto` takes no `send`; `index.ts` already passed two arguments | |
| T5-69 | Canopy's notices to workers are noisy around a lead's own steps: when the lead ended five sessions it was about to restart, every worker waiting on them got *X's session ended with its branch unmerged; yours waits on it*, eight in two seconds; and *`main` moved … bring `main` in before your gate* went four times to T4-19, a branch outside the batch with no commits of its own, three of them during the train's merges, and it brought `main` in once for nothing | 🟢 sprint 5.24 | the fourth batch's retro (2026-12-12) | Done 2026-12-13 in sprint 5.24 (#126), P7, P8: no *session ended* notices after the lead's own end ask, whose outcome names the waiters; *bring `main` in* only to a branch with commits of its own, and once per train to branches outside it | |
| T5-70 | The `batch` skill (`plugin/skills/batch/SKILL.md`) gains the fourth batch's lessons, as each holds for any repo: after the start ask, check each started branch is `batched` (adopt or restart one that isn't); a scope added mid-batch is messaged to its worker in the same step as its row; a prompt never asks for load, and heavy runs on one machine go one at a time through a lock each prompt names; the lead's plan branches share one worktree; a rule changed mid-batch rides on the batch's branch when every worker already has it by message; the next batch's rows are added at the previous close, so a batch starts with no plan PR when it can; and before `train` `adopt` the lead runs the start's plan step for that branch (its row and diff so far, its boundary, order and e2e, its line in the manual-check row), and tells each worker whose boundary changes (T4-21, 2026-12-13) | 🟢 sprint 5.24 | the fourth batch's retro (2026-12-12) | Done 2026-12-13 in sprint 5.24 (#126), P12: the `batch` skill gains the fourth batch's lessons and `adopt`'s plan step | |
| T5-71 | A start names a new branch without checking `origin`: when `origin` still has a merged branch of that name from an earlier batch, the worker's first push is refused as non-fast-forward. In T4-21's walk both workers' pushes were, until the maintainer had the old copies deleted | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24 (#126), P10, P11: a start row on a name `origin` has offers to delete a merged copy (leased) or takes the next free name, `-2`; ADR 0005 and CLAUDE.md amended | |
| T5-72 | `train` `adopt` widens a batch without the user: it is an allowed tool, while the batch's start *Confirm* is what lets workers commit and push with no ask, and the adopted worker is told only to report ready, not the batch's rules (no roadmap rows, the lock, `gate` `kind: check` in place of its own gate) nor a boundary | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24 (#126), P1–P4: `train` `adopt` is an ask the user confirms, with the lead's boundary and place, and on *Confirm* the worker gets the boundary and the batch's rules; ADRs 0021 and 0024 and CLAUDE.md amended | |
| T5-73 | Who leads is hard to see: `batch` doesn't name the lead (a session has to read `train`), and *now this repo's lead* goes to the user's log only, so a session that became the lead by a plain start isn't told | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24 (#126), P5, P6: `batch` carries `lead`, and a session that becomes the lead is told | |
| T5-74 | `pnpm transcript <data folder>`: each session of a check's data folder, from its `sessions.json`, with the prompts it was sent, its answers, its tool calls and any question still waiting, read-only from Claude Code's transcripts | 🟢 | T4-21 (2026-12-13) | Done 2026-12-13, #119: `pnpm transcript <data folder> [--session <id, name or label>] [--last <n>] [--full]` prints each session's prompts, commands, messages from sessions and Canopy, answers, tool calls and tool errors, and what it waits on (an AskUserQuestion with its options, a tool call with no result, or a last answer ending in a question); it follows a `/clear` or `/resume` into the next conversation. Read-only; tested on a fixture cut to the fields it reads | |
| T5-75 | Plan the sprint for asks docked under the asking session's Claude tab (the maintainer's choice of four spiked placements, 2026-12-13): trimmed text (one line per row, no absolute paths), each first command in full in a scroll box (T5-64), a *CANOPY* frame that terminal text can't pass for, an *asks you* pill on the session and a one-line pointer at the sidebar's top | 🟢 sprint 5.25 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.25 (#125), asks, held and queued messages dock under the Claude tab of the session they're for, in a *CANOPY* frame, with an *asks you* pill, a tab dot and one pointer line; trimmed text with no absolute path | |
| T5-76 | A branch deleted at the cleanup before it merged stays in the train and `batch`, as *working*, "its branch is gone": in T4-21's walk two worktrees at their base commit were removed with their branches, and the train still read "0 of 2 ready" with the lead still leading, until it would `drop` them | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24 (#126), P9: a batch branch whose ref is gone with no running session leaves the batch and its train, and the lead is told | |
| T5-77 | The window's own `.git` check (`files-view.ts`) is case-sensitive, so a new file named `.GIT/x` reaches main and is refused with "That path isn't allowed." rather than "Nothing can go in .git."; and a link into `.git` shows as `outside`, whose tooltip says "A link to outside the session's folder: not followed" | 🟢 | T5-62 (2026-12-13) | Done 2026-12-13, #127: `nameProblem` checks `.git` in any case; `FolderEntry.link` gains `git` for a link into `.git`, with its own tooltip ("A link into .git: not followed"; `rowTitle`, `unfollowed` in `files-view.ts`) | |
| T5-78 | A setup script is read, shown and compared, then run by its path, so a write between the two runs unseen | ⚪ | T5-63 (2026-12-13) | Consider running a private copy of the text shown (it changes `$0` for a script that uses `dirname "$0"`). Low: ADR 0015's threat is a pulled change, not a racing process | |
| T5-79 | A repo's setup script that changed since the user trusted it is only found when the next worktree's setup asks | 🟢 sprint 5.26 | T5-63 (2026-12-13) | Show the change in the repo's settings, with *Trust this version* there | |
| T5-80 | After a train car's head moved past the build with its tree unchanged (T5-63 merged `origin/main` in so GitHub would merge it), the merges of the next two cars were each reported as *`main` moved … not by the train*; the tree check after the last merge was right | 🟢 sprint 5.24 | the hardening batch's retro (2026-12-13) | Done 2026-12-13 in sprint 5.24 (#126), P13: a car whose new head has the train's tree for it counts as the train's, so its merge sends no *`main` moved … not by the train* | |
| T5-81 | A changed setup script's diff (T5-63) stays in the main pane after switching to another session, without its *Run once*, *Trust this version* and *Skip*: it covers that session's own view and can't be answered there | 🟢 sprint 5.25 | T4-25 (maintainer, 2026-12-13) | Done 2026-12-13 in sprint 5.25 (#125), P13: a changed setup script's diff shows only in its own session's view | |
| T5-82 | *Start* from *Plans* doesn't check `origin` as a session's start does (5.24, P10): a plan item whose branch `origin` still has, merged, gets its first push refused. Widened mid-batch (maintainer, 2026-12-13): also `nextFree` (moved to `src/main/origin-branch.ts`), which loops forever when the worktree's folder already exists | 🟢 | sprint 5.24's open question (maintainer, 2026-12-13) | Done 2026-12-13, #134: *Start* from *Plans* opens its menu on a clash with 5.24's line, a merged copy's tick and the next free name; the check moved to `src/main/origin-branch.ts`, where `nextFree` now gives up when the worktree's folder is taken | |
| T5-83 | A card with the *asks you* pill and *Stop* cuts its name to "Sessi…" at the sidebar's default width (5.25) | 🟢 sprint 1.7 | sprint 5.25 (2026-12-13) | A shorter pill, or the name before the pill; or in 8.1's words | |
| T5-84 | *Trust this version* in one worktree's *Setup* tab leaves the other sessions' setup asks for the same repo and the same text waiting (`answerSetup`, `src/main/index.ts`), so a batch start after a changed setup script asks once per worktree: in the second batch of 2026-12-13 the maintainer answered three asks for one unchanged script, turned on before T5-63 kept a trusted copy | 🟢 sprint 5.26 | the second batch of 2026-12-13's retro | On a trust, run each waiting ask of that repo whose shown text is the trusted one, as a check after the trust would; a unit test | |
| T5-85 | A repo listed by a path through a link can't start a session in a worktree: `sessionFolder` (`src/main/repos.ts`) compares the folder with `git worktree list`'s paths as strings, and git gives the real path, so the start makes the worktree and then refuses it as "isn't a worktree of" its repo, leaving it there. Seen in T4-26's walk with a repo listed under `/var/folders/…` (macOS's `/var` is a link to `/private/var`). Widened mid-batch (maintainer, 2026-12-13): also `index.ts`'s `sessionsIn` and `running`, which match a session's folder to git's worktree path as strings, so `remove_worktree` doesn't end the sessions running there, `forget` leaves a stale mark, and a start's 'beside' line misses them | 🟢 | T4-26 (2026-12-13) | Done 2026-12-13, #133: worktrees matched by real path in `repos.ts` (`sessionFolder`, `repoWorktrees`, `markWorktree`, `setCollapsed`), a plan start in the repo's own folder, and `index.ts`'s `running`, `forget` and `sessionsIn`; each new test fails with the fix taken out | |
| T5-86 | A lead's `train` `adopt` calls were refused for a missing `boundary` while its session's tool list for `train` didn't name that parameter: the first two calls failed | 🟡 | a lead in another repo (2026-12-13) | Check whether that session started before the build with 5.24's `adopt` (a session's tools are listed when it starts); if so, a note in the refusal naming the parameter, or nothing; if not, find why the schema lacked it | |
| T5-87 | `remove_worktrees` refuses a worktree over a Python repo's rebuildable folders (`.venv/`, `.ruff_cache/`, `.mypy_cache/`, `.import_linter_cache/`), absent from `REBUILDABLE` (`src/main/asks/remove-worktree.ts`), so every cleanup in such a repo needs an extra ask | 🟡 | a lead in another repo (2026-12-13) | Add the common Python tool caches (and `.venv`, a rebuildable install) to `REBUILDABLE`, or let a repo name its own; ADR 0005's list amended; a unit test | |
| T5-88 | When `origin`'s host already deleted a merged branch (a GitLab merge with *delete source branch*), the cleanup's `git push --delete` reports `! [rejected] (stale info)`: the outcome is right, but it reads like a failure | 🟡 | a lead in another repo (2026-12-13) | Word that case as "already gone on origin" in the cleanup's outcome; a unit test with a remote that lost the branch | |
| T5-89 | After a worktree's removal (confirmed, or semi-auto's with no *Confirm*), its group stays in the sidebar until the next refresh, as *folder gone* with the ended card in it (T4-27, a repo listed by a `/var/folders` path) | 🟢 | sprint 7.6 (2026-12-13); T4-27 | Done 2026-12-13, #139: once an ask's removal ends (confirmed or semi-auto), main forgets the folder's ended sessions (of this run and saved, by real path) as a card's *Remove* does (maintainer, 2026-12-13), and the window drops their cards and reads the worktrees again, so the group goes; `e2e/linked-repo.spec.ts`, failing without the fix | |
| T5-90 | A repo's settings page reads its setup script's state only when it opens, so a trust given in a *Setup* tab while the page is open shows only the next time it opens (5.26) | 🟡 | sprint 5.26 (2026-12-13) | Refresh the state on the `onSetupAnswered` event, or when the page regains focus | |
| T5-91 | When a new lead takes over from a closed one, the user's log shows "The lead is gone: this repo's branches merge one at a time again." in the same second as "Session N is now this repo's lead": the first is stale, as the previous lead had closed earlier | 🟢 | the third batch of 2026-12-13's retro | Done 2026-12-13 with T5-93, #140: a new lead's takeover logs no *lead is gone* | |
| T5-92 | In a repo listed by a path through a link (`/var/folders/…`), each worktree a lead's `start_sessions` made shows twice in the sidebar: a plain heading with no session (git's real path) and a struck *folder gone* group holding its session (the listed path). *New session* and Plans' *Start* show it once (T4-27, after T5-85) | 🟢 | T4-27 (2026-12-13) | Done 2026-12-13, #139: the cause was the window's refresh adding git's real-path spelling before the start added the listed one, in a repo set to add found worktrees; a `start_session`'s new or existing worktree is now added before the session starts, and the session starts in the folder as the sidebar's row spells it (`addWorktreeRow`, matched by real path); `e2e/linked-repo.spec.ts`, failing without the fix | |
| T5-93 | A batch's lead stays the repo's lead once its batch is done, while `batch` says *No batch* and names none: Canopy's session then started a second lead, whose start showed no *Semi-auto* band and whose workers joined no batch (T4-27) | 🟢 | T4-27 (2026-12-13) | Done 2026-12-13, #140: the lead ends with its batch (no branch left, its plan branch merged), with a notice to it and a log line, and its semi-auto with it; the next session to start plan items leads the next batch. With T5-91. Widened (maintainer, 2026-12-13, from T5-28): the window knows a lead with no batch, so its card keeps the mark and offers *No lead*. ADR 0024 amended | |
| T5-94 | Plans' *Start* on an existing worktree, and *New session*'s existing-worktree choice, still start in git's real-path spelling: in a repo listed through a link whose row has the listed spelling, that session would get a second row (T5-92's other ways in) | ⚪ | T5-92 (2026-12-13) | Start them in the row's spelling through `addWorktreeRow`, as T5-92's ask does; an e2e check in `e2e/linked-repo.spec.ts` | |
| T5-95 | In a semi-auto batch, a lead that ends a worker's session and then removes its worktree may be asked for a *Confirm* it didn't need: the batch check drops a branch with no session left (`service.ts`, sprint 5.18), and once it has, semi-auto no longer covers its removal. It fails safe, and only by timing: `e2e/modes.spec.ts`'s semi-auto test failed so on GitHub's runner during v0.5.0's dry runs (T4-16) | 🟡 | T4-16's dry runs (2026-12-13) | Keep a batched branch in its batch while its worktree exists, not only while a session runs on it, until it merges or is removed; a unit test that ends a worker, runs the check, then removes with no *Confirm*, failing without the fix; with 4.4 in the next batch | |
| T5-54 | Once T5-46 lets `remove_worktree` accept an ignored file identical to the repo folder's, decide whether a new worktree's `.claude/settings.local.json` and `.env*` are copied instead of linked (T5-45): a copy lets a worktree's session change its own local settings without changing the main folder's, but drifts | ⚪ | T5-45 (maintainer, 2026-12-12) | Ask the maintainer link or copy; if copy, change `linkLocalFiles` and ADR 0009's T5-45 amendment | |
| T5-55 | Nothing sends typed text since sprint 5.21: `typePrompt`'s send path and its T5-41 Enter check (`src/main/agents/claude/typing.ts`, `sendCheck` in `src/main/sessions.ts`) and e1's `prompt-sent` have no caller | 🟢 | sprint 5.21 (2026-12-12) | Done 2026-12-12, #115: removed the send, T5-41's second Enter, `SendCheck`, the watcher's `waitsForInput` and e1's `prompt-sent`; typing a prompt unsent stays, for a failed setup | |
| T5-56 | A merged branch's remote copy stays on `origin` after its PR merged and its worktree was removed with the branch deleted: `remove_worktrees` deletes only the local branch, and the third batch of 2026-12-12 left nine (T5-43 saw it too) | 🟢 | batch retro (2026-12-12) | Done 2026-12-12, #110: the cleanup ask (`remove_worktree`, each `remove_worktrees` row) has its own *Also delete its copy on origin* tick, off by default, offered when the last fetch left `origin/<branch>` at a merged commit; on *Confirm*, the user's own `git push --delete`, leased on that commit, so a copy pushed to since is kept (the maintainer's choice over GitHub's *Automatically delete head branches*). Also `GH_TELEMETRY=false` in `cliEnv`, for *Issues* and the merged-PR check: gh 2.106 sends telemetry by default (found by 4.3). ADRs 0005 and 0020 amended, `CLAUDE.md`'s network rule, the guide | |
| T5-57 | Canopy tells the lead *merged (n of 7)* once per merge, seven notices in 41 s in the third batch of 2026-12-12, then *merged as tested* | 🟢 | batch retro (2026-12-12) | Done 2026-12-12, #115: one notice once the last branch merged, with the tree check's result; ADR 0024 amended | |

### 6 — Phone

From the [phone brief](research/briefs/phone-design-brief.md): 6.1 phone-watch, 6.2 phone-push, 6.3 phone-act, 6.4
phone-macs, in that order, after Phase 5 (maintainer) and after Phases 7, Fly, and 8, Projects (maintainer, 2026-12-10): 6.3 then
carries Fly's answers to the phone ([Fly brief](research/briefs/fly-design-brief.md), decision 7). Its
deferred items are in the brief's Deferred pile.

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 7 — Fly

From the [Fly brief](research/briefs/fly-design-brief.md) and the [leads brief](research/briefs/leads-design-brief.md):
7.3 leads and 7.6 modes (beside each other), then 7.1 fly-watch, 7.2 fly-answer and 7.4 full-auto, before Phase 6
(maintainer, 2026-12-11; 7.6 split from 7.3, 2026-12-13), with 7.1 after 5.25 docked-asks and 5.19 activity too
(2026-12-13). Their deferred items are in the briefs' Deferred piles.

| Sprint | Status | Focus |
|---|---|---|
| [7.3 leads](sprints/phase-7/sprint-7.3-leads.md) | 🟢 | *Canopy*, a session of Canopy's own, always on, resumed, pinned; it starts a repo's lead and never is one, and no other repo's session becomes a repo's lead; the app's notices re-signed; the loop guard; ADRs 0008, 0010, 0021, 0022 and 0024 amended |
| [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) | 🟢 | Manual and semi-auto, chosen at a batch's confirmed start (a tick pre-set from the repo's mode or a global default); a semi-auto batch's lead's later asks about its own batch with no *Confirm*; one click to manual; the `batch` skill; ADRs 0005, 0015, 0021 and 0024 amended |
| [7.1 fly-watch](sprints/phase-7/sprint-7.1-fly-watch.md) | ⚪ | The layout spike and the hook trial re-run; the *Fly* page: one queue across repos with *Not yet* and *Later*, the feed (from 5.19's turn records), last replies and plan progress, *Open* on each card, Canopy's items answered on their cards by 5.25's component; Fly's count replaces 5.25's pointer; Claude's task tools on by default; ADRs 0003 and 0015 amended |
| [7.2 fly-answer](sprints/phase-7/sprint-7.2-fly-answer.md) | ⚪ | Answers in place, each kind by a hook's reply; a permission prompt's Allow, Deny and session rules; a question's typed answer; prompts sent from a card; trials of the send and the transport at its opening; the race rule; the answering ADR; `pnpm e1 checks` per kind |
| 7.4 full-auto | ⚪ | A lead answers within the worktree limit (shadow first), escalating to Canopy's session and the user; its merge skips the one yes for a passed train (ADR 0024); the answering-for-the-user ADR. After 7.2. Not yet planned |
| 7.5 project-settings | ⚪ | Split from 7.3 (2026-12-12); after or beside 7.6: the Claude Code permission mode per project, and a spend figure per project with its warning; ADR 0015 amended. Not yet planned |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T7-1 | Canopy's own session's spend isn't in *Usage*: it is kept out of the usage ledger (7.3) | ⚪ | sprint 7.3 (2026-12-13) | Count it under its own line in *Usage*, or fold it into 7.5's spend figure | |
| T7-2 | Canopy's own session's *Changes* tab says "Not a git folder": its folder is no repo (7.3) | ⚪ | sprint 7.3 (2026-12-13) | Hide *Changes* (and *Files*, if empty) for Canopy's session | |
| T7-3 | A semi-auto ask's *done* line shows only under the lead, so one run while another session is selected is seen only in *Messages* (7.6) | ⚪ | sprint 7.6 (2026-12-13) | A one-line pointer at the sidebar's top, as an ask's | |

### 8 — Projects

From the [projects brief](research/briefs/projects-design-brief.md): 8.1 words, then 8.2 create, after Phase 7 and
before Phase 6 (maintainer). Its deferred items are in the brief's Deferred pile.

| Sprint | Status | Focus |
|---|---|---|
| [8.1 words](sprints/phase-8/sprint-8.1-words.md) | ⚪ | The mockup of four sets and of Canopy's own words at the opening, and the trial of `--append-system-prompt`; the pick across the window, 4.3's first-run pane, the asks and a batch's states included, from one table of the words, git's term in each tooltip, kept by an e2e test; *Claude's words* per project through the adapter, with `pnpm e1 checks`' `claude-words`; README, guide and screenshots; the design brief and ADRs 0003, 0004 and 0015 amended. After 7.4 and 5.25 |
| [8.2 create](sprints/phase-8/sprint-8.2-create.md) | ⚪ | Trials of `gh`/`glab repo create`, `glab --version` and the git name read at the opening (4.3 did the rest); 4.3's first-run pane grown into the welcome, its checks gaining a git name and email (read with the git 4.3 found) and `glab`, every fix copied and never run, and run as *Create* opens (ADR 0015 amended); *Create a project* under the projects folder (`main/` and its first snapshot, *Claude's words* on, a session ready), a private online copy only when ticked; branch folders inside a project; ADRs 0008, 0009, 0014, 0015 and 0020 amended. After 8.1 and T1-18 |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

## Deferred

Items the brief deferred, each with the trigger that brings it back. When a trigger fires, the item becomes a task or
a sprint here.

| Item | Trigger |
|---|---|
| Watching sessions started outside Canopy (read-only) | The maintainer still starts sessions elsewhere after Phase 1, or a contributor asks |
| Sessions surviving a Canopy restart (daemon or tmux) | A lost in-progress turn actually costs the maintainer work |
| Embedding real VS Code (openvscode-server) | The light workspace forces the maintainer back to VS Code for more than heavy edits, more than occasionally |
| Adapters for other agents | A contributor offers one |
| Windows support | A contributor takes it on |
| A browser per repo or per session that Canopy launches for Claude in Chrome, each session pinned to it ([sprint 2.13](sprints/phase-2/sprint-2.13-chrome-spike.md): it works through Claude Code's undocumented `CLAUDE_CHROME_PAIRED_DEVICE_ID`, with no documented way to learn a launched browser's id) | Claude Code documents choosing a browser at launch, and the one Claude browser of T2-23 isn't enough |
| Signed and notarized macOS builds | Outside users ask for them |
| PR creation, rebase and conflict resolution in the git panel | Needed weekly in practice |
| Git panel actions: stage/unstage, commit, push, pull, switch branch (on hold 2026-12-06) | The maintainer leaves Canopy for them more than occasionally, or users ask for them |
| Phase 3 worktree lifecycle: squash-aware merge detection, safe removal with carry-over (ADR 0005) (on hold 2026-12-06) | Removing worktrees by hand becomes a chore, or users ask for it |
| Notifications, Dock badge, per-session mute, Focus (sprint 1.3, on hold 2026-12-05) | The maintainer misses a session waiting on them, or users ask for it |
| A shell's paths read from its own folder after `cd` (OSC 7, when the shell sends it), not the session's (sprint 2.9) | The maintainer ⌘-clicks a path in a shell that missed after a `cd` |
| Canopy runs a repo's gate itself, from a per-repo setting (batch-flow brief) | The lead's gate runs are forgotten or misreported more than once, or 7.4's full-auto needs it |
| A train leaving whenever two or more branches are ready (batch-flow brief) | A straggler holds ready branches more than 30 min, in two batches |
| A model-written summary per turn in *Activity* (batch-flow brief) | The hook-built rows are unreadable to the maintainer more than weekly |
| Searching and exporting *Activity* (batch-flow brief) | The maintainer asks for it |
| Squash or rebase merges in a train (batch-flow brief; ADR 0023's revisit) | A repo using the batch squashes |
| A Canopy self-check that needs `gh` (batch-flow brief) | A bug only `gh` could show reaches the maintainer unreported, twice |
| A light theme that follows the system (T2-35) | Users ask for it, or the maintainer wants it |

## Changelog

### 2026-12-13 — v0.5.0
- add: T4-16 🟢, v0.5.0 published

### 2026-12-13 — the CI interview
- add: sprint 4.4 ci-diet ⚪, planned from the maintainer's CI interview after v0.5.0's dry runs, next in the queue before Phase 7 goes on
- add: T5-95 ⚪, a semi-auto lead's removal of an ended worker's worktree may ask for a *Confirm* (v0.5.0's dry runs)

### 2026-12-13 — T4-29
- fix: T4-29 🟢, the plans race test keeps its PATH on CI's runners, which had turned v0.5.0's dry runs and the nightly macOS run red (#143)

### 2026-12-13 — v0.5.0 started
- reshape: T4-16 🟡, v0.5.0: the README's screenshots rerun, the version bumped

### 2026-12-13 — the fourth batch's retro, decided
- reshape: a walk's steps that change what later ones rely on come last in their part, and a step's result is read only after it ran (`CLAUDE.md`, maintainer)
- reshape: this repo's batches start with *Semi-auto* ticked (`docs/workflow.md`, maintainer; 7.6's open question)

### 2026-12-13 — the fourth batch's manual checks and retro
- reshape: T4-28 🟢, the fourth batch of 2026-12-13's manual checks: all 18 steps passed on a walk page
- add: the batch's [retro](batches/2026-12-13-4.md): the first batch inside 15 min from the last *ready* to the last merge

### 2026-12-13 — the batch of 2026-12-13 (fourth)
- reshape: the fourth batch of 2026-12-13, the T4-27 fixes before v0.5.0 (maintainer), a train of three: T5-92 with T5-89, T5-93 with T5-91 (widened), T5-28 🟢
- add: T4-28 ⚪, the batch's manual checks, walked before T4-16; its final text from each worker's manual check
- fix: T5-92 🟢, T5-89 🟢: in a repo listed through a link, an asked worktree shows once with its sessions, and a removed one goes with its ended cards (maintainer's choice) (#139)
- reshape: T5-93 🟢, a batch's lead ends with its batch, and the window knows a lead with no batch (widened by the maintainer); T5-91 🟢 with it (#140)
- fix: T5-28 🟢, a card's lead menu in every repo with an `origin`, batch or not, and a lead taken before the first batch (#138)
- add: T5-94 ⚪, T5-92's other ways in (Plans' *Start* and *New session* on an existing worktree)

### 2026-12-13 — the third batch's manual checks
- reshape: T4-27 🟢, the third batch of 2026-12-13's manual checks: 25 of 32 steps passed; T5-28 rewritten with its cause and the maintainer's fix (the card menu in any repo with an `origin`), T5-89 seen again
- add: T5-92 ⚪ (a lead's `start_sessions` worktrees shown twice in a repo listed through a link), T5-93 ⚪ (the lead ends with its batch, maintainer's choice); all four fixed before v0.5.0 (maintainer)
- reshape: a manual check's steps go on a private walk page, which Claude reads the results from (`CLAUDE.md`, maintainer)

### 2026-12-13 — the third batch's retro
- add: T5-91 ⚪, a stale *lead is gone* notice when a new lead takes over ([retro](batches/2026-12-13-3.md)); the `batch` skill: a trial at each *ready*, and a worker's notes for a later branch sent to it
- reshape: the batch of 2026-12-13 called the third, not the fourth, in its rows and sprint files

### 2026-12-13 — the batch of 2026-12-13 (third)
- reshape: the third batch of 2026-12-13, before v0.5.0 (maintainer: the next two batches as one), run as a train of six workers: T5-85, T5-82, 5.26, 1.7, 7.3 and 7.6 🟢; T5-85 and T5-82 widened mid-batch to the bugs each found (maintainer)
- add: T4-27 ⚪, the batch's manual checks, walked before T4-16
- add: T5-86, T5-87 and T5-88 ⚪, Canopy findings from a lead in another repo: `adopt`'s `boundary` missing from a session's tool list, Python's rebuildable folders refused at a cleanup, and an already-deleted branch's remote delete worded as a failure
- fix: T5-85 🟢, worktrees matched by real path, so a repo listed through a linked folder (macOS's `/var`) starts a session in a worktree it made instead of refusing it and leaving it behind, and `remove_worktree` ends the sessions running there and forgets its mark; widened mid-batch to `index.ts` (maintainer) (#133)
- fix: T5-82 🟢, *Start* from *Plans* checks `origin` as a session's start does: a clash opens the menu with 5.24's line, a merged copy's tick and the next free name; the check moved to `src/main/origin-branch.ts`, where the next free name now gives up when the worktree's folder is taken, which looped forever; widened mid-batch (maintainer) (#134)
- reshape: [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) 🟢, one *Trust this version*, in a *Setup* tab or on the repo's settings page, runs every other *Setup* tab of that repo waiting on the same text; the repo's page shows the script as *Trusted*, *Changed since you trusted it* or *Not yet trusted*, and trusts it without running it; T5-84 and T5-79 🟢; ADR 0015 amended (#131)
- reshape: [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) 🟢, the sidebar dragged from 150 to 360 px and kept, a double-click back to 240; below 180 px the spike's F (two lines per card: light, name and dot marks, then the context % and the merge label; no worktree headings, their actions in the card's right-click menu); the *asks you* pill a red dot at every width; T1-19 and T5-83 🟢; ADR 0008 noted (#132)
- reshape: [7.3 leads](sprints/phase-7/sprint-7.3-leads.md) 🟢, Canopy has a Claude Code session of its own, pinned above every repo and resumed at launch, that belongs to no repo: it reads every repo, starts a repo's lead with `/canopy:batch` after the user's *Confirm*, and is never a lead; only a repo's own sessions join its batch or lead it; a loop guard holds the next message between two sessions that woke each other 3 times without the user; the app's notices signed *the Canopy app*; ADRs 0008, 0010, 0021, 0022 and 0024 amended (#130)
- reshape: [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) 🟢, a batch's mode, manual or semi-auto, ticked on its confirmed start (pre-set from the repo's mode, else Settings' default, *Manual*); in a semi-auto batch its lead's asks about its own batch (cleanup in ADR 0005's safe case, ending its sessions, restarting a worker, `adopt`) run with no *Confirm*, logged and shown done; a new item's start, the merge and others' asks still wait; the semi-auto chip and *All to manual* in both of 1.7's looks; ADRs 0005, 0015, 0021 and 0024 amended (#135)
- add: T5-89, T5-90, T7-1, T7-2 and T7-3 ⚪, the batch's follow-ups

### 2026-12-13 — planning: 5.26 and 1.7 for the next batch; T2-35
- add: [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) ⚪, from T5-84 and T5-79 (T5-84, T5-79 → sprint 5.26); T5-78 stays open (maintainer)
- add: [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) ⚪, from T1-19 with T5-83 folded in (T1-19, T5-83 → sprint 1.7), its compact look picked from a spike of eight looks in two rounds (maintainer)
- reshape: T2-35 🟢, plans ask for dark screenshots only; a light theme that follows the system goes to Deferred (maintainer)

### 2026-12-13 — the second batch's manual checks
- reshape: T4-26 🟢, the second batch of 2026-12-13's manual checks, every one passing; follow-up T5-85 ⚪ (a repo listed through a linked path can't start a worktree session)

### 2026-12-13 — the second batch's retro
- add: T5-84 ⚪, *Trust this version* in one worktree leaves the others' setup asks for the same text waiting ([retro](batches/2026-12-13-2.md)); T1-19 ⚪, a narrower sidebar by dragging its border, with a compact look (maintainer)

### 2026-12-13 — the second batch of 2026-12-13
- reshape: the second batch of 2026-12-13, before v0.5.0 (maintainer), run as a train of three workers; 5.25 merged 5.24 in before its ready
- reshape: [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) 🟢, `adopt` an ask with the lead's boundary and place; `batch` names the lead, and a new lead is told; quieter notices around the lead's own steps; a deleted branch leaves the train; a start checks `origin`; the `batch` skill's lessons; T5-80 folded in; T5-69 to T5-73, T5-76 and T5-80 🟢; ADRs 0005, 0021, 0024 and CLAUDE.md amended (#126)
- fix: T5-77 🟢, Files says `.git` in any case, and a link into `.git` shows its own tooltip (#127)
- reshape: [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) 🟢, asks, held messages and queued messages dock under the Claude tab of the session they're for, in a *CANOPY* frame, with an *asks you* pill, a tab dot and one pointer line; no absolute path in an ask, and every first command whole; T5-81 folded in; T5-64, T5-75 and T5-81 🟢 (#125)
- reshape: 7.3's and 7.6's `touches` name 5.25's `WaitingPanel.tsx` and `AskPanel.tsx` in place of the removed `HeldMessageBar.tsx` and `AskBar.tsx`
- add: T4-26 ⚪, the batch's manual checks; T5-82, T5-83 and T2-35 ⚪, follow-ups of 5.24 and 5.25

### 2026-12-13 — the hardening batch's manual checks
- reshape: T4-25 🟢, the hardening batch's manual checks, every one passing; follow-up T5-81 ⚪ (the setup diff stays in another session's view)

### 2026-12-13 — the hardening batch's retro
- add: T5-80 ⚪, false *`main` moved* notices after a car's head moved with its tree unchanged ([retro](batches/2026-12-13.md))

### 2026-12-13 — the hardening batch
- reshape: the hardening batch of 2026-12-13, before 5.24, 5.25 and v0.5.0 (maintainer), run as a train of six workers; T5-63 decided with the maintainer: ask again when the setup script changes
- reshape: T4-22, T4-23, T4-24, T5-68 🟢, shells drop an enclosing Canopy session's API and status line; *Start*'s not-found message without backticks; worktree-local-files' own git timeout and first-command's always-false send dropped (#118)
- reshape: T5-74 🟢, `pnpm transcript` shows each session of a data folder with its prompts, answers, tool calls and any question still waiting, from Claude Code's transcripts (#119)
- fix: T5-62 🟢, `.git` refused in any case and by what a path resolves to, in Files, `show`, plan reads and the plan and setup-script paths; ADR 0014 amended (#120)
- reshape: T5-60, T5-61 🟢, `remove_worktree` refuses a skip-worktree or assume-unchanged edit, and ends its sessions before checking again (#121)
- reshape: T5-63 🟢, a changed setup script asks, showing the change, before it runs; a script resolving into `.git` refused (#122)
- reshape: T1-18 🟢, Claude Code's folder-trust prompt lights *needs you*, from its words in the session's output while no hook or registry entry has come (ADR 0003 amended); `pnpm e1 checks` gains `trust-needs-you` (#123)
- add: T4-25 ⚪, the batch's manual checks; T5-77, T5-78, T5-79 ⚪, follow-ups of T5-62 and T5-63

### 2026-12-13 — planning: 5.24, 5.25, 7.3 and 7.6, 7.1 and 7.2, 8.1 and 8.2
- add: [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) ⚪, planned from T5-69 to T5-73 and T5-76 (T5-74 and T5-75 stay out): adopt as an ask with a boundary, who leads, quieter notices, a deleted branch leaves the train, a start checks origin; before v0.5.0
- add: [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) ⚪, planned from T5-75 with T5-64 folded in (T5-64, T5-75 → sprint 5.25); the plans brief's decision 12 noted
- reshape: 7.3 replanned on the lead that 5.18 and T5-59 shipped, which stays per batch and implicit (maintainer): Canopy's own session, which starts a repo's lead and never is one; no other repo's session becomes a repo's lead; the app's notices re-signed; the loop guard. `push_plan`, the lead started on demand and the lead's push deny dropped; messages between leads deferred. T5-28 no longer 7.3's
- add: [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) ⚪, split from 7.3: semi-auto chosen by a tick on a batch's start ask, then its lead's later asks about its own batch run with no *Confirm*; one click to manual. 7.4 and 7.5 reworded after it; the leads brief (decisions 1, 4, 5, 6, 10) and the batch-flow brief (decisions 5, 7) amended
- reshape: 7.1 fly-watch and 7.2 fly-answer amended to what shipped and was decided: Canopy's items drawn by 5.25's component, Fly's count in place of its pointer, no *clear* card (5.18's train) and none for a turn a message started, *setup failed* cards, Claude's task tools on by default; 7.2 answers every kind by a hook's reply, offers a permission prompt's session rules, and opens with trials of a card's prompt and the answer's transport; 7.1 depends on 5.25 and 5.19, whose per-turn records its feed reads (maintainer); the Fly brief and the phone brief noted
- reshape: 8.1 and 8.2 amended to build on 4.3 first-run. 8.2 extends `first-run.ts` and 4.3's pane (a git name and email check, `glab`), keeps git's fix copy-only, offers the online copy when its CLI is found, and waits for T1-18. 8.1 runs after 7.4 and 5.25, and its sweep and mockup gain 4.3's pane, the asks, a batch's states and Canopy's own words. The projects brief's decisions 2, 4 and 6 amended
- reshape: before v0.5.0 (T4-16, maintainer): a hardening batch of open tasks, then 5.24 and 5.25

### 2026-12-13 — the fourth batch's manual checks
- reshape: T4-21 🟢, the fourth batch's manual checks all pass on a build of `main`
- add: T5-71 a start doesn't check `origin` for its branch name; T5-72 `adopt` as an ask with a boundary and the batch's rules; T5-73 who leads; T5-74 `pnpm transcript`; T5-75 plan the docked asks; T5-76 a deleted branch stays in the train; T5-70 gains the lead's step before `adopt`
- reshape: `CLAUDE.md` and `docs/workflow.md` → *batch*: Claude reads the sessions' transcripts when it checks or debugs Canopy

### 2026-12-13 — the fourth batch's retro
- add: [the retro](batches/2026-12-12-4.md): 56 min from the start ask to the last merge, one gate (8m48s, passed), merged as tested; a stale lead's restart and a laptop logout under load cost about 20 min. T4-24 the last real-git timeout; T5-69 noisy notices; T5-70 the `batch` skill's lessons
- reshape: `docs/workflow.md` → *batch*: the lead's own runs go through the lock too; a sprint's `touches` in a batch names files; a check and what follows are chained with `&&`

### 2026-12-12 — the fourth batch
- reshape: T4-20 🟢, the dependencies updated before v0.5.0, with no major versions (#114)
- reshape: T5-56 🟢, the cleanup ask deletes a merged branch's copy on origin on its own tick, with the user's own `git push --delete` leased on the merged commit; `GH_TELEMETRY=false` in the environment Canopy runs `gh` with (found by 4.3) (#110)
- reshape: T5-55, T5-57, T5-59 🟢, one merge notice per train with the tree check; a closed lead with nothing left to merge gives way, a start that joins no batch says why, and `train` `adopt`; the unused typed-prompt send path and e1's `prompt-sent` removed (#115)
- reshape: T4-17 🟢, the finished-turn registry test waits for its reads, not fixed sleeps; T4-18 🟢, the real-git files' own timeouts dropped, a train's Linux rerun runs once (#112)
- reshape: T4-13 🟢, `pnpm ci:report` overlaps the Linux container's `pnpm check` with macOS's install and check, and runs macOS's e2e alone after (#111); the Deferred *A faster `pnpm ci:report`* dropped
- reshape: 4.3 first-run 🟢, with no repo listed the empty pane checks that `claude` is installed and signed in, that git is there and, optionally, `gh`, each failed one with a command to copy and *Check again*, never installing anything; the walk's small fixes (the empty pane centred, *Click +* once a repo is listed, a link to the guide); ADR 0015 amended (#109)
- reshape: T4-19 🟢, a security pass before v0.5.0, no code changed: nothing serious, six follow-ups
- add: T5-59 the stale lead (done in the batch); T4-21 the batch's manual checks; T4-22, T5-60 to T5-64 from T4-19; T5-65, T5-66 from T5-56; T5-67, T5-68 from T5-55; T1-18 and T4-23 from 4.3
- reshape: `docs/workflow.md` → *batch*: one heavy run at a time on the machine through a shared lock, and no CPU burners (maintainer, #113)

### 2026-12-12 — T5-58
- reshape: T5-58 🟢, a worktree Canopy made is removed with its local-settings link (#106)

### 2026-12-12 — the third batch's manual checks
- reshape: T5-53 🟢, the third batch of 2026-12-12's manual checks: 5.21, 5.22, 5.23, T5-45, T5-46 and T4-15 passed; T5-45 with T5-46 failed
- add: T5-58 a Canopy-made worktree refused at cleanup over its own `.claude/settings.local.json` link; T4-16 waits on it

### 2026-12-12 — the third batch's retro
- add: `docs/batches/2026-12-12-3.md`, the third batch of 2026-12-12's retro (one gate, merged as tested, 47 min from the start ask to the last merge); T5-56 remote branches outlive the cleanup; T5-57 one merge notice for a train

### 2026-12-12 — the third batch
- reshape: 5.21 prompt-argument 🟢, an ask's first command reaches Claude as its own prompt argument once any setup script passed, never typed (T5-50 🟢, #105)
- reshape: 5.22 lead-branch 🟢, a lead on `main` names its `plan-<date>` branch in a worktree of its own with `train` `own` and it rides last in its train; a found worktree gets a row and no session, and *Start a session in a new worktree* is removed; `gate` `withdrawn`; ADR 0024 amended, ADR 0015's 5.14 amendment superseded (T5-51, T5-52, T5-48 🟢, #104)
- reshape: 5.23 skills-restore 🟢, the skills carry what 5.16 weakened, a batch's workers commit and push on the start's *Confirm*, a skills sprint's checks placed in a batch (T5-44, T5-47, T5-49 🟢, #102)
- reshape: T5-45 🟢, a new worktree gets links to the repo folder's local settings and `.env*`, and is checked clean and on its branch; ADR 0009 amended (#100)
- reshape: T5-46 🟢, `remove_worktree` takes ignored files the main folder holds identically, and names them in the ask (#99)
- reshape: T4-14 🟢, every real-git test file gets 30 s from `useTempRepo`; T5-4 🟢, *Plans*' first-open flake traced to an answer before the repos loaded, fixed by 5.12, and an e2e test that forces it (#101)
- reshape: T4-15 🟢, the README's quick start to a first batch, the guide read as a newcomer, every screenshot retaken with `plans.png` (#103); T4-16 runs `pnpm screenshots`
- add: T5-54 copy a new worktree's local files instead of linking; T5-55 the unused typed-send path; T4-17 a timing flake in the Claude adapter's tests; T4-18 the redundant real-git timeouts
- reshape: `docs/workflow.md` → *batch* and the `batch` skill: the lead decides in each boundary whether a worker runs the full e2e suite, one at a time (maintainer)

### 2026-12-12 — the batch's manual checks
- reshape: T5-43 🟢, the second batch of 2026-12-12's manual checks: 5.18, T5-34 and T2-34 passed, T5-41 failed
- add: T5-50 a first command as `claude`'s own prompt argument, not typed (trialled); T5-51 a lead's plan branch in a worktree rides outside its train; T5-52 no session in a lead's own plan worktree

### 2026-12-12 — the batch's retro
- add: `docs/batches/2026-12-12.md`, the second batch of 2026-12-12's retro; T5-47 a batch's start covers its workers' commits and pushes; T5-48 withdraw a *running* gate; T5-49 a skills sprint's check before its merge, in a batch (maintainer)

### 2026-12-12 — the batch's follow-ups
- add: T4-14 real-git tests at vitest's 5 s default under `ci:report`'s emulated Linux (from T5-34's gate)
- reshape: T5-31 🟢, `sprint-resume` read `docs/workflow.md` on 5.18 while it was open (lead)
- add: T5-43 the second batch of 2026-12-12's manual checks; T5-44 restore what 5.16 weakened in the skills (an audit of the old commands); T5-45 Canopy-made worktrees get no links to the main folder's local files; T5-46 `remove_worktree` refuses an ignored file the main folder holds identically (maintainer)

### 2026-12-12 — sprint 5.18 close
- reshape: 5.18 batch-flow 🟢 (#96): a lead's batch merges as a train (ADR 0024); notices go to the session that acts on them; the `batch` skill and a worker's steps in a batch; `pnpm ci:report --train`
- reshape: T5-33, T5-36 and T5-42 🟢 in 5.18
- reshape: the app-level manual checks (the train, its chips, its notices, a batch by hand) go into the batch of 2026-12-12's manual-check row, which the lead writes after the merge

### 2026-12-12 — T5-41
- reshape: T5-41 🟢, a sent first command whose Enter the session doesn't report as submitted within 2 s, while it still waits at its input, gets Enter once more; `prompt-sent` checks three sessions sent together and a held Enter (#95)

### 2026-12-12 — T2-34
- reshape: T2-34 🟢, *Usage*'s active and working time per session and per repo, and a card of each light's time on hovering a day's bar or a split (#94)

### 2026-12-12 — T5-34
- reshape: T5-34 🟢, a session's *another session in this folder* note worked out from the sessions running now, not stored at its start; the plans service's and `remove_worktrees`' git tests allowed 30 s (#93)

### 2026-12-12 — sprint 5.18 open
- open: 5.18 batch-flow 🟡, phase 5 🟡 again; T5-33, T5-36 and T5-42 → sprint 5.18. At the opening (maintainer): a failed train is bisected by halves unless the failure plainly belongs to one branch; no plan PR when every row of a batch exists

### 2026-12-12 — T5-40
- reshape: T5-40 🟢, the batch of 2026-12-12's manual checks all pass (T5-30, T5-29, T5-27, T5-32), in a private throwaway GitHub repo kept for manual checks (maintainer)
- add: T5-41 a `start_sessions` entry's first command typed and never sent; T5-42 `task start` lists sessions with `ListAgents`, which Canopy denies (maintainer, from T5-40)
- reshape: T5-42 → sprint 5.18, P9: the `task` skill is rewritten there (maintainer)

### 2026-12-12 — batch-flow brief; sprint 5.18 plan
- add: the [batch-flow brief](research/briefs/batch-flow-design-brief.md), from the review of the batch of 2026-12-12 (maintainer)
- plan: 5.18 batch-flow ⚪, queued at #41 before 7.3, which now depends on it; T5-33 and T5-36 → sprint 5.18. At planning (maintainer): in a batch only the lead edits the roadmap
- add: 5.19 activity and 5.20 canopy-issues ⚪, not yet planned, queued at #50 and #51; T2-34 *Usage*'s active time and hover breakdowns
- reshape: T5-35, T5-37, T5-38 and T5-39 ✖ folded into T5-40, the batch's one manual-check row (brief, decision 12)
- add: seven deferred items from the brief, each with its trigger

### 2026-12-12 — T5-32
- reshape: T5-32 🟢, a `where: worktree` confirm names a session already running there and a batch can't start two in one worktree; the `worktree` skill starts a batch in Canopy through `start_sessions` (#91)
- add: T5-39 run T5-32's manual check once the batch is on `main` (deferred)

### 2026-12-12 — T5-29
- reshape: T5-29 🟢, a removed worktree's branch is deleted once its head is in `origin/<default>`, by `git update-ref -d` on the checked head, not `git branch -d` against the main folder's checkout (#90)
- add: T5-38 run T5-29's manual check once the batch is on `main` (deferred)

### 2026-12-12 — T5-30
- reshape: T5-30 🟢, the `task`, `sprint-start` and `sprint-resume` skills compare with `origin/<default>` after a fetch, not a local default branch that may lag (#89)

### 2026-12-12 — T5-27
- reshape: T5-27 🟢, `start_session` and `start_sessions` take a plan item's `item`, its branch and folder named as *Start* names them (#87)
- meta: a close runs `pnpm ci:report` once, on the work, before its done row; `pnpm check`, not `pnpm ci:local`, before the PR (maintainer)
- add: T5-37 run T5-27's manual check once the batch is on `main` (deferred)

### 2026-12-12 — T1-17
- reshape: T1-17 🟢, T1-16's race test tries a new child when the exit wins the race, instead of failing the run (#88)

### 2026-12-12 — sprint 7.3 plan; T5-26
- plan: 7.3 leads ⚪, queued at #41, from the leads brief; T5-28 → sprint 7.3. Split at planning (maintainer): the permission mode per project and the spend warning → 7.5 project-settings ⚪, queued at #48, not yet planned
- reshape: T5-26 🟢, `CLAUDE.md`'s rule on which `plugin/` a session runs reworded

### 2026-12-12 — next batch
- reshape: T4-12 🟢, CI's nightly macOS schedule kept: 2026-12-11's night ran `e2e` and passed, late (maintainer)
- add: T5-32 `start_sessions` starts a second session in a worktree that has one (maintainer)
- add: T5-33 a branch cut from an unpushed `main` reads as merged once a PR carries that commit, T5-34 the *another session in this folder* note set once and never updated (maintainer)
- add: T5-35 T5-30's manual check, deferred to the batch on main; T5-36 the worktree skill compares with origin's default (maintainer, from T5-30)

### 2026-12-11 — after the batch
- reshape: T5-24 🟢 and T5-25 🟢, the batch's manual checks run together in one build of `main` (maintainer)
- add: T5-27 `start_sessions` takes no plan item, T5-28 the card menu only in a batch, T5-29 a merged branch kept when the main folder lags, T5-30 `/canopy:task start` reads the local `main`, T5-31 recheck `/canopy:sprint-resume` on an open sprint (maintainer)
- add: T5-26 `CLAUDE.md` says the maintainer's Canopy passes the main checkout's `plugin/`, true only of `pnpm dev` (maintainer, from 5.16)

### 2026-12-11 — sprint 5.16 close
- reshape: 5.16 one-workflow 🟢, this repo runs the `canopy` plugin's skills (`/canopy:<name>`), `.claude/commands/` gone, its own rules in `docs/workflow.md`; `CLAUDE.md` → *Toolchain* says one e2e spec is `pnpm e2e e2e/<name>.spec.ts`, with no `--` (maintainer, from T5-23); Phase 5 🟢, all its sprints done
- drop: Deferred, moving this repo's own `.claude/commands/` onto the `canopy` plugin, taken up by the maintainer ahead of its trigger and done by 5.16
- add: T5-25 run 5.16's manual checks with T5-24, once the batch (5.17, T5-20, T5-23, 5.16) is on `main` (maintainer: deferred)

### 2026-12-11 — T5-23
- reshape: T5-23 🟢, a session with no Canopy name is *Session N* for good, kept across restarts, its label on the card's tooltip; a notice names its session in one parenthesis; ADR 0022 amended (#84)

### 2026-12-11 — sprint 5.17 close
- reshape: 5.17 coordinated-start 🟢, one ask per batch to start, remove or end (up to 12), an ask's first command sent once Claude is ready and setup passed, the *Setup* tab out of the way with a mark on the card
- add: T5-24 run 5.17's manual checks once the batch (5.17, T5-23, 5.16) is on `main` (maintainer: deferred)
- add: T1-17 T1-16's race test fails when the child's exit wins the race (maintainer)

### 2026-12-11 — sprint 5.16 open
- reshape: 5.16 one-workflow 🟡 (planned 2026-12-11), in its own worktree, with 5.12 and 5.15 merged; it merges after 5.17, T5-20 and T5-23, so no open branch loses `.claude/commands/` mid-flight; the skills keep their own descriptions (maintainer)

### 2026-12-11 — sprint 5.17 open
- reshape: 5.17 coordinated-start 🟡, in its own worktree beside 5.16, T5-20 and T5-23: a batch holds up to 12, and a first command that isn't sent is told to the repo's lead when one is set (maintainer)

### 2026-12-11 — manual checks (5.15, 5.12)
- reshape: T5-21 🟢 and T5-22 🟢, 5.15's and 5.12's manual checks passed in a build from `main`, prepared, walked and then verified from the repos and Canopy's log (maintainer)
- add: T5-23 an unnamed lead goes by two names in the log and its notices (maintainer)

### 2026-12-11 — the batch checked against the leads brief
- reshape: 7.1's queue row keeps the leads brief's text (restarts after 7.3), which PR #79's merge had dropped; its sprint file depends on 7.3 and notes what the restart keeps and adds
- reshape: 8.1 depends on 7.4, as 7.3 and 7.4 add strings too; its mockup offers *Fly*'s name among its choices, as the leads brief's decision 13 leaves it (maintainer)

### 2026-12-11 — sprint 5.12 close
- reshape: 5.12 batch-coordination 🟢: ownership warnings from each sprint's `touches`, a repo's lead picked from its card for Canopy's notices, and a *`main` moved* notice; ADRs 0004, 0018, 0022 and 0023 amended
- add: T5-22 run 5.12's manual checks once it's on `main` (maintainer: deferred until the merge)

### 2026-12-11 — sprint 5.15 close
- add: T5-21 run 5.15's manual check on `main` (deferred by the maintainer); 5.15 deep-ids 🟢, sprint ids with further levels read, nested in *Plans*, started and taken by the plugin's skills (#65)

### 2026-12-11 — sprint 5.15 open
- add: 5.15 deep-ids 🟡, from #65: sprint ids with further levels, nested in *Plans* after a spike, and taken by the workflow plugin's skills

### 2026-12-11 — sprints 8.1, 8.2, 5.16 and 5.17 plan
- add: 8.1 words planned, after 7.2: the mockup and the `--append-system-prompt` trial at the opening; one table of the words, *Fly* and *Lead* among them, kept by an e2e test; *Claude's words* per project with an e1 check (maintainer)
- add: 8.2 create planned, after 8.1: a welcome with first-run checks; *Create a project* under the projects folder, the layout stored or found there; a private online copy only when ticked (maintainer)
- add: 5.16 one-workflow planned, after 5.12 and 5.15: `.claude/commands/` replaced by the plugin's skills through *Workflow plugin*, this repo's own rules in `docs/workflow.md`; the Deferred row leaves at its close (maintainer)
- add: 5.17 coordinated-start planned, after 5.12 and before 7.3: one ask per batch to start, remove or end; an ask's first command sent after setup passes; the *Setup* tab out of the way (maintainer; reviewed by the repo's lead against the leads brief)

### 2026-12-11 — T5-20
- add: T5-20 a *merges after* on a task's id never clears once that task's session ends (T2-21 waited on a merged T2-33)
- reshape: T5-20 covers a sprint's id too, read from the main folder's plan while it lags `origin` (5.12 waited on a merged 5.15)
- reshape: T5-20 reads the plan as `origin/<default>` has it, for an item whose branch was deleted after its merge (maintainer)
- reshape: T5-20 🟢, a *merges after* on an item clears once it merged, with its session or branch gone (#82)

### 2026-12-11 — T2-21
- reshape: T2-21 🟢, file and shell tabs reorder by dragging, as VS Code's; a dragged tab carries no path, so a terminal ignores it (#78)

### 2026-12-11 — T1-16
- reshape: T1-16 🟢, a resize on an ending terminal no longer throws in main: `PtySession` stops at node-pty's `close`, and a hidden run's uncaught errors go to stderr (#76)

### 2026-12-11 — T4-12
- add: T4-12 CI's nightly macOS run hasn't tested a night: one started 15 h late and found no runner, the next hadn't started (maintainer)

### 2026-12-11 — T2-33
- reshape: T2-33 🟢, a new untitled file from a double-click on *Files*' tab strip, kept across a restart; ADR 0008 amended for `untitled.json` (#75)

### 2026-12-11 — leads and modes brief
- add: the [leads brief](research/briefs/leads-design-brief.md) (`/interview`): *Canopy*, a session of Canopy's own, always on, and a *lead* per project; three modes (manual, semi-auto, full-auto) per project; a lead's Markdown plan pushes; a spend warning; 7.3 leads and 7.4 full-auto in Phase 7 (maintainer)
- reshape: Phase 7's order is 7.3, 7.1, 7.2, 7.4, after 5.17; 7.1, opened and paused for the interview, restarts after 7.3, its layout pick and hook trial kept in the Fly brief; the page keeps the name *Fly* for now (maintainer)
- reshape: the Fly brief's decision 1 (no master session) and the sessions brief's decision 2 (a coordinator is an option) amended by the leads brief (maintainer)

### 2026-12-11 — T5-19
- reshape: T5-19 🟢, a free name for each running session of a repo, and `message`'s refusal for a shared name lists the ids (#74)

### 2026-12-11 — sprint 5.12 open
- reshape: 5.12 batch-coordination 🟡, in its own worktree in the batch of 2026-12-11: a planned overlap (the editor's own `touches` covers the file too) isn't warned; `touches` read as *Plans* reads the file, live in a worktree; merges after T5-19 and 5.15 and before 7.1 (maintainer)

### 2026-12-11 — manual checks (5.11, 5.14, 5.13)
- reshape: 5.11's, 5.14's and 5.13's deferred manual checks passed on `main`, in a dev Canopy beside the packaged one; T5-17's code spans seen in the *Messages* tab (maintainer)
- add: T5-19 two running sessions can share a name (maintainer, 5.14's manual check)
- add: T2-33 a new untitled file from a double-click on *Files*' tab strip (maintainer)
- add: T1-16 a resize on an ending terminal throws in main (maintainer)

### 2026-12-11 — sprint 5.13 close
- no downstream changes: 5.13 plans-several 🟢, a repo's several roadmaps, a key per extra plan, a tab each in *Plans*, keyed *Start*, the session API and the plugin's skills (#53); its manual check runs in the maintainer's Canopy after the merge (maintainer)

### 2026-12-10 — sprint 5.14 close
- no downstream changes (the manual check runs after the merge, maintainer)

### 2026-12-10 — sprint 5.11 close
- no downstream changes (the live `glab` check of `remove_worktree`'s merged-MR check is #70; the manual checks run after the merge, maintainer)

### 2026-12-10 — sprints 7.1 and 7.2 plan
- add: 7.1 fly-watch planned, from the Fly brief: depends on 5.11 only; Canopy's own asks get their buttons in Fly in 7.1, Claude's dialogs *Open* only until 7.2; a *turn ended* card leaves once looked at, in the session or in Fly (maintainer)
- add: 7.2 fly-answer planned, after 7.1: each kind's answer path filled in at its start from 7.1's trial; a question card offers a typed answer if the trial shows it can be sent; a prompt from a card is multi-line, at most 8 KiB (maintainer)

### 2026-12-10 — sprint 5.11 open
- reshape: 5.11 session-actions 🟡: `show`'s link in the caller's *Messages* tab, ADR 0021 amended, and `remove_worktree`'s merged check squash-aware through `gh` or `glab` in repos with *Issues* on (ADR 0020 amended; maintainer)

### 2026-12-10 — T5-17
- reshape: T5-17 🟢, a waiting session's mark on a third line of its card, so the context bar keeps its % and age (maintainer, variant A of four); code spans as code in the message logs (#68)

### 2026-12-10 — T5-18
- reshape: T5-18 🟢, *clear* is told once per head; a hold and its release, or another branch's put-ahead, send nothing again (maintainer); ADR 0023 amended (#67)

### 2026-12-10 — T5-16
- reshape: T5-16 🟢, `/worktree` and the plugin's worktree skill run no check in each new worktree, only the clean-tree and branch checks (#66)

### 2026-12-10 — sprint 5.14 open
- reshape: 5.14 session-names opened in its own worktree, beside 5.11 and merged after it; main finds an added worktree every 10 s itself, focused or not, and types an item's command only with the repo's *Plans* on (maintainer)

### 2026-12-10 — sprint 5.13 open
- open: 5.13 plans-several 🟡, from #53, in a worktree beside 5.11 and 5.14 and merged after both; keyed ids as `ops-1.2`; where detection looks is the repo's choice; `depends_on` within its own plan; P3's layout from a spike (maintainer)

### 2026-12-10 — 5.11 split; 5.13 before 5.12
- add: 5.14 session-names, split from 5.11: names in worktrees, labels from the user's own prompt, a session in each added worktree (maintainer)
- reshape: 5.11 session-actions keeps the asks and the tools that act; 5.13 plans-several moves ahead of 5.12, run beside 5.11 and 5.14 and merged after them; 5.12 after all three (maintainer)

### 2026-12-10 — manual checks (5.7, T5-15, T1-15, T2-29, T2-30)
- reshape: 5.7's deferred manual check and T5-15's passed on `main`; T1-15, T2-29 and T2-30 checked on `main` too, and T2-32's e1 watch passed live (maintainer); T5-17 also renders code spans in the *Messages* tab

### 2026-12-10 — T5-17
- add: T5-17 a waiting session's card squeezes its context bar (maintainer, 5.7's manual check)
- add: T5-18 a *clear* notice re-sent when nothing about the branch changed (maintainer, 5.7's manual check)

### 2026-12-10 — sprint 5.7 close
- reshape: 5.7 merge-order 🟢: Canopy keeps a batch's merge order (ADR 0023): `batch`, `gate` and `merge_after` in the session API, *clear*, *merged* and *ended* notices from Canopy, chips and a menu on each worktree's title row, waiting marks on the cards, and the workflow's steps; `depends_on:` in a sprint file
- reshape: 5.12 batch-coordination gains a *`main` moved* notice for a direct commit to `main`, which 5.7's notices don't cover (maintainer)

### 2026-12-10 — Fly and projects briefs; sprints 5.11, 5.12, 5.13 planned; T5-16
- add: Phase 7 Fly, from the Fly brief (`/interview`): a page that drives every session, before Phase 6, in two sprints, 7.1 fly-watch and 7.2 fly-answer (maintainer)
- reshape: Phase 6 runs after Phase 7; 6.3 carries Fly's answers instead of its own typed keys (maintainer)
- add: 5.11 session-actions planned, after 5.7: the session's requests confirmed in the window, names in worktrees, labels from the user's prompt, a session in each added worktree (maintainer)
- add: 5.12 batch-coordination planned, after 5.11: ownership warnings from `touches`, a coordinator picked from its card (maintainer)
- add: 5.13 plans-several planned (#53), after 5.12 and before Phase 7: a key per extra plan (maintainer)
- reshape: Phase 7 is *Fly*, not *Control*; a card can wait under *Not yet* (maintainer, after review)
- add: Phase 8 Projects, from the projects brief (`/interview`): one plain vocabulary (set C), Claude's words matched per project, *Create a project* and first-run help, in 8.1 words and 8.2 create, after Phase 7 and before Phase 6 (maintainer)
- add: T5-16 drop `/worktree`'s `pnpm check` in each new worktree, 80% of a batch's machine time (maintainer)

### 2026-12-10 — T2-30
- reshape: T2-30 🟢, the session API's light in the window's words: *finished* and *seen* from what the window reports, checked in main against its state (#62)

### 2026-12-10 — T2-29
- reshape: T2-29 🟢, the light tells `/resume` (*seen*) from `/clear` (*idle*) from the conversation's start the adapter reports; `resume-clear-before-prompt` in `pnpm e1 checks` (#61)

### 2026-12-10 — T1-15
- reshape: T1-15 🟢, a dismissed worktree's mark is dropped once git no longer lists it, so one made again at its path shows (#60)

### 2026-12-10 — T5-15
- reshape: T5-15 🟢, `/canopy:plan-init` offers `/canopy:interview` first and drafts from its brief; its manual check after the merge (#59)

### 2026-12-10 — T2-32
- reshape: T2-32 parked ⚪ (maintainer): Claude Code reports no usage credits; `statusline-windows` in `pnpm e1 checks` watches for a new `rate_limits` window (#58)

### 2026-12-10 — sprint 5.7 open
- reshape: 5.7 merge-order 🟡, in its own worktree; at its opening the window's batch view was picked (a chip on each worktree's title row), a new ADR 0023 for the batch, the close steps report the gate, and a branch whose session is closed stays in the batch (maintainer). Its Phase 5 row moved from the Execution queue to Phase 5's Sprints table

### 2026-12-10 — batch rows
- add: T1-15 (#43), T2-32 (#55), T5-15 plan-init offers the interview (maintainer)

### 2026-12-10 — v0.4.0
- add: T4-11 🟢, v0.4.0 published

### 2026-12-10 — sprint 5.7 plan
- add: 5.7 merge-order planned: the sessions brief's step 5.7 split into 5.7 (the merge order, notices, waiting marks), 5.11 session-actions (`start_session`, `remove_worktree`, `end_session`, confirmed in the window; `show`, `rename_session`) and 5.12 batch-coordination (ownership warnings, the coordinator setting); the merge order dynamic, not set by the user (decision 9 amended; maintainer)

### 2026-12-10 — T5-14
- reshape: T5-14 🟢: 5.10's manual checks passed on `main` (maintainer)

### 2026-12-09 — sprint 5.10 close
- reshape: 5.10 message-names 🟢: an unnamed session is *Session N* in the log, the sessions tool and the `from-name`; the reply line gives the sender's id; a session's *Messages* tab shows its own messages, as a chat; ADR 0022 amended
- reshape: T5-13 🟢, built by sprint 5.10
- add: T5-14 run 5.10's manual checks on `main` after its merge (maintainer)

### 2026-12-09 — sprint 5.10 open
- open: 5.10 message-names 🟡, from T5-13 (→ sprint 5.10), in a worktree beside T4-10; the log as a chat (spike D), *Session N* numbered by the window and sent to main with the start request, a name two repos share goes to the sender's repo first (maintainer)

### 2026-12-09 — manual checks (2.14, 5.9, 5.6)
- reshape: T2-31, T5-12 🟢: 2.14's and 5.9's manual checks passed on `main` (maintainer); 5.6's five passed too, and its first found T5-13

### 2026-12-09 — T5-13
- add: T5-13 a message's reply address doesn't work when its sender has no name (maintainer, 5.6's manual checks)
- reshape: T5-13 widened to one name for an unnamed session across the log, the sessions tool and the `from-name`, and the log's layout (maintainer)
- reshape: T5-13 also narrows a session's *Messages* tab to that session's messages; the repo row's ✉ keeps the repo's log (maintainer)

### 2026-12-09 — T4-10
- add: T4-10 `pnpm ci:report`'s Linux run keeps no pnpm store between runs, so it downloads every package again (maintainer)
- reshape: T4-10 🟢, `ci:report`'s Linux install keeps pnpm's store in its cache volume; a warm install 6s, from 50s cold (#56)

### 2026-12-09 — sprint 5.6 close
- no downstream changes: 5.6 messages 🟢, sessions message each other through Canopy (the `message` tool, the trust rule, a log per repo, the inbox posted to with no token; ADR 0022); manual checks after the merge (maintainer)

### 2026-12-09 — sprint 5.9 close
- reshape: 5.9 plan-init 🟢: `/canopy:plan-init` drafts a first roadmap from what a repo has; *Plans* has a tab per repo, one with no plan offering *Start a plan* (the plugin turned on first if off) and then *Turn on Plan source*; `plugin-loads` counts the plugin's skills
- add: T5-12 run 5.9's manual checks on `main` after its merge (maintainer)
- reshape: plans brief, decision 8 noted: every repo has a tab
- reshape: `/sprint-start` and the plugin's skill read a Next hint against the briefs' dated notes (sprint 5.9 retro)

### 2026-12-09 — sprint 2.14 close
- reshape: 2.14 seen-light 🟢, and Phase 2 🟢 again: a seen turn is a green ring (*Seen*), *idle* only before any turn; ADRs 0003 and 0017 amended, the guide's light table updated
- add: T2-29 tell `/resume` from `/clear` in the light (the adapter reports a `SessionStart`'s source), the gaps accepted at 2.14's opening (maintainer)
- add: T2-30 the session API's light in the window's words, after 5.6 (maintainer)
- add: T2-31 run 2.14's manual checks on `main` after its merge (maintainer)

### 2026-12-09 — T2-26
- reshape: T2-26 🟢, the compaction tick follows a `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` in the user's and the folder's settings files' `env`; ADR 0011 amended; e1 check `settings-env` (#47)

### 2026-12-09 — T4-9
- add: T4-9 🟢, CI's macOS `e2e` job leaves pushes to `main` and runs nightly when `main` moved since the last successful nightly run; `pnpm ci:report` checks out a shared clone, not a worktree (maintainer) (#52)

### 2026-12-09 — T2-22
- reshape: T2-22 🟢, the links e2e test's Linux flake was the test typing ahead of `clear`; it now waits for the shell after `clear` and each print (#51)

### 2026-12-09 — T5-11
- reshape: T5-11 🟢, the fake `claude`'s `work` sets registry `busy` before its `UserPromptSubmit`, so a turn left running isn't ended by the held idle (#45)

### 2026-12-09 — T4-8
- reshape: T4-8 🟢, sprint and task PRs are gated by a local `pnpm ci:report` posting `ci:local (macOS)` and `ci:local (Linux)` (Docker); CI's jobs leave those PRs, its macOS job moves to pushes to `main`, runs on demand and on a PR labelled `macos-e2e`; Release's dry run leaves PRs (maintainer's option 1, then Linux local too) (#50)

### 2026-12-09 — T1-14
- reshape: T1-14 🟢, the e1 harness README's checks table gains `ready-after-trust`, `plugin-loads`, `plugin-survives` and `issues-cli`, and says seventeen scenarios run at once (#44)

### 2026-12-09 — T5-11
- add: T5-11 the fake `claude`'s `work` leaves the registry idle, so `session-api.spec.ts` flakes on CI's macOS (maintainer)

### 2026-12-09 — sprint 5.9 open
- reshape: 5.9 plan-init 🟡: every repo gets a tab in *Plans*, one with no plan showing *Start a plan*; with the plugin off it offers to turn it on; the session runs in the repo's own folder (maintainer)

### 2026-12-09 — sprint 2.14 open
- reshape: 2.14 seen-light 🟡, and Phase 2 🟡 while it runs; P3 decided in the window from main's existing state notices, with two gaps accepted: `/resume` inside a session goes grey until its next turn, and `/clear` in a reopened session before any prompt stays dim (maintainer)

### 2026-12-09 — sprint 5.6 open
- open: 5.6 messages 🟡, from the sessions brief, in a worktree beside 2.14, 5.9, T5-8, T2-22, T2-26 and T1-14, merging last; the `message` tool runs with no Claude Code prompt, the log keeps 30 days (maintainer)

### 2026-12-09 — manual checks
- reshape: T2-28, T5-9, T5-10 🟢: 2.12's, 5.8's and 5.4's manual checks passed on `main` (maintainer); T5-9's not-logged-in step left to the e2e test

### 2026-12-09 — sprint 5.4 close
- reshape: 5.4 session-api 🟢: Canopy's MCP server in every session it starts, read-only (sessions, repos, any repo's plan); sessions from the plan named `<repo>-<id>`; each session's inbox kept for 5.6; ADR 0021; e1 checks `session-api` and `session-name`
- add: T5-10 run 5.4's manual checks on `main` after its merge (maintainer)
- add: T1-14 the e1 harness README's checks table gains 5.2's and 5.3's checks
- add: T4-8 a shorter macOS CI job, on hold (maintainer doubts the impact)

### 2026-12-09 — sprint 5.8 close
- reshape: 5.8 issues 🟢: *Plans* lists a repo's open issues through the user's `gh` or `glab` once its *Issues* setting is on; rows and issues linked both ways; *Add to plan* types the add step; `/task add #<n>`; ADR 0020; `issues-cli` in `pnpm e1 checks`
- add: T5-9 run 5.8's manual checks on `main` after its merge (maintainer)
- reshape: the issues brief gains a dated note for the sprint's decisions

### 2026-12-09 — sprint 5.8 open
- reshape: 5.8 issues 🟡, opened in its own worktree beside 5.4, 2.12, T2-27, T5-7, T1-13 and T1-11; at the opening the maintainer chose `glab` for any non-GitHub host, a named issue's state read once with `issue view`, the last list kept in memory, and an `issues-cli` check in `pnpm e1 checks` (P10) (maintainer)

### 2026-12-09 — sprint 2.12 close
- reshape: 2.12 artifacts 🟢: a badge on the card opens the session's latest published artifact (address kept in main, `https` only); an artifact's watch no longer lights *background*; ADR 0003 amended; `artifact-watch` in `pnpm e1 checks`, live only with `--live-artifacts`
- add: T2-28 run 2.12's manual check on `main` after its merge (maintainer)
- reshape: Phase 2 🟢 again now that 2.12 is closed

### 2026-12-09 — T5-7
- reshape: T5-7 🟢, done and dropped tasks fold under a toggle in the *Plans* view; its e2e step found T5-8 (#38)

### 2026-12-09 — T1-11
- reshape: T1-11 🟢, `pnpm e1 watch` runs the adapter's rule and polling (#37)

### 2026-12-09 — T2-27
- reshape: T2-27 🟢, a click on a session opens its *Claude* tab (#36)

### 2026-12-09 — sprint 5.4 open
- open: 5.4 session-api 🟡 (planned 2026-12-09), in a worktree beside 5.8, 2.12, T2-27, T5-7, T1-13 and T1-11; it gains P0, the upgrade regression on Claude Code 2.1.340 before its trial (maintainer)

### 2026-12-09 — T5-8
- add: T5-8 *Plans* can miss an edit made while it reads the plan (found by T5-7, maintainer)
- reshape: T5-8 🟢, *Plans* reads a plan again when it changed during the read; T5-4 looked at with it, not the same race, and stays ⚪ (#46)

### 2026-12-09 — T1-13
- reshape: T1-13 🟢, a failed startup says why and quits (#35)

### 2026-12-09 — sprint 2.12 open
- reshape: 2.12 artifacts 🟡, opened beside 5.4, 5.8 and four tasks; the trial runs as an `artifact` scenario of `pnpm e1 checks`, live only with `--live-artifacts`; the card shows the latest artifact only (maintainer)
- reshape: Phase 2 🟡 while 2.12 is open

### 2026-12-09 — maintainer's comments
- add: T2-27 a click on a session opens its *Claude* tab (maintainer)
- add: T5-7 done tasks in the *Plans* view, under a toggle (maintainer)
- add: brief, sessions working together (`docs/research/briefs/sessions-design-brief.md`): Canopy as the hub of messages between sessions; Phase 5 grows to 5.4 session-api, 5.6 messages, 5.7 batch-coordination (maintainer)
- add: brief, issues in *Plans* (`docs/research/briefs/issues-design-brief.md`) (maintainer)
- add: 5.8 issues ⚪ (queue #28, before 5.4), 2.14 seen-light ⚪ (#30, after 2.12), 5.9 plan-init ⚪ (#31) (maintainer)
- add: 5.4 session-api ⚪ (#29, beside 5.8): the API in every Canopy session, apart from the workflow plugin; read-only first (maintainer)

### 2026-12-09 — v0.3.0
- add: T4-6 🟢, v0.3.0 published
- add: T4-7 move to `tar` 8 once the build tools take it; Dependabot's security update for it fails (maintainer)
- reshape: T4-7 ⏸ waits for a stable `electron-builder` on `tar` 8; alerts #26 and #27 dismissed as build-time only (maintainer)

### 2026-12-09 — sprint 5.5 close
- reshape: 5.5 task-start 🟢: *Start* on a task types `/task start <id>` (`/canopy:task start <id>` with the plugin on, `Work on <id> (its row in <plan file>)` without the workflow), never cut; the new `start` step in both copies of `/task` reads the whole row, marks it 🟡, lists the other open work and sessions, and offers a sprint when the task is bigger; worktree folders from *Start* named from the item's id; slugs without trailing filler words; ADR 0009 amended. Its manual checks found two *Start* bugs from 5.2, fixed: no base when the item's branch existed, and a branch held by a deleted worktree folder
- reshape: T5-6 🟢 (sprint 5.5)
- reshape: T5-3 🟢, its remaining checks finished (maintainer)

### 2026-12-08 — T5-5
- reshape: T5-5 🟢, a busy *Start* in the *Plans* view: *Starting…* on the row and in the menu, failures on the row (#33)

### 2026-12-08 — sprint 5.5 open
- reshape: 5.5 task-start 🟡, in its own worktree beside T5-5, which merges first. At the opening (maintainer): a name typed over the branch's in *Start*'s menu names the folder too, as today; `PlanStartMenu.tsx` shared with T5-5; the bare `/task start <id>` typed whenever the repo has a `task` command or skill; how the step finds sessions left to its opening trial
- reshape: T5-6 → sprint 5.5

### 2026-12-08 — sprint 5.5 plan
- add: 5.5 task-start ⚪, from T5-6: *Start* on a task types `/task start <id>`, a new workflow step; *Start* names worktree folders as `/worktree` does. Queue #27, beside T5-5, which merges first; 5.4 stays the session API (maintainer)
- reshape: T5-6 → sprint 5.5 (planned)

### 2026-12-08 — manual checks of the day's merges
- reshape: T2-25 🟢 and T5-2 🟢, every check passed (maintainer); T5-3 🟡, run in part, three checks still to run
- add: T5-5 a busy *Start* in the *Plans* view (maintainer, from T5-3)
- add: T5-6 *Start* on a task types `/task start <id>`, a new step that reads the whole row, marks it 🟡, checks the other open work and offers a sprint when it's bigger; *Start* names worktrees as `/worktree` does (maintainer, from T5-3)

### 2026-12-08 — sprint 5.2 close
- reshape: 5.2 start-from-plan 🟢: *Start* and a right-click menu of places on each sprint and task row; the prompt typed on the adapter's ready signal, with 5.3's `canopy:` prefix when the plugin is on; *start in* defaults; the per-repo setup script; ADRs 0003, 0009 and 0015 amended; `ready-after-trust` in `pnpm e1 checks`. Its Phase 5 row moved from the Execution queue to the phase's table
- add: T5-3 5.2's manual checks, deferred until it's on `main` (maintainer)
- add: T1-13 say why and quit when startup fails, instead of hanging with no window (maintainer)
- add: T5-4 the start-from-plan e2e test's one timeout as *Plans* first opened (maintainer)

### 2026-12-08 — sprint 5.3 close
- T2-22: the flaky Linux link test failed again in 5.3's Release dry run; its rerun passed
- reorder: 5.3 workflow-plugin 🟢 merges after 2.11 and ahead of 5.2 instead of last; 5.2 brings `main` in, resolves its overlaps with 5.3 and passes `canopy:` to its typed prompt when *Workflow plugin* is on (maintainer)
- reshape: the Deferred row on extracting the workflow commands is done; it becomes moving this repo's own commands onto the plugin, once the plugin has been lived with in another repo

### 2026-12-08 — sprint 2.11 close
- add: T2-25 run 2.11's manual checks on `main` after its merge (titles, a real PR's badge, a worktree removed by hand)
- add: T2-26 see a `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` set in the user's settings files' `env` (maintainer)
- reshape: 2.11 session-cards 🟢: two-line session cards, banded titles, a gone mark, a PR badge and a compaction tick; P5's + on a gone worktree is gone, not disabled. Phase 2 🟢 again, with 2.12 planned

### 2026-12-08 — sprint 2.11 open
- reshape: 2.11 session-cards 🟡, in its own worktree; Phase 2 🟡 again. The Plan stands; `state.ts` is left to T1-10. Its `pr` trial runs on its own draft PR, and the compaction trial before the spike (maintainer)

### 2026-12-08 — sprint 2.13 close
- reshape: 2.13 chrome-spike 🟢: one Claude browser for every session works today; a browser per repo or session rests on an undocumented variable; a browser in Canopy's pane is blocked
- add: T2-23 a README note on giving Claude in Chrome its own Chrome profile, chosen once with `/chrome` (maintainer)
- add: T2-24 the macOS "access your data from other apps" notice when `claude --chrome` runs under Canopy (maintainer)
- defer: a browser per repo or session that Canopy launches, until Claude Code documents choosing a browser at launch (maintainer)

### 2026-12-08 — sprint 2.13 open
- open: 2.13 chrome-spike 🟡, in a worktree beside T1-10, T2-18, 2.11, 5.2 and 5.3; Phase 2 stays 🟢 until 2.11 opens, as planned. The Plan is unchanged; the maintainer signs in to the throwaway Chrome profile when the trial asks (maintainer)

### 2026-12-08 — T2-18
- reshape: T2-18 🟢: the 2026-12-07 `statusline-cost-switch` FAIL was the harness's `/exit` beating the status line's last report, not a Claude Code change; the harness waits for it, and the check calls a lost one a WARN (#27)

### 2026-12-08 — T1-10
- reshape: T1-10 🟢, a permission prompt's late `PreToolUse` keeps *needs you*; `permission-order` re-checks it (#28)

### 2026-12-08 — sprint 5.3 open
- reshape: 5.3 workflow-plugin 🟡, in its own worktree; merges last, after T1-10, T2-18, 2.11 and 5.2 (maintainer)
- 5.3's opening trial on Claude Code 2.1.339: `--plugin-dir` loads with no prompt of its own and survives `/clear`, `/compact`, `/resume` and `--resume`; a plugin command typed with arguments must be namespaced (`/canopy:sprint-start <id>`), which 5.2's typed prompt follows
- 5.3: the plugin is named `canopy` and its steps are skills (maintainer)
- 5.3's duplicate unnumbered row in the Execution queue dropped; #26 is its row
- add: T5-2 5.3's manual checks, deferred until it's on `main` (maintainer)

### 2026-12-08 — sprint 5.2 open
- open: 5.2 start-from-plan 🟡 (planned 2026-12-08)
- reshape: 5.2 types its prompt from main once the Claude adapter says the session is ready (the registry entry, which appears only after the trust prompt; no hook fires at startup on 2.1.339), with a `ready-after-trust` check in `pnpm e1 checks` (opening trial; maintainer)
- reshape: the per-repo setup script leaves Phase 3's hold for 5.2: a repo file turned on per repo, run in a *Setup* tab beside Claude in each new worktree Canopy makes; Canopy links no files itself (maintainer)

### 2026-12-08 — sprints 5.2 and 5.3 plan
- plan: 5.2 start-from-plan ⚪, queued at #25: a hover *Start* and a right-click menu; sprints and tasks start in a new worktree by default, set app-wide and per repo (maintainer)
- plan: 5.3 workflow-plugin ⚪, queued at #26: all eight commands in the plugin; this repo keeps its own commands until the plugin has been lived with elsewhere (maintainer)
- 2.11, 2.13, 5.2, 5.3, T1-10 and T2-18 run in parallel worktrees; merge order T1-10, T2-18, 2.11, 5.2, 5.3, with 2.13 any time (maintainer)

### 2026-12-08 — T1-12
- add: T1-12 re-measure the signals after Claude Code 2.1.339, before six parallel worktrees (2.11, 2.13, 5.2, 5.3, T1-10, T2-18) (maintainer)
- reshape: T1-12 🟢: every signal holds on 2.1.339; the harness reads the question dialog's new hint line

### 2026-12-08 — feedback; sprints 2.11–2.13 plan; Phase 6 Phone
- plan: 2.11 session-cards ⚪, queued at #22: two-line cards, titles that stand out, a gone worktree made plain, an open PR's badge and a compaction tick, from a spike (maintainer)
- plan: 2.12 artifacts ⚪, queued at #23, after 2.11: an artifact's badge and a watch not lit as *background*, its trial at the opening (maintainer)
- plan: 2.13 chrome-spike ⚪, queued at #24: a browser per session for Claude in Chrome, spiked before anything is built (maintainer)
- Phase 2 stays 🟢 until 2.11 opens (maintainer)
- add: Phase 6 Phone ⚪, from the [phone brief](research/briefs/phone-design-brief.md) (`/interview`, maintainer): Canopy controlled from a phone over the user's own VPN, after Phase 5

### 2026-12-07 — v0.2.0
- add: T4-5 🟢, v0.2.0 published
- add: T2-22 the terminal-links end-to-end test is flaky on Linux (the v0.2.0 Release run)

### 2026-12-07 — manual checks on `main`
- reshape: T2-19 (2.9), T2-20 (2.10) 🟢; 1.6's three checks passed (maintainer)
- reshape: T5-1 (5.1) 🟢 except the overlays and the live follow of a worktree's edit, left to daily use (maintainer)

### 2026-12-07 — sprint 2.10 close
- reshape: 2.10 session-tabs 🟢: the shells in a panel under the session's tabs, shown under *Claude*, *Changes* and *Files* (⌘J, resizable); every opened file a tab in *Files*, keeping its edits, place and undo; T2-13, T2-15 🟢
- reshape: Phase 2 🟢, all its sprints done
- add: T2-20 2.10's manual checks, deferred until the parallel sprints are on `main` (maintainer)
- add: T2-21 reorder file and shell tabs by dragging, the sprint's open question (maintainer)

### 2026-12-07 — sprint 5.1 close
- reshape: 5.1 plans-view 🟢: a *Plans* view beside *Usage* reads each repo's plan across its open branches, overlaid from their merge base; the plan format (`docs/plan-format.md`) and ADR 0018; *Plan source* per repo; ADR 0013 amended. Phase 5 stays 🟡 for 5.2–5.4
- add: T5-1 5.1's manual checks, deferred until the parallel sprints are on `main` (maintainer)

### 2026-12-07 — sprint 2.10 open
- open: 2.10 session-tabs 🟡, queued at #21; T2-13, T2-15 → sprint 2.10. Chosen from a spike at opening (maintainer): the shells in a panel under the tabs, shown under every tab; every opened file a tab, no preview tab

### 2026-12-07 — sprint 2.9 close
- reshape: 2.9 terminal-links 🟢: ⌘-click paths (to *Files* or the editor) and links (to the browser) in the terminals, drops type paths; ADR 0019; T2-12, T2-14, T2-17 🟢
- reshape: P7 a drag from *Files* lands on a terminal's tab, since a session shows one tab at a time (maintainer)
- add: T2-19 2.9's manual checks, deferred until the parallel sprints are on `main` (maintainer)
- add: Deferred, a shell's paths read from its own folder after `cd` (OSC 7)

### 2026-12-07 — sprint 1.6 close
- reshape: 1.6 lights-agents 🟢; T1-9 and T1-6 🟢 sprint 1.6: a background agent's light stays *background*, and an early Esc ends the turn (ADR 0003, amended)
- add: T1-10 and T2-18, the full `pnpm e1 checks` run's two FAILs, added mid-sprint
- add: T1-11 `pnpm e1 watch` runs the adapter's rule

### 2026-12-07 — sprint 1.6 open
- open: 1.6 lights-agents 🟡, queued at #19; T1-9 and T1-6 → sprint 1.6
- add: T1-10 a permission prompt can show *working* (async hook order); T2-18 `statusline-cost-switch` failed after `/resume`. Both from 1.6's full `pnpm e1 checks` run, failing with `main`'s rule too
- the trials at opening: a background agent's own tool hooks carry `agent_id` and turned the light *working* (T1-9's cause), the registry stays `busy` while it runs, and it can ask for permission; an Esc 50 ms after Enter makes the registry `idle` before the prompt's hook arrives (T1-6's cause). The rule remembers that the turn ended, so an answered agent prompt returns to *background* (maintainer; sprint 1.6 Log)

### 2026-12-07 — T4-3
- reshape: T4-3 🟢, `pnpm screenshots` builds the app and rewrites the README's screenshots (#22)

### 2026-12-07 — T2-16
- reshape: T2-16 🟢, long lines wrap in *Files* when Settings → Terminal → Editor → *Wrap long lines* is on (#21)

### 2026-12-07 — T2-11
- reshape: T2-11 🟢, the DOMPurify override dropped (#20); upgrading Monaco once it vendors a patched DOMPurify stays its follow-up

### 2026-12-07 — sprint 2.9 open
- open: 2.9 terminal-links 🟡, queued at #20; T2-12, T2-14, T2-17 → sprint 2.9. Chosen at opening (maintainer): a path outside the session's folder opens in the *Open in…* editor; links open on ⌘-click; a dropped file is typed as an absolute path, escaped as Terminal does; a drag from *Files* counts as a drop
- reshape: Phase 2 🟡 again, for 2.9 and 2.10

### 2026-12-07 — sprint 5.1 open
- open: 5.1 plans-view 🟡 (planned 2026-12-07); Phase 5 🟡
- decide: placement from the spike, a *Plans* view beside *Usage* (maintainer); the format names task branches too;
  open branches are those not merged into the default branch (sprint 5.1 Log)

### 2026-12-07 — feedback; Phase 5 Plans
- add: T1-9 a background agent shows *working*, not *background*; T2-16 wrap lines in *Files*; T2-17 drop a file onto a terminal to type its path (maintainer)
- add: Phase 5 Plans ⚪, from the [plans brief](research/briefs/plans-design-brief.md) (`/interview`, maintainer); it settles the Deferred row on extracting the workflow commands (its step 5.3)
- plan: 5.1 plans-view ⚪, queued at #18

### 2026-12-06 — v0.1.0 released; feedback
- reshape: T4-2 🟢, v0.1.0 published; Phase 4 🟢
- add: T2-12 file paths and T2-14 web links clickable in the terminals; T2-13 several files open as tabs; T2-15 rethink the + tab for shells, each with its options (maintainer)

### 2026-12-06 — sprint 2.8 close
- reshape: 2.8 lights-usage 🟢: the light as an edge bar and a header pill, and a *Usage* view over `usage.json` (ADR 0017)
- reshape: Phase 2 🟢, all its sprints done; its Ships names usage over time

### 2026-12-06 — sprint 2.8 open
- open: 2.8 lights-usage 🟡, before T4-2. From a spike: the light as a thick edge bar on each sidebar row, the header's dot a pill; a *Usage* view with hand-made SVG charts over a daily-totals `usage.json` (maintainer)
- the cost trial at opening: `/clear` resets `cost.total_cost_usd` to 0, `/resume <id>` and `--resume` take the conversation's saved total, `/compact` keeps counting; so its increase is counted per conversation (sprint 2.8 Log)
- reshape: T4-2 waits for 2.8 to merge (maintainer)

### 2026-12-06 — Dependabot alerts
- add: T4-4 recheck the 19 dismissed Dependabot alerts (build-time only, through `electron-builder`) once it takes `tar` 8 (maintainer)

### 2026-12-06 — sprint 4.2 close
- reshape: 4.2 docs 🟢: a README of Canopy as it is, with screenshots from `tools/screenshots/` replaying a real Claude screen, install from 4.1's builds and a first session; `docs/guide.md`; T4-1
- add: T4-2 tag `v0.1.0` and publish the release; Phase 4 stays 🟡 until it's out, since its exit is a stranger installing from the README
- add: T4-3 a `pnpm screenshots` script, left out while 4.1 owned `package.json`

### 2026-12-06 — sprint 4.1 close
- reshape: 4.1 build 🟢: `pnpm dist`, ad-hoc signed macOS `.dmg` files and a Linux AppImage, a tag-driven draft release with a dry run on packaging PRs, ADR 0016 accepted
- add: T2-11 drop the DOMPurify override, which never reaches the build (Monaco vendors its own)
- reshape: T1-5 🟢, done in sprint 4.1

### 2026-12-06 — sprint 4.2 open
- open: Phase 4 🟡; 4.2 docs 🟡, beside 4.1 build. Screenshots replay a real Claude screen through the fake `claude`, from a committed script under `tools/screenshots/`; *Settings* and the lights legend among them; user docs are the README plus `docs/guide.md` (maintainer)
- reshape: T4-1 🟢 sprint 4.2; the check ran at opening and the name is kept (maintainer)

### 2026-12-06 — sprint 4.1 open
- open: Phase 4 🟡; 4.1 build 🟡, beside 4.2 docs. macOS `.dmg` for Apple silicon and Intel plus a Linux x64 AppImage; a `v*` tag builds a draft release; version 0.1.0 (maintainer)
- reshape: `pnpm dev` keeps its data in its own `canopy-dev` folder and starts fresh, since a packaged `Canopy` and dev's `canopy` are one folder on a case-insensitive disk (maintainer); the packaged app honours `CANOPY_USER_DATA_DIR` and `CANOPY_HIDE_WINDOW`, so it can be tested safely
- reshape: T1-5 → sprint 4.1

### 2026-12-06 — T2-10
- reshape: T2-10 🟢, a `/compact` in a real session showed *working* until it ended (maintainer)

### 2026-12-06 — sprint 2.7 close
- reshape: 2.7 harness 🟢 (`pnpm e1 checks`, and a compacting session shows *working*); T1-7 and T2-1 🟢
- add: T2-10 run a `/compact` in a real session after the merge

### 2026-12-06 — sprint 2.5 close
- reshape: 2.5 git history 🟢: the push status, the *Graph* and a commit's files and diffs, read-only; ADR 0013 amended

### 2026-12-06 — sprint 2.6 close
- reshape: 2.6 look 🟢, with T2-5 🟢; the repo row's *New session* became a + (P6)

### 2026-12-06 — sprint 2.6 open
- open: 2.6 look 🟡. Every button in the window gets the new look, not just the sidebar's; the prototype shows both repo shadings (one panel for every repo, or a tint per repo); long repo names stop shrinking on hover (sprint 2.4 close) (maintainer)
- reshape: T2-5 → sprint 2.6 (maintainer)

### 2026-12-06 — sprint 2.5 open
- open: 2.5 git history 🟡. A commit opens to its files and their diffs; the graph shows VS Code's *Auto* refs (the branch, its upstream, the base); the push status counts commits to push and to pull (maintainer)

### 2026-12-06 — sprint 2.7 open
- open: 2.7 harness 🟡 — `pnpm e1 checks` re-measures every Claude Code behaviour Canopy depends on; T1-7 and T2-1 → sprint 2.7. Widened from T1-7 to ADR 0003's amendments too (maintainer)
- T2-1's trial run at opening: `/compact` keeps the session id and sends no `SessionEnd`, as assumed (sprint 2.7 Log)
- reshape: 2.7 also shows a compacting session as *working*; the trial found it shown *idle* (maintainer)

### 2026-12-06 — sprint 2.4 close
- reshape: 2.4 settings 🟢, with found worktrees, collapsing, and T1-8, T2-7, T2-8 🟢
- add: T2-9 check *Open in…* with Cursor, Zed and a custom command where they're installed

### 2026-12-06 — 2.4 collapse; 2.5 git history and 2.6 look queued
- reshape: 2.4 also lets each repo and each worktree group collapse in the sidebar, remembered across restarts (maintainer)
- add: 2.5 git history ⚪ — the branch's push status and the repo's history graph in the *Changes* tab, read-only (maintainer)
- add: 2.6 look ⚪ — softer buttons and a shade per repo in the sidebar, prototype first (maintainer)

### 2026-12-06 — sprint 2.4 open
- open: 2.4 settings 🟡. A trial settled which `claude` flags Settings refuses: `--bare` and `--safe-mode` skip Canopy's hooks
- reshape: 2.4 also shows worktrees found in a repo's git in the sidebar, greyed until added (maintainer)
- add: T1-8 the light turns red again after a quick answer to a question; T2-8 Shift+Enter in Claude's tab. Both, and T2-7, → sprint 2.4 (maintainer)

### 2026-12-06 — sprint 2.4 plan
- plan: 2.4 settings ⚪ — a Settings view in the main window with worktree defaults, the *Open in…* editor, terminal and Monaco text, Claude's path and extra flags, and per-repo worktree choices (maintainer chose the scope and layout)
- reshape: the per-repo setup script stays in Phase 3, on hold, not in 2.4 (maintainer)

### 2026-12-06 — git actions and Phase 3 on hold; 2.4 settings
- reshape: Phase 2's git panel stops at its read side (sprint 2.2); stage, commit, push, pull and switch branch ⏸, with a Deferred row (maintainer)
- reshape: Phase 3 worktree lifecycle ⏸, with a Deferred row; the per-repo setup script may move to 2.4 as a setting (maintainer)
- add: 2.4 settings ⚪ (app-wide and per-repo settings; the worktree choice leaves the sidebar), queued next (maintainer)

### 2026-12-05 — T2-4, T2-6, T2-7
- add: T2-6 fresh-setup fixes — Electron's binary on install, Node and pnpm setup docs, an e2e race, e2e with the window hidden (done, #11)
- add: T2-7 keys typed before a session has started are dropped (#12)
- reshape: T2-4 🟢, a pnpm override pins DOMPurify 3.5.1, since Monaco 0.58.0 still pins 3.4.17 (#11)

### 2026-12-05 — sprint 2.3 close
- reshape: T2-2 🟢, its four manual checks of *Changes* passed in sprint 2.3
- add: T2-4 clear the DOMPurify alerts that come in through Monaco
- add: T2-5 make the lights' meanings easy to recall (a legend or clearer tooltips)

### 2026-12-05 — sprint 2.3 plan and open
- add: 2.3 files 🟡 (a Files tab: tree and light edits in Monaco; ADR 0014). Saved with ⌘S, delete to the Trash after a confirm, ignored files dimmed, one open file at a time (maintainer)
- reshape: T2-2 → sprint 2.3, run last with 2.3's own manual checks (maintainer)

### 2026-12-05 — T2-3
- add: T2-3 fix the e2e race between a prompt and quitting (done)

### 2026-12-05 — sprint 2.2 close
- add: T2-2 run 2.2's manual checks of *Changes*; the next Phase 2 sprint opens with them

### 2026-12-05 — sprint 2.2 open
- 2.2 changes 🟡. *Changes* goes right after *Claude*; whitespace-only changes are hidden by default, with a toggle
  (maintainer)

### 2026-12-05 — sprint 2.1 close
- reshape: Phase 2 also ships session and plan usage (sprint 2.1)
- reshape: T1-7 also covers `/resume` and `/clear` inside a session and the status line's JSON
- add: T2-1 trial `/compact` inside a session with Canopy's hooks

### 2026-12-05 — sprint 2.1 amend
- reshape: 2.1 adds usage: each session's context and cost, and the plan's 5-hour and weekly limits at the bottom of
  the sidebar, from a status line Canopy passes per session, keeping the user's own (ADR 0011). 2.2's ADRs
  renumbered to 0012 and 0013 (maintainer)

### 2026-12-05 — sprint 2.1 open
- Phase 2 in progress; 2.1 tabs 🟡. ⌘W closes a shell tab, and shell tabs show the program running in them
  (maintainer)

### 2026-12-05 — sprints 2.1 and 2.2 plan
- add: 2.1 tabs (tabs per session, shells, Open in VS Code) and 2.2 changes (uncommitted changes and their diff in Monaco), queued after 1.3. Layout chosen from a prototype: tabs, one view at a time (maintainer)

### 2026-12-05 — 1.3 notify on hold
- reshape: 1.3 notify ⏸ (notifications, Dock badge, mute, Focus); the lights are enough for now. A Deferred row names the trigger. Phase 1 stays 🟡 until it resumes

### 2026-12-05 — sprint 1.5 close
- add: T1-7 the `--resume` trial in the E1 harness, re-checked after Claude Code upgrades

### 2026-12-05 — sprint 1.5 open
- open: saved sessions come back after a restart and reopen with `--resume` in their own folder
- reorder: 1.5 before 1.3 (maintainer)

### 2026-12-04 — sprint 1.4 close
- reshape: sprint 1.5 reopens each session in its own folder, a worktree included

### 2026-12-04 — sprint 1.4 open
- open: a worktree for a second session; per-repo ask/always/never setting (`repos.json` version 2); adding a worktree's folder adds its repo

### 2026-12-04 — sprint 1.4 plan
- plan: a worktree for a second session — new (from the default branch) or existing; list rows show branch and age
- reorder: 1.4 before 1.3 (maintainer: parallel sessions on one repo shouldn't share a folder)

### 2026-12-04 — sprint 1.2 close
- reshape: sprint 1.2 gained a sixth light, *background* (maintainer's testing); ADR 0003 amended, brief noted
- add: T1-6 Esc within ~250 ms of a prompt can leave the light *working*
- reshape: sprint 1.4 also decides whether the list shows more than label and light (1.2's open question)

### 2026-12-04 — sprint 1.2 open
- open: several sessions, list grouped by repo, status lights; T1-3 → sprint 1.2
- reshape: quitting asks first while a session is working or needs you (open question settled at opening)

### 2026-12-04 — sprint 1.2 plan
- plan: several sessions, list grouped by repo, status lights, repos saved, end-to-end test; T1-3 → sprint 1.2 (planned)
- decided: a second session on a repo runs in the same folder until 1.4; the end-to-end test uses a fake `claude` and runs in CI on macOS; a running session can be stopped from the list after a confirm

### 2026-12-04 — sprint 1.1 close
- add: T1-5 drop the Electron release-age exemption once it's past the limit
- reshape: sprint 1.2 also adds an end-to-end window test and replaces the debug line with the lights

### 2026-12-04 — sprint 1.1 open
- open: Electron shell and one Claude session; T1-1, T1-2, T1-4 → sprint 1.1

### 2026-12-04 — Phase 1 planned
- split: Phase 1 into sprints 1.1 shell, 1.2 lights, 1.3 notify, 1.4 worktree-start, 1.5 resume; 1.1 planned in full
- decided: React + electron-vite (ADR 0007 in 1.1); permission mode left to the user's settings (T1-4)

### 2026-12-04 — sprint 0.2 close
- add: Phase 1 tasks T1-1 to T1-4 from E1's findings (trust prompt, node-pty packaging, interrupts, permission mode)
- reshape: Phase 0 done; Phase 1 sprints are split at its planning, seeded by ADRs 0003 and 0006

### 2026-12-04 — sprint 0.2 open
- no downstream changes; light-state meanings settled (see the sprint Log)

### 2026-12-04 — sprint 0.1 close
- no downstream changes

### 2026-12-04 — sprint 0.1 open
- add: roadmap created from the design brief; phases 0–4, sprints 0.1 (🟡) and 0.2 (⚪), task T4-1, deferred list
