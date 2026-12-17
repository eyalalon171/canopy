# 0008 — Canopy's own data on disk

- **Status:** Accepted (2026-12-04, maintainer)
- **Date:** 2026-12-04
- **Sprint / PR:** [1.2](../sprints/phase-1/sprint-1.2-lights.md)

## Context

From sprint 1.2 Canopy remembers things across restarts, starting with the repos the user added. Later phases add
more: sessions to reopen with `--resume` (1.5), per-repo settings such as the worktree mode and setup script (Phase
3), and the user's preferences. Whatever format is chosen first is read by every later version, so it is hard to
change once released. The files hold folder paths, which are personal, and must never block Canopy from starting.

## Decision

- **Where:** Electron's per-user app data folder (`app.getPath('userData')`; on macOS
  `~/Library/Application Support/Canopy/`). Nothing is written inside the user's repos, and Claude Code's files are
  only read (ADR 0003).
- **Format:** one JSON file per kind of data (`repos.json` first), each with a top-level integer `version`. Paths are
  absolute; nothing else personal is stored.
- **Writing:** to a temporary file in the same folder, then renamed over the old one, so a crash never leaves half a
  file. Files are created readable only by the user (0600) and the folder 0700.
- **Reading:**
  - a missing file means empty;
  - a file that isn't valid JSON of the expected shape is **set aside** (renamed `<name>.corrupt-<time>`, never
    deleted) and Canopy starts empty, telling the user;
  - a file with a **newer `version`** than this Canopy knows is left alone: Canopy runs with an empty list and saves
    nothing over it, telling the user. A downgrade never destroys a newer version's data.
- **Runtime files** (the hook socket and hook settings, ADR 0006) live in `run/` inside the same folder; they are
  recreated each start and are not data.
- **Migrations:** a version that changes a file's shape reads the old version and writes the new one; the old reader
  stays until a major release says otherwise.
- *Noted 2026-12-06 (sprint 2.4):* a new file follows these rules, `settings.json`, with the user's preferences
  ([ADR 0015](0015-settings.md)). And `repos.json` is at version 3: each repo
  also keeps what Canopy does with worktrees it finds, the worktree folders the user added or dismissed
  ([ADR 0009](0009-creating-worktrees.md), amended), and what is collapsed in the sidebar. Both still hold only paths
  and choices.
- *Noted 2026-12-06 (sprint 4.1):* an unpackaged run (`pnpm dev`) keeps its data in `canopy-dev`, not `canopy`, which
  on a case-insensitive disk is the packaged app's `Canopy` ([ADR 0016](0016-packaging-and-releases.md)).
- *Noted 2026-12-06 (sprint 2.8):* a new file follows these rules, `usage.json`, with spend and session time per
  session and day ([ADR 0017](0017-usage-over-time.md)). It is the first file that grows with use rather than with
  what the user added, and it holds session labels as well as paths; it's saved at most once a minute and at quit.
- *Noted 2026-12-07 (sprint 5.1):* `repos.json` is at version 4: each repo also keeps its *Plan source*
  ([ADR 0018](0018-plan-format.md)), none or a path inside the repo. An older file is read as none.
- *Noted 2026-12-09 (sprint 5.6):* a new file follows these rules, `messages.json`, the log of messages between
  sessions ([ADR 0022](0022-messages-between-sessions.md)). Like `usage.json` it grows with use; it holds the text
  sessions sent each other, and settled messages are dropped after 30 days when Canopy starts.
- *Noted 2026-12-10 (sprint [5.7](../sprints/phase-5/sprint-5.7-merge-order.md)):* a new file follows these rules, `batch.json`, what Canopy keeps of each
  batch's branches ([ADR 0023](0023-merge-order.md)): gates, constraints, the user's holds and put-aheads, and the
  notices sent. A branch's entry goes when no session is on it any more.
- *Noted 2026-12-10 (sprint [5.13](../sprints/phase-5/sprint-5.13-plans-several.md)):* `repos.json` stays at version
  4 with two optional fields per repo: its roadmaps beyond the first, each with its key (`morePlans`), and the folder
  Canopy looks for roadmaps in (`planSearch`). The first plan stays in `plan` with its two keys, so a Canopy one sprint
  older reads it and drops the others on its next save. An entry that doesn't check out is dropped as the file is read.
- *Amended 2026-12-11 (T2-33), accepted by the maintainer:* a new file follows these rules, `untitled.json`, the text of each session's
  untitled tabs in *Files* (a note opened from the tab row and not yet saved to a file), so it comes back after a
  restart, as VS Code's hot exit does. It is the first file that holds text the user typed for themselves: it never
  leaves the machine, and nothing else reads it.
  - **What:** per session, by its id, each untitled tab's number (*Untitled-2*) and text; a tab with no text isn't
    kept. Main checks what the window sends: a session it runs or saved, at most 50 tabs, at most 1 MB of text a tab
    and 8 MB in all. What doesn't fit isn't kept, and the quit question names it.
  - **When:** the window sends a session's untitled tabs as they change; main writes the file a second after the last
    change, and at quit.
  - **How long:** a session's tabs go when the tab closes or is saved to a file, and when the user removes the
    session. A session that was never saved (no prompt yet, ADR 0010) has no row to come back to, so its untitled tabs
    aren't kept: quitting asks about them as about any unsaved file, and they are dropped when Canopy next starts.
- *Noted 2026-12-13 (sprint [1.7](../sprints/phase-1/sprint-1.7-sidebar-width.md)):* the sidebar's width is kept in
  the window's own storage (`localStorage`, under `canopy.sidebarWidth`), which Electron keeps in the same app data
  folder, not in a file of these rules. It is the window's own look: a number of pixels, nothing personal, written and
  read by the window alone, and losing it loses only the width. A stored value that isn't a whole number from 150 to
  360 is read as the usual 240.
- *Amended 2026-12-13 (sprint [7.3](../sprints/phase-7/sprint-7.3-leads.md)):* Canopy's own session (the Claude Code
  session Canopy starts at launch) runs in a folder of its own inside the app data folder, `canopy-session/`, made
  0700 when missing. Canopy writes nothing in it: it's the session's working folder, so Claude Code keeps its
  conversation under it, and it holds nothing else of Canopy's. A new file follows these rules,
  `canopy-session.json`: the session's id, the conversation it last switched to, and whether that conversation can be
  resumed (it had a prompt). No path and no text. It is not in `sessions.json` or `usage.json`.
- *Amended 2026-12-14 (sprint [5.19](../sprints/phase-5/sprint-5.19-activity.md), [ADR 0025](0025-activity.md)):* a
  new folder, `activity/` (0700), holds one append-only file a day, `<YYYY-MM-DD>.jsonl` (0600): a `{"version":1}`
  line, then a JSON row a line. The first kind of file here that is appended to, not rewritten: a row written again
  with the same `id` replaces the earlier one when read, and a line that doesn't parse is skipped. A file without the
  version line is set aside as `.corrupt-<time>`; a newer version is left alone. Day files older than 30 days are
  deleted at launch and at a new day's first write.
- *Amended 2026-12-17 (sprint [7.4](../sprints/phase-7/sprint-7.4-full-auto.md), [ADR 0027](0027-answering-for-the-user.md)):* `shadow.json`,
  version 1, a versioned file as the others: per repo folder, the newest 2,000 records of a full-auto lead's
  proposals, each its time, kind, tool, the proposed and answered choices as indices, and the outcome. No path but the
  repo's key, and no text of a session's.

## Alternatives considered

- **SQLite** — robust for larger data, but a native module and a schema for what is today a short list; worth
  revisiting if session history or search arrives.
- **electron-store or similar** — convenient, but hides the write strategy and migration behaviour this ADR wants
  explicit, and adds a dependency for ~60 lines.
- **A `.canopy/` folder in each repo** — puts personal state into the user's repos, where it could be committed.
  Per-repo *shared* config (the setup script, brief decision 4) may still live there; that's a separate decision.

## Consequences

- Each new kind of data gets its own small file and loader with the same rules (version, atomic write, set aside,
  newer left alone).
- A user can read, back up or delete the files by hand; deleting one only empties that list.
- Revisit if the data grows large or relational (session history, search), or if several Canopy windows or processes
  must write the same file at once — today one process owns it.
