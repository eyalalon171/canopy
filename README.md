# Canopy

**One window for all your parallel Claude Code sessions.**

> **Status: pre-alpha.** There is nothing to install yet. You can build it from source
> ([CONTRIBUTING.md](CONTRIBUTING.md#development-setup)) and run several Claude Code sessions in it, listed by repo
> with their lights, a second session on a repo in its own git worktree, and reopen them after a restart. Worktrees
> you make outside Canopy show up under their repo, one click from a session, and repos and worktrees fold away.
> Each session has tabs for Claude, for what it changed (each uncommitted file's diff, whether its branch is pushed,
> and a graph of its history whose commits open to their files and diffs), for its files (a tree, and an editor for
> light edits saved with ⌘S), and for extra shells in its folder. It shows its context use
> and cost, and opens its folder in your editor; the sidebar shows your plan's usage limits. *Settings* (⌘,) choose
> the editor, the terminal's text, which `claude` runs with what extra arguments, and how worktrees are made.
> Notifications are on hold until there's demand. Follow the [roadmap](docs/roadmap.md) to see where things stand.

## The problem

Running several [Claude Code](https://code.claude.com) sessions at once — one per git worktree — usually means one
VS Code window per session, so you can see each session's terminal, files and git state. With three or four of them
open you lose track of which one is working, which one finished, and which one is waiting on you for a permission
prompt or an answer.

## What Canopy will be

A local desktop app (macOS first, then Linux) with two parts:

- **A session list with status lights.** Every Claude Code session Canopy runs, grouped by repo, with a light for
  its state: *working*, *background* (a shell or monitor Claude started is still running), *needs you*, *finished*,
  *idle*, *exited*, and *closed* for a session from an earlier run, which you can reopen where it ran; the *?*
  beside the sidebar's title says what each one means. Each repo is tinted a little apart from the others. macOS
  notifications and a Dock badge for the sessions waiting on you may come later. Each session shows how full its
  context is and its estimated cost, and the sidebar shows your plan's 5-hour and weekly limits.
- **A light workspace for the selected session**, in tabs: Claude's own terminal, extra shell terminals in the
  session's folder, a file tree, an editor for viewing and light edits, a git panel (diff, stage, commit, push,
  pull, switch branch), and an *Open in…* button for heavy work in your own editor (VS Code, Cursor, Zed or a
  command of your choice).

Canopy starts the `claude` CLI itself, so you can type into any session from one window. When a second session opens
on a repo that already has one, Canopy offers a git worktree for it. Worktrees you make yourself show up greyed
under their repo, to add or dismiss. When the branch is merged, Canopy will remove the worktree safely — after
offering to carry over any untracked or ignored files that only exist there.

Your Claude Code settings are never modified: Canopy passes its status hooks and status line to each session it
starts, and still runs your own status line. Canopy's own settings are kept in its app data. Nothing leaves your machine; there is no telemetry.

Canopy is built for Claude Code first. Status detection sits behind an adapter so support for other agents can be
contributed.

## Design

- [Design brief](docs/research/briefs/canopy-design-brief.md) — the decisions, what is deferred and why, and how
  success is measured.
- [Roadmap](docs/roadmap.md) — phases and sprints.
- [Architecture decision records](docs/adr/README.md).

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Please read the
[Code of Conduct](CODE_OF_CONDUCT.md) first, and report security issues as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Canopy is an independent project and is not affiliated with or endorsed by Anthropic.
