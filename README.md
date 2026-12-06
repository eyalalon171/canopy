# Canopy

**One window for all your parallel Claude Code sessions.**

![Canopy with five sessions across two repos. The selected one needs you: Claude Code asks to overwrite a file and shows its diff](docs/images/window.png)

> **Status: early.** Canopy runs every day on its maintainer's Mac, and you can build it from source today. Ready-made
> builds are on the way ([Install](#install)). macOS first; Linux builds from source but isn't tested end to end yet.

## Why

Running several [Claude Code](https://code.claude.com) sessions at once, one per git worktree, usually means one VS
Code window per session, so you can see each session's terminal, files and git state. With three or four open you
lose track of which one is working, which one finished, and which one is waiting on you for a permission or an
answer.

Canopy puts them in one window: a list of every session with a light for its state, and a light workspace for the
one you select.

## What it does

- **Every session in one list, with a light.** Sessions are grouped by repo and worktree. The light says whether
  Claude is *working*, *needs you* (a permission or a question), has *finished* a turn you haven't looked at, is
  *idle*, still *running* something *in the background*, or has *exited*. The **?** beside *Canopy* explains each one.
- **Real Claude Code.** Each session is the `claude` CLI in a terminal that Canopy starts, so you type into any of them
  from one window, with your own Claude Code settings, hooks and status line.
- **A worktree for a second session.** When a repo already has a session, Canopy offers a new git worktree for the
  next one, in a folder beside the repo. Worktrees you made yourself show up under their repo, to add or dismiss.
- **A light workspace per session**, in tabs:
  - **Claude**, the session's own terminal.
  - **Changes**: the uncommitted files and their diffs, whether the branch is pushed, and its history as a graph whose
    commits open to their files and diffs. Read-only.
  - **Files**: the session's folder as a tree, and an editor for light edits, saved with ⌘S.
  - **Shells** in the session's folder (⌘T).
- **Usage at a glance.** Each session shows how full its context is and its estimated cost; the sidebar shows your
  plan's 5-hour and weekly limits.
- **Open in your editor** (VS Code, Cursor, Zed or a command of your choice) for heavy work.
- **Sessions come back.** After you quit, or after a crash, Canopy offers to reopen the sessions that were open, each
  with `claude --resume` in its own folder.

![The Changes tab: two changed files, a diff, and the branch's history as a graph](docs/images/changes.png)

More in the [user guide](docs/guide.md).

### Not yet

- Notifications and a Dock badge for sessions that need you.
- Git actions in *Changes*: stage, commit, push, pull and switching branches. Claude, a shell tab or your editor do
  them meanwhile.
- Removing a worktree from Canopy, with a check that nothing is lost. Remove it with git for now.
- Windows, and signed macOS builds.

Each has the trigger that brings it back in the [roadmap](docs/roadmap.md#deferred).

## Install

**You need:** a Mac, [git](https://git-scm.com), and [Claude Code](https://code.claude.com) installed as `claude` and
logged in (run `claude` once in a terminal first).

**Ready-made builds** are coming with the first release; this section will say where to download them and how to open
an app that isn't signed.

**From source** (for now): follow [Development setup](CONTRIBUTING.md#development-setup), then `pnpm build` and
`pnpm start`.

## Your first session

1. **Add a repository.** Click *Add repository…* and choose a folder that is a git repository. It appears in the
   sidebar.
2. **Start a session.** Click the **+** on the repo's row. Claude Code starts in the repo's folder, in the *Claude* tab.
3. **Trust the folder, if asked.** The first time Claude Code runs in a folder it asks whether you trust it. Its
   default answer is *No, exit*: pick *Yes, I trust this folder* in the terminal. Canopy never answers for you.
4. **Give it a prompt.** The light turns blue while Claude works, red when it needs you, and green when the turn ends
   while you're looking elsewhere. Click a session to see it.
5. **Start another.** Click the repo's **+** again: Canopy offers a new worktree, so the two sessions don't edit the
   same folder.

## Your machine, your settings

- **Your Claude Code settings are never changed.** Canopy passes its hooks and status line to each session it starts,
  and still runs your own status line.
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
