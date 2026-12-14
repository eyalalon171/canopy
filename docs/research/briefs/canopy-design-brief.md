# Canopy — design brief

- **Produced by:** `/interview` (run by hand from the maintainer's existing command set), 2026-12-04, 4 rounds.
- **Subject:** Canopy, a local, open-source desktop app that gives visibility and control over several Claude Code
  sessions running in parallel, across repos and git worktrees, without one VS Code window per session.
- **Seed:** the maintainer works in several VS Code windows, one per worktree, each running the `claude` CLI in the
  integrated terminal. Canopy replaces that with one window: a session list with status lights, and a light
  workspace (Claude's terminal, files, git, shell) for the selected session.
- **Next step:** `/sprint-start 0.1 foundation` with this brief as seed (see *Roadmap implications*).

## Terrain (what is physically here)

- Empty repo on `main`, no commits. Public on GitHub when first pushed.
- Maintainer's machine: macOS, Claude Code 2.1.336, Node 25, pnpm, Rust/cargo, VS Code and Cursor installed.
- Typical load: **3–4 sessions at once, across 1–2 repos.**
- Claude Code signals available today:
  - **Hooks** (documented): `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`
    (`permission_prompt`, `idle_prompt` ~60 s after a turn), `Stop`, `SessionEnd`.
  - **Known gaps:** a question asked through `AskUserQuestion` reportedly fires no hook
    ([#13024](https://github.com/anthropics/claude-code/issues/13024)); the idle notification doesn't fire in the
    VS Code extension ([#59718](https://github.com/anthropics/claude-code/issues/59718)) — irrelevant here, since
    Canopy runs the CLI.
  - **Session registry** (undocumented): each interactive session writes `~/.claude/sessions/<pid>.json` with
    `sessionId`, `cwd`, `name` and `status` (e.g. `busy`). Free to read, but may change without notice.
- Neighbouring tools (none tried yet; see *Inspiration*): Conductor, Superset/Paradev, Claude Squad, Muxara,
  Vibe Kanban, Para, CCManager. **None wraps each session in an editor-grade workspace** — that is Canopy's niche.

## Decisions

1. **The CLI only.** Sessions are always the `claude` CLI in a terminal. Canopy's Claude pane is a terminal
   (xterm.js), not a chat UI.
2. **Canopy starts the sessions** and owns their PTYs, so any session can be typed into from Canopy. Watching
   sessions started elsewhere is deferred.
3. **Status: "needs you"** covers a permission prompt, a question from Claude, a finished turn, and an error or
   limit. Signals: **lights**, **macOS notifications** (can be reduced or turned off), and a **Dock badge** with the
   count of sessions waiting on the user.
   *On hold 2026-12-05 (maintainer):* the lights alone are enough for now. Notifications, the Dock badge, mute and
   Focus wait in the deferred pile until there's demand.
   *2026-12-09 (maintainer, sprint 2.14):* a finished turn has three lights. It is *finished* (a solid bright green)
   until the user looks at it in *Claude*, then *seen* (a green ring); *idle* (a grey ring) is left for a
   conversation with no turn yet, a new session's or one after `/clear`.
   *Amended 2026-12-14 (sprint 7.1, [Fly brief](fly-design-brief.md)):* **Fly**, a page that drives every session.
   One queue holds what waits on the user, oldest first: each session's permission prompt, question or plan with its
   whole text, a turn the user started that ended, a setup script that failed, and Canopy's own asks and messages.
   Beside it are every session with its light, branch and progress, and a feed of what happened. The button's count
   is the queue's, which takes over from the pointer to the oldest waiting session. Answering a card in place is
   sprint 7.2's; until then a card opens its session.
4. **Worktrees only when two sessions share a repo.** The first session on a repo runs in the repo's own folder.
   A second one makes Canopy offer a worktree: a sibling folder `<repo>-<slug>` on a new branch. A per-repo setting
   can force *always* or *never*. An optional per-repo setup script (e.g. `.canopy/setup.sh`) installs dependencies,
   links `.env`-style files (links, never copies) and assigns ports.
   *On hold 2026-12-06 (maintainer, sprint 2.4 planning):* the setup script waits with the rest of Phase 3; it
   was considered for 2.4's Settings and left out.
   *Amended 2026-12-06 (maintainer, sprint 2.4):* worktrees made outside Canopy count too. Canopy finds them in the
   repo's git and shows them greyed under the repo until the user adds or dismisses them; an added one is a row with
   its own sessions under it, one click from a new one (ADR 0009, amended). The worktree setting moved to the repo's
   page in Settings.
   *Amended 2026-12-08 (maintainer, sprint 5.2):* the setup script is off hold, built with starting from the plan,
   which makes a worktree per sprint or task. It's a repo file turned on per repo, run in a *Setup* tab beside Claude
   in every new worktree Canopy makes. Linking files and assigning ports are left to the script: Canopy itself links
   nothing (ADRs 0009 and 0015, amended). Starting from the plan also makes a worktree for the first session when
   the user's *start in* setting says so, rather than only for a second.
5. **Safe worktree removal**, in order:
   1. nothing uncommitted, and the branch is merged — **squash merges included** (`git branch --no-merged` lists a
      squash-merged branch as unmerged; detect it some other way, e.g. by PR state or tree comparison);
   2. **files only this worktree has**: untracked and git-ignored files the main folder lacks or has with different
      content, excluding rebuildable paths (a per-repo list of throwaway globs: `node_modules/`, build output) and
      links back to the main folder;
   3. **carry-over, file by file**, chosen by the user; an existing file in the main folder shows a diff and asks —
      never a silent overwrite;
   4. a warning that the worktree's Claude history stays under `~/.claude/projects/` (it's keyed by folder path, so
      `--resume` from the main folder won't list it);
   5. `git worktree remove`. Never `--force` without the user's yes; never `rm -rf`.

   *On hold 2026-12-06 (maintainer):* removal and the merge detection behind it wait in the deferred pile with the
   rest of Phase 3. Until then a worktree is removed by hand, and Canopy shows its sessions as "folder gone".
6. **A light workspace, not embedded VS Code.** Per session: a file tree (open, move, rename, new, delete), a Monaco
   editor (view, copy, light edits), a git panel, Claude's terminal plus extra shell terminals, and **Open in VS
   Code** for heavy work. No debugger, extensions or language servers. *Amended 2026-12-05 (sprint 2.1,
   maintainer):* plus usage — each session's context use and estimated cost, and the plan's 5-hour and weekly limits
   at the bottom of the sidebar, from Claude Code's status line; the user's own status line keeps working (ADR 0011).
   *Amended 2026-12-06 (sprint 2.8, maintainer):* and usage over time — a *Usage* view of spend (Claude Code's own
   estimate) and session time per light, per day, repo and session, recorded in Canopy's app data and never sent
   anywhere (ADR 0017).
   *Amended 2026-12-06 (maintainer):* the git panel stops at its read side, the uncommitted changes and their diff
   (sprint 2.2); its actions are on hold (see *Git panel v1* below). Plus **Settings**: app-wide and per-repo options
   in one place, which takes the per-repo worktree choice out of the sidebar. Sprint 2.4 holds the worktree
   defaults, the *Open in…* editor (VS Code no longer the only one), terminal and editor text, and which `claude`
   runs with what extra flags (never a change to the user's Claude Code settings).
   *Amended 2026-12-06 (maintainer, sprint 2.5):* the read side also shows whether the branch is pushed (commits to
   push and to pull, against the last fetch; Canopy never fetches) and the branch's history as a graph, as VS Code's
   *Graph*, whose commits open to their files and diffs (ADR 0013, amended). Still read-only.
7. **Electron + TypeScript** (xterm.js, node-pty, Monaco — the parts VS Code itself is built from; native
   notifications and Dock badge).
8. **Platforms:** macOS first, then Linux; Windows only if a contributor takes it on.
9. **Claude first, behind an adapter.** Status detection sits behind a small interface (`AgentAdapter`: how to
   launch, how to read state). Only the Claude adapter is built; others can be contributed.
10. **License: MIT.**
11. **Project workflow** (carried from the maintainer's existing command set, adapted to a code project):
    - Committed and public: `CLAUDE.md`, `docs/roadmap.md` (phases, sprints, tasks, Changelog — the single source of
      truth for the maintainer's plan), sprint files, `docs/research/briefs/`, and **ADRs** in `docs/adr/`.
    - **GitHub Issues are the inbox** for bugs and requests from others; a roadmap task links to its issue when it
      has one.
    - Commands: `/interview`, `/sprint-plan`, `/sprint-start`, `/sprint-resume`, `/sprint-close`,
      `/sprint-worktree`, `/commit-message`, `/task`.
    - Contributors follow `CONTRIBUTING.md` (issues and pull requests), not the sprint ceremony.
12. **Commits:** Claude commits on any branch, `main` included, **when the maintainer asks**. Contributors go
    through pull requests; the maintainer merges.
13. **Shared workflow repo: not yet.** Canopy's commands are committed in Canopy (contributors can't install a
    private plugin). Extraction is deferred with a trigger (see *Deferred*).
14. **Sessions don't survive a Canopy quit or crash** (for now). On restart Canopy offers to reopen each one with
    `claude --resume <sessionId>`; a turn in progress is lost.
    *Built 2026-12-05 (sprint 1.5, [ADR 0010](../../adr/0010-reopening-sessions.md)):*
    - **Ended sessions are kept too**, and can be reopened.
    - **Nothing reopens without a click.**
    - **A session whose folder is gone isn't resumed elsewhere.**
15. **Distribution:** unsigned builds plus build-from-source at first (a right-click *Open* on first launch).
    *Amended 2026-12-06 (maintainer, sprint 4.1):* recent macOS no longer lets a right-click *Open* past Gatekeeper.
    A downloaded build opens after *Open Anyway* in System Settings → Privacy & Security, or after its quarantine flag
    is removed. Builds are ad-hoc signed, since macOS reports an unsigned arm64 app as "damaged"
    ([ADR 0016](../../adr/0016-packaging-and-releases.md)).
16. **Order of work:** Foundation → Radar → Workspace → Worktree lifecycle → Public release (see *Roadmap
    implications*).

## Accepted defaults (stated with veto; not vetoed)

- *(Amended 2026-12-04, sprint 0.2: the session id is chosen by Canopy with `--session-id`; the registry is part of
  the rule, not only a fallback — see ADR 0003.)*
- *(Amended 2026-12-05, sprint 2.1: reports reach their session by Canopy's id in the environment after all,
  `CANOPY_SESSION`, because `/resume` and `/clear` change Claude's session id mid-session — see ADR 0006.)*
- **Hooks are injected per session, not installed globally.** Canopy launches `claude --settings <canopy-hooks.json>`
  with a `CANOPY_SESSION_ID` in the environment; the hooks report to Canopy over a local channel. The user's
  `~/.claude/settings.json` is never modified, and sessions started outside Canopy are unaffected. (Whether
  `--settings` hooks add to the user's own hooks rather than replace them is checked in E1.)
- **Fallback signal:** the session registry in `~/.claude/sessions/`, read-only, treated as unstable.
- **Notifications:** only "needs you" events (permission prompt, question) notify; a finished turn only changes the
  light. No notification for the session on screen. Per-session mute. Follows macOS Focus.
- **Git panel v1:** diff, stage/unstage, commit, push, pull, switch branch. Out of v1: creating PRs, rebase,
  conflict resolution (terminal or VS Code handles them).
  *On hold 2026-12-06 (maintainer):* only the diff is built (sprint 2.2), plus the push status and a history graph
  (sprint 2.5). Stage/unstage, commit, push, pull and
  switch branch wait in the deferred pile; Claude, the terminal or VS Code handle them meanwhile.
- **Sizing:** comfortable at up to ~8 sessions.
- **Name:** Canopy, checked for clashes on GitHub, npm and Homebrew before the first public release.

## Carried lessons (from the maintainer's other projects — keep these mechanisms)

- A worktree only when two sessions work at once; one session switches branches instead.
- Never stash, discard or force anything of the user's without asking.
- Squash-merged branches look unmerged to `git branch --no-merged`: detect merges another way.
- Shared local files are linked into a worktree, never copied, so there is one copy.
- Reading state means reading every open branch, not just the checkout.
- Plan items are independently checkable; a deferral always names its trigger.

## Pre-registered empirical questions

### E1 — Status detection accuracy (sprint 0.x spike, before Phase 1 builds on it)

Setup: 3 sessions launched the way Canopy will launch them, ~20 scripted transitions per state.

| Criterion | Pass |
|---|---|
| Permission prompt → "needs you" | 100%, within 2 s |
| `AskUserQuestion` question → "needs you" | 100%, within 2 s (hypothesis: a `PreToolUse` hook matching that tool closes the known gap) |
| Working / finished light correct | ≥ 95% of transitions, within 2 s |
| Stuck lights | none: an exited or crashed session never stays "working" |
| `--settings` hooks | add to the user's own hooks; the user's hooks still fire |

A failed criterion triggers diagnosis (try the session registry, then terminal-output heuristics) and a discussion
with the maintainer — not automatic abandonment.

**Verdict (2026-12-04, [sprint 0.2](../../sprints/phase-0/sprint-0.2-status-spike.md)):** hooks passed C1–C3 and the
`--settings` test, and failed the stuck-lights criterion — Esc fires no hook. The registry caught every interrupt.
Decided with the maintainer: hooks + registry + process exit, which passes every criterion
([ADR 0003](../../adr/0003-per-session-hook-injection.md)); transport [ADR 0006](../../adr/0006-hook-transport.md).

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| Watching sessions started outside Canopy (read-only) | The maintainer still starts sessions elsewhere after Phase 1, or a contributor asks |
| Sessions surviving a Canopy restart (background daemon or tmux) | A lost in-progress turn actually costs the maintainer work |
| Embedding real VS Code (openvscode-server) | The light workspace forces the maintainer back to VS Code for something other than heavy edits, more than occasionally. Gets its own pre-registered spike |
| Adapters for other agents (Codex, Gemini CLI…) | A contributor offers one |
| Windows support | A contributor takes it on |
| Signed and notarized macOS builds (Apple Developer, $99/yr, CI secrets) | Outside users ask for them |
| PR creation, rebase and conflict resolution in the git panel | Needed weekly in practice |
| Git panel actions: stage/unstage, commit, push, pull, switch branch (Git panel v1; on hold 2026-12-06) | The maintainer leaves Canopy for them more than occasionally, or users ask for them |
| Worktree lifecycle (Phase 3): squash-aware merge detection and safe removal (decision 5); on hold 2026-12-06 | Removing worktrees by hand becomes a chore, or users ask for it |
| Extracting the workflow commands into a private plugin repo | The first time a command fix has to be applied by hand in two repos |
| Notifications, Dock badge, mute, Focus (decision 3; on hold 2026-12-05) | The maintainer misses a session waiting on them, or users ask for it |

## Open questions (small, not blocking Phase 0)

- ~~Hook transport~~ — settled 2026-12-04: async command hooks to a Unix socket (ADR 0006).
- ~~Light states~~ — settled 2026-12-04 (sprint 0.2): *working*, *needs you*, *finished* (turn ended, not yet
  viewed), *idle* (viewed, or nothing started), *exited*; colours are Phase 1's. *Amended 2026-12-04 (sprint 1.2,
  maintainer):* plus *background* — the turn ended but a background shell, monitor or agent Claude started is still
  running (ADR 0003). It isn't "needs you" and doesn't notify. *Amended 2026-12-09 (sprint 2.12, maintainer):* the watch Claude
  keeps on an artifact it published isn't such work: with only it left, the turn is *finished* (ADR 0003).
- ~~Terminal scrollback size per session~~ — settled 2026-12-04 (sprint 1.2): 10,000 lines.
- ~~Where repos are registered~~ — settled 2026-12-04 (sprint 1.2): `repos.json` in Canopy's app data (ADR 0008),
  added with the folder picker; drag-in can come later.

## Inspiration (to try before or during Phase 1)

| Tool | Look at | Reuse |
|---|---|---|
| Conductor (macOS, closed) | Workspace per worktree, diff review, how it shows state | None (check it still accepts new users) |
| Superset / Paradev | How much editor it builds and where it stops | ELv2: learn, don't copy |
| Claude Squad (TUI over tmux) | Minimal "owns the sessions"; state detection from terminal | AGPL: don't copy |
| Muxara (macOS) | Light accuracy and latency | MIT: reusable with attribution |
| Vibe Kanban (optional) | Task board vs session list as the centre | Apache-2.0: reusable with attribution |

Notes to bring back: what annoys, what to steal, which light was wrong and when.

## Touchpoints (what the build must change on purpose, not drift from)

- `CLAUDE.md` records decisions 4, 5, 11 and 12 and the carried lessons as rules.
- ADRs for: Electron stack (D7), per-session hook injection (accepted default), agent adapter boundary (D9),
  hook transport (open question), worktree removal safety (D5).
- `CONTRIBUTING.md` states the contributor path (D11) and the license (D10).

## Roadmap implications

| Phase | Ships | Done when |
|---|---|---|
| 0 Foundation | `LICENSE` (MIT), `README`, `CONTRIBUTING`, `CLAUDE.md`, `docs/roadmap.md`, sprint template, adapted commands, `docs/adr/`, CI; **E1 spike** | E1 has a verdict; repo is ready for contributors to read |
| 1 Radar | Electron shell; add a repo; start a session in the repo folder or a new worktree (D4); session list grouped by repo with lights; per-session Claude terminal keeping scrollback across switches; notifications, Dock badge, mute; reopen with `--resume` after restart (D14) | The maintainer stops opening VS Code windows to run sessions |
| 2 Workspace | File tree, Monaco, git panel, extra terminals, Open in VS Code. *2026-12-06:* the git panel's read side only; plus Settings | The maintainer stops opening them to look at the work |
| 3 Worktree lifecycle | Merge detection (squash-aware), safe removal (D5). *On hold 2026-12-06*; the per-repo setup script moved to sprint 5.2 (2026-12-08) | Worktrees are created and removed without leaving Canopy |
| 4 Public release | Builds, docs, screenshots, issue templates, name check | A stranger can install it and start a session from the README |

## Success measures (after two weeks of daily use)

- 3–4 sessions at once with **at most one** VS Code window open, and only for heavy edits.
- No "needs you" missed that the maintainer noticed.
- Switching sessions takes under 300 ms and keeps each terminal's scrollback.
- Canopy itself uses under 800 MB with 4 sessions open (excluding the `claude` processes).
