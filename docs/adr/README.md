# Architecture decision records

An ADR records one technical decision that is hard to reverse or that other work builds on: what was decided, why,
and what it costs. They're short, numbered and never deleted — a changed decision gets a new ADR that supersedes the
old one.

## When to write one

- Adding a runtime dependency that shapes the architecture (a framework, a native module, a protocol).
- Choosing a process boundary, data format, file layout on the user's disk, or IPC mechanism.
- A security or safety rule (what Canopy may touch on the user's machine).
- Reversing or amending an earlier ADR or a decision in the [design brief](../research/briefs/canopy-design-brief.md).

Not for: choices a later refactor can undo cheaply, style, or anything the code makes obvious.

## How

1. Copy [`template.md`](template.md) to `NNNN-short-title.md` with the next number.
2. Status starts as **Proposed**; it becomes **Accepted** when the maintainer agrees (in the sprint that needs it, or
   in review of a contributor's PR). A decision waiting on evidence stays Proposed and names the evidence.
3. Superseding: the new ADR says `Supersedes NNNN`; the old one's status becomes `Superseded by NNNN`. Nothing else
   in the old file changes.
4. Add it to the index below. Commit prefix: `adr NNNN:`.

## Index

| # | Title | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-electron-and-typescript.md) | Electron and TypeScript | Accepted |
| [0003](0003-per-session-hook-injection.md) | Session state from hooks injected per session, plus the session registry | Accepted |
| [0004](0004-agent-adapter-boundary.md) | Agent adapter boundary | Accepted |
| [0005](0005-worktree-removal-safety.md) | Worktree removal safety | Accepted |
| [0006](0006-hook-transport.md) | Hook transport: async command hooks to a Unix socket | Accepted |
| [0007](0007-app-structure-and-security-baseline.md) | App structure: React, electron-vite, and a sandboxed window | Accepted |
| [0008](0008-app-data-on-disk.md) | Canopy's own data on disk | Accepted |
| [0009](0009-creating-worktrees.md) | Creating worktrees | Accepted |
| [0010](0010-reopening-sessions.md) | Reopening sessions after a restart | Accepted |
| [0011](0011-usage-from-the-status-line.md) | Usage from Claude Code's status line | Accepted |
| [0012](0012-monaco-from-the-apps-own-files.md) | Monaco, from the app's own files | Accepted |
| [0013](0013-what-the-window-may-read.md) | What the window may read of a session's folder | Accepted |
| [0014](0014-what-canopy-may-write.md) | What Canopy may write in a session's folder | Accepted |
| [0015](0015-settings.md) | Settings: where they're kept and what each may do | Accepted |
| [0016](0016-packaging-and-releases.md) | Packaging and releases | Accepted |
| [0017](0017-usage-over-time.md) | Usage over time, recorded on this machine | Accepted |
| [0018](0018-plan-format.md) | Canopy's plan format, and plan sources | Accepted |
| [0019](0019-links-and-drops-in-the-terminals.md) | Links and drops in the terminals | Accepted |
| [0020](0020-reading-issues.md) | Reading a repo's issues through `gh` and `glab` | Accepted |
| [0021](0021-session-api.md) | The session API: what sessions may ask Canopy | Accepted |
| [0022](0022-messages-between-sessions.md) | Messages between sessions, through Canopy | Accepted |
| [0023](0023-merge-order.md) | A batch's merge order, kept by Canopy | Accepted |
| [0024](0024-merge-trains.md) | A lead's batch merges as a train | Accepted |
| [0025](0025-activity.md) | Activity: every turn, session-API call and window action, kept on this machine | Accepted |
| [0026](0026-answering-from-the-window.md) | Answering a session from the window | Accepted |
| [0027](0027-answering-for-the-user.md) | Answering for the user: the screen, shadow proposals and the count | Accepted |
