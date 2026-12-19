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
| 6 | Phone | *Fly* on a phone over the user's own VPN (Tailscale, WireGuard tried): one web app any paired Mac serves, holding every Mac, an asleep one's last snapshot greyed; QR pairing per Mac; Fly's cards answered, Canopy's asks and a batch's start confirmed, Canopy's session as a pinned chat, a read-only terminal; opt-in push; Plans, Activity and Usage ([phone brief](research/briefs/phone-design-brief.md), amended 2026-12-19). After Phase 7 (Fly) and before Phase 8 (Projects) (maintainer, 2026-12-19) | The maintainer, away from the desk, learns from the phone that a session needs them and unblocks it from the phone, on either Mac, while the other is asleep | ⚪ |
| 7 | Fly | A *Fly* page in the window that drives every session: one queue of what needs the user (prompts, questions and plan approvals with their options; turns ended with the last reply; Canopy's own asks; branches clear to merge), answered in place, beside each session's progress ([Fly brief](research/briefs/fly-design-brief.md)); *Canopy*, a session of Canopy's own, and a *lead* per project, in three modes ([leads brief](research/briefs/leads-design-brief.md)). Before Phase 6 | The maintainer answers every session from Fly without looking for the session that waits | 🟡 |
| 8 | Projects | One plain vocabulary for developers and non-programmers alike (*Project*, *Branch*, *Snapshot*, *Back up*, *Review request*, *Merge into main*), in the window and, per project, in what Claude says; *Create a project* under `~/Canopy/`, with an optional GitHub or GitLab copy; first-run help ([projects brief](research/briefs/projects-design-brief.md)). After Phases 7 and 6 (maintainer, 2026-12-19) | The newcomer walk passes: from the README alone, on a fresh macOS account, a project is created, Claude builds a page, and it's snapshotted and backed up | ⚪ |

## Execution queue

The order sprints are worked in. Parallel sprints are fine; this is priority, not a lock.

| # | Sprint | Status | Notes |
|---|---|---|---|
| 1 | [0.1 foundation](sprints/phase-0/sprint-0.1-foundation.md) | 🟢 | Repo files, commands, roadmap, ADRs 0001–0005, toolchain, CI |
| 2 | [0.2 status-spike](sprints/phase-0/sprint-0.2-status-spike.md) | 🟢 | E1: can hooks injected per session report every state within 2 s?… |
| 3 | [1.1 shell](sprints/phase-1/sprint-1.1-shell.md) | 🟢 | Electron + React + electron-vite; one Claude session in a terminal… |
| 4 | [1.2 lights](sprints/phase-1/sprint-1.2-lights.md) | 🟢 | Claude adapter (ADR 0004) with the ADR 0003 rule… |
| 5 | [1.4 worktree-start](sprints/phase-1/sprint-1.4-worktree-start.md) | 🟢 | A second session on a repo offers a new worktree (from the default branch) or an existing one (brief D4); per-repo ask/always/never setting; adding a worktree's folder adds its repo; list rows show branch and age; ADR 0009. Moved ahead of 1.3 (maintainer, 2026-12-04) |
| 6 | [1.5 resume](sprints/phase-1/sprint-1.5-resume.md) | 🟢 | Sessions with a conversation are saved (`sessions.json`) and come back… |
| 7 | 1.3 notify | ⏸ | macOS notifications for "needs you", Dock badge, per-session mute, Focus. Not yet planned. On hold (maintainer, 2026-12-05): the lights are enough for now; it comes back when there's demand (Deferred) |
| 8 | [2.1 tabs](sprints/phase-2/sprint-2.1-tabs.md) | 🟢 | Tabs in each session's pane (Claude, then shells, later Changes and Files); shells in the session's folder that end with it; Open in VS Code; a Session menu with shortcuts; each session's context and cost as bars, and the plan's 5-hour and weekly limits, from a status line (ADR 0011); sessions followed through `/resume` and `/clear` |
| 9 | [2.2 changes](sprints/phase-2/sprint-2.2-changes.md) | 🟢 | A Changes tab: uncommitted changes against `HEAD`, grouped as VS Code… |
| 10 | [2.3 files](sprints/phase-2/sprint-2.3-files.md) | 🟢 | A Files tab: tree of the session's folder (new, rename, move, delete to the Trash) and light edits in Monaco with ⌘S; ADR 0014 (what Canopy may write); manual checks last, T2-2's included; depends on 2.2 |
| 11 | [2.4 settings](sprints/phase-2/sprint-2.4-settings.md) | 🟢 | A Settings view in the main window (⌘, or a gear in the sidebar)… |
| 12 | [2.5 git history](sprints/phase-2/sprint-2.5-git-history.md) | 🟢 | In the *Changes* tab: whether the branch's commits are pushed… |
| 13 | [2.6 look](sprints/phase-2/sprint-2.6-look.md) | 🟢 | Picked from a prototype: one soft button style across the window… |
| 14 | [2.7 harness](sprints/phase-2/sprint-2.7-harness.md) | 🟢 | `pnpm e1 checks`: the E1 harness re-measures every Claude Code… |
| 15 | [4.1 build](sprints/phase-4/sprint-4.1-build.md) | 🟢 | `pnpm dist` and a release workflow: a `v*` tag builds a draft GitHub Release with macOS `.dmg` files (Apple silicon, Intel) and a Linux x64 AppImage, unsigned with an ad-hoc signature, each smoke-tested with the fake `claude`; `pnpm dev` moves to its own `canopy-dev` data folder; the packaged app finds the login shell's PATH; an icon; ADR 0016; T1-5. Beside 4.2 |
| 16 | [4.2 docs](sprints/phase-4/sprint-4.2-docs.md) | 🟢 | A README that shows Canopy as it is today, with screenshots from a… |
| 17 | [2.8 lights-usage](sprints/phase-2/sprint-2.8-lights-usage.md) | 🟢 | Each session's light as a thick bar down its sidebar row's left edge… |
| 18 | [5.1 plans-view](sprints/phase-5/sprint-5.1-plans-view.md) | 🟢 | Placement from a spike (a *Plans* view beside *Usage*)… |
| 19 | [1.6 lights-agents](sprints/phase-1/sprint-1.6-lights-agents.md) | 🟢 | A background agent's light stays *background* through its own hooks… |
| 20 | [2.9 terminal-links](sprints/phase-2/sprint-2.9-terminal-links.md) | 🟢 | ⌘-click a path in Claude's terminal or a shell… |
| 21 | [2.10 session-tabs](sprints/phase-2/sprint-2.10-session-tabs.md) | 🟢 | Picked from a spike: the shells move into a panel under the session's… |
| 22 | [2.11 session-cards](sprints/phase-2/sprint-2.11-session-cards.md) | 🟢 | From a spike: two-line session cards (label; branch, context bar, age), cost only in the header; worktree titles that stand out from the repo's tint; a gone worktree that can't be missed; an open PR's badge from the status line's `pr`; a tick on the context bar where the session auto-compacts; `pnpm e1 checks` gains `statusline-pr` and `autocompact-point` |
| 23 | [2.12 artifacts](sprints/phase-2/sprint-2.12-artifacts.md) | 🟢 | From its opening trial: a badge on the card (a small orange page) that… |
| 24 | [2.13 chrome-spike](sprints/phase-2/sprint-2.13-chrome-spike.md) | 🟢 | A spike, no code: can each session get its own browser that Claude in… |
| 25 | [5.2 start-from-plan](sprints/phase-5/sprint-5.2-start-from-plan.md) | 🟢 | A *Start* on each sprint and open task row in *Plans* (hover, or a right-click menu of places): a session in a new worktree on the format's branch name, the repo's folder or the worktree on that branch, its prompt typed and not sent, once the adapter says Claude is ready (after the trust prompt); *Sprints start in* and *Tasks start in* in Settings, a new worktree by default; a per-repo *Setup script* run in a *Setup* tab of each new worktree Canopy makes (off Phase 3's hold). Beside 2.11, 2.13, 5.3 |
| 26 | [5.3 workflow-plugin](sprints/phase-5/sprint-5.3-workflow-plugin.md) | 🟢 | The eight workflow commands as a generic plugin shipped in Canopy,… |
| 27 | [5.5 task-start](sprints/phase-5/sprint-5.5-task-start.md) | 🟢 | From T5-6: *Start* on a task types `/task start <id>`, a new workflow… |
| 28 | [5.8 issues](sprints/phase-5/sprint-5.8-issues.md) | 🟢 | From the issues brief: an *Issues* section in *Plans*, read through… |
| 29 | [5.4 session-api](sprints/phase-5/sprint-5.4-session-api.md) | 🟢 | From the sessions brief: an MCP server Canopy passes to every session… |
| 30 | [2.14 seen-light](sprints/phase-2/sprint-2.14-seen-light.md) | 🟢 | A finished turn stays green once seen: bright until looked at, a green… |
| 31 | [5.9 plan-init](sprints/phase-5/sprint-5.9-plan-init.md) | 🟢 | A `/canopy:plan-init` skill that drafts a roadmap in the plan format… |
| 32 | [5.6 messages](sprints/phase-5/sprint-5.6-messages.md) | 🟢 | From the sessions brief: a `message` tool in the session API,… |
| 33 | [5.10 message-names](sprints/phase-5/sprint-5.10-message-names.md) | 🟢 | From T5-13: one name for a session with none (*Session N*, numbered by the window and kept in main) in the sidebar, the log, the sessions tool and the `from-name`; the reply line gives the sender's id; a session's *Messages* tab shows only its messages, as a chat (spike D); ADR 0022 amended. Beside T4-10 |
| 34 | [5.7 merge-order](sprints/phase-5/sprint-5.7-merge-order.md) | 🟢 | From the sessions brief, split in three (5.7, then 5.11 session-actions, 5.12 batch-coordination): a batch's merge order kept by Canopy, dynamic within each branch's constraints (`depends_on`, a declared *merges after*, its gate on its head, `main` unchanged since), with a hold and a put-ahead in the window; merges seen when `origin/<default>` moves after the close step's fetch; *clear*, *merged* and *ended* notices; waiting marks on the cards; tools `batch`, `gate`, `merge_after` |
| 35 | [5.11 session-actions](sprints/phase-5/sprint-5.11-session-actions.md) | 🟢 | From 5.7's split: a session asks Canopy to start a session, remove a… |
| 36 | [5.14 session-names](sprints/phase-5/sprint-5.14-session-names.md) | 🟢 | Split from 5.11 (maintainer, 2026-12-10)… |
| 37 | [5.13 plans-several](sprints/phase-5/sprint-5.13-plans-several.md) | 🟢 | From #53: several roadmaps per repo in *Plan source*, each shown in… |
| 38 | [5.12 batch-coordination](sprints/phase-5/sprint-5.12-batch-coordination.md) | 🟢 | From 5.7's split: a session editing a file in another open sprint… |
| 39 | [5.17 coordinated-start](sprints/phase-5/sprint-5.17-coordinated-start.md) | 🟢 | From the maintainer's batch of 2026-12-11 and the leads brief's manual… |
| 40 | [5.16 one-workflow](sprints/phase-5/sprint-5.16-one-workflow.md) | 🟢 | This repo's `.claude/commands/` replaced by the `canopy` plugin's… |
| 41 | [5.18 batch-flow](sprints/phase-5/sprint-5.18-batch-flow.md) | 🟢 | From the [batch-flow brief](research/briefs/batch-flow-design-brief.md), (A): a batch merges as a train (one local commit of `origin/main` with each ready branch merged in, gated once by the lead with `pnpm ci:report --train`, merged in order with no regate, its tree checked); notices to the session that acts on them, the lead only the batch's own; three asks a batch; a `batch` skill for the lead, who alone edits the roadmap in a batch; a worker's close is `pnpm check`, a push and *ready*; T5-33, T5-36 and T5-42; ADR 0024. Before 7.3 |
| 42 | [7.3 leads](sprints/phase-7/sprint-7.3-leads.md) | 🟢 | From the leads brief as amended 2026-12-13… |
| 43 | [7.1 fly-watch](sprints/phase-7/sprint-7.1-fly-watch.md) | 🟢 | From the [Fly brief](research/briefs/fly-design-brief.md)… |
| 44 | [7.2 fly-answer](sprints/phase-7/sprint-7.2-fly-answer.md) | 🟢 | From the Fly brief: every dialog kind answered by a hook's reply… |
| 45 | [7.4 full-auto](sprints/phase-7/sprint-7.4-full-auto.md) | 🟢 | From the [leads brief](research/briefs/leads-design-brief.md)… |
| 46 | [4.5 watched-walk](sprints/phase-4/sprint-4.5-watched-walk.md) | 🟢 | Done 2026-12-18, #273: `pnpm walk` (launch shown and read-only, watch, page, notify) in `tools/walk/`, the watched walk in `/canopy:sprint-close` step 5, `docs/workflow.md` and `CLAUDE.md`; P9 and the manual checks in T4-81 |
| 47 | [8.1 words](sprints/phase-8/sprint-8.1-words.md) | ⚪ | From the [projects brief](research/briefs/projects-design-brief.md): a mockup of four sets of words at the opening, with Canopy's own words (*batch*, *train*, *ask*, *gate*, *Hold*, *Put ahead*) each kept or renamed there; set C across the window (4.3's first-run pane, the asks and a batch's states included), README, guide and screenshots, from one table of the words, kept by an e2e test that reads the empty-data welcome too; *Claude's words* per project through the adapter, after a trial, with an e1 check; *Fly*'s name among the mockup's choices. After 7.4 and 5.25 docked-asks (maintainer, 2026-12-13) |
| 48 | [8.2 create](sprints/phase-8/sprint-8.2-create.md) | ⚪ | From the projects brief, built on 4.3 first-run: *Create a project* (`~/Canopy/<name>/main/`, branches beside it, a README, `.gitignore` and first snapshot, an optional private GitHub or GitLab copy offered when `gh` or `glab` is found); 4.3's pane grown into the welcome, its checks gaining a git name and email and `glab`, every fix copied and never run; the layout stored, or found in the projects folder (maintainer). After 8.1, and after T1-18 (maintainer, 2026-12-13) |
| 49 | [5.15 deep-ids](sprints/phase-5/sprint-5.15-deep-ids.md) | 🟢 | From #65: sprint ids with further levels (`2.4.1`, `2.4.1.2`), each… |
| 50 | [7.5 project-settings](sprints/phase-7/sprint-7.5-project-settings.md) | 🟢 | Split from 7.3 at its planning (maintainer, 2026-12-12), from the… |
| 51 | [5.19 activity](sprints/phase-5/sprint-5.19-activity.md) | 🟢 | From the batch-flow brief, (C): the per-turn records built from hooks… |
| 52 | 5.20 canopy-issues | ⚪ | From the batch-flow brief, (D): a session that finds a bug in Canopy offers to file it through the user's `gh` after a *Confirm*, as a prefilled link, or not at all; Canopy's own self-checks from local facts; in this repo a Canopy bug found in use is an issue first; ADR 0020 amended. After 5.18, beside 7.3 with a declared `merge_after`. Not yet planned |
| 53 | [5.21 prompt-argument](sprints/phase-5/sprint-5.21-prompt-argument.md) | 🟢 | From T5-50: an ask's first command passed as `claude`'s own prompt… |
| 54 | [5.22 lead-branch](sprints/phase-5/sprint-5.22-lead-branch.md) | 🟢 | From T5-51, T5-52, T5-48: the lead's `plan-*` branch rides in its train from any worktree; a found worktree gets a row and no session; a *running* gate report withdrawn; ADRs 0024 and 0015 amended. In the batch of 2026-12-12 (third), after 5.23. Closed 2026-12-12, #104 |
| 55 | [5.23 skills-restore](sprints/phase-5/sprint-5.23-skills-restore.md) | 🟢 | From T5-44, T5-47, T5-49: what 5.16 weakened in the skills put back… |
| 56 | [4.3 first-run](sprints/phase-4/sprint-4.3-first-run.md) | 🟢 | The fourth batch of 2026-12-12 (maintainer), before v0.5.0… |
| 57 | [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) | 🟢 | From T5-69, T5-70, T5-71, T5-72, T5-73, T5-76, before v0.5.0 (T4-16)… |
| 58 | [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) | 🟢 | From T5-75 with T5-64 folded in: asks, held messages and messages… |
| 59 | [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) | 🟢 | Split from 7.3 (maintainer, 2026-12-13): *Manual* and *Semi-auto*,… |
| 60 | [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) | 🟢 | From T5-84 and T5-79: *Trust this version* in one worktree's *Setup*… |
| 61 | [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) | 🟢 | From T1-19 with T5-83 folded in, and the spike of 2026-12-13 (look F)… |
| 62 | [4.4 ci-diet](sprints/phase-4/sprint-4.4-ci-diet.md) | 🟢 | The next batch, before Phase 7 goes on (maintainer, 2026-12-13)… |
| 63 | [7.7 fly-inbox](sprints/phase-7/sprint-7.7-fly-inbox.md) | 🟢 | From the [Fly inbox brief](research/briefs/fly-inbox-design-brief.md)… |
| 64 | [7.8 fly-focus](sprints/phase-7/sprint-7.8-fly-focus.md) | 🟢 | From the [Fly focus brief](research/briefs/fly-focus-design-brief.md)… |
| 65 | [5.27 record](sprints/phase-5/sprint-5.27-record.md) | 🟢 | Done 2026-12-18, #261: the recording rules, `/canopy:record`, `## Problems` with the guard rule, the Changelog archive past 25 (#224) |
| 66 | [5.28 skills-any-repo](sprints/phase-5/sprint-5.28-skills-any-repo.md) | 🟢 | Done 2026-12-18, #265: the workflow rules any repo needs in the skills, a guard on their words, a task run by the skills alone in a Python repo (#164) |
| 67 | [6.1 phone-watch](sprints/phase-6/sprint-6.1-phone-watch.md) | ⚪ | From the amended [phone brief](research/briefs/phone-design-brief.md): both Macs from the start, the reach trial first; ahead of 8.1 and 8.2 (maintainer, 2026-12-19). Planned 2026-12-19: the reach and one-app trials open it |
| 68 | 6.2 phone-push | ⚪ | After 6.1. Not yet planned |
| 69 | 6.3 phone-act | ⚪ | After 6.1; beside 6.2. Not yet planned |
| 70 | 6.5 phone-views | ⚪ | After 6.3; then Phase 8. Not yet planned |

## Phases

### 0 — Foundation

| Sprint | Status | Focus |
|---|---|---|
| [0.1 foundation](sprints/phase-0/sprint-0.1-foundation.md) | 🟢 | LICENSE, README, CONTRIBUTING, Code of Conduct, SECURITY, GitHub templates… |
| [0.2 status-spike](sprints/phase-0/sprint-0.2-status-spike.md) | 🟢 | Pre-registered experiment E1 (brief): hook signals per state, the `AskUserQuestion` gap, `--settings` merge behaviour,… |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 1 — Radar

| Sprint | Status | Focus |
|---|---|---|
| [1.1 shell](sprints/phase-1/sprint-1.1-shell.md) | 🟢 | Electron shell, add a repo, one Claude session in xterm.js with hooks over the socket… |
| [1.2 lights](sprints/phase-1/sprint-1.2-lights.md) | 🟢 | Claude adapter and the ADR 0003 rule; several sessions, list grouped by repo, lights (replacing 1.1's debug line)… |
| 1.3 notify | ⏸ | Notifications, Dock badge, mute. On hold until there's demand (Deferred) |
| [1.4 worktree-start](sprints/phase-1/sprint-1.4-worktree-start.md) | 🟢 | Offer a new or existing worktree for a second session on a repo… |
| [1.5 resume](sprints/phase-1/sprint-1.5-resume.md) | 🟢 | Reopen with `--resume` after restart, each session in its own folder (worktree included)… |
| [1.6 lights-agents](sprints/phase-1/sprint-1.6-lights-agents.md) | 🟢 | Lights for a background agent and an early Esc in the ADR 0003 rule, each re-measured by `pnpm e1 checks`; T1-9, T1-6 |
| [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) | 🟢 | The sidebar dragged narrower or wider and kept… |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T1-1 | Answer Claude Code's folder-trust prompt safely… | 🟢 sprint 1.1 | sprint 0.2 Log | Done | |
| T1-2 | Packaging: restore node-pty's `spawn-helper` execute bit (macOS prebuilds ship without it; spawns fail with "posix_spawnp failed") | 🟢 sprint 1.1 | sprint 0.2 Log | Done | |
| T1-3 | Interrupt handling in the Claude adapter… | 🟢 sprint 1.2 | sprint 0.2 Log, ADR 0003 | Done | |
| T1-4 | Permission mode: sessions may start in auto mode (fewer prompts)… | 🟢 sprint 1.1 | sprint 0.2 Log | Done 2026-12-04 | |
| T1-5 | Drop `electron@45.6.1` from `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` once it's past… | 🟢 | sprint 1.1 close | Done in sprint 4.1 | |
| T1-6 | Esc within ~250 ms of sending a prompt, before Canopy's first registry read, can leave the light… | 🟢 sprint 1.6 | sprint 1.2 Log | Done | |
| T1-7 | Add the `--resume` trial to the E1 harness (`pnpm e1`)… | 🟢 sprint 2.7 | sprint 1.5 close; sprint 2.1 close | Done | |
| T1-8 | After the user answers a question (picking an option) the light can turn red again and stay red… | 🟢 sprint 2.4 | maintainer | Done | |
| T1-9 | A session whose turn ended while a background agent runs shows *working* (a solid pulsing dot)… | 🟢 sprint 1.6 | maintainer | Done | |
| T1-10 | A permission prompt can show *working* while its dialog is on screen… | 🟢 | sprint 1.6 Log | Done 2026-12-08, #28 | |
| T1-11 | Make `pnpm e1 watch` (the live light for a session driven by hand) run the adapter's rule… | 🟢 | sprint 1.6 close | Done 2026-12-09, #37 | |
| T1-12 | Re-measure Claude Code's signals after the upgrade from 2.1.337 to 2.1.339… | 🟢 | maintainer | Done 2026-12-08 | |
| T1-13 | When Canopy's startup fails, say why and quit, instead of hanging with no window… | 🟢 | sprint 5.2 Log | Done 2026-12-09, #35 | |
| T1-14 | The e1 harness README's checks table lacks 5.2's and 5.3's checks (`ready-*`, `plugin-*`), and still… | 🟢 | sprint 5.4 close (maintainer) | Done 2026-12-09, #44 | |
| T1-15 | A worktree dismissed from the sidebar stays hidden after it's removed, and so does a new worktree… | 🟢 | #43 (maintainer, 2026-12-10) | Done 2026-12-10, #60 | |
| T1-16 | A resize can reach a terminal that is ending and throw an uncaught `ioctl(2) failed, EBADF` in main… | 🟢 | maintainer, 2026-12-11 (T2-21's look script) | Done 2026-12-11, #76 | |
| T1-17 | T1-16's race test (`src/main/pty-session.test.ts`, *ignores writes and resizes once the terminal has closed, before the exit*) fails when the child's exit wins the race: in sprint 5.17's first `pnpm ci:local` on 2026-12-11, `isRunning` was already false at node-pty's `close` (it passed 6 runs in 6 alone, and in that day's `pnpm check`). It asserts that the race happened, so a run that misses it fails, rather than trying again until it lands | 🟢 | maintainer, 2026-12-11 (sprint 5.17 close) | Done 2026-12-12, #88 | |
| T1-18 | Claude's folder-trust prompt shows while the session's light says *Idle*, so a newcomer isn't told… | 🟢 | sprint 4.3 (2026-12-12) | Done 2026-12-13, #123 | |
| T1-19 | Make the sidebar narrower by dragging its right border (today it is a fixed 240 px), the width kept… | 🟢 sprint 1.7 | maintainer (2026-12-13) | Done | |
| T1-20 | The state rule reads any PostToolUse while a dialog waits as that dialog answered (`state.ts`), whatever its call; only the fake's wrong order met it | ⚪ unconfirmed | T4-64 (the batch of 2026-12-18); no class | Scheduled for the next batch (the batch of 2026-12-19's retro); Trial whether Claude Code sends another call's PostToolUse while a dialog waits; if so, match by `tool_use_id`, `pnpm e1 analyze` unchanged | |
| T1-21 | e1's README says "Twenty-five scenarios" and its table lacks the later checks (`running-tool`, `fly-approve`, `ask-line`, `worktree-rules`, `prompt-typed`, …) | ⚪ | T5-140 and T5-143 (the batch of 2026-12-18); no class | Scheduled for the next batch (the batch of 2026-12-19's retro); with T1-22; Count `SCENARIOS` and bring the table up to date with `CHECKS` | |
| T1-22 | Claude Code is 2.1.353 and the after-upgrade e1 run (`pnpm e1 run --rounds 2 --sessions 2`, `merge`, `checks`) hasn't run on it; T7-29's runs passed `fly-plan`, `fly-answer` and `gh-telemetry-off` there, and from *Manual* the terminal's first plan choice ended its turn in `auto` | ⚪ | T7-29 (the batch of 2026-12-19); no class | Run it and read the report before the next change to the adapter | |

### 2 — Workspace

| Sprint | Status | Focus |
|---|---|---|
| [2.1 tabs](sprints/phase-2/sprint-2.1-tabs.md) | 🟢 | Tabs per session (Claude, shells), extra shells in the session's folder, Open in VS Code, session and plan usage,… |
| [2.2 changes](sprints/phase-2/sprint-2.2-changes.md) | 🟢 | The read side of the git panel: changed files and their diff in Monaco |
| [2.3 files](sprints/phase-2/sprint-2.3-files.md) | 🟢 | A Files tab: the session's folder as a tree (open, new, rename, move, delete to the Trash) and light edits in Monaco,… |
| [2.4 settings](sprints/phase-2/sprint-2.4-settings.md) | 🟢 | Settings, app-wide and per repo, in the main window… |
| [2.5 git history](sprints/phase-2/sprint-2.5-git-history.md) | 🟢 | The branch's push status and a history graph in the *Changes* tab, a commit's files and their diffs; read-only |
| [2.6 look](sprints/phase-2/sprint-2.6-look.md) | 🟢 | Soft buttons everywhere and a tint per repo in the sidebar, from a prototype; the lights explained (T2-5) |
| [2.7 harness](sprints/phase-2/sprint-2.7-harness.md) | 🟢 | `pnpm e1 checks`: every measured Claude Code signal Canopy depends on, re-checked after upgrades… |
| [2.8 lights-usage](sprints/phase-2/sprint-2.8-lights-usage.md) | 🟢 | A light that takes the row (an edge bar) and a header pill… |
| [2.9 terminal-links](sprints/phase-2/sprint-2.9-terminal-links.md) | 🟢 | Paths and web links clickable in the terminals (⌘-click), files dropped onto a terminal typed as paths… |
| [2.10 session-tabs](sprints/phase-2/sprint-2.10-session-tabs.md) | 🟢 | Shells in a panel under the tabs (⌘J); open files as tabs in *Files*, each keeping its edits and place; T2-13, T2-15 |
| [2.11 session-cards](sprints/phase-2/sprint-2.11-session-cards.md) | 🟢 | Two-line session cards, titles that stand out, a gone worktree made plain, a PR badge and a compaction tick… |
| [2.12 artifacts](sprints/phase-2/sprint-2.12-artifacts.md) | 🟢 | A published artifact's badge on the card, and a watch that isn't lit as *background*; from a trial |
| [2.13 chrome-spike](sprints/phase-2/sprint-2.13-chrome-spike.md) | 🟢 | Spike: a browser per session for Claude in Chrome, apart from the maintainer's own |
| [2.14 seen-light](sprints/phase-2/sprint-2.14-seen-light.md) | 🟢 | Three lights after a turn: *finished* (bright green, not seen), *seen* (a green ring) once looked at, *idle* (grey) only… |

The git panel's actions (stage, commit, push, pull, switch branch) are on hold (maintainer, 2026-12-06; Deferred).

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T2-1 | Trial `/compact` inside a session with Canopy's hooks… | 🟢 sprint 2.7 | sprint 2.1 close | Done | |
| T2-2 | Run 2.2's manual checks of *Changes* with a real Claude session… | 🟢 sprint 2.3 | sprint 2.2 close | Done 2026-12-05 | |
| T2-3 | Fix a race in the e2e tests: the reopen and restart tests quit as soon as the light was *idle*,… | 🟢 | sprint 2.2 CI run | Done | |
| T2-4 | Clear GitHub's two DOMPurify alerts (high, medium): DOMPurify comes in through Monaco (since 2.2). | 🟢 | sprint 2.3 close | Done, #11 | |
| T2-5 | Make the lights' meanings easy to recall… | 🟢 sprint 2.6 | sprint 2.3 close | Done | |
| T2-6 | Fix what a fresh setup hit: `pnpm dev` failed with "Electron uninstall" on every fresh clone… | 🟢 | maintainer | Done, #11 | |
| T2-7 | Keys typed into a session before it has started are dropped… | 🟢 sprint 2.4 | #12 | Done | |
| T2-8 | Shift+Enter in Claude's tab submits the prompt instead of starting a new line… | 🟢 sprint 2.4 | maintainer | Done | |
| T2-9 | Check *Open in…* with Cursor, Zed and a custom command on a machine that has them… | ✖ to Deferred | sprint 2.4 close | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T2-10 | Run a `/compact` in a real session once 2.7 has merged: the light is blue until it ends, then back | 🟢 | sprint 2.7 close | Done 2026-12-06 | |
| T2-11 | Drop T2-4's DOMPurify override: Monaco vendors its own DOMPurify… | 🟢 | sprint 4.1 close | Done 2026-12-07, #20 | |
| T2-12 | Clickable file paths in Claude's terminal and the shells, opening the file in *Files*… | 🟢 sprint 2.9 | maintainer | Done | |
| T2-13 | Several files open at once in *Files*, as tabs above the editor with one visible, so a file is a… | 🟢 sprint 2.10 | maintainer | Done | |
| T2-14 | Clickable web links (`http`, `https`) in Claude's terminal and the shells, opened in the default… | 🟢 sprint 2.9 | maintainer | Done | |
| T2-15 | Rethink the + tab for shells. Options: (a) one *Shells* tab with its own row of shell tabs inside,… | 🟢 sprint 2.10 | maintainer | Done | |
| T2-16 | Wrap long lines in *Files*' editor, as a toggle or a setting | 🟢 | maintainer | Done 2026-12-07, #21 | |
| T2-17 | Drop a file onto Claude's tab or a shell to type its path at the cursor, as macOS Terminal does | 🟢 sprint 2.9 | maintainer | Done | |
| T2-18 | `pnpm e1 checks`' `statusline-cost-switch` failed on 2026-12-07… | 🟢 | sprint 1.6 Log | Done 2026-12-08, #27 | |
| T2-19 | Run 2.9's manual checks once it and the sprints beside it are on `main`… | 🟢 | sprint 2.9 close | Done 2026-12-07 | |
| T2-20 | Run 2.10's manual checks once it and the sprints beside it are on `main`… | 🟢 | sprint 2.10 close | Done 2026-12-07 | |
| T2-21 | Reorder file tabs and shell tabs by dragging them, as VS Code does. | 🟢 | sprint 2.10 close | Done 2026-12-11, #78 | |
| T2-22 | `e2e/terminal-links.spec.ts` is flaky on Linux… | 🟢 | maintainer | Done 2026-12-09, #51 | |
| T2-23 | A Claude browser apart from your own (sprint 2.13): the README says how to give Claude in Chrome its own Chrome profile, signed in once and chosen once with `/chrome`, so every session's browsing stays out of your Chrome. Canopy needs no code for it | ⚪ | sprint 2.13 | Make a lasting Chrome profile for Claude, pick it with `/chrome`, live with it a few days, then write the README note | |
| T2-24 | macOS showed "Canopy tried to access your data from other apps and was blocked" while `claude --chrome` ran under Canopy (sprint 2.13). `claude --chrome` looks into the browsers' folders when it starts, and macOS counts it as Canopy, so Canopy's users may see the same notice when a session starts with Chrome on | ✖ to Deferred | sprint 2.13 | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T2-25 | Run 2.11's manual checks once it and the sprints beside it are on `main`… | 🟢 | sprint 2.11 close | Done 2026-12-08 | |
| T2-26 | The compaction tick misses a lowered % set in the user's settings files… | 🟢 | sprint 2.11 close | Done 2026-12-09, #47 | |
| T2-27 | A click on a session in the sidebar opens its *Claude* tab… | 🟢 | maintainer | Done 2026-12-09, #36 | |
| T2-28 | Run 2.12's manual check once it's on `main`… | 🟢 | sprint 2.12 close | Done 2026-12-09 | |
| T2-29 | Tell `/resume` from `/clear` in the light… | 🟢 | sprint 2.14 close | Done 2026-12-10, #61 | |
| T2-30 | The session API's light in the window's words… | 🟢 | sprint 2.14 close | Done 2026-12-10, #62 | |
| T2-31 | Run 2.14's manual checks once it's on `main`… | 🟢 | sprint 2.14 close | Done 2026-12-09 | |
| T2-32 | A *Usage credits* bar above the 5-hour and week bars when a plan has usage credits on… | ✖ to Deferred | #55 (maintainer, 2026-12-10) | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T2-33 | Double-click the blank part of *Files*' tab strip (beside the open files' tabs) to open a new… | 🟢 | maintainer, 2026-12-11 | Done 2026-12-11, #75 | |
| T2-34 | *Usage*, per session: its active time (every light but *idle*) and its time neither *idle* nor… | 🟢 | batch-flow brief, (B) (maintainer, 2026-12-12) | Done 2026-12-12, #94 | |
| T2-35 | Canopy has no light theme: the window is dark only, while sprint plans ask for looks "in light and… | 🟢 | sprint 5.25 (2026-12-13) | Done 2026-12-13 | |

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
| [4.4 ci-diet](sprints/phase-4/sprint-4.4-ci-diet.md) | 🟢 | A release is the tag's run alone (ADR 0016 amended)… |
| [4.5 watched-walk](sprints/phase-4/sprint-4.5-watched-walk.md) | 🟢 | The watched walk: `pnpm walk` launch (shown, read-only), watch, page and notify in `tools/walk/`, the method in `/canopy:sprint-close` step 5 and `docs/workflow.md` (#273) |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T4-1 | Check the name "Canopy" for clashes on GitHub, npm and Homebrew | 🟢 sprint 4.2 | brief, accepted defaults | Done | |
| T4-2 | Tag `v0.1.0`, read the draft release and publish it | 🟢 | sprints 4.1, 4.2 | Done 2026-12-06 | |
| T4-3 | A `pnpm screenshots` script for the README's screenshots | 🟢 | sprint 4.2 | Done 2026-12-07, #22 | |
| T4-4 | Recheck the 19 Dependabot alerts dismissed on 2026-12-06 (15 on `tar` 7, 3 on `minimatch` 9 and 10, 1 on `glob` 7): all come in through `electron-builder` 26.18.0 and `node-gyp`, at build time only. The packaged app holds only `out/` and `node-pty` (`npmRebuild: false`), and the build extracts only archives fetched over HTTPS from trusted sources | ✖ to Deferred | maintainer | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T4-5 | Tag `v0.2.0`, read the draft release and publish it | 🟢 | maintainer | Done 2026-12-07 | |
| T4-6 | Tag `v0.3.0`, read the draft release and publish it | 🟢 | maintainer | Done 2026-12-09 | |
| T4-7 | Move to `tar` 8 for Dependabot alerts #26 and #27 (high: a crafted archive exhausts the heap in an async extract; fixed in 8.0.0). `tar` 7.5.24 comes only from the build tools (`electron-builder` 26.18.0 and its `node-gyp`), never ships in the app (`pnpm why tar --prod` is empty), and both still require `^7.5.7`, so Dependabot's security update fails on each push to `main` (2026-12-09) | ✖ to Deferred | Dependabot (maintainer) | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T4-8 | CI's macOS job waits 0–10 min for a runner from GitHub's free pool… | 🟢 | sprint 5.4 close (maintainer) | Done 2026-12-09, #50 | |
| T4-9 | Every merge to `main` queues CI's macOS `e2e` job on GitHub's scarce free runners… | 🟢 | maintainer | Done 2026-12-09, #52 | |
| T4-10 | `pnpm ci:report`'s Linux run downloads every package again on each run… | 🟢 | maintainer | Done 2026-12-09, #56 | |
| T4-11 | Tag `v0.4.0`, read the draft release and publish it | 🟢 | maintainer | Done 2026-12-10, #43 | |
| T4-12 | CI's nightly macOS run (T4-9) hasn't tested a night yet. | 🟢 | T4-9's follow-up (maintainer) | Done 2026-12-12 | |
| T4-13 | `pnpm ci:report` runs its macOS and Linux steps one after the other, as the e2e tests are… | 🟢 | T5-27's gate (maintainer, 2026-12-12) | Done 2026-12-12, #111 | |
| T4-14 | Real-git unit tests sit at vitest's 5000 ms default in `pnpm ci:report`'s x64-emulated Linux… | 🟢 | T5-34's gate (maintainer, 2026-12-12) | Done 2026-12-12, #101 | |
| T4-15 | Make the README and guide ready for strangers before v0.5.0… | 🟢 | the third batch of 2026-12-12 (maintainer) | Done 2026-12-12, #103 | |
| T4-16 | Release v0.5.0 once the third batch of 2026-12-12 and its manual checks are done… | 🟢 | the third batch of 2026-12-12 (maintainer) | Done 2026-12-13 | |
| T4-17 | `src/main/agents/claude/index.test.ts` › *stays a finished turn when the registry ends it just before a Stop that lists only the watch* failed once in `pnpm check` while the third batch of 2026-12-12's other workers were testing (expected `[working, turn_ended]`, got `[working]`); it passed three runs alone and the full rerun | 🟢 | T4-15's check (2026-12-12) | Done 2026-12-12, #112 | |
| T4-18 | After T4-14, the four real-git test files' own `GIT_TESTS` timeouts… | 🟢 | T4-14 (2026-12-12) | Done 2026-12-12, #112 | |
| T4-19 | A security pass before v0.5.0. It's a review with no code edits of what a stranger runs… | 🟢 | the fourth batch of 2026-12-12 (maintainer) | Done 2026-12-12 | |
| T4-20 | Update the dependencies before v0.5.0: Electron 45.6.1 → 45.7.0, `@playwright/test` 1.65 → 1.66, and… | 🟢 | the fourth batch of 2026-12-12 (maintainer) | Done 2026-12-12, #114 | |
| T4-21 | Run the fourth batch of 2026-12-12's manual checks once the whole batch is on `main`, in one… | 🟢 | the fourth batch of 2026-12-12 (lead) | Done 2026-12-13 | |
| T4-22 | `shellEnv` (the shells and the setup script, `src/main/shells.ts`) keeps an inherited… | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #118 | |
| T4-23 | *Start*'s "Couldn't find `claude` on your PATH" shows its backticks as typed… | 🟢 | sprint 4.3 (2026-12-12) | Done 2026-12-13, #118 | |
| T4-24 | `src/main/worktree-local-files.test.ts` (T5-45) still sets its own 30 s… | 🟢 | the fourth batch of 2026-12-12 (T4-17) | Done 2026-12-13, #118 | |
| T4-25 | Run the hardening batch of 2026-12-13's manual checks once the whole batch is on `main`, in one… | 🟢 | the hardening batch of 2026-12-13 | Done 2026-12-13 | |
| T4-26 | Run the second batch of 2026-12-13's manual checks once the whole batch is on `main`, in one… | 🟢 | the second batch of 2026-12-13 (5.24, T5-77, 5.25) | Done 2026-12-13 | |
| T4-27 | Run the batch of 2026-12-13 (third)'s manual checks once the whole batch is on `main`, in one… | 🟢 | the batch of 2026-12-13, third (lead) | Done 2026-12-13 | |
| T4-28 | Run the fourth batch of 2026-12-13's manual checks once the whole batch is on `main`, in one… | 🟢 | the batch of 2026-12-13, fourth (lead) | Done 2026-12-13 | |
| T4-29 | `e2e/plans.spec.ts`'s *a plan opened before the saved repos load* fails on GitHub's macOS runners… | 🟢 | T4-16's dry runs (2026-12-13) | Done 2026-12-13, #143 | |
| T4-30 | Run the fifth batch of 2026-12-13's manual checks once the whole batch is on `main`, in one… | 🟢 | the fifth batch of 2026-12-13 | Done 2026-12-14 | |
| T4-31 | The window's 3 s *Changes* read (`CHANGES_POLL_MS`, renderer) has no test-shortened interval, so… | 🟢 | sprint 4.4 (2026-12-13) | Done 2026-12-14, #158 | |
| T4-32 | Run the batch of 2026-12-14's manual checks once the whole batch is on `main`, in one `pnpm dist`… | 🟢 | the batch of 2026-12-14 | Done 2026-12-14 | |
| T4-33 | *Files*' reread of an open file still uses the fixed 3 s `CHANGES_POLL_MS` (`FilesPane.tsx`),… | 🟢 | T4-31 (2026-12-14) | Done 2026-12-14, #167 | |
| T4-34 | Run the second batch of 2026-12-14's manual checks once the whole batch is on `main`, in one… | 🟢 | the second batch of 2026-12-14 | Done 2026-12-14 | |
| T4-35 | Tests over the 8 s e2e budget after the second batch of 2026-12-14… | 🟢 | the second batch of 2026-12-14 | Done 2026-12-14, #179 | |
| T4-36 | Run the third batch of 2026-12-14's manual checks once the whole batch is on `main`, in one… | 🟢 | the third batch of 2026-12-14 | Done 2026-12-15 | |
| T4-37 | `pnpm exec vitest related --run` on files under `tools/` finds no tests… | 🟢 | the third batch of 2026-12-14 | Done 2026-12-15, #194 | |
| T4-38 | Specs outside T4-35's boundary (`fly`, `docked-asks`, `project-settings`) and tests under budget… | 🟢 folded into T4-68 | the third batch of 2026-12-14 | fixed 2026-12-18 in T4-68, #268 | |
| T4-39 | `activity.spec.ts:91` ("a turn with its calls within 2 s of Stop") failed once under load with… | 🟢 | T7-13 (2026-12-14) | Done 2026-12-15, #195 | |
| T4-40 | Run the fourth batch of 2026-12-14's manual checks (7.7 fly-inbox) once it is on `main`, in one… | 🟢 | 7.7 fly-inbox | Done 2026-12-15 | |
| T4-41 | Walk T7-13's three checks again (T4-36 steps 14–16 couldn't be walked)… | 🟢 | the walk of 2026-12-15 | Done 2026-12-15 | |
| T4-42 | Run the batch of 2026-12-15's manual checks once the whole batch is on `main`, in one `pnpm dist`… | 🟢 | the batch of 2026-12-15 | Done 2026-12-15 | |
| T4-43 | `vitest related` still finds no test for a changed file under `tools/transcript/fixture/`… | 🟢 folded into T4-45 | T4-37 (the batch of 2026-12-15) | Done 2026-12-16, #201 | |
| T4-44 | `canopy-session.spec.ts:157` failed under 4 workers in 7.2's full `pnpm e2e` and in the batch of… | 🟢 | sprint 7.2 (2026-12-15) | Done 2026-12-15, #189 | |
| T4-45 | `pnpm ci:report --train` runs the whole suite on a rebuilt train whose tree has just passed… | 🟢 | the batch of 2026-12-15's retro | Done 2026-12-16, #201 | |
| T4-46 | Walk the three checks T4-42 skipped: T7-13's *Mark seen* while a message's turn works… | ✖ folded into T4-47 | the walk of 2026-12-15 (T4-42 steps 18, 19, 25) | Folded into T4-47 (🟢), walked 2026-12-16 with its three steps; none was among that walk's failures. Closed in the follow-up review of 2026-12-17 | |
| T4-47 | Run the batch of 2026-12-16's manual checks once the whole batch is on `main`, in one `pnpm dist`… | 🟢 | the batch of 2026-12-16 | Done 2026-12-16 | |
| T4-48 | `messages.spec.ts:65` takes 7.6 s alone against the 8 s budget, and 9.2 s beside other specs… | 🟢 folded into T4-49 | sprint 7.8 (the batch of 2026-12-16) | Done 2026-12-16, #213 | |
| T4-49 | Two e2e tests newly over the 8 s budget in the batch of 2026-12-16's gate, at 4 workers… | 🟢 | the batch of 2026-12-16's retro | Done 2026-12-16, #213 | |
| T4-50 | Run the second batch of 2026-12-16's manual checks once the whole batch is on `main`, in one… | 🟢 | the second batch of 2026-12-16 | Done 2026-12-16 | |
| T4-51 | Other specs (`batch`, `canopy`, `plans`, `fly`, …) still define their own `type` closure with two… | 🟢 folded into T4-68 | T4-49 (the second batch of 2026-12-16) | fixed 2026-12-18 in T4-68, #268 | |
| T4-52 | A key Canopy depends on can pass every e2e test and never arrive… | 🟢 | T7-28 (the second batch of 2026-12-16) | Done 2026-12-17 | |
| T4-53 | `vitest related` misses a test that reads its subject as text… | 🟢 | the second batch of 2026-12-16's retro | Done 2026-12-17, #231 | |
| T4-54 | Two e2e tests newly over the 8 s budget in the second batch of 2026-12-16's gate, at 4 workers… | 🟢 | the second batch of 2026-12-16's retro | Done 2026-12-17, #233 | |
| T4-55 | Run the batch of 2026-12-17's manual checks once the whole batch is on `main`, in one `pnpm dist`… | 🟢 | the batch of 2026-12-17 | Done 2026-12-17 | |
| T4-56 | `coordinated-start.spec.ts:61` and `session-actions.spec.ts:114` run 7.4–7.7 s alone at 4 workers,… | 🟢 folded into T4-68 | T4-54 (the batch of 2026-12-17) | fixed 2026-12-18 in T4-68, #268 | |
| T4-57 | A Playwright click on a target not drawn yet looks again only every 500 ms after its first 270 ms,… | 🟢 folded into T4-68 | T4-54 (the batch of 2026-12-17) | fixed 2026-12-18 in T4-68, #268 | |
| T4-58 | `fly.spec.ts`'s deny test typed its next `flyask` before the denied turn's `Stop` (the fake's `ask-deny`, 1.4 s later), which then ended that ask's turn; T7-35 made it wait for the turn's end, but the race can't be forced, so the fix's test can't be run failing (T7-35) | ✖ to Deferred | T7-35 (the batch of 2026-12-17) | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T4-59 | `batch.spec.ts:629` failed the batch of 2026-12-17's first train gate, under the full suite's load… | 🟢 | the batch of 2026-12-17's gate | Done 2026-12-17, #248 | |
| T4-60 | Over the 8 s e2e budget at 4 workers in the batch of 2026-12-17's gates, beyond the documented ones… | 🟢 folded into T4-68 | the batch of 2026-12-17's gate | fixed 2026-12-18 in T4-68, #268 | |
| T4-61 | Run the second batch of 2026-12-17's manual checks once the whole batch is on `main`, in one… | 🟢 | the second batch of 2026-12-17 | Done 2026-12-17 | |
| T4-62 | `batch.spec.ts:629` can't force the gap between `SessionEnd` and the process's exit in e2e: the fake's `/exit` sends `SessionEnd` and exits at once; a `slowexit` command that waits between the two would let the spec hold that gap (`e2e/fake-agent/`) | 🟢 | T4-59 (the second batch of 2026-12-17) | fixed: the fake's `slowexit` holds the gap between `SessionEnd` and the exit, and `batch.spec.ts`'s T4-59 test picks *No lead* inside it. Done 2026-12-19, #293 | |
| T4-63 | `fly.spec.ts:2238` (T7-36's Shift+↑/↓ test) failed once under 4 workers in T7-42's first full… | 🟢 | T7-42 (the second batch of 2026-12-17) | fixed 2026-12-18, #267: the reveal holds after a resize; `fly.spec.ts` :2238, :1008 (a click on *Fly*'s own button) and :1122 (a race) wait for the state that lasts | |
| T4-64 | *Fly*'s inbox row remounted continuously under a click for 30 s, once, in `e2e/full-auto.spec.ts`'s… | 🟢 | 7.4 (the second batch of 2026-12-17) | fixed 2026-12-18, #264: the fake sent an allowed tool's PostToolUse after the next typed line; it now holds the line, and the count test clicks again | |
| T4-65 | *Fly*'s *folder gone* pill has no e2e test: deleting a running session's worktree didn't mark its card *folder gone* within 20 s in T7-41's look | 🟢 | T7-41 (the second batch of 2026-12-17) | fixed: Fly's unreachable *folder gone* pill removed (`gone` is a closed saved session's, Fly shows running ones); none for a running session, by the maintainer's choice. Done 2026-12-19, #294 | |
| T4-66 | Over the 8 s e2e budget at 4 workers in the second batch of 2026-12-17's gate, beyond the documented… | 🟢 folded into T4-68 | the second batch of 2026-12-17's gate | fixed 2026-12-18 in T4-68, #268 | |
| T4-67 | The walk page shows a step's mark before it saves, and a save that fails says so only in small text under the step: T4-61's marks for steps 23 and 24 looked saved, and a reload of the page (a new version of it) showed them gone | 🟢 | T4-61's walk | no change: sprint 4.5's page already shows a failed save on its step's mark and keeps retrying. Done 2026-12-18, #284 | |
| T4-68 | Guard for the class `e2e-budget`: the specs' waits and clicks moved onto `e2e/app.ts`' helpers… | 🟢 | class e2e-budget (the follow-ups brief, 2026-12-18) | fixed 2026-12-18, #268: every spec on `e2e/app.ts`' `typeLine`, `clickSoon`, `soon` and `poll`, and a lint that keeps them there; each test the folded rows name under 8 s at 4 workers, the suite 133 → 102 s | |
| T4-69 | The batch of 2026-12-18's manual checks, in one build of it, on a walk page from T4-61's with T4-67's fix | 🟢 | the batch of 2026-12-18 | Done 2026-12-18: steps 1–12 walked and checked after, 13–31 watched as T4-81; all passed but step 14 (T7-61), step 11 on a slower prompt; follow-ups T5-154 to T5-157, T7-57 to T7-61 | |
| T4-70 | `vitest related` misses `window-actions.test.ts`, which reads `src/preload/index.ts` and three e2e specs from disk, so a change to those alone doesn't run it | ⚪ | T7-51 (the batch of 2026-12-18); class related-misses | Scheduled for the next batch (the batch of 2026-12-19's retro), folded into T4-71; With T4-71 | |
| T4-71 | Guard for the class `related-misses`: a test that reads another file by a computed path (`readFileSync(join(…))`) is invisible to `vitest related`, as `new URL(<literal>)` was before T4-53 | ⚪ | class related-misses (the batch of 2026-12-18) | Scheduled for the next batch (the batch of 2026-12-19's retro); A lint that flags a test's file read `vitest related` can't follow, or the resolver taught it; folds T4-70 | |
| T4-72 | Three specs each read the day's *Activity* rows their own way (`rowsIn`, `windowLines` twice) | ✖ to Deferred | T7-51 (the batch of 2026-12-18); no class | Moved to Deferred with its trigger (the batch of 2026-12-19's retro) | |
| T4-73 | The fake's `holdask` dialog runs no answering hook, so its card says *Fly* can't answer it, and no test answers a message's turn's dialog from *Fly* | ✖ to Deferred | T7-53 (the batch of 2026-12-18); no class | Moved to Deferred with its trigger (the batch of 2026-12-19's retro) | |
| T4-74 | Why `fly.spec.ts:1008` and `:1122` passed the 2026-12-17 gate is unexplained: on that code :1008's click can only close *Fly*, and :1122's race went the losing way every time alone | ✖ | T4-63 (the batch of 2026-12-18); no class | ✖ dropped: the 2026-12-17 gate run it would read is gone and both specs have changed since (the maintainer, the batch of 2026-12-19's retro) | |
| T4-75 | `messages.spec.ts:88`'s first 1 s window (from the hold) still idles about 0.8 s, T4-51's second half | ✖ to Deferred | T4-68 (the batch of 2026-12-18); no class | Moved to Deferred with its trigger (the batch of 2026-12-19's retro) | |
| T4-76 | T4-68's lint sees only an ask's buttons as a target still being drawn; Plans' rows, Settings' pages and menus are still clicked bare in some specs | ✖ to Deferred | T4-68 (the batch of 2026-12-18); class e2e-budget | Moved to Deferred with its trigger (the batch of 2026-12-19's retro) | |
| T4-77 | `canopy.spec.ts:119` (12.2 s) and `batch-coordination.spec.ts:121` (8.8 s) stay over the 8 s budget at 4 workers, T4-35's documented long tests | ✖ to Deferred | T4-68 (the batch of 2026-12-18); class e2e-budget | Moved to Deferred with its trigger (the batch of 2026-12-19's retro) | |
| T4-78 | `messages.spec.ts`' relaunch test stopped a session before Canopy saved its prompt, once in T4-68's runs (no card to reopen; it raced the faster `typeLine`); fixed with a label wait | ✖ to Deferred | T4-68 (the batch of 2026-12-18); no class | Moved to Deferred with its trigger (the batch of 2026-12-19's retro) | |
| T4-79 | `pnpm ci:report` needs `.nvmrc`'s Node 24, and the Mac had none (Homebrew's `node@24` links Node 25.2.1); the batch's gate ran on a scratch download | 🟢 | the batch of 2026-12-18's retro; no class | fixed in T4-88: the Node refusal names pnpm's download into a scratch `PNPM_HOME` for one shell. Done 2026-12-18, #286 | |
| T4-80 | A walk's checks wait for its end: the user marks each step, and Claude checks only when asked | 🟢 | T4-69's walk (the batch of 2026-12-18); no class | Done by sprint 4.5, 2026-12-18, #273 | |
| T4-81 | The second batch of 2026-12-18's manual checks: T4-69's steps 13–31 walked watched with sprint 4.5's tools, a stop made on purpose, and a step's text fixed mid-walk | 🟢 | the second batch of 2026-12-18 | Done 2026-12-18, the first watched walk: 18 of 19 steps passed (step 14 failed, T7-61); the stop came three ways and *Retry* cleared it; the fix republished `steps.json` alone and kept all 19 of the user's marks; T4-82 for the watcher's gaps | |
| T4-82 | `pnpm walk watch`'s gaps in T4-81's walk: (a) a prompt Claude Code queued mid-turn printed no line, so Claude stopped the walk at step 24 for a hold line that had arrived; (b) a list that gains its first item prints `removed` (`after`, `told`); (c) its `step` lines count from its own matches, not the page's marks, so from step 25 they named the wrong step and none came for step 32's fail; (d) a turn row Canopy appends again with only its spend changed prints as *(again)*, two or three times a turn | 🟢 | T4-81's walk; no class | fixed: `pnpm walk watch` prints a prompt queued mid-turn, a list's first item as added, `step` lines from the page's marks (`--marks`), and a repeated turn row only when its line changed. Done 2026-12-18, #284 | |
| T4-83 | Release v0.6.0: the version bumped, `pnpm screenshots` run and its images checked, the `v0.6.0` tag pushed, the draft release read and published, and a build downloaded in a browser and opened from the Finder | 🟡 | maintainer | Its second tag run's Mac build passed and its Linux build failed on two flakes (T4-86, T4-87); the release is macOS only from T4-85, and the tag moves to it and runs again; then the maintainer reads and publishes the draft and opens a browser download | |
| T4-84 | The files test's reread of an open file (T4-33) waited 2 s, but a packaged build reads every 3 s, ignoring the test's interval (T4-31): `v0.6.0`'s tag run failed it on both builds, as only the tag's run drives a packaged app | 🟢 | `v0.6.0`'s tag run; no class | Done 2026-12-18, #278: a packaged run waits 4 s; failed without the fix and passed 3 of 3 with it against a local packaged build; merged without `pnpm ci:report` (maintainer, 2026-12-18), and the tag's second run passed it on both builds | |
| T4-85 | A release builds macOS only (#274's release part): `release.yml` drops the Linux AppImage job, the README says there's no Linux build for now, ADR 0016 amended | 🟡 | maintainer, after `v0.6.0`'s second tag run; #274 | Merged without `pnpm ci:report` (maintainer, 2026-12-18), the tag's run its check; the tag moves to its merge; the local gate's Linux `pnpm check` and CI's Ubuntu job stay #274's other part | |
| T4-86 | `canopy-session.spec.ts`'s *no Changes tab, and Files only once its folder holds something* (T7-2) hung to the 60 s test timeout in `v0.6.0`'s second tag run on Ubuntu, packaged, and its worker then took over 60 s to close the app; it passed in the first run | ✖ to Deferred | `v0.6.0`'s tag run; no class | Moved to Deferred with the Linux item: no run builds or drives the Linux package since T4-85 (the third batch of 2026-12-18) | |
| T4-87 | `sidebar-width.spec.ts`'s drag *from 150 to 360 px* read 160 where it expected 150, within 1 s, in `v0.6.0`'s second tag run on Ubuntu, packaged; it passed in the first run | ✖ to Deferred | `v0.6.0`'s tag run; no class | Moved to Deferred with the Linux item: no run builds or drives the Linux package since T4-85 (the third batch of 2026-12-18) | |
| T4-88 | The local gate and CI without Linux (#274's gate part): `pnpm ci:report` runs macOS only and posts `ci:local (macOS)`, CI's push to `main` skips on it, the Ubuntu `pnpm check` job stays for contributors' PRs, and `CLAUDE.md` → *Toolchain*, `docs/workflow.md` → *batch* and ADR 0016 say so; T4-79 folded: `ci:report`'s Node refusal names a command that gets `.nvmrc`'s Node | 🟢 | #274 (maintainer, 2026-12-18: drop Linux for now); T4-79 | fixed: `pnpm ci:report` runs on the Mac alone and posts `ci:local (macOS)`, CI's push skips on it, and the Ubuntu `pnpm check` stays for contributors' PRs. Done 2026-12-18, #286 | |
| T4-89 | The third batch of 2026-12-18's manual checks: one watched walk in a `pnpm dist` build of `main` once the batch is on it, watched with T4-82's `pnpm walk watch`: the HUD's view (T7-61, T7-56, T7-57), Fly's keys and its new key pressed for real (T7-58, T7-59), *Activity*'s refusal (T7-60), a full-auto batch's words and its *Issues* warning in a throwaway repo (T5-154, T5-155, T5-158, T5-159), T7-5 and T7-50 | 🟢 | the third batch of 2026-12-18 | Done 2026-12-19, walked in the build of `main` at 7804106: 25 of 26 steps passed; E1 failed, as *Activity* has no turn row for a prompt queued during a turn (T7-66) and the watch lagged (T4-96); B3 was walked in Fly's overview, whose grown tile lost its buttons (T7-65); B5's pass is the user's, with no HUD drag recorded; T5-165 and T5-166 from the full-auto part; T7-5 and T7-50 closed. The walk's data folder is kept until its follow-ups are fixed (T4-91) | |
| T4-90 | `pnpm walk watch` prints each field of a branch entry as `removed` when the entry leaves `batch.json`: eight lines for one branch in T4-81's watch | 🟢 | T4-82's read of T4-81's watch output (the third batch of 2026-12-18); no class | fixed: one `removed` line for a `batch.json` entry or key that went whole. Done 2026-12-19, #299 | |
| T4-91 | A walk's data folder was removed before its follow-ups were fixed, so T4-82's fixtures were rebuilt from the watch's printed lines | 🟢 | T4-82 (the third batch of 2026-12-18); no class | fixed: sprint-close keeps a walk's `batch.json` and `activity/` until its follow-ups are fixed. Done 2026-12-19, #299 | |
| T4-92 | ADR 0024's lines on `ci:report`'s two clones still describe the Linux container T4-88 removed | ⚪ | T4-88's grep (the third batch of 2026-12-18); no class | A one-line amendment to ADR 0024; low | |
| T4-93 | `service.test.ts`'s *BatchService merge (sprint 7.4, P7)* tests run 1.1–1.8 s each with real git, over the 1 s unit budget | ⚪ | T5-154's verbose run (the third batch of 2026-12-18); no class | Make them faster, or say in the file why they need the time | |
| T4-94 | The README's Fly screenshot predates Fly's key strips (T7-58) and the HUD's head and reveal (T7-61) | ⚪ | T7-58 (the third batch of 2026-12-18); no class | `pnpm screenshots` once the batch is on `main`, its images checked | |
| T4-95 | `vitest related` missed `src/main/messages/sender-name.test.ts`, T7-53's guard, which reads every file under `src/` with `readdirSync`: T7-61's close passed, and the train's gate (fb0353f) failed on its `wrapperName` call in `FlyHud.tsx` | ⚪ | the train's gate (the third batch of 2026-12-18); class related-misses | With T4-71, whose resolver or lint should cover a test that walks a folder | |
| T4-96 | `pnpm walk watch` printed a session's transcript lines minutes late: the answer *done* of a queued prompt's turn came about 2½ min after it was written (08:49), and not within 90 s before a restart (08:47), where a fresh watch printed it at once; and a walk step for `(queued mid-turn)` needs a turn with tool calls, as a prompt typed during a turn with none runs after it | 🟢 | T4-89's walk, step E1 (2026-12-19), seen twice; no class | fixed: the late lines were the walk Monitor's `grep` filter (Claude Code's ugrep held each burst's last line), not the watch; `pnpm walk page` drops Node's warning, and sprint-close runs the watch unfiltered and gives the `(queued mid-turn)` step's text. Done 2026-12-19, #299 | |
| T4-97 | The batch of 2026-12-19's manual checks, one watched walk in a `pnpm dist` build of `main` once the batch is on it, the Monitor running `pnpm walk watch` with no filter (T4-96): in a session, *Count from 1 to 600, one number per line, with no other text. Use no tools.*, then while it writes *After that, answer only: done.*: two *Activity* rows, the second that prompt's with *done* (T7-66); *Use the Bash tool to run `sleep 6 && echo hi`. Reply with just the word one.*, then while it sleeps *After that, answer only: two.*: one row, the first prompt's, with *two*; Fly's overview on a session waiting on a Bash permission at about 600, 515 and 450 px tall: the grown tile shows its *Bash* title and *Allow* and *Deny*, its foot above Fly's key strip (T7-65); a full-auto start in the throwaway repo with Canopy's *Issues* off: the start ask's band, `batch`'s merge line and the notices at the train's pass name Canopy's own setting, the lead doesn't go to GitHub, and calls `own` after the start's outcome (T5-165, T5-163, T5-166); then `pnpm screenshots` (T4-94) | 🟢 | the batch of 2026-12-19 | passed: all 10 steps in the build of `main` at bf2b1f6, the watch unfiltered and on time; T5-169 not seen (the cleanup said full-auto). Done 2026-12-19 | |
| T4-98 | The e2e fake `claude` has no format or lint check: `prettier --check .` skips the extensionless file and `shellcheck` isn't installed, so `sh -n` was the only check T4-62's close could run on it | ⚪ unconfirmed | T4-62's close (the batch of 2026-12-19); no class | Decide whether `pnpm check` runs `sh -n` or shellcheck on `e2e/fake-agent/claude` | |

### 5 — Plans

From the [plans brief](research/briefs/plans-design-brief.md): 5.1 plans view, 5.2 start from a plan item, 5.3 the
workflow as a per-repo plugin, 5.4 the session API, in that order.

| Sprint | Status | Focus |
|---|---|---|
| [5.1 plans-view](sprints/phase-5/sprint-5.1-plans-view.md) | 🟢 | A read-only view of each repo's plan across its open branches; the plan format and ADR 0018; *Plan source* per repo |
| [5.2 start-from-plan](sprints/phase-5/sprint-5.2-start-from-plan.md) | 🟢 | *Start* on a sprint or task row, or a right-click menu of places… |
| [5.3 workflow-plugin](sprints/phase-5/sprint-5.3-workflow-plugin.md) | 🟢 | The workflow as a generic plugin named `canopy`, its steps as skills (`/canopy:sprint-start`), shipped in Canopy and… |
| [5.5 task-start](sprints/phase-5/sprint-5.5-task-start.md) | 🟢 | *Start* on a task types `/task start <id>` (or `/canopy:task start <id>`, or an uncut fallback in a repo without the workflow); the new step reads the row, marks it 🟡, runs `/worktree`'s overlap check and offers a sprint when the task is bigger; worktree folders named from the item's id; slugs without trailing filler words |
| [5.4 session-api](sprints/phase-5/sprint-5.4-session-api.md) | 🟢 | The session API, read-only: an MCP server in every Canopy session (sessions, repos, plans across repos), sessions named… |
| [5.8 issues](sprints/phase-5/sprint-5.8-issues.md) | 🟢 | Open GitHub and GitLab issues in *Plans* through `gh` and `glab`, per repo and off by default… |
| [5.9 plan-init](sprints/phase-5/sprint-5.9-plan-init.md) | 🟢 | `/canopy:plan-init` drafts a first roadmap from what a repo has, asks before writing, commits nothing… |
| [5.6 messages](sprints/phase-5/sprint-5.6-messages.md) | 🟢 | Messages between sessions through Canopy… |
| [5.10 message-names](sprints/phase-5/sprint-5.10-message-names.md) | 🟢 | One name for a session with none, shared by main and the window… |
| [5.7 merge-order](sprints/phase-5/sprint-5.7-merge-order.md) | 🟢 | A batch's merge order kept by Canopy, worked out as the branches go… |
| [5.11 session-actions](sprints/phase-5/sprint-5.11-session-actions.md) | 🟢 | Session requests confirmed in the window… |
| [5.14 session-names](sprints/phase-5/sprint-5.14-session-names.md) | 🟢 | Split from 5.11: sessions in worktrees named after their work… |
| [5.12 batch-coordination](sprints/phase-5/sprint-5.12-batch-coordination.md) | 🟢 | Ownership warnings from each sprint's `touches`… |
| [5.13 plans-several](sprints/phase-5/sprint-5.13-plans-several.md) | 🟢 | Several roadmaps per repo, a key per extra plan… |
| [5.15 deep-ids](sprints/phase-5/sprint-5.15-deep-ids.md) | 🟢 | Sprint ids with further levels (`2.4.1`)… |
| [5.17 coordinated-start](sprints/phase-5/sprint-5.17-coordinated-start.md) | 🟢 | Manual mode's one ask per batch: `start_sessions`, `remove_worktrees` and `end_sessions`, each row ticked in one… |
| [5.16 one-workflow](sprints/phase-5/sprint-5.16-one-workflow.md) | 🟢 | `.claude/commands/` gone; this repo runs the plugin's skills through *Workflow plugin*… |
| [5.18 batch-flow](sprints/phase-5/sprint-5.18-batch-flow.md) | 🟢 | From the [batch-flow brief](research/briefs/batch-flow-design-brief.md), (A)… |
| [5.19 activity](sprints/phase-5/sprint-5.19-activity.md) | 🟢 | Every turn (prompt, reply, tools, files, spend, ending, from the hooks alone), every session-API call and the window's… |
| [5.21 prompt-argument](sprints/phase-5/sprint-5.21-prompt-argument.md) | 🟢 | An ask's first command as `claude`'s prompt argument, not typed (T5-50) (#105) |
| [5.22 lead-branch](sprints/phase-5/sprint-5.22-lead-branch.md) | 🟢 | The lead's plan branch in its train from any worktree… |
| [5.23 skills-restore](sprints/phase-5/sprint-5.23-skills-restore.md) | 🟢 | The skills' weakened details back; workers commit and push on the start's *Confirm*… |
| [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) | 🟢 | `adopt` as an ask with a boundary; who leads… |
| [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) | 🟢 | Asks, held and queued messages docked under the session they're for, in a *CANOPY* frame… |
| [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) | 🟢 | One *Trust this version* answers every waiting setup ask for the same text… |
| [5.27 record](sprints/phase-5/sprint-5.27-record.md) | 🟢 | Recording rules every skill follows, `/canopy:record`, `## Problems` with a guard on a class's second follow-up, the Changelog kept to its newest 25, the retro's counts and `plan-batch`'s trend (#224) |
| [5.28 skills-any-repo](sprints/phase-5/sprint-5.28-skills-any-repo.md) | 🟢 | The workflow rules any repo needs moved into the skills, a guard on the skills' words, and the skills alone running a task and a batch in a throwaway Python repo (#164); after 5.27; T5-135 folded in (the batch of 2026-12-18) |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T5-1 | Run 5.1's manual checks once it and the sprints beside it are on `main`… | 🟢 | sprint 5.1 close | Done 2026-12-07 | |
| T5-2 | Run 5.3's manual checks once it's on `main`… | 🟢 | sprint 5.3 (maintainer) | Done 2026-12-08 | |
| T5-3 | Run 5.2's manual checks once it's on `main`… | 🟢 | sprint 5.2 (maintainer) | Done 2026-12-08 | |
| T5-4 | `e2e/plans.spec.ts`'s start-from-plan test timed out once (2026-12-08, about one run in ten, locally) waiting for sprint 1.3's row as *Plans* first opened, with a prewritten repos file; every other run passed | 🟢 | sprint 5.2 Log (maintainer) | Done 2026-12-12, #101 | |
| T5-5 | *Start* in the *Plans* view shows nothing while it works… | 🟢 | T5-3 (maintainer) | Done 2026-12-08, #33 | |
| T5-6 | *Start* on a task types `Work on <id>: <its text>`, cut at 200 characters… | 🟢 sprint 5.5 | T5-3 (maintainer) | Done | |
| T5-7 | The *Plans* view's tasks show the done and dropped ones too, folded under a toggle as done sprints… | 🟢 | maintainer | Done 2026-12-09, #38 | |
| T5-8 | *Plans* can miss an edit to the plan: in `src/main/plans/service.ts`, `#readAll` takes the files'… | 🟢 | T5-7 (maintainer) | Done 2026-12-09, #46 | |
| T5-9 | Run 5.8's manual checks once it's on `main`… | 🟢 | sprint 5.8 (maintainer) | Done 2026-12-09 | |
| T5-10 | Run 5.4's manual checks once it's on `main`… | 🟢 | sprint 5.4 close (maintainer) | Done 2026-12-09 | |
| T5-11 | `e2e/session-api.spec.ts` is flaky on CI's macOS… | 🟢 | T1-14's CI run (maintainer) | Done 2026-12-09, #45 | |
| T5-12 | Run 5.9's manual checks once it's on `main`… | 🟢 | sprint 5.9 close (maintainer) | Done 2026-12-09 | |
| T5-13 | An unnamed session has no name that main, the window and the message tool agree on… | 🟢 sprint 5.10 | sprint 5.6 manual checks (maintainer) | Done | |
| T5-14 | Run 5.10's manual checks once it's on `main`… | 🟢 | sprint 5.10 close (maintainer) | Done 2026-12-10 | |
| T5-15 | `/canopy:plan-init` offers `/canopy:interview` first, before drafting a plan… | 🟢 | maintainer, after T5-12 | Done 2026-12-10, #59 | |
| T5-16 | `/worktree` spends most of its machine time re-testing `main`… | 🟢 | maintainer, 2026-12-10 | Done 2026-12-10, #66 | |
| T5-17 | A waiting session's card squeezes its context bar… | 🟢 | sprint 5.7 manual checks (maintainer) | Done 2026-12-10, #68 | |
| T5-18 | A *clear* notice is sent again when nothing about the branch changed… | 🟢 | sprint 5.7 manual checks (maintainer) | Done 2026-12-10, #67 | |
| T5-19 | Two running sessions of a repo can share a name… | 🟢 | sprint 5.14 manual check (maintainer) | Done 2026-12-11, #74 | |
| T5-20 | A *merges after* on an item's id never clears once that item's session ends… | 🟢 | coordinating session, 2026-12-11 (T2-21's and 5.12's merges) | Done 2026-12-11, #82 | |
| T5-21 | Run 5.15's manual check once it's on `main`… | 🟢 | sprint 5.15 close (maintainer) | Done 2026-12-11 | |
| T5-22 | Run 5.12's manual checks once it's on `main`… | 🟢 | sprint 5.12 close (maintainer; placed by the coordinating session) | Done 2026-12-11 | |
| T5-23 | An unnamed lead goes by two names: in T5-22's check, the repo's log said notices "now go to Session… | 🟢 | maintainer, 2026-12-11 (T5-22's check) | Done 2026-12-11, #84 | |
| T5-24 | Run 5.17's manual checks once 5.17, T5-23 and 5.16 are all on `main`, in one build of it, prepared,… | 🟢 | maintainer, 2026-12-11 (sprint 5.17 close: deferred until the batch is on `main`) | Done 2026-12-11 | |
| T5-25 | Run 5.16's manual checks with T5-24, in the same build of `main`, prepared, walked and then verified… | 🟢 | maintainer, 2026-12-11 (sprint 5.16 close: deferred until the batch is on `main`) | Done 2026-12-11 | |
| T5-26 | `CLAUDE.md`'s rule *A sprint that changes a workflow skill runs its manual checks on the branch's copy* says "the maintainer's Canopy passes the main checkout's `plugin/`". That holds only for an unpackaged run (`pnpm dev`): a packaged Canopy passes the plugin bundled in its resources (`src/main/workflow-plugin.ts`), so its sessions run the skills of the build they came from, not `main`'s, until it is rebuilt | 🟢 | sprint 5.16 handoff (maintainer, 2026-12-11) | Done 2026-12-12 | |
| T5-27 | `start_sessions` (and `start_session`) take a `branch` but no plan item, and say nothing of the… | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12, #87 | |
| T5-28 | A card's right-click menu, where the lead is picked, shows only in a repo with a batch, and… | 🟢 | T5-24 check (maintainer, 2026-12-11); T4-27 (2026-12-13) | Done 2026-12-13, #138 | |
| T5-29 | A worktree removal that also deletes the branch runs `git branch -d`, which compares with the main… | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12, #90 | |
| T5-30 | `/canopy:task start` compares a branch with the local default branch… | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12, #89 | |
| T5-31 | Check that `/canopy:sprint-resume` reads `docs/workflow.md` (T5-25's first step)… | 🟢 | T5-24 check (maintainer, 2026-12-11) | Done 2026-12-12 | |
| T5-32 | `start_session` and `start_sessions` with `where: worktree` start a second session in a worktree… | 🟢 | batch of 2026-12-12 (maintainer) | Done 2026-12-12, #91 | |
| T5-33 | A batch branch whose only lead over `origin/<default>` is the local default branch's unpushed… | 🟢 | batch of 2026-12-12 (maintainer) | Done 2026-12-12, #96 | |
| T5-34 | A session's header note *Another session is running in this folder; both edit the same files* is set… | 🟢 | batch of 2026-12-12 (maintainer, from T5-27's session) | Done 2026-12-12, #93 | |
| T5-35 | Run T5-30's manual check once the batch is on `main`, prepared, walked and then verified… | ✖ folded into T5-40 | maintainer, 2026-12-12 (T5-30 close, #89: deferred until the batch is on `main`) | Done | |
| T5-36 | The `worktree` skill still compares with the local default branch, as T5-30 fixed in `task`,… | 🟢 | T5-30 (maintainer, 2026-12-12) | Done 2026-12-12, #96 | |
| T5-37 | Run T5-27's manual check once the batch is on `main`, in one build of it, prepared, walked and then… | ✖ folded into T5-40 | T5-27 close (maintainer: deferred until the batch is on `main`) | Done | |
| T5-38 | Run T5-29's manual check once the batch is on `main`, in one build of it, prepared, walked and then… | ✖ folded into T5-40 | T5-29 close (maintainer: deferred until the batch is on `main`) | Done | |
| T5-39 | Run T5-32's manual check once the batch is on `main`, in one build of it, prepared, walked and then… | ✖ folded into T5-40 | T5-32 close (maintainer: deferred until the batch is on `main`) | Done | |
| T5-40 | Run the batch of 2026-12-12's manual checks, now that it's all on `main`, in one build of it,… | 🟢 | batch-flow brief, decision 12 (maintainer, 2026-12-12) | Done 2026-12-12 | |
| T5-41 | A `start_sessions` entry's first command typed and never sent… | 🟢 | T5-40 check (maintainer, 2026-12-12) | Done 2026-12-12, #95 | |
| T5-42 | `/canopy:task start` lists the running sessions with Claude Code's `ListAgents`… | 🟢 | T5-40 check (maintainer, 2026-12-12) | Done 2026-12-12, #96 | |
| T5-43 | Run the batch of 2026-12-12 (second, 5.18 beside T5-34, T5-41 and T2-34)'s manual checks in one… | 🟢 | the batch's closes (maintainer, 2026-12-12) | Done 2026-12-12 | |
| T5-44 | Restore what sprint 5.16 weakened when the repo's commands became the plugin's skills… | 🟢 sprint 5.23 | skills audit (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.23, #102 | |
| T5-45 | A worktree Canopy makes (`start_sessions`, T5-32) gets no links to the main folder's… | 🟢 | skills audit (maintainer, 2026-12-12) | Done 2026-12-12, #100 | |
| T5-46 | `remove_worktree` refuses a worktree with any ignored entry beyond its rebuildable list… | 🟢 | batch cleanup (maintainer, 2026-12-12) | Done 2026-12-12, #99 | |
| T5-47 | In a lead's batch, the user's one *Confirm* at the start also covers each worker's commits and… | 🟢 sprint 5.23 | batch retro (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.23, #102 | |
| T5-48 | A branch can sit as *gating* with no gate running… | 🟢 sprint 5.22 | batch retro (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.22, #104 | |
| T5-49 | `docs/workflow.md` under `batch`: in a batch, a sprint that changes skills checks before its merge… | 🟢 sprint 5.23 | batch retro (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.23, #102 | |
| T5-50 | A `start_sessions` entry's first command is typed into Claude's input and Enter pressed by machine… | 🟢 sprint 5.21 | T5-43 check (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.21, #105 | |
| T5-51 | A lead's `plan-<date>` branch rides in its train only when the lead's own session is on it… | 🟢 sprint 5.22 | T5-43 check (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.22, #104 | |
| T5-52 | Canopy starts a session in a worktree it finds when *found worktrees* is *add*, a lead's own… | 🟢 sprint 5.22 | T5-43 check (maintainer, 2026-12-12) | Done 2026-12-12 in sprint 5.22, #104 | |
| T5-53 | Run the third batch of 2026-12-12's manual checks in one build of `main`, once the whole batch is on… | 🟢 | the third batch of 2026-12-12 (lead) | Done 2026-12-12 | |
| T5-58 | `remove_worktree` refuses every worktree Canopy made in a repo with a local… | 🟢 | T5-53 (maintainer, 2026-12-12) | Done 2026-12-12, #106 | |
| T5-59 | A stale lead leaves a new lead's workers out of its train, silently. | 🟢 | the fourth batch of 2026-12-12 (maintainer) | Done 2026-12-12, #115 | |
| T5-60 | `remove_worktree` deletes a tracked file's local edit hidden by `git update-index --skip-worktree`… | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #121 | |
| T5-61 | `remove_worktree`'s *Confirm* checks again before it ends the sessions running there… | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #121 | |
| T5-62 | ADR 0014's "`.git` is never read or written" checks only the names in the path… | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #120 | |
| T5-63 | Once a repo's setup script is on, Canopy runs whatever the file holds in each new worktree, with no… | 🟢 | T4-19 (2026-12-12) | Done 2026-12-13, #122 | |
| T5-64 | The `start_sessions` ask folds a first command longer than 160 characters, and *Confirm* works while… | 🟢 sprint 5.25 | T4-19 (2026-12-12) | Done 2026-12-13 in sprint 5.25, #125 | |
| T5-65 | The cleanup's `git push --delete` (T5-56) runs with `GIT_TERMINAL_PROMPT=0` and a 120 s timeout, but an ssh remote whose key needs a passphrase (no agent) can still prompt on the terminal Canopy was started from (`pnpm dev`) and wait out the timeout | ✖ to Deferred | T5-56 (2026-12-12) | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T5-66 | Nothing re-measures that `gh` run with Canopy's environment sends no telemetry, so a `gh` upgrade… | 🟢 | T5-56 (2026-12-12) | Done 2026-12-13, #149 | |
| T5-67 | e1 no longer re-measures that a prompt typed in 128-character pieces isn't taken as a paste… | 🟢 folded into T5-143 | T5-55 (2026-12-12) | fixed 2026-12-18 in T5-143, #258: e1's `prompt-typed` reads the input box | |
| T5-68 | `src/main/asks/first-command.ts`'s world still declares `typeInto(…, send)`, always `false` since… | 🟢 | T5-55 (2026-12-12) | Done 2026-12-13, #118 | |
| T5-69 | Canopy's notices to workers are noisy around a lead's own steps… | 🟢 sprint 5.24 | the fourth batch's retro (2026-12-12) | Done 2026-12-13 in sprint 5.24, #126 | |
| T5-70 | The `batch` skill (`plugin/skills/batch/SKILL.md`) gains the fourth batch's lessons, as each holds… | 🟢 sprint 5.24 | the fourth batch's retro (2026-12-12) | Done 2026-12-13 in sprint 5.24, #126 | |
| T5-71 | A start names a new branch without checking `origin`… | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24, #126 | |
| T5-72 | `train` `adopt` widens a batch without the user… | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24, #126 | |
| T5-73 | Who leads is hard to see: `batch` doesn't name the lead (a session has to read `train`), and… | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24, #126 | |
| T5-74 | `pnpm transcript <data folder>`: each session of a check's data folder, from its `sessions.json`,… | 🟢 | T4-21 (2026-12-13) | Done 2026-12-13, #119 | |
| T5-75 | Plan the sprint for asks docked under the asking session's Claude tab… | 🟢 sprint 5.25 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.25, #125 | |
| T5-76 | A branch deleted at the cleanup before it merged stays in the train and `batch`, as *working*, "its… | 🟢 sprint 5.24 | T4-21 (2026-12-13) | Done 2026-12-13 in sprint 5.24, #126 | |
| T5-77 | The window's own `.git` check (`files-view.ts`) is case-sensitive, so a new file named `.GIT/x`… | 🟢 | T5-62 (2026-12-13) | Done 2026-12-13, #127 | |
| T5-78 | A setup script is read, shown and compared, then run by its path, so a write between the two runs unseen | ✖ | T5-63 (2026-12-13) | ✖ dropped: low by its own note, as ADR 0015's threat is a pulled change, not a racing process (the maintainer, the third batch of 2026-12-18's retro) | |
| T5-79 | A repo's setup script that changed since the user trusted it is only found when the next worktree's… | 🟢 sprint 5.26 | T5-63 (2026-12-13) | Done | |
| T5-80 | After a train car's head moved past the build with its tree unchanged… | 🟢 sprint 5.24 | the hardening batch's retro (2026-12-13) | Done 2026-12-13 in sprint 5.24, #126 | |
| T5-81 | A changed setup script's diff (T5-63) stays in the main pane after switching to another session,… | 🟢 sprint 5.25 | T4-25 (maintainer, 2026-12-13) | Done 2026-12-13 in sprint 5.25, #125 | |
| T5-82 | *Start* from *Plans* doesn't check `origin` as a session's start does (5.24, P10)… | 🟢 | sprint 5.24's open question (maintainer, 2026-12-13) | Done 2026-12-13, #134 | |
| T5-83 | A card with the *asks you* pill and *Stop* cuts its name to "Sessi…" at the sidebar's default width… | 🟢 sprint 1.7 | sprint 5.25 (2026-12-13) | Done | |
| T5-84 | *Trust this version* in one worktree's *Setup* tab leaves the other sessions' setup asks for the… | 🟢 sprint 5.26 | the second batch of 2026-12-13's retro | Done | |
| T5-85 | A repo listed by a path through a link can't start a session in a worktree… | 🟢 | T4-26 (2026-12-13) | Done 2026-12-13, #133 | |
| T5-86 | A lead's `train` `adopt` calls were refused for a missing `boundary` while its session's tool list… | 🟢 | a lead in another repo (2026-12-13) | Done 2026-12-13 | |
| T5-87 | `remove_worktrees` refuses a worktree over a Python repo's rebuildable folders… | 🟢 | a lead in another repo (2026-12-13) | Done 2026-12-13, #147 | |
| T5-88 | When `origin`'s host already deleted a merged branch (a GitLab merge with *delete source branch*),… | 🟢 | a lead in another repo (2026-12-13) | Done 2026-12-13, #148 | |
| T5-89 | After a worktree's removal (confirmed, or semi-auto's with no *Confirm*), its group stays in the… | 🟢 | sprint 7.6 (2026-12-13); T4-27 | Done 2026-12-13, #139 | |
| T5-90 | A repo's settings page reads its setup script's state only when it opens, so a trust given in a… | 🟢 | sprint 5.26 (2026-12-13) | Done 2026-12-13, #151 | |
| T5-91 | When a new lead takes over from a closed one, the user's log shows "The lead is gone… | 🟢 | the third batch of 2026-12-13's retro | Done 2026-12-13, #140 | |
| T5-92 | In a repo listed by a path through a link (`/var/folders/…`), each worktree a lead's… | 🟢 | T4-27 (2026-12-13) | Done 2026-12-13, #139 | |
| T5-93 | A batch's lead stays the repo's lead once its batch is done, while `batch` says *No batch* and names… | 🟢 | T4-27 (2026-12-13) | Done 2026-12-13, #140 | |
| T5-94 | Plans' *Start* on an existing worktree, and *New session*'s existing-worktree choice, still start in… | 🟢 | T5-92 (2026-12-13) | Done 2026-12-15, #192 | |
| T5-95 | In a semi-auto batch, a lead that ends a worker's session and then removes its worktree may be asked… | 🟢 | T4-16's dry runs (2026-12-13) | Done 2026-12-13, #150 | |
| T5-96 | A session keeps the session API's tool schemas it first loaded, after a Canopy upgrade and its… | 🟢 | T5-86 (2026-12-13) | Done 2026-12-14, #170 | |
| T5-97 | e1's `gh-telemetry-off` runs `cliEnv` live but not `ghEnv` (`src/main/first-run.ts`), whose imports Node can't load without extensions; a unit test ties the two | 🟢 | T5-66 (2026-12-13) | fixed: the first-run `gh` check runs with `cliEnv` (`ghEnv` removed), and gh-telemetry-off runs it live. Done 2026-12-19, #295 | |
| T5-98 | Python folders still outside `REBUILDABLE` (`.tox`, `.nox`, `.hypothesis`, `htmlcov`, `*.egg-info`) would refuse a worktree's removal as T5-87's did | ✖ to Deferred | T5-87 (2026-12-13) | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T5-99 | A merged batch branch whose session was ended before its worktree was removed still leaves the batch… | 🟢 | T5-95 (2026-12-13) | Done 2026-12-14, #157 | |
| T5-100 | Canopy's own session couldn't see this repo's lead… | 🟢 | Canopy's own session (maintainer, 2026-12-14) | Done 2026-12-14, #161 | |
| T5-101 | `pnpm e1 checks`' `turn-fields` (5.19) is scored only on the saved run of 2026-12-11 (2.1.345), not… | 🟢 | sprint 5.19 (2026-12-14) | Done 2026-12-17 | |
| T5-102 | A `/canopy:batch` start while the repo's lead is closed but still has branches to merge is asked,… | 🟢 folded into T5-142 | T5-100 (2026-12-14) | fixed 2026-12-18 in T5-142, #263: a start beside a closed lead with branches to merge is refused | |
| T5-103 | *No lead* on a card leaves no line in *Activity*, though marking a lead does (T4-32 step 12) | 🟢 folded into T5-104 | T4-32 (2026-12-14) | Done 2026-12-14, #169 | |
| T5-104 | A session a semi-auto lead ended (`end_sessions`, or `remove_worktrees` ending it) is logged in… | 🟢 | T4-32 (2026-12-14) | Done 2026-12-14, #169 | |
| T5-105 | A session made lead by its own `start_sessions` is logged in *Activity* as "marked this repo's… | 🟢 folded into T5-104 | T4-32 (2026-12-14) | Done 2026-12-14, #169 | |
| T5-106 | Right after a batch ended, the lead's `batch` read still listed the branch whose worktree was just… | 🟢 | T4-32 (2026-12-14) | Done 2026-12-14, #168 | |
| T5-107 | Claude Code keeps a session's first copy of an MCP tool's schema through `ToolSearch`, after `notifications/tools/list_changed` and after `--resume` (T5-96's trial, e1 `tools-changed`, 2.1.346), so a server's new parameters never reach a running conversation | ⚪ | T5-96 (2026-12-14) | A report drafted 2026-12-14 (the steps of e1 `tools-changed`, no local paths) for the maintainer to file with Claude Code; 🟢 once filed | |
| T5-108 | A lead the user marks or unmarks from a card's menu isn't told the user did it… | 🟢 | T4-34 (2026-12-14) | Done 2026-12-14, #175 | |
| T5-109 | Moving the lead from one session to another with *Make this the repo's lead* tells the old lead… | 🟢 | the third batch of 2026-12-14 | Done 2026-12-15, #191 | |
| T5-110 | *Activity*'s turn rows carry no `from` or `sender` (`activity/log.ts` copies a turn's fields one by one, and 7.1's two aren't among them), so the log and *Activity* can't tell the user's turns from a message's or a task's (found reading the log for T7-13) | 🟢 folded into T7-13 | the third batch of 2026-12-14 | Done 2026-12-14, #182 | |
| T5-111 | *Activity*'s view doesn't name who started a turn… | 🟢 folded into T4-39 | T7-13 (2026-12-14) | Done 2026-12-15, #195 | |
| T5-112 | A stopped session's card has no menu (`cardMenu` in `batch-view.ts` returns nothing when it isn't running), so *No lead* can't be picked for a closed lead, though its mark's tooltip says a right-click clears it and T5-108 queues the notice for a closed one | 🟢 | the walk of 2026-12-15 (T4-36 step 19) | Done 2026-12-15, #193 | |
| T5-54 | Once T5-46 lets `remove_worktree` accept an ignored file identical to the repo folder's, decide… | 🟢 | T5-45 (maintainer, 2026-12-12) | Done 2026-12-17, #249 | |
| T5-55 | Nothing sends typed text since sprint 5.21… | 🟢 | sprint 5.21 (2026-12-12) | Done 2026-12-12, #115 | |
| T5-56 | A merged branch's remote copy stays on `origin` after its PR merged and its worktree was removed… | 🟢 | batch retro (2026-12-12) | Done 2026-12-12, #110 | |
| T5-57 | Canopy tells the lead *merged (n of 7)* once per merge, seven notices in 41 s in the third batch of… | 🟢 | batch retro (2026-12-12) | Done 2026-12-12, #115 | |
| T5-113 | A `plan-batch` skill in the `canopy` plugin, to plan the next batch… | 🟢 | maintainer (2026-12-15) | Done 2026-12-15, #190 | |
| T5-114 | `join` (T5-59) replacing a closed lead with nothing left to merge still tells the old lead nothing,… | 🟢 folded into T5-118 | T5-109 (the batch of 2026-12-15) | Done 2026-12-16, #202 | |
| T5-115 | On a selected stopped card in the full sidebar, the *N waiting* chip with *Reopen* and × squeezes… | 🟢 | T5-112 (the batch of 2026-12-15) | Done 2026-12-16, #203 | |
| T5-116 | Canopy's sessions, in every repo, ask the user with Claude Code's question tool… | 🟢 | maintainer (2026-12-15) | Done 2026-12-16, #204 | |
| T5-117 | `merge_after` keeps the branch it waits on as typed, and the train counts a wait as met only on an… | 🟢 folded into T5-118 | a lead in another repo (2026-12-15) | Done 2026-12-16, #202 | |
| T5-118 | A branch dropped from the train rejoins the batch on its own once the next gate passes, and voids… | 🟢 | the batch of 2026-12-15's retro | Done 2026-12-16, #202 | |
| T5-119 | *Activity* logs a *Stop* as "Session ended… | 🟢 folded into T7-20 | the walk of 2026-12-15 (T4-42) | Done 2026-12-16, #205 | |
| T5-120 | Canopy's own session belongs to no repo, so it never gets T5-116's ask line, though its questions… | 🟢 | T5-116 (the batch of 2026-12-16); maintainer (2026-12-17) | Done 2026-12-17, #251 | |
| T5-121 | At the narrowest full sidebar width (180 px), a card's detail line (the context % with its bar) runs… | 🟢 folded into T5-126 | T5-115 (the batch of 2026-12-16) | Done 2026-12-16, #216 | |
| T5-122 | Claude in Chrome isn't one resource a batch's sessions take turns on: several sessions can drive it at once, and only two acting on the same site conflict. `/canopy:plan-batch`'s *Load* step (`plugin/skills/plan-batch/SKILL.md`) still names "the one browser the sessions drive" | ✖ to Deferred | maintainer (2026-12-16, passed on by a session in another repo) | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T5-123 | Two lessons of the batch of 2026-12-16 for the `batch` skill (`plugin/skills/batch/SKILL.md`)… | 🟢 | the batch of 2026-12-16's retro | Done 2026-12-16, #210 | |
| T5-124 | A batch's task branch with no commits of its own, still at the default branch's commit, counts as… | 🟢 | a lead in another repo (2026-12-16) | Done 2026-12-16, #211 | |
| T5-125 | Before a batch's start, `batch` named a lead left over from the previous batch that `sessions`… | 🟢 folded into T5-124 | a lead in another repo (2026-12-16) | Done 2026-12-16, #211 | |
| T5-126 | After Canopy restarts, a closed session's card loses its *N waiting* chip, though its messages still… | 🟢 | T4-47's walk (2026-12-16) | Done 2026-12-16, #216 | |
| T5-127 | Quitting Canopy logs every running session as "Session ended… | 🟢 folded into T5-126 | T4-47's walk (2026-12-16) | Done 2026-12-16, #216 | |
| T5-128 | Three gaps between the workflow skills, found by T5-123's fresh read… | 🟢 | T5-123 (the second batch of 2026-12-16); [#225](https://github.com/eyalalon171/canopy/issues/225), folded in (maintainer, 2026-12-17) | Done 2026-12-17, #232 | |
| T5-129 | The train's *passed* notice asks the user to merge every car, one with nothing to merge included,… | 🟢 | T5-124 (the second batch of 2026-12-16) | Done 2026-12-17, #237 | |
| T5-130 | *Activity*'s own turn label (`turnStarter` in its view) still names a message's sender only from its… | 🟢 folded into T7-44 | T7-27 (the second batch of 2026-12-16) | Done 2026-12-17, #250 | |
| T5-131 | The loop guard (ADR 0022, sprint 7.3) holds a lead's messages to its own batch's workers… | 🟢 | the second batch of 2026-12-16's retro | Done 2026-12-17, #235 | |
| T5-132 | When several branches of a batch add to the end of one shared file… | 🟢 folded into T5-128 | the second batch of 2026-12-16's retro | Done 2026-12-17, #232 | |
| T5-133 | A `batch` or `train` read just after a start ask's *Confirm* lists only the branches whose sessions… | 🟢 folded into T5-129 | the second batch of 2026-12-16's retro | Done 2026-12-17, #237 | |
| T5-134 | `start_session(s)` takes any first command… | 🟢 | #222, #223 | Done 2026-12-17, #234 | |
| T5-135 | Two gaps in the workflow skills, from T5-128's fresh read… | 🟢 folded into 5.28 | T5-128 (the batch of 2026-12-17) | fixed 2026-12-18 in 5.28, #265 | |
| T5-136 | The session API's instructions give each workflow skill's use but not its arguments (T5-134), so a… | ✖ to Deferred | T5-134 (the batch of 2026-12-17) | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T5-137 | A `/canopy:` skill sent to a running session by `message` isn't checked: a skill only a first command or the user runs does nothing that way, and no one is told (T5-134; the instructions now say so) | ✖ | T5-134 (the batch of 2026-12-17) | ✖ dropped: the session API's instructions say a skill sent by `message` does nothing (T5-134) (the maintainer, the third batch of 2026-12-18's retro) | |
| T5-138 | The `worktree` skill (`plugin/skills/worktree/SKILL.md`, its local-config row and step) still tells… | 🟢 folded into T5-140 | T5-54 (the second batch of 2026-12-17) | fixed 2026-12-18 in T5-140, #266: the `worktree` skill leaves the local settings alone and copies `.env*` | |
| T5-139 | Claude Code writes a *don't ask again* rule into `.claude/settings.local.json`, so a worker's copy… | ✖ folded into T5-140 | T5-54 (the second batch of 2026-12-17) | Folded into T5-140 in the follow-up review of 2026-12-17… | |
| T5-140 | T5-54's copy rests on a worktree's session saving its rules into its own… | 🟢 | T4-61's walk; T5-139 folded in | fixed 2026-12-18, #266: a new worktree copies `.env*` only; Claude Code saves a worktree's rules in the repo folder's file (e1 `worktree-rules`); a stale copy goes at removal | |
| T5-141 | A worker reports *ready* with no open pull request, and the train is built and gated before its `merge` stops at the first car with none (T4-61's walk: `gh pr create` failed on GitHub's side, and nothing merged) | ⚪ | T4-61's walk | Scheduled for the next batch (the batch of 2026-12-19's retro); Check each car's open pull request when the train builds, and tell the worker and the lead which one has none before any gate | |
| T5-142 | Guard for the class `lead-change`: every change of a repo's lead… | 🟢 | class lead-change (the follow-ups brief, 2026-12-18) | fixed 2026-12-18, #263: `#changeLead` in `batch/service.ts` is the one place a lead changes, a test per way in; ADR 0024 amended with T5-100's rule | |
| T5-143 | Guard for the class `typed-prompt`: a failed setup still types a first command into Claude's input,… | 🟢 | class typed-prompt (the follow-ups brief, 2026-12-18) | fixed 2026-12-18, #258: the typed path kept for a failed setup; e1's no-token `prompt-typed` check and unit tests pin it | |
| T5-144 | The history migration (the follow-ups brief, decision 11)… | 🟢 | the follow-ups brief (2026-12-18) | done 2026-12-18, #257: done rows one line, the Changelog past 25 in `docs/changelog-archive.md`; the roadmap 389 → about 125 KB, over the brief's 120 by the open rows' long cells | |
| T5-145 | The `batch` skill's Rules cap a message between sessions at five lines, while `task`'s close and… | 🟢 folded into 5.28 | 5.27's fresh read of its branch's plugin (the batch of 2026-12-18); class skills-fresh-read | fixed 2026-12-18 in 5.28, #265: the five-line cap names the messages it covers; a worker's end message is its exception | |
| T5-146 | `shownParent` (`src/main/asks/shown-path.ts:14`) has T7-45's `startsWith('..')` slip: a folder under `~/..x/` shows as `…/..x` in an ask | ✖ to Deferred | T7-52 (the batch of 2026-12-18); class linked-paths | Moved to Deferred with its trigger (the batch of 2026-12-19's retro) | |
| T5-147 | `conventions.md`'s *Bug classes* doesn't say whether a class and its guard stand once a row in it closes as a false positive, or whether an unconfirmed row counts toward a class's second | ⚪ | 5.27's check in a throwaway repo (the batch of 2026-12-18); no class | Scheduled for the next batch (the batch of 2026-12-19's retro), folded into T5-148; Say both, worded for any repo | |
| T5-148 | Guard for the class `skills-fresh-read`: a fixed list of cross-skill questions kept in the plugin, asked by a fresh read at each close that changes a skill | ⚪ | class skills-fresh-read (the batch of 2026-12-18) | Scheduled for the next batch (the batch of 2026-12-19's retro); Write the list from the class's rows (T5-44, 70, 123, 128, 132, 135, 145) and wire it into `sprint-close` and `task`'s close | |
| T5-149 | A batch's end, a gone lead and a start's takeover of a closed lead write no *Activity* line for the old lead: `leadChanged` fires only for a mark, a start and *No lead* | ⚪ | T5-142 (the batch of 2026-12-18); class activity-misses | Scheduled for the next batch (the batch of 2026-12-19's retro), folded into T7-55; A `leadLine` for each, or say in T7-51's list why not; low | |
| T5-150 | A closed lead is told nothing when its batch ends, while *No lead* and a mark queue their notice for it: reopened, it still thinks it leads (`#changeLead`'s `done`) | ⚪ | T5-142 (the batch of 2026-12-18); class lead-change | Scheduled for the next batch (the batch of 2026-12-19's retro); Queue the end notice for a closed lead too, or say why not in ADR 0024 | |
| T5-151 | After `/canopy:task close`'s 🟢 row push, a repo whose rules don't say whether a docs-only push needs the gate again gets the check alone, and CI on that commit goes unwatched | ⚪ unconfirmed | 5.28's task trial in a Python repo (the batch of 2026-12-18); no class | Scheduled for the next batch (the batch of 2026-12-19's retro), folded into T5-148; A default in `conventions.md`'s table of rules: watch the runs the push starts | |
| T5-152 | GitHub refuses a car with several merge bases that git merges to the gated tree (#268 with four, #265 with two; twice before): the skill's fix sends a worker to merge `main` in | 🟢 | the batch of 2026-12-18's retro; no class | fixed in T5-157: a refused car gets the lead's pushed merge commit of the gated tree, and a worker merges in only the branch before it. Done 2026-12-18, #282 | |
| T5-153 | A branch that removes a field or export breaks a sibling's new code with no text conflict, so the lead's merge-tree trial passes it to the gate (T7-52's `BatchDeps.realpath`, T7-51's test) | 🟢 | the batch of 2026-12-18's retro; no class | fixed in T5-157: the chained trial is typechecked at each ready (`docs/workflow.md` → batch). Done 2026-12-18, #282 | |
| T5-154 | In a full-auto batch, the outcome of a lead's ask that ran with no *Confirm* and its `ran` answer say *your batch is semi-auto, by the user's tick at its start* (`asks/list.ts` `ranBy`, `api/semi-auto.ts`), as T7-49's end notice did | 🟢 | T4-69's walk (the batch of 2026-12-18)'s trial, and the second batch of 2026-12-18 in this repo; class mode-wording; T4-81's walk, step 29: Activity's *Session ended: a semi-auto lead's ask* too | fixed: a full-auto batch's asks with no Confirm name full-auto, and a restart's and an adoption's outcomes no longer say the user confirmed; the guard is a full-auto test of each text. Done 2026-12-18, #287 | |
| T5-155 | A full-auto batch's `merge` stops at its first pull request when the repo's *Issues* setting is off (*Merge stopped at T1-2: the repo's Issues setting is off*), and nothing at the start says so | 🟢 | T4-69's walk (the batch of 2026-12-18)'s trial, and the second batch of 2026-12-18 in this repo; no class | fixed in T5-154: the mode menu and `batch` say a full-auto merge needs *Issues* on. Done 2026-12-18, #287 | |
| T5-156 | T5-140's stale-copy test compares lines, so a copy of `.claude/settings.local.json` written on one line (`{"permissions":{"allow":[]}}`) reads as changed, and its removal waits for *Confirm* | ⚪ unconfirmed | T4-69's walk (the batch of 2026-12-18)'s trial, a hand-written copy; no class | Only if a real copy is seen on one line: compare the rule lists read as JSON | |
| T5-157 | The batch skill's cleanup (step 7) has the lead ask the user about a worktree's `.claude/settings.local.json` and `.env` copies, which Canopy's removal ask decides itself (T5-54, T5-140) | 🟢 | T4-69's walk (the batch of 2026-12-18)'s trial; no class | fixed: the batch skill's cleanup asks only about files Canopy's removal would refuse. Done 2026-12-18, #282 | |
| T5-158 | The second batch of 2026-12-18, full-auto, ended with *Your batch is done, and its semi-auto with it*, where T4-69's trial's full-auto batch said *full-auto*; the one difference was a `merge` that stopped first (T5-155). The notice reads the train's mode as the batch ends (`batch/service.ts`) | 🟢 | the second batch of 2026-12-18; class mode-wording | not reproduced: no path sets a full-auto train's mode to semi-auto, and the text seen is the line T7-49 replaced that morning, likely a build from before it. 2026-12-18, #287 | |
| T5-159 | In a semi-auto or full-auto batch, a `remove_worktrees` that waits for the user's *Confirm* (the worktree's local settings copy differs, T5-140) answers its lead with no reason: T4-81's lead called it inconsistent, then guessed the batch's end had ended its mode | 🟢 | T4-81's walk, step 30; no class | fixed in T5-154: a removal held for the user's Confirm answers why and names the copy. Done 2026-12-18, #287 | |
| T5-160 | A full-auto lead read its workers' Claude Code transcripts to check what a worker said (T4-81's walk, steps 25 and 30), where the batch skill names git, `gh` and Canopy's tools | 🟢 | T4-81's walk; no class | no change: the batch skill's rule that a lead reads the sessions' transcripts when Canopy looks wrong stays as it is (maintainer, 2026-12-18) | |
| T5-161 | A full-auto `merge` merges each car only at the head the train was built from, so after the lead pushes the gated merge commit for a car the host refused (T5-152's step 6), `merge` stops and the rest is the user's by hand | ⚪ unconfirmed | T5-157's read of `src/main/issues/merge.ts` (the third batch of 2026-12-18); no class | Decide whether `merge` takes a new head whose tree is the train's step for that branch | |
| T5-162 | The window's done dock says *Done in semi-auto* and Fly's button *N done in semi-auto* whatever the batch's mode (`ModeViews.tsx` ~152, `App.tsx` ~1379); T5-154's guard covers main's texts only | ⚪ unconfirmed | T5-154's read of the window's code (the third batch of 2026-12-18); class mode-wording | Name the batch's mode in both, and widen the guard to the window's texts | |
| T5-163 | A full-auto lead's *train passed, call `merge`* notice (`batch/service.ts` ~2663) doesn't say the repo's *Issues* is off, which the batch service doesn't know | 🟢 | T5-154's read (the third batch of 2026-12-18); no class | fixed: with *Issues* off, a full-auto lead gets its own notice just before the train's *passed* one. Done 2026-12-19, #296 | |
| T5-164 | The batch skill's cleanup and train steps: a worktree outside the batch, sent in the batch's `remove_worktrees`, made the whole ask wait for the user's *Confirm* in a semi-auto batch; and a lead's commit on its plan branch after a failed gate rebuilt the same failing train (891516b) | 🟢 | the third batch of 2026-12-18's retro; no class | fixed: step 7 sends worktrees outside the batch in an ask of their own; step 5 commits nothing between a failed gate and the fix. Done 2026-12-19, #297 | |
| T5-165 | T5-155's texts call it *the repo's Issues setting* (the start ask's full-auto line, the lead's notice, `batch`), and quill's lead read it as GitHub's: it ran `gh repo view … --json hasIssuesEnabled` (true), told the user Canopy's warning looked wrong and that no setting needed changing | 🟢 | T4-89's walk, step F2 (2026-12-19); no class | fixed: each text names Canopy's own *Issues* setting and where it is turned on (Settings → the repo), from `issues/setting.ts`. Done 2026-12-19, #296 | |
| T5-166 | The batch skill's step 2 has the lead name its plan branch with `train` `own` once its `start_sessions` made it the repo's lead; quill's lead called it right after the ask, before the user's *Confirm*, and was refused (*Only this repo's lead …*), then again after | 🟢 | T4-89's walk, step F1 (2026-12-19); no class | fixed: the batch skill's step 2 calls `train` `own` once the start's outcome notice names the lead. Done 2026-12-19, #297 | |
| T5-167 | A lead notice is cut at 200 characters (`NOTICE_MAX`) with nothing in the code or its tests saying a text fits: T5-163's first try appended the *Issues* line to the train's *passed* notice and `oneLine` cut it mid-word in `service.test.ts`; a passed notice naming many cars or a long plan branch could lose the merge order at its end | ⚪ unconfirmed | T5-165's close (the batch of 2026-12-19); no class | List each `#tellLead` text's longest form, and test that the order is never cut | |
| T5-168 | A Monitor that pipes its command through `grep --line-buffered` in Claude Code's shell, where `grep` is Claude Code's own ugrep, holds each burst's last line until the next one: T4-89's walk got its watch lines minutes late; only sprint-close says to run unfiltered, and other skills' Monitors (a CI watch) could hit it | ⚪ unconfirmed | T4-96's close (the batch of 2026-12-19); no class | Trial `(printf 'a\nb\n'; sleep 3; echo c) \| grep --line-buffered -v x` in a Claude Code shell, then a line in the conventions if it holds | |
| T5-169 | In a full-auto batch, the lead's `remove_worktrees` answered *Your batch is semi-auto, by the user's tick at its start* and its outcome notice began *Ran with no Confirm (your batch is semi-auto …)*; T4-89's single `remove_worktree` said full-auto (step F8), so the list ask's path has its own words | 🟢 | the batch of 2026-12-19's cleanup; class mode-wording | not reproduced: T4-97's walk, in the build of `main`, said full-auto in both; the semi-auto words exist only before c297941 (T5-154's fix), so the batch's lead ran in a Canopy started before it (the maintainer's `pnpm dev`, whose main process doesn't reload). Done 2026-12-19 | |

### 6 — Phone

From the [phone brief](research/briefs/phone-design-brief.md) as amended 2026-12-19 (its *Amendment of 2026-12-19*):
6.1 phone-watch, 6.2 phone-push, 6.3 phone-act, 6.5 phone-views, in that order, after Phase 7, Fly, and before Phase 8,
Projects (maintainer, 2026-12-19; Projects came first from 2026-12-10). Two Macs, used one at a time, are driven from
one phone from 6.1 on, so 6.4 phone-macs folds into it (maintainer, 2026-12-19). Its deferred items are in the brief's
Deferred piles.

| Sprint | Status | Focus |
|---|---|---|
| [6.1 phone-watch](sprints/phase-6/sprint-6.1-phone-watch.md) | ⚪ | The reach trial on both Macs (Tailscale, then WireGuard for a Mac that can't join); the server in main, off by default; QR pairing and revocation per Mac; one app any Mac serves, holding every Mac; Fly's inbox and Canopy's chat read-only; an asleep Mac's snapshot greyed; indicator, kill switch, product rule, ADR 0028. Planned 2026-12-19 |
| 6.2 phone-push | ⚪ | The two-Mac push trial; a push for a dialog, an ask to confirm and a batch's events, each Mac choosing whether it names the session; the Mac kept awake while a turn runs or a card waits. Not yet planned |
| 6.3 phone-act | ⚪ | Fly's answers and prompts, Canopy's chat, asks, held and queued messages and a batch's start in any mode confirmed from the phone; a read-only terminal; *Activity*'s Window rows naming the device; ADRs 0021, 0025, 0026, 0027 amended. Not yet planned |
| 6.4 phone-macs | ✖ | Folded into 6.1 (maintainer, 2026-12-19) |
| 6.5 phone-views | ⚪ | Plans (with *Start* through the same confirm), Activity and Usage on the phone. Not yet planned |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 7 — Fly

From the [Fly brief](research/briefs/fly-design-brief.md) and the [leads brief](research/briefs/leads-design-brief.md):
7.3 leads and 7.6 modes (beside each other), then 7.1 fly-watch, 7.2 fly-answer and 7.4 full-auto, before Phase 6
(maintainer, 2026-12-11; 7.6 split from 7.3, 2026-12-13), with 7.1 after 5.25 docked-asks and 5.19 activity too
(2026-12-13), and 7.7 fly-inbox between 7.1 and 7.2 (2026-12-14, the [Fly inbox
brief](research/briefs/fly-inbox-design-brief.md)), and 7.8 fly-focus after 7.2, before 7.4 (2026-12-15, the [Fly focus
brief](research/briefs/fly-focus-design-brief.md)). Their deferred items are in the briefs' Deferred piles.

| Sprint | Status | Focus |
|---|---|---|
| [7.3 leads](sprints/phase-7/sprint-7.3-leads.md) | 🟢 | *Canopy*, a session of Canopy's own, always on, resumed, pinned… |
| [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) | 🟢 | Manual and semi-auto, chosen at a batch's confirmed start (a tick pre-set from the repo's mode or a global default)… |
| [7.1 fly-watch](sprints/phase-7/sprint-7.1-fly-watch.md) | 🟢 | The layout spike and the hook trial re-run… |
| [7.7 fly-inbox](sprints/phase-7/sprint-7.7-fly-inbox.md) | 🟢 | From the [Fly inbox brief](research/briefs/fly-inbox-design-brief.md)… |
| [7.2 fly-answer](sprints/phase-7/sprint-7.2-fly-answer.md) | 🟢 | Answers in place, each kind by a hook's reply… |
| [7.8 fly-focus](sprints/phase-7/sprint-7.8-fly-focus.md) | 🟢 | Arrows through the overview by position, the focused tile popping out, a HUD with a readable centre and the session's… |
| [7.4 full-auto](sprints/phase-7/sprint-7.4-full-auto.md) | 🟢 | *Full-auto* as a batch's third mode; the lead's `merge` of a passed train, run by Canopy per car with no yes… |
| [7.5 project-settings](sprints/phase-7/sprint-7.5-project-settings.md) | 🟢 | A repo's permission mode (`--permission-mode` through the adapter) and its spend figure a day, with an *Activity* row… |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T7-1 | Canopy's own session's spend isn't in *Usage*: it is kept out of the usage ledger (7.3) | 🟢 sprint 7.5 | sprint 7.3 (2026-12-13) | Done 2026-12-14, #171 | |
| T7-2 | Canopy's own session's *Changes* tab says "Not a git folder": its folder is no repo (7.3) | 🟢 | sprint 7.3 (2026-12-13) | Done 2026-12-14, #160 | |
| T7-3 | A semi-auto ask's *done* line shows only under the lead, so one run while another session is… | 🟢 | sprint 7.6 (2026-12-13) | Done 2026-12-14, #159 | |
| T7-4 | A repo's spend past its figure shows only as an *Activity* row (7.5, by the maintainer's choice)… | 🟢 folded into T7-9 | sprint 7.5 (2026-12-14) | Done 2026-12-14, #177 | |
| T7-5 | Canopy's own session sits in *Fly*'s drawer, read-only: typing to it there isn't possible (7.1) | 🟢 | sprint 7.1 (2026-12-14) | fixed: a prompt sent from a card in Fly reached Canopy's own session and was answered (T4-89's walk, step E2, 2026-12-19) | |
| T7-6 | `pnpm e1 checks` drives no plan approval, since one writes into `~/.claude/plans/`… | 🟢 | sprint 7.1 (2026-12-14) | Done 2026-12-14, #176 | |
| T7-7 | *Fly* doesn't tell sessions apart: sessions are numbered per repo, so two repos each have a… | 🟢 | T4-34 (2026-12-14) | Done 2026-12-14, #178 | |
| T7-8 | *Fly*'s text: a turn a notice started says "a message from the-Canopy-app", the sender's raw… | 🟢 folded into T7-7 | T4-34 (2026-12-14) | Done 2026-12-14, #178 | |
| T7-9 | A repo's *Spend figure a day* drops an edit typed while its last save is still on the way… | 🟢 | T4-34 (2026-12-14) | Done 2026-12-14, #177 | |
| T7-10 | A *turn ended* card in *Fly* has only *Open* and *Not yet*… | 🟢 folded into T7-7 | the third batch of 2026-12-14 | Done 2026-12-14, #178 | |
| T7-11 | *Fly*'s *turn ended* card and Canopy's drawer still show a reply's Markdown raw… | 🟢 → sprint 7.7 | the third batch of 2026-12-14 | Done | [7.7](sprints/phase-7/sprint-7.7-fly-inbox.md) |
| T7-12 | *Fly* maps a turn's sender back to a name the feed saw a message sent under… | 🟢 folded into T7-27 | the third batch of 2026-12-14 | Done 2026-12-16, #215 | |
| T7-13 | A *turn ended* card in *Fly* outlives a look and a later turn… | 🟢 | the third batch of 2026-12-14 | Done 2026-12-14, #182 | |
| T7-14 | *Fly*'s context rail's *Session* part shows only the context bar and spend… | ✖ to Deferred | sprint 7.7 (2026-12-14) | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T7-15 | *Fly*'s selection isn't kept across closing and reopening it… | 🟢 folded into T7-16 | sprint 7.7 (2026-12-14) | Done 2026-12-15, #196 | |
| T7-16 | *Fly*'s *N later* link, and the count in its header, do nothing while nothing else waits… | 🟢 | the walk of 2026-12-15 (T4-40 step 9) | Done 2026-12-15, #196 | |
| T7-17 | While *Fly* shows, the sidebar is a 56 px rail of lights (7.7) and the plan's 5-hour and week bars,… | 🟢 folded into T7-16 | maintainer (2026-12-15, the batch of 2026-12-15) | Done 2026-12-15, #196 | |
| T7-18 | `pnpm e1 checks` has no live check that a session rule's `addRules` covers a later call: on Claude Code 2.1.346 and 2.1.347 a Bash `touch` is offered only `addDirectories` and `setMode`, so `fly-answer-permission` applies `addDirectories`, and the `addRules` reply is covered by unit tests only | ✖ to Deferred | sprint 7.2 (2026-12-15) | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T7-19 | *Fly* doesn't answer a subagent's dialog (its `agent_id`): the card keeps only *Open* (7.2) | ✖ to Deferred | sprint 7.2 (2026-12-15) | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T7-20 | *Fly*'s card actions leave no trace: *Activity* logs the window's asks, leads, starts and ends, but… | 🟢 | the walk of 2026-12-15 (T4-42) | Done 2026-12-16, #205 | |
| T7-21 | The pop-out's head (7.8's P3) names a waiting dialog's tool, not the tool a session is running… | 🟢 | sprint 7.8 (the batch of 2026-12-16); [#226](https://github.com/eyalalon171/canopy/issues/226), folded in (maintainer, 2026-12-17) | Done 2026-12-17, #239 | |
| T7-22 | *Fly*'s keys are hard to see (grey 10 px text in a grey outline), and a card with several questions… | 🟢 | maintainer (T4-47's walk, 2026-12-16) | Done 2026-12-16, #212 | |
| T7-23 | *Fly*'s overview, pop-out and HUD show a session's status only by its light… | 🟢 | maintainer (T4-47's walk, 2026-12-16) | Done 2026-12-16, #218 | |
| T7-24 | In the HUD, the rail of lights doesn't mark which session is in the centre… | 🟢 folded into T7-23 | maintainer (T4-47's walk, 2026-12-16) | Done 2026-12-16, #218 | |
| T7-25 | The overview's pop-out covers the tiles beside and below it, so a neighbour is hidden until the… | 🟢 folded into T7-23 | maintainer (T4-47's walk, 2026-12-16) | Done 2026-12-16, #218 | |
| T7-26 | After *Fly*'s plain *Approve* on a plan, a session in *Manual* wrote a file with no ask… | 🟢 | T4-47's walk (2026-12-16) | Done 2026-12-16, #214 | |
| T7-27 | A message's card in *Fly* names its sender by Claude Code's handle, "From Session-2", not Canopy's… | 🟢 | T4-47's walk (2026-12-16) | Done 2026-12-16, #215 | |
| T7-28 | ⌘Esc does nothing in *Fly*'s HUD on a real Mac, so a terminal lent to the HUD can't be left by key,… | 🟢 | T4-47's walk (2026-12-16) | Done 2026-12-16, #217 | |
| T7-29 | e1's `fly-answer` and `fly-plan` scenarios start their sessions in plan mode (`--permission-mode plan`), a path Canopy never launches, which is why 7.2's trial measured `default` after a plain *Approve* (T7-26) | 🟢 | T7-26 (the second batch of 2026-12-16) | fixed: e1's fly-plan and fly-answer's session B start in *Manual* and reach plan mode with Shift+Tab, as fly-approve does. Done 2026-12-19, #295 | |
| T7-30 | In the HUD at 1280×800, a two-question card's *Answer* row, with its "Still to answer" line, sits… | 🟢 folded into T7-36 | T7-22 (the second batch of 2026-12-16) | Done 2026-12-17, #236 | |
| T7-31 | No e2e test covers *Fly*'s detail naming the sender (*From …*) on a *needs you* card a message's… | 🟢 folded into T7-53 | T7-27 (the second batch of 2026-12-16) | fixed 2026-12-18 in T7-53, #262: the fake's `holdask`, and a `fly.spec.ts` case naming the sender | |
| T7-32 | On Linux, T7-28's ⌘. leave key is Super+.; whether it arrives on a Linux desktop hasn't been checked | ✖ to Deferred | T7-28 (the second batch of 2026-12-16) | Moved to Deferred with the Linux item (the third batch of 2026-12-18) | |
| T7-33 | The rail marks only the HUD's centre (T7-24), not the overview's focus (T7-23) | 🟢 folded into T7-35 | T7-23 (the second batch of 2026-12-16); T4-50's walk, step 27 (maintainer, 2026-12-16) | Done 2026-12-17, #238 | |
| T7-34 | *Fly*'s waiting dialog was hard to answer in T4-50's walk (steps 6 and 7)… | 🟢 | T4-50's walk (maintainer, 2026-12-16) | Done 2026-12-16, #220 | |
| T7-35 | *Fly* switches from the overview to the inbox by itself when something starts waiting… | 🟢 | #227 (maintainer, 2026-12-17) | Done 2026-12-17, #238 | |
| T7-36 | The overview's grown tile can't be scrolled by key, and the HUD's scroll keys (`j`, `k`, T7-34) mean… | 🟢 | #228 (maintainer, 2026-12-17) | Done 2026-12-17, #236 | |
| T7-37 | *Fly* opened between a session's light turning *needs you* and its card reaching *Fly* opens on the overview, as nothing waits yet (T7-35's `openingView`); five e2e tests met it and now pick the inbox | ✖ | T7-35 (the batch of 2026-12-17) | ✖ dropped: T7-35 settled that Fly's view changes only on the user's keys, and five tests pick the inbox (the maintainer, the third batch of 2026-12-18's retro) | |
| T7-38 | A window resize that pushes a waiting dialog below the fold doesn't reveal it again, in the HUD or… | 🟢 folded into T4-63 | T7-36 (the batch of 2026-12-17) | fixed 2026-12-18 in T4-63, #267: `useRevealDialog` reveals again on a resize while the answer was in view | |
| T7-39 | A background subagent's calls after its turn's `Stop` show nowhere in *Fly*: on Claude Code 2.1.351 Haiku ran an `Agent` call in the background though asked not to (T7-21's `running-tool` run) | ✖ to Deferred | T7-21 (the batch of 2026-12-17) | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T7-40 | *Fly*'s running line names a tool and a Bash command or a path only (T7-21); an `Agent`'s description or a `Grep`'s pattern could say more | ✖ to Deferred | T7-21 (the batch of 2026-12-17) | Moved to Deferred with its trigger (the third batch of 2026-12-18's retro) | |
| T7-41 | *Fly*'s overview tiles and HUD lack marks a session's sidebar card shows… | 🟢 | #240 (maintainer, 2026-12-17) | Done 2026-12-17, #252 | |
| T7-42 | The HUD's ring is laid out again each time the centre moves (`ringOf`, `RING_CELLS`), so sessions… | 🟢 | #241 (maintainer, 2026-12-17) | Done 2026-12-17, #253 | |
| T7-43 | *Fly*'s running line drops the path of a file inside the session's folder when that folder's path… | 🟢 | T4-55 (the batch of 2026-12-17's walk) | Done 2026-12-17, #247 | |
| T7-44 | *Activity*'s Window rows log an ask's *Confirm* and *Decline* and each *Fly* answer, but not the… | 🟢 | T4-55 (the batch of 2026-12-17's walk) | Done 2026-12-17, #250 | |
| T7-45 | *Activity*'s `insideFolder` (`src/main/activity/log.ts`) compares a turn's edited file with the… | 🟢 folded into T7-52 | T7-43 (the second batch of 2026-12-17) | fixed 2026-12-18 in T7-52, #259: `insideFolder` compares through `pathInside`, and keeps a file named `..x` | |
| T7-46 | *Activity* logs no Window row for the user's choice among the messages queued for a session they… | 🟢 folded into T7-51 | T7-44 (the second batch of 2026-12-17) | fixed 2026-12-18 in T7-51, #260: a Window row for the messages delivered and declined on reopening a session | |
| T7-47 | A full-auto lead only proposes; real answering waits until a repo's shadow count meets the leads… | ✖ to Deferred | 7.4 (the second batch of 2026-12-17) | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T7-48 | Canopy's session in answering: what a lead isn't sure of goes to it before the user… | ✖ to Deferred | 7.4 (the second batch of 2026-12-17) | Moved to Deferred with its trigger (T5-144, 2026-12-18) | |
| T7-49 | A full-auto batch's end notice to its lead says "Your batch is done, and its semi-auto with it"… | 🟢 folded into T5-142 | T4-61's walk | fixed 2026-12-18 in T5-142, #263: a batch's end notice names its mode | |
| T7-50 | *Fly*'s worker tiles showed no *#PR* pill after a quit and reopen, though each worker's pull request was open and then merged; the trial, with no reopen, showed them (T4-61's walk) | 🟢 | T4-61's walk | not reproduced: after a quit and reopen, quill-T1-8's and quill-T1-9's tiles showed #9 and #10 (T4-89's walk, step F4, 2026-12-19) | |
| T7-51 | Guard for the class `activity-rows`: a unit test that goes through every window action main handles… | 🟢 | class activity-rows (the follow-ups brief, 2026-12-18) | fixed 2026-12-18, #260: `activity/window-actions.ts` lists every channel the window sends main with its Window row or why none; its test drives each act | |
| T7-52 | Guard for the class `linked-paths`: one helper that resolves both sides before a path is compared… | 🟢 | class linked-paths (the follow-ups brief, 2026-12-18) | fixed 2026-12-18, #259: `src/main/linked-paths.ts` resolves both sides for *Fly*'s running line, *Activity*, the ownership warning and the request screen | |
| T7-53 | Guard for the class `sender-name`: one function names a message's sender, used by *Fly*'s cards and… | 🟢 | class sender-name (the follow-ups brief, 2026-12-18) | fixed 2026-12-18, #262: `senderName` in `shared/message-sender.ts` names a sender everywhere; a guard test on the source | |
| T7-54 | Judge the fly-inbox brief's C1–C4 after a week of 7.7 (closed 2026-12-14) and the fly-focus brief's criteria after a week of 7.8 (closed 2026-12-16), each in its brief | ⚪ the maintainer's, not before 2026-12-23 | T5-144's review | Each brief's *Pre-registered criteria* read against a week of use; a miss becomes a row | |
| T7-55 | Seven of the user's acts have no *Activity* Window row (`no row yet` in `activity/window-actions.ts`): forgetting a saved session, dismissing a reopen, a *Setup* answer, trusting a setup script, a hold or ahead mark, a batch set to manual, *All to manual* | ⚪ | T7-51 (the batch of 2026-12-18); class activity-misses | Scheduled for the next batch (the batch of 2026-12-19's retro); Decide which get a row; each an entry and a driver in T7-51's test | |
| T7-56 | In the 560 px HUD a permission dialog taller than the body shows its buttons at the top and the request above them out of view (the reveal aligns the answer's top) | 🟢 | T4-63's look (the batch of 2026-12-18); no class | fixed in T7-61: a tall card shows from its top, its answer pinned at the foot. Done 2026-12-18, #288 | |
| T7-57 | In the HUD the open turn's *From Session 2* (who started it and what was asked) is above the view, pinned to the dialog at its foot, and shows only on a scroll up | 🟢 | T4-69's walk (the batch of 2026-12-18), step 6; no class; T4-81's walk, step 13: the open turn's reply isn't in the centre until the turn ends | fixed in T7-61: the head names the open turn's starter and ask; its time and tools are T7-62. Done 2026-12-18, #288 | |
| T7-58 | *Fly*'s keys aren't all shown: `r` only in the reply box's placeholder, which goes when the box holds text; no strip of keys in the inbox or the overview (`Enter`, `j`/`k`, the arrows, `o`, `Esc`); the HUD's strip leaves out `i`, `v` and `c` | 🟢 | T4-69's walk (the batch of 2026-12-18), step 12; no class | fixed: a key strip in every Fly view, `r`'s keycap on the reply box, and `i`, `v`, `c` in the HUD's. Done 2026-12-18, #285 | |
| T7-59 | No key opens *Fly* or goes back from it to the session: only its sidebar button, and `Esc` or × to close | 🟢 | T4-69's walk (the batch of 2026-12-18), step 12; no class | fixed in T7-58: Window → Fly, ⌘⇧F (Ctrl+Shift+F on Linux), caught in main. Done 2026-12-18, #285 | |
| T7-60 | *Activity* draws a read tool's refusal as a red *error*: Canopy's session's `plan` on a repo with no plan source (*birch has no plan source on*) | 🟢 | T4-69's walk (the batch of 2026-12-18), step 11; no class | fixed: `plan` on a repo with no plan source answers ok with the reason, so *Activity* shows no error. Done 2026-12-18, #283 | |
| T7-61 | In the HUD, dragging the window's bottom edge up leaves the dialog's buttons out of view (*More below*), where T4-63's one-step resize keeps them in view | 🟢 | T4-81's walk, step 14; no class | fixed: the reveal ignores its own scroll event, so a slow drag keeps the dialog in view. Done 2026-12-18, #288 | |
| T7-62 | The HUD head's open turn shows no time or tools so far (T7-57's pick): main sends `FlyTurnStart` with no start time and tallies a turn's tools at its end (`turns.ts`) | ⚪ | T7-61 (the third batch of 2026-12-18); no class | `FlyTurnStart` gains its time and a running tally from PreToolUse, and the strip shows them | |
| T7-63 | A permission card's pinned answer (Allow, Deny and two rule buttons) fills the view in a short window: the HUD's body at 640 px (the request shows only as its title, the last rule button cut), and Fly's grown tile at 450 px (all but the request's first line) | ⚪ | T7-61's look (the third batch of 2026-12-18) and T7-65's (the batch of 2026-12-19); no class | Decide whether only Allow and Deny stay pinned and the rule buttons scroll with the request, in both | |
| T7-64 | The HUD's *More below* stays on after a reveal that lines up the answer's bottom, with a few pixels of the card under it (T7-38's one-step reveal too) | 🟢 | T7-61's first e2e run at 560 px (the third batch of 2026-12-18); no class | not reproduced: each *More below* measured in the HUD was real, the answer or the card taller than the body. Done 2026-12-19, #298 | |
| T7-65 | In Fly's overview, a waiting session's grown tile lost its *Bash* title and its *Allow* and *Deny* buttons with the window at about 515 px and 450 px tall, leaving only *More above* and *More below*; at 600 px the buttons stayed and the title was cut (T7-61 fixed the HUD only) | 🟢 | T4-89's walk, step B3 (2026-12-19); no class | fixed: the grown tile is capped at the overview's room (at most 70vh, never under 240 px) and shows its card from its title, its answer pinned, as the HUD's. Done 2026-12-19, #298 | |
| T7-66 | *Activity* has no turn row for a prompt Claude Code queued during a turn and ran after it (*After that, answer only: done.* → *done*), twice; the turn before it has its row. Likely: the queued prompt's `UserPromptSubmit` comes while the first turn is open, `turns.ts` ignores it, and its `Stop` finds no open turn | 🟢 | T4-89's walk, step E1 (2026-12-19), seen twice; class activity-misses | fixed: a prompt queued during a turn's reply opens its own turn with its new `prompt_id`; e1's `queued-prompt` check keeps the hooks' order. Done 2026-12-19, #300 | |
| T7-67 | A prompt queued during a tool call joins the running turn (the same `prompt_id`, one `Stop`), and shows nowhere on its *Activity* row: the row names the first prompt and the reply answers the second | ⚪ unconfirmed | T7-66's trial, e1 `queued-prompt`'s tool part (the batch of 2026-12-19); class activity-misses | Decide whether the row names a joined prompt (*+1 prompt*) | |
| T7-68 | A queued turn opens at its first hook, so a status-line cost reported between the last turn's `Stop` and that hook counts to the turn before; a queued turn with no tools may put all its spend there | ⚪ unconfirmed | T7-66's read of `turns.ts` (the batch of 2026-12-19); no class | Measure it in e1 `queued-prompt`; low | |
| T7-69 | Two prompts queued during one reply: unmeasured whether Claude Code runs them as one turn or two; `turns.ts` gives each new `prompt_id` a turn | ⚪ unconfirmed | T7-66's trial (the batch of 2026-12-19); no class | Trial it in e1 `queued-prompt` if it matters; low | |

### 8 — Projects

From the [projects brief](research/briefs/projects-design-brief.md): 8.1 words, then 8.2 create, after Phases 7 and 6
(maintainer, 2026-12-19). Its deferred items are in the brief's Deferred pile.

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
| Clipping a session-API call's stored result in *Activity* to its outcome and first ~200 characters (sprint 5.19; maintainer, 2026-12-14: whole for now) | `activity/` passes 50 MB, or the maintainer asks |
| Search and export in *Activity* (the batch-flow brief, sprint 5.19) | The maintainer asks |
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
| Squash or rebase merges in a train (batch-flow brief; ADR 0023's revisit) | A repo using the batch squashes |
| A Canopy self-check that needs `gh` (batch-flow brief) | A bug only `gh` could show reaches the maintainer unreported, twice |
| A light theme that follows the system (T2-35) | Users ask for it, or the maintainer wants it |
| Claude Code's `plan` and `dontAsk` modes in a repo's *Permission mode* (sprint 7.5) | Someone asks for one |
| Recheck the build-time Dependabot alerts on `tar` 7, `minimatch` and `glob`, and move to `tar` 8 (T4-4, T4-7: they come only through `electron-builder` 26.18.0 and `node-gyp`, never in the app) | A stable `electron-builder` takes `tar` 8 |
| A *Usage credits* bar above the 5-hour and week bars (T2-32, [#55](https://github.com/eyalalon171/canopy/issues/55)) | Claude Code's status line reports usage credits |
| Python folders added to `REBUILDABLE` (`.tox`, `.nox`, `.hypothesis`, `htmlcov`, `*.egg-info`; T5-98) | A repo's worktree removal is refused over one |
| Each skill's `argument-hint` in the session API's instructions (T5-136) | A session is seen guessing a skill's arguments |
| The PR and artifact badges in *Fly*'s context rail's *Session* part (T7-14) | The maintainer misses them there |
| A full-auto lead that answers its workers' dialogs, and Canopy's session asked before the user when the lead isn't sure (T7-47, T7-48; ADR 0027, the leads brief's decision 9) | A repo's shadow count meets the leads brief's criteria |
| *Open in…* checked with Cursor, Zed and a custom command (T2-9; finding them is unit-tested only) | A machine with Cursor or Zed installed |
| Upgrade Monaco and check the DOMPurify alerts close (T2-11's follow-up) | A Monaco release vendors a patched DOMPurify |
| The fake `claude`'s `prompt <text>` and `done` move the registry as the real one does (T5-11's note) | A spec using `prompt` races the registry |
| A Linux check of the maintainer's own work: the gate's container, from git history before T4-88; with it T7-32 (the leave key on Linux), T4-86 and T4-87 (the tag run's Linux packaged flakes) | A Linux build ships again, or a Linux fault reaches a user |
| The walk page keeps a mark still unsaved across a reload or a close (T4-82's read of `tools/walk/page/index.html`) | A walk loses a mark on a reload |
| macOS showed "Canopy tried to access your data from other apps and was blocked" while `claude --chrome` ran under Canopy (sprint 2.13) (T2-24) | A user reports the macOS notice under `claude --chrome` |
| The cleanup's `git push --delete` (T5-56) runs with `GIT_TERMINAL_PROMPT=0` and a 120 s timeout, but an ssh remote whose key needs a passphrase (no agent) can still prompt on the terminal Canopy was started from… (T5-65) | A passphrase-locked ssh key hangs a removal's `git push --delete` |
| Claude in Chrome isn't one resource a batch's sessions take turns on: several sessions can drive it at once, and only two acting on the same site conflict (T5-122) | Two sessions acting on one site in Claude in Chrome collide |
| `pnpm e1 checks` has no live check that a session rule's `addRules` covers a later call: on Claude Code 2.1.346 and 2.1.347 a Bash `touch` is offered only `addDirectories` and `setMode`, so `fly-answer-permission`… (T7-18) | Claude Code offers `addRules` for a call a live check can make |
| *Fly* doesn't answer a subagent's dialog (its `agent_id`): the card keeps only *Open* (7.2) (T7-19) | A subagent's dialog Fly can't answer costs the user a switch to its session |
| `fly.spec.ts`'s deny test typed its next `flyask` before the denied turn's `Stop` (the fake's `ask-deny`, 1.4 s later), which then ended that ask's turn; T7-35 made it wait for the turn's end, but the race can't be… (T4-58) | `fly.spec.ts`'s deny race is seen again |
| A background subagent's calls after its turn's `Stop` show nowhere in *Fly*: on Claude Code 2.1.351 Haiku ran an `Agent` call in the background though asked not to (T7-21's `running-tool` run) (T7-39) | A background subagent's calls after its turn's `Stop` are missed in Fly |
| *Fly*'s running line names a tool and a Bash command or a path only (T7-21); an `Agent`'s description or a `Grep`'s pattern could say more (T7-40) | The maintainer wants more than the tool and its command or path on Fly's running line |
| Three specs each read the day's *Activity* rows their own way (`rowsIn`, `windowLines` twice) (T4-72) | A fourth spec reads *Activity*'s rows its own way |
| The fake's `holdask` dialog runs no answering hook, so its card says *Fly* can't answer it, and no test answers a message's turn's dialog from *Fly* (T4-73) | A change to the fake's `holdask` or to the answering hook |
| `messages.spec.ts:88`'s first 1 s window (from the hold) still idles about 0.8 s, T4-51's second half (T4-75) | `messages.spec.ts`' first window fails, or the suite's time matters again |
| T4-68's lint sees only an ask's buttons as a target still being drawn; Plans' rows, Settings' pages and menus are still clicked bare in some specs (T4-76) | A click on a target still being drawn makes a spec flake again |
| `canopy.spec.ts:119` (12.2 s) and `batch-coordination.spec.ts:121` (8.8 s) stay over the 8 s budget at 4 workers, T4-35's documented long tests (T4-77) | Either test flakes, or runs over 12 s at 4 workers |
| `messages.spec.ts`' relaunch test stopped a session before Canopy saved its prompt, once in T4-68's runs (no card to reopen; it raced the faster `typeLine`); fixed with a label wait (T4-78) | A spec stops a session before its prompt's label again |
| `shownParent` (`src/main/asks/shown-path.ts:14`) has T7-45's `startsWith('..')` slip: a folder under `~/..x/` shows as `…/..x` in an ask (T5-146) | A repo or worktree under a folder whose name starts with `..` is used |

## Problems

Bug classes: a kind of fault that came back in more than one follow-up, each with the guard that would catch the next
(`plugin/reference/conventions.md` → *Bug classes*). A follow-up names its class in its `Source` cell.

| Class | Cause | Guard | Status |
|---|---|---|---|
| `lead-change` | The old lead isn't told when the repo's lead changes | T5-142 | 🟢 guard done; T5-150 open |
| `activity-misses` | *Activity* misses a user action | T7-51 | 🟢 guard done; T7-55, T5-149, T7-67 open |
| `linked-paths` | A path is compared unresolved, through a linked folder | T7-52 | 🟢 guard done; T5-146 open |
| `sender-name` | A message's sender is named differently in each place | T7-53 | 🟢 guard done |
| `e2e-budget` | An e2e test runs over its 8 s budget | T4-68 | 🟢 guard done; T4-76, T4-77 open |
| `related-misses` | `vitest related` misses a test the change affects | T4-71 | 🟡 guard open; T4-70, T4-95 open
| `skills-fresh-read` | A fresh read of the skills finds a gap or a contradiction between them | T5-148 | 🟡 guard open |
| `mode-wording` | A notice names a full-auto batch's mode as semi-auto | T5-154 | 🟢 guard done; T5-162 open; T5-169 not reproduced
| `typed-prompt` | A first command is typed into the terminal rather than passed | T5-143 | 🟢 guard done |

## Changelog

### 2026-12-19 — T4-89's and T4-97's walks
- test: T4-97 🟢, the batch of 2026-12-19's watched walk in the build of `main`: all 10 steps passed; T5-169 🟢 not reproduced, a stale running Canopy
- reshape: the phone brief amended after Fly, leads and two Macs (A1 to A11); Phase 6's sprints 6.1, 6.2, 6.3 and 6.5 ⚪, 6.4 ✖ folded into 6.1; [6.1 phone-watch](sprints/phase-6/sprint-6.1-phone-watch.md) planned
- add: the batch of 2026-12-19's retro (`docs/batches/2026-12-19.md`); its ageing rows: T5-148 (T5-147, T5-151), T1-20, T4-71 (T4-70), T5-141, T5-150, T7-55 (T5-149) and T1-21 scheduled for the next batch, T4-72, T4-73, T4-75, T4-76, T4-77, T4-78 and T5-146 to Deferred, T4-74 ✖; T5-169 in the class `mode-wording`
- fix: T7-66 🟢, a prompt queued during a turn's reply gets its own *Activity* turn row; e1's `queued-prompt` check of the hooks' order (#300)
- reshape: T7-65 🟢, Fly's grown tile capped at the overview's room and shown from its card's title, its answer pinned; T7-64 🟢 not reproduced (#298)
- fix: T4-96 🟢, `pnpm walk watch`'s late lines were the Monitor's `grep` filter; T4-90 🟢 one `removed` line per entry; T4-91 🟢 a walk's data kept until its follow-ups are fixed (#299)
- reshape: T5-166 and T5-164 🟢, the batch skill's `own` after the start's outcome, a failed train's lead commits nothing, worktrees outside the batch in an ask of their own, and Canopy's own *Issues* setting (#297)
- fix: T5-165 🟢, Canopy's own *Issues* setting named as such in every text; T5-163 🟢, a full-auto lead told *Issues* is off before its train's *passed* notice (#296)
- reshape: T4-65 🟢, Fly's unreachable *folder gone* pill removed (#294)
- reshape: T7-29 and T5-97 🟢, e1's plan checks start in *Manual*, and `gh-telemetry-off` runs the first-run check's environment live (#295)
- fix: T4-62 🟢, the fake's `slowexit` holds the gap between `SessionEnd` and the exit (#293)
- add: T1-22, T4-98, T5-167, T5-168, T7-67 (class `activity-misses`), T7-68 and T7-69, the batch's follow-ups; T7-63 seen again in Fly's grown tile; T4-97's walk steps; Sprint 4.4's last manual check out of Deferred, v0.6.0 the tag's run alone
- reshape: Phone (6.1–6.4) goes before Projects (8.1, 8.2), after a review of its brief and an interview; 6.4 is wanted
- reshape: the batch of 2026-12-19, eight cars 🟡: T4-96 (T4-90, T4-91), T7-29 (T5-97), T4-62, T7-66, T4-65, T5-165 (T5-163), T5-166 (T5-164), T7-65 (T7-64); T4-97 its walk
- test: T4-89 🟢, the third batch of 2026-12-18's watched walk in the build of `main`: 25 of 26 steps passed, E1 failed; T7-5 🟢 fixed, T7-50 🟢 not reproduced
- add: T4-96, T5-165, T5-166, T7-65 and T7-66, the walk's follow-ups; T7-66 in the class `activity-misses`

### 2026-12-18 — v0.6.0 started
- reshape: T4-89's 19 walk steps written into the third batch of 2026-12-18's retro, and T4-88's CI check done
- add: the third batch of 2026-12-18's retro (`docs/batches/2026-12-18-3.md`); its ageing rows: T5-97, T7-29, T4-62 and T4-65 scheduled for the next batch, T2-24, T5-65, T5-122, T7-18, T7-19, T4-58, T7-39 and T7-40 to Deferred, T5-78, T5-137 and T7-37 dropped (maintainer); T5-164
- add: T4-90 to T4-95, T5-161 to T5-163 and T7-62 to T7-64, the batch's follow-ups; T7-32, T4-86 and T4-87 to Deferred with a Linux item; the class `mode-wording` guarded
- ci: T4-88 🟢, `pnpm ci:report` on the Mac alone and CI's push skip on `ci:local (macOS)`; T4-79 🟢 folded in (#286)
- feat: T7-58 and T7-59 🟢, Fly's keys in a strip in every view, and ⌘⇧F with Window → Fly, caught in main (#285)
- reshape: T7-61 🟢 with T7-56 and T7-57, the HUD keeps its dialog in view through a drag, a tall card shows from its top, and its head names the open turn (#288)
- fix: T7-60 🟢, `plan` on a repo with no plan source answers ok (#283)
- fix: T5-154 🟢, a full-auto batch's texts name full-auto, the guard of `mode-wording`; T5-155 and T5-159 🟢, T5-158 not reproduced (#287)
- meta: T5-157 🟢 with T5-152 and T5-153, the batch skill's cleanup, a refused car's merge and a typechecked trial (#282)
- fix: T4-82 🟢, `pnpm walk watch`'s four gaps from T4-81's walk, each test cut from it; T4-67 🟢 no change (#284)
- add: T4-88 ⚪, #274's gate part after T4-85's release part, with T4-79 folded in, for the third batch of 2026-12-18 (maintainer)
- reshape: the third batch of 2026-12-18, T4-82, T5-157, T5-154, T7-60, T7-61 and T7-58 with T4-67, T5-152, T5-153, T5-155, T5-158, T5-159, T7-56, T7-57 and T7-59 folded in, #274's gate part to join as T4-88; T4-89 its walk; T5-160 🟢 no change (maintainer)
- T4-84 🟢, #278; T4-85 🟡: `v0.6.0`'s second tag run passed on macOS and failed on Linux on two flakes (T4-86, T4-87), so a release builds macOS only (#274's release part)
- T4-84 🟡: `v0.6.0`'s tag run failed both builds on the files test's 2 s reread, which a packaged build's 3 s read can't meet; a packaged run waits 4 s
- T4-83 🟡, v0.6.0: the version bumped; the README's screenshots taken again at 2x on any display (`launchCanopy`'s `scale`), as a 1x screen had made them at half size

### 2026-12-18 — the follow-ups brief and its batch
- T4-69 and T4-81 closed: the batch of 2026-12-18's manual checks, steps 13–31 walked watched with sprint 4.5's tools, the first watched walk; all passed but step 14 (T7-61); a stop made on purpose and a step fixed mid-walk kept every mark; T4-82, T5-159, T5-160, T7-61
- add: the second batch of 2026-12-18's retro (`docs/batches/2026-12-18-2.md`); T5-158 ⚪ unconfirmed, and T5-154 and T5-155 seen again in this repo
- sprint 4.5 close: the watched walk: `pnpm walk` (launch shown and read-only, watch, page, notify) in `tools/walk/`, the method in `/canopy:sprint-close` step 5 and `docs/workflow.md`, `CLAUDE.md`'s manual-check and shown-launch rules; the opening's trial found a Playwright-launched window takes real keys as a Terminal launch does; P9 and the manual checks to T4-81 (#273)
- reshape: the second batch of 2026-12-18, sprint 4.5 alone in full-auto, a train of two with the lead's plan branch last; T4-80 🟢 by it, T4-69 paused for T4-81's watched walk
- add: T4-69's walk follow-ups so far, T5-154 to T5-157 from its trial and T7-57 to T7-60 from steps 1–12, and the class `mode-wording`; T4-80
- add: sprint 4.5 watched-walk ⚪, first of the open sprints, from the maintainer's interview during T4-69's walk (T4-80 → sprint 4.5); T4-69 paused after step 12
- add: the batch of 2026-12-18's retro (`docs/batches/2026-12-18.md`); T4-79, T5-152 and T5-153 ⚪, its findings
- reshape: the batch of 2026-12-18, nine tasks and sprints 5.27 and 5.28, a train of twelve with the lead's plan branch last; T7-38, T7-49 and T5-135 folded in at its start, T5-145 mid-batch (maintainer)
- reshape: T4-63 🟢 with T7-38: *Fly* reveals a waiting dialog again after a resize, and `fly.spec.ts` :2238, :1008 and :1122 wait for the state that lasts (#267)
- reshape: T4-64 🟢, the fake sends an allowed tool's PostToolUse before the next typed line, and the full-auto count test clicks its row again (#264)
- fix: T7-52 🟢, one helper resolves both sides before a path is compared with a session's folder; T7-45 folded in (#259)
- fix: T7-53 🟢 and T7-31 🟢, one function names a message's sender for *Fly* and *Activity*, with a guard on the source and an e2e case of a message's turn raising a dialog (#262)
- reshape: T7-51 🟢, every channel the window sends main listed with its Window row or why none; T7-46 🟢, the queued messages' row (#260)
- reshape: T5-142 🟢, one place changes a repo's lead; T5-102 🟢, a start beside a closed lead with branches is refused; T7-49 🟢, a batch's end names its mode; ADR 0024 amended with T5-100's rule (#263)
- reshape: T5-140 🟢 and T5-138 🟢, no copy of the local settings in a new worktree, a stale copy goes at removal, the `worktree` skill copies `.env*`; e1 `worktree-rules`; ADRs 0009 and 0005 amended (#266)
- done: T5-143 🟢, the class `typed-prompt` guarded: the typed first command kept, e1's no-token `prompt-typed` and unit tests; T5-67 folded in (#258)
- reshape: T4-68 🟢, the specs on `e2e/app.ts`' helpers (`typeLine`, `clickSoon`, `soon`, `poll`) and a lint that keeps them there; T4-38, T4-51, T4-56, T4-57, T4-60 and T4-66 folded in; the e2e suite 133 s → 102 s at 4 workers (#268)
- done: sprint 5.27 record 🟢: the recording rules, `/canopy:record`, `## Problems` with a guard at a class's second row, the Changelog archive past 25, the retro's counts (#261, #224)
- reshape: 5.28 skills-any-repo 🟢, the workflow rules any repo needs in the skills, `docs/workflow.md` and `CLAUDE.md` shorter, a guard on the skills' words, a task trial in a Python repo; T5-135 and T5-145 folded in (#265, #164)
- reshape: T5-144 🟢, the history migration: done rows one line, the Changelog past 25 in `docs/changelog-archive.md`, the conditional rows in Deferred; T7-54 and three Deferred items from its review (#257)
- add: `## Problems`, seeded with the follow-ups brief's eight classes; T1-20, T1-21, T4-70 to T4-78, T5-146 to T5-151, T7-55 and T7-56 ⚪, the batch's follow-ups
- add: T5-144 ⚪, the history migration, the lead's in the next batch, so `plan-batch` and `batch` see it as a row
- add: the [follow-ups brief](research/briefs/followups-design-brief.md), from `/canopy:interview` on #224 and #164 after the follow-up review: recording rules and `/canopy:record`, bug classes in `## Problems` with a guard on a class's second follow-up, ageing, counts, the history kept out of the roadmap, and the workflow rules any repo needs moved into the skills (maintainer)
- add: [5.27 record](sprints/phase-5/sprint-5.27-record.md) ⚪ and [5.28 skills-any-repo](sprints/phase-5/sprint-5.28-skills-any-repo.md) ⚪, queued at #64 and #65 for the next batch, before 8.1; T4-68, T5-142, T5-143, T7-51, T7-52 and T7-53 ⚪, a guard for each class with an open row

### 2026-12-17 — the follow-up review
- meta: a review of the 194 follow-ups 19 batches made since 2026-12-11 (46 open), by subject, with the rows that contradict, repeat or are stale, and eight bug classes that come back one row at a time; next, `/canopy:interview` on #224 and #164 with how follow-ups are found and kept, then a batch for it (maintainer)
- reshape: T4-46 ✖, folded into T4-47; T5-139 ✖, folded into T5-140, its premise shown wrong by T4-61's walk; T7-37 decides only as *Fly* opens; T7-5's next step a look in the next walk
- done: T5-101 🟢, `turn-fields` passed live on Claude Code 2.1.352
- reshape: Deferred: one copy of the item for searching and exporting *Activity*, which was listed twice

### 2026-12-17 — the second batch of 2026-12-17's walk
- reshape: T4-61 🟢, the batch's manual checks walked: 27 of 28 passed
- add: T5-140 ⚪, a worktree's *don't ask again* rule saved to the repo folder's file; T5-141 ⚪, a train built with no pull request; T7-49 ⚪, the full-auto end notice's wording; T7-50 ⚪, *#PR* pills gone after a reopen; T4-67 ⚪, the walk page's unsaved marks

### 2026-12-17 — the second batch of 2026-12-17's retro
- meta: the retro in `docs/batches/2026-12-17-2.md`; `docs/workflow.md`: `styles.css` among the files every branch adds to, each branch's rules beside its component's own
- add: T4-66 ⚪, one more e2e test over budget in the gate

### 2026-12-17 — the second batch of 2026-12-17
- reshape: the second batch of 2026-12-17, seven tasks and sprint 7.4 (T4-59, T7-43, T7-44, T5-54, T7-41, T7-42, T5-120, 7.4), a train of nine with the lead's plan branch last; T5-130 folded into T7-44, T7-41 then T7-42 a chain, 7.4 after T5-120 (maintainer)
- fix: T4-59 🟢 (#248), a message or notice to a session whose card shows exited is queued, not left pending; the race behind `batch.spec.ts:629`
- fix: T7-43 🟢 (#247), *Fly*'s running line keeps a path inside a folder reached through a link
- fix: T7-44 🟢 and T5-130 🟢 (#250), *Activity* logs the user's *Deliver* and *Decline* on a held message, and names a message's sender from the log
- reshape: T5-54 🟢 (#249), a new worktree gets copies of the local settings and `.env*`, and a removal names a changed copy for the user to decide; ADRs 0009 and 0005 amended
- reshape: T7-41 🟢 (#252; #240), *Fly*'s tiles and HUD show every mark a session's sidebar card has, as outlined pills (the spike's B), with #240's two look bugs fixed
- reshape: T7-42 🟢 (#253; #241), the HUD's ring keeps each session in a fixed slot, with a socket where the centred one sits, repo dividers, fixed pages and ←/→ wrapping
- feat: T5-120 🟢 (#251), Canopy's own session gets the ask line by an app-wide setting on by default, and a *New conversation* on its card that the next launch resumes; ADR 0015 amended
- feat: 7.4 full-auto 🟢 (#246), a third mode on the start ask's menu: its lead merges a passed, unchanged train with `merge`, and proposes answers to its workers' in-limit dialogs with `propose`, counted per repo in `shadow.json` against the leads brief's criteria; ADR 0027, ADRs 0024, 0021, 0020, 0015, 0008 and 0014 amended; `pnpm e1 checks` gains `gh-merge-flags` and `lead-propose`
- add: T4-61 ⚪, the batch's manual checks; T4-62 ⚪, T4-63 ⚪, T4-64 ⚪, T4-65 ⚪, T5-138 ⚪, T5-139 ⚪, T7-45 ⚪, T7-46 ⚪, T7-47 ⚪, T7-48 ⚪, the batch's follow-ups

### 2026-12-17 — the batch of 2026-12-17's walk
- reshape: T4-55 🟢, the batch's manual checks walked: 36 of 38 passed
- add: T7-43 ⚪, a path through a linked folder dropped from *Fly*'s running line; T7-44 ⚪, a held message's *Deliver* and *Decline* missing from *Activity*

### 2026-12-17 — after the batch of 2026-12-17
- add: T4-59 ⚪, the first train gate's one failure, a race in `batch.spec.ts:629`; T4-60 ⚪, four e2e tests over budget in the gates
- add: T7-41 ⚪ (#240) and T7-42 ⚪ (#241), *Fly*'s missing marks and a HUD ring with fixed slots, each picked from a spike
- meta: `CLAUDE.md`: a UI spike goes to the maintainer as a private artifact; the batch's retro in `docs/batches/2026-12-17.md`

### 2026-12-17 — the batch of 2026-12-17 closed
- reshape: T4-53 🟢 (#231), `vitest related` follows `new URL(<literal>, import.meta.url)` to a path beside or above a test; the plugin's first unit test; the styles miss was the closes' list of files (`docs/workflow.md` → batch)
- reshape: T4-54 🟢 (#233), `coordinated-start.spec.ts:218` and `session-actions.spec.ts:212` back under the 8 s budget with every assertion kept
- fix: T5-134 🟢 (#234; #222, #223), `start_session(s)` refuses an unknown `/canopy:` skill with the nearest name, and the session API's instructions list the workflow skills
- reshape: T5-129 🟢 and T5-133 🟢 (#237), the *passed* notice names only the cars to merge, a car with nothing to merge reads merged once its train did, and reads answer from a confirmed start's whole list and tick; ADR 0024 amended
- reshape: T5-131 🟢 (#235), the loop guard holds a lead and its own batch's worker only after 10 wakes; ADR 0022 amended
- reshape: T5-128 🟢 and T5-132 🟢 (#232; #225), the skills' batch gaps, a chain named at the start, and #225's rules 2 to 5
- reshape: T7-35 🟢 and T7-33 🟢 (#238; #227), *Fly*'s view changes only on the user's keys, and the rail marks the overview's focus
- feat: T7-36 🟢 and T7-30 🟢 (#236; #228), Shift+↑/↓ scroll *Fly*'s grown tile and the HUD's centre in place of `j`/`k`, and move no focus; the grown tile says what runs past its edges; a two-question card's answer row stays in view
- reshape: T7-21 🟢 (#239; #226), *Fly*'s pop-out band and HUD head show the tool a session runs now; `pnpm e1 checks` gains `running-tool`
- meta: `docs/workflow.md` → batch: a worker's close passes every changed file to `vitest related` (T4-53)
- add: T4-56 ⚪, T4-57 ⚪, T4-58 ⚪, T5-135 ⚪, T5-136 ⚪, T5-137 ⚪, T7-37 ⚪, T7-38 ⚪, T7-39 ⚪, T7-40 ⚪, the batch's follow-ups; T4-55's final text

### 2026-12-17 — the batch of 2026-12-17
- reshape: the batch of 2026-12-17, nine tasks 🟡 (T4-53, T4-54, T5-134, T5-129, T5-131, T5-128, T7-35, T7-36, T7-21), a train of ten with the lead's plan branch last; T5-133 folded into T5-129, T5-132 and #225 into T5-128, T7-33 into T7-35, T7-30 into T7-36, #226 into T7-21 (maintainer)
- add: T4-55 ⚪, the batch's manual checks

### 2026-12-17 — the batch of 2026-12-17 planned
- add: T5-134 ⚪ (#222, #223), T7-35 ⚪ (#227), T7-36 ⚪ (#228), from the open issues, for the batch of 2026-12-17
- reshape: T4-52 🟢, its rule in `CLAUDE.md`; T5-131, T5-120 and T5-54 decided (maintainer), T5-120 widened to a fresh conversation

### 2026-12-16 — T4-50's walk
- done: T4-50 🟢, the second batch of 2026-12-16's manual checks walked on a build of `main`, all 41 steps passed and verified; T7-34 (#220) found and fixed during it
- reshape: T7-33 ⚪ wanted (the walk's step 27); T5-129 gains the trial's *working* car

### 2026-12-16 — T7-34
- fix: T7-34 🟢 (#220), from T4-50's walk: *Fly*'s grown tile answers by key, and the HUD's centre says and scrolls (`j`, `k`) what runs past its edges, a waiting dialog scrolled to its buttons; the Fly focus brief's decision 8 amended

### 2026-12-16 — the second batch of 2026-12-16's retro
- meta: the second batch of 2026-12-16's retro (`docs/batches/2026-12-16-2.md`): one train, gated twice (the first failed on colours outside `:root`, which `vitest related` missed), *merged as tested*, 1h01m from the *Confirm* to the last merge, three asks and three held messages, no false notices
- add: T4-53 ⚪ (`vitest related` and a test that reads its subject as text), T4-54 ⚪ (two e2e tests newly over budget), T5-131 ⚪ (the loop guard and a lead's own workers), T5-132 ⚪ (the `batch` skill: a chain named at the start), T5-133 ⚪ (reads during a start)

### 2026-12-16 — the second batch of 2026-12-16 closed
- reshape: T4-49 🟢 and T4-48 🟢 (#213), three e2e tests back under the 8 s budget with every assertion kept, and `typeLine` in `e2e/app.ts`
- reshape: T5-123 🟢 (#210), the `batch` skill trials the workers' unpushed heads and numbers their follow-ups; from T5-122, a browser shared by site in `batch` and `plan-batch`
- fix: T5-124 🟢 and T5-125 🟢 (#211), a train's car counts as merged only with commits of its own over the train's base; a gone lead is dropped on every check; ADR 0024 amended
- fix: T7-26 🟢 (#214), *Fly*'s plain *Approve* names `default`, so a *Manual* session that reached plan mode through accept edits asks before each edit; `pnpm e1 checks` gains `fly-approve`; ADR 0026 amended
- fix: T5-127 🟢 and T5-121 🟢 (#216), a quit's session ends logged as "Canopy quit", and a card's context bar gives way at 180 px; T5-126 🟢, no bug (the compact look's tooltip), a relaunch test on the walk's path
- fix: T7-27 🟢 and T7-12 🟢 (#215), *Fly* names a message's sender as the sidebar does, from the message center's log
- fix: T7-28 🟢 (#217), ⌘. leaves *Fly*'s lent terminal, caught in main, as a real ⌘Esc never reaches Canopy on a Mac; the HUD's hint a button; the Fly focus brief amended
- reshape: T7-22 🟢 (#212), *Fly*'s keys as green keycaps before each choice and button, and "Still to answer" beside a dimmed *Answer*
- reshape: T7-23 🟢, T7-24 🟢, T7-25 🟢 (#218), *Fly*'s tiles, pop-out and HUD say each session's status, time and lead; the focused tile grows in place; the rail marks the HUD's centre; the Fly focus brief amended
- reshape: T4-50's final text, each item's manual check; T5-122 keeps its per-site lock open; T7-21's next step names T7-23's heads
- add: T4-51 ⚪, T4-52 ⚪, T5-128 ⚪, T5-129 ⚪, T5-130 ⚪, T7-29 ⚪, T7-30 ⚪, T7-31 ⚪, T7-32 ⚪, T7-33 ⚪, the batch's follow-ups

### 2026-12-16 — the second batch of 2026-12-16
- reshape: the second batch of 2026-12-16, nine tasks 🟡 (T4-49, T5-123, T5-124, T7-26, T5-126, T7-27, T7-28, T7-22, T7-23), a train of ten with the lead's plan branch last; T4-48 folded into T4-49, T5-122's skill wording into T5-123, T5-125 into T5-124, T5-127 and T5-121 into T5-126, T7-12 into T7-27, T7-24 and T7-25 into T7-23 (maintainer)
- add: T4-50 ⚪, the batch's manual checks

### 2026-12-16 — T4-47's walk and its findings

- done: T4-47 🟢 (the batch's walk)
- add: T7-22 ⚪ (keys as green keycaps before each choice, and why *Answer* is dimmed), T7-23 ⚪ (a status and the lead in the overview's tiles, the pop-out and the HUD), each look picked by the maintainer on a spike; T7-24 ⚪ (the rail marks the HUD's centre); T7-25 ⚪ (the focused tile grows in place, amending the Fly focus brief's decision 3); `CLAUDE.md`: a walk step never needs close timing, and its repos' names differ from their first letter; T7-26 ⚪ (a plain *Approve* let a Manual session write unasked), T7-27 ⚪ (a message's sender named by Claude Code's handle), T7-28 ⚪ (⌘Esc never leaves the HUD's terminal on a real Mac), T5-126 ⚪ (*N waiting* lost on a restart), T5-127 ⚪ (a quit logged as each process ending), from T4-47's walk

### 2026-12-16 — the batch of 2026-12-16's retro
- meta: the batch of 2026-12-16's retro (`docs/batches/2026-12-16.md`): one train, gated once and *merged as tested*, 1h16m from the start to the last merge, three asks, no false notices
- add: T4-49 ⚪ (two e2e tests newly over budget), T5-123 ⚪ (the `batch` skill: trials with unpushed heads, follow-ups with no ids)
- add: T5-124 ⚪ (a batch branch with no commits counted as merged), T5-125 ⚪ (a gone lead still named), from a lead in another repo

### 2026-12-16 — the batch of 2026-12-16 closed
- reshape: sprint 7.8 fly-focus 🟢 (#206): *Fly*'s overview driven by the arrows, with a pop-out of the focused tile; `Enter` opens a HUD around the session, `t` brings its own terminal into it, and each Esc goes up one level; `pnpm e1 checks` gains `resize-redraw`
- reshape: T7-20 🟢 and T5-119 🟢 (#205), *Fly*'s card actions in *Activity* by key or click with what main did, and a *Stop* logged as the user's
- reshape: T5-116 🟢 (#204), a repo's *Ask with options*: its sessions ask a question with a few answers as `AskUserQuestion`, which *Fly* answers with a key, through the adapter's line, on by default; ADR 0015 amended
- reshape: T5-118, T5-117, T5-114 🟢 (#202), a dropped branch stays out until it reports ready on a new head or the lead builds it in; `merge_after` resolved as declared, refusing a name that matches none; `join` tells the closed lead it replaced; ADR 0024 amended
- fix: T5-115 🟢 (#203), a stopped card's name keeps its room beside *N waiting*
- reshape: T4-45 🟢 and T4-43 🟢 (#201), `ci:report --train` runs `pnpm check` alone on a train whose tree passed already; `vitest related` finds the tests that build a fixture's path from parts
- reshape: T4-47's final text, each item's manual check
- add: T4-48 ⚪ (`messages.spec.ts:65` near its budget), T5-120 ⚪ (Canopy's own session and the ask line), T5-121 ⚪ (a card's detail line at 180 px), T5-122 ⚪ (Claude in Chrome locked per site, not per batch; maintainer), T7-21 ⚪ (the running tool in the pop-out's head)

### 2026-12-16 — the batch of 2026-12-16
- reshape: the batch of 2026-12-16, sprint 7.8 fly-focus 🟡 and five tasks 🟡 (T4-45, T5-118, T5-115, T7-20, T5-116), a train of seven with the lead's plan branch last; T4-43 folded into T4-45, T5-117 and T5-114 into T5-118, T5-119 into T7-20, T4-46's walk into T4-47 (maintainer)
- add: T4-47 ⚪, the batch's manual checks

### 2026-12-15 — the walk of the batch of 2026-12-15 (T4-42)
- reshape: T4-42 🟢 and T4-41 🟢, walked together: 28 of 31 steps passed, 3 skipped, none failed
- decided: a walk step that has a session run something is trialled in a real session first, and one that needs a card already waiting says so (`CLAUDE.md`)
- add: T4-46 ⚪ (the three skipped checks), T5-119 ⚪ (a *Stop* logged as its process ending), T7-20 ⚪ (*Fly*'s card actions in *Activity*)

### 2026-12-15 — the batch of 2026-12-15's retro, and 7.8 fly-focus's brief
- add: `docs/batches/2026-12-15.md`, the batch's retro: two trains, five gate runs (one failed, one a rerun of a passed tree), all merged as tested
- decided: a worker whose change may behave differently on Linux runs `pnpm ci:report --only linux --no-post` before *ready*; a test that fails in a worker's full run is the branch's until it fails without it (`docs/workflow.md` → *batch*)
- add: T4-45 ⚪ (a rebuilt train's passed tree run again), T5-118 ⚪ (a dropped branch rejoins its batch)
- add: the [Fly focus brief](research/briefs/fly-focus-design-brief.md), from `/canopy:interview` and one spike: a focus in *Fly*'s overview moved by arrows, the focused tile popping out, a HUD with a readable centre and the live terminal on a key, no animation, and the Esc ladder (maintainer)
- add: 7.8 fly-focus ⚪ planned from it, the next batch's lead item, before 7.4 full-auto (maintainer)

### 2026-12-15 — sprint 7.2 close, the batch of 2026-12-15's last
- done: 7.2 fly-answer 🟢 (#189). *Fly* answers Claude's dialogs in place, each choice with a key: a permission's *Allow*, *Deny* and session rules; a question's picks and typed text; a plan's *Approve*, *Approve, and accept edits* and *Keep planning* with feedback; a *turn ended* card's next prompt, confirmed by its `UserPromptSubmit`. Through Canopy's answering hook, a synchronous `PermissionRequest` hook over the hook socket with the session's API secret, which works with Linux's `dash` and OpenBSD `nc`; main refuses an answer whose request is gone and closes waiting hooks, which *Fly*'s header counts. ADR 0026; ADRs 0003 and 0006 amended; `CLAUDE.md`'s product rule; the Fly brief noted; `pnpm e1 checks` gets `fly-send`, `fly-answer-permission`, `fly-answer-question`, `fly-answer-plan` and `fly-hook-cost`, all PASS on Claude Code 2.1.347; `pnpm e1` runs again (a loader for imports with no extension, broken since 7.7)
- reshape: T4-44 🟢 (#189), 7.2's own: *Restart* from the compact card's menu waits for the process's exit
- add: T7-18 ⚪ (a live `addRules` check), T7-19 ⚪ (a subagent's dialog in *Fly*)

### 2026-12-15 — T5-116 and T5-117 planned
- add: T5-116 ⚪, Canopy's sessions in every repo ask with options when the answer is one of a few, passed per session (maintainer)
- add: T5-117 ⚪, a `merge_after` spelled otherwise than its branch's item never counts as met
