<img src="build/icon.png" alt="Canopy's icon: coloured session lights on a canopy's arc" width="112">

# Canopy

**One window for all your parallel Claude Code sessions.**

![Canopy with five sessions across two repos. The selected one needs you: Claude Code asks to overwrite a file and shows its diff](docs/images/window.png)

> **Status: early.** Canopy runs every day on its maintainer's Mac. Builds for macOS and Linux are on the releases
> page ([Install](#install)); they aren't signed yet. macOS first; Linux is less tested.

## Why

Running several [Claude Code](https://code.claude.com) sessions at once, one per git worktree, usually means one VS
Code window per session, so you can see each session's terminal, files and git state. With three or four open you
lose track of which one is working, which one finished, and which one is waiting on you for a permission or an
answer.

Canopy puts them in one window: a list of every session with a light for its state, and a light workspace for the
one you select.

## What it does

- **Every session in one list, with a light.** Sessions are cards grouped by repo and worktree, each with its branch,
  its context and its pull request. The light, a bar down the card's edge and a dot, says whether Claude is *working*,
  *needs you* (a permission or a question), has *finished* a turn you haven't looked at (bright green) or one you
  have (*seen*, a green ring), is *idle* with no turn yet (grey), still *running* something *in the background*, or
  has *exited*. The **?** beside *Canopy* explains each one.
- **Real Claude Code.** Each session is the `claude` CLI in a terminal that Canopy starts, so you type into any of them
  from one window, with your own Claude Code settings, hooks and status line.
- **A worktree for a second session.** When a repo already has a session, Canopy offers a new git worktree for the
  next one, in a folder beside the repo. Worktrees you made yourself show up under their repo, to add or dismiss.
- **A light workspace per session**, in tabs:
  - **Claude**, the session's own terminal.
  - **Changes**: the uncommitted files and their diffs, whether the branch is pushed, and its history as a graph whose
    commits open to their files and diffs. Read-only.
  - **Files**: the session's folder as a tree, and an editor for light edits, saved with ⌘S, with each open file
    in a tab.
  - **Shells** in the session's folder (⌘T), in a panel under the tabs that stays in view beside Claude (⌘J).
- **Links in the terminals.** ⌘-click a file path in a terminal to open it in *Files* or your editor, or a link to open
  it in your browser; drop a file on a terminal to type its path.
- **Plans.** For a repo that keeps its plan in [Canopy's format](docs/plan-format.md), a *Plans* view shows its
  phases, sprints, open tasks, Deferred pile and latest changes, with each open branch's edits marked over the
  default branch's, as they're made. *Start* on a sprint or task opens a session for it in a new worktree on its
  branch, with its prompt typed for you to send, and a setup script of the repo's own can get the worktree ready.
  A repo with no plan yet gets *Start a plan*: a session that drafts one from what the repo already has.
  A repo can keep several plans, each in a tab of its own.
- **Issues beside the plan.** Turn on *Issues* for a repo on GitHub or GitLab, and *Plans* lists its open issues,
  read with your own `gh` or `glab`: which ones the plan already names, and *Add to plan* for the rest. Nothing is
  read for a repo until you turn it on ([guide](docs/guide.md#issues)).
- **The workflow that keeps a plan.** Turn on *Workflow plugin* for a repo, and its sessions get Canopy's skills for
  keeping a plan in that format: `/canopy:plan-init` to start one, `/canopy:task`, `/canopy:sprint-plan`,
  `/canopy:sprint-start`, `/canopy:sprint-close` and more. They're loaded per session; nothing is written to the repo or your Claude Code settings.
- **Sessions can ask Canopy.** Every session Canopy starts can ask it which sessions are running, in any repo,
  on which branch and plan item, with which light and pull request; which repos it knows; and any of those repos'
  plans. Ask Claude *"which other sessions are running?"* and it answers from Canopy's own view.
- **Messages between sessions.** A session can tell another what it found, through Canopy: delivered at once within
  a repo, held for your *Deliver* when it comes from another repo, and kept for a closed session until you reopen
  it. Each repo has a log of them ([guide](docs/guide.md#messages-between-sessions)).
- **The merge order.** When several sprint and task branches run at once, Canopy keeps the order they merge in: one
  is clear at a time, once its gate passed, what it waits on merged and `main` in it. Each worktree's row shows its
  place, you can hold one or put one ahead, and Canopy tells the sessions when it's their turn or another merged
  ([guide](docs/guide.md#the-merge-order)). A session about to edit a file another open sprint lists in its
  `touches` is told which branch has it. A lead session's batch merges as a train: Canopy merges its branches into
  one commit, gated once, then merged in order and checked to be what was tested
  ([guide](docs/guide.md#a-leads-batch-merged-as-a-train)).
- **Usage at a glance.** Each session shows how full its context is, with a tick where it compacts, and its estimated
  cost; the sidebar shows your plan's 5-hour and weekly limits. A *Usage* view shows spend and session time per day, per repo and per session,
  recorded on your machine only.
- **Open in your editor** (VS Code, Cursor, Zed or a command of your choice) for heavy work.
- **Sessions come back.** After you quit, or after a crash, Canopy offers to reopen the sessions that were open, each
  with `claude --resume` in its own folder.

![The Changes tab: two changed files, a diff, and the branch's history as a graph](docs/images/changes.png)

More in the [user guide](docs/guide.md).

### Not yet

- Notifications and a Dock badge for sessions that need you.
- Git actions in *Changes*: stage, commit, push, pull and switching branches. Claude, a shell or your editor do
  them meanwhile.
- Removing a worktree from Canopy, with a check that nothing is lost. Remove it with git for now.
- Windows, and signed macOS builds.

Each has the trigger that brings it back in the [roadmap](docs/roadmap.md#deferred).

## Install

**You need:** [git](https://git-scm.com), and [Claude Code](https://code.claude.com) installed as `claude` and logged
in (run `claude` once in a terminal first). Canopy finds `claude` on your login shell's PATH, even when you open it
from the Finder or the Dock.

Download the file for your machine from the [latest release](https://github.com/eyalalon171/canopy/releases).
`SHA256SUMS` beside them lets you check a download: `shasum -a 256 -c SHA256SUMS --ignore-missing` on macOS,
`sha256sum -c SHA256SUMS --ignore-missing` on Linux.

| File | For |
|---|---|
| `Canopy-<version>-arm64.dmg` | macOS, Apple silicon |
| `Canopy-<version>-x64.dmg` | macOS, Intel |
| `Canopy-<version>-x86_64.AppImage` | Linux, x64 |

### macOS

1. Open the `.dmg` and drag Canopy to *Applications*.
2. Open Canopy. The first time, macOS says Apple could not verify that "Canopy" is free of malware, and doesn't open
   it: Canopy isn't signed with an Apple Developer ID yet. Either:
   - open *System Settings → Privacy & Security*, scroll to the message about Canopy, and click *Open Anyway*, then
     *Open Anyway* again in the dialog that follows. Open Canopy once more and confirm with your password or Touch
     ID; or
   - before opening it the first time, run `xattr -dr com.apple.quarantine /Applications/Canopy.app` in a terminal.

   From then on Canopy opens without asking. On recent macOS, right-click → *Open* no longer gets past this.

### Linux

1. `chmod +x Canopy-<version>-x86_64.AppImage`, then run it.
2. Canopy's status hooks need an `nc` that supports `-U` (OpenBSD netcat; on Debian and Ubuntu, `netcat-openbsd`).
   Older distributions may also need FUSE 2 (`libfuse2`) to run an AppImage.

The end-to-end tests run on macOS only, so Linux is less tested.

### From source

Follow [Development setup](CONTRIBUTING.md#development-setup). `pnpm dist` builds the app for your platform into
`dist/`.

## Your first session

1. **Add a repository.** Click *Add repository…* and choose a folder that is a git repository. It appears in the
   sidebar.
2. **Start a session.** Click the **+** on the repo's row. Claude Code starts in the repo's folder, in the *Claude* tab.
3. **Trust the folder, if asked.** The first time Claude Code runs in a folder it asks whether you trust it. Its
   default answer is *No, exit*: pick *Yes, I trust this folder* in the terminal. Canopy never answers for you.
4. **Give it a prompt.** The light turns blue while Claude works, red when it needs you, and bright green when the
   turn ends while you're looking elsewhere. Click a session to see it: its light becomes a green ring.
5. **Start another.** Click the repo's **+** again: Canopy offers a new worktree, so the two sessions don't edit the
   same folder.

## Your machine, your settings

- **Your Claude Code settings are never changed.** Canopy passes its hooks and status line to each session it starts,
  and still runs your own status line. Its workflow plugin, when you turn it on for a repo, is passed the same way,
  and so is the MCP server through which a session asks Canopy what's running, messages another, or asks to start a
  session, end one or remove a merged worktree. Only a session Canopy started can reach it; a message from another
  repo waits for your *Deliver*, and nothing a session asks for happens before your *Confirm*.
- **Nothing leaves your machine.** No telemetry, no network calls of its own. It never even fetches: whether a branch is
  pushed is measured against your last fetch.
- **Your files are safe.** *Files* never saves over a file that changed on disk without asking, and deletes only to
  the Trash after asking. *Changes* only reads.

Canopy's own data (your repos, sessions and settings) is kept in `~/Library/Application Support/Canopy/`.

## Design

- [Design brief](docs/research/briefs/canopy-design-brief.md): the decisions, what is deferred and why, and how
  success is measured.
- [Roadmap](docs/roadmap.md): phases and sprints.
- [Architecture decision records](docs/adr/README.md).

## Contributing

Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Please read the
[Code of Conduct](CODE_OF_CONDUCT.md) first, and report security issues as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Canopy is an independent project and is not affiliated with or endorsed by Anthropic.
