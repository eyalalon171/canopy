# 0017 — Usage over time, recorded on this machine

- **Status:** Accepted (2026-12-06, maintainer)
- **Date:** 2026-12-06
- **Sprint / PR:** [2.8](../sprints/phase-2/sprint-2.8-lights-usage.md)

## Context

The maintainer asked to see what sessions cost and how their time went, over days, local only (2026-12-06). Canopy
already receives each session's cost from Claude Code's status line (ADR 0011) and each state change from its hooks
and the session registry (ADR 0003), but kept neither: a session's cost showed only while it ran.

The cost is `cost.total_cost_usd`, Claude Code's own estimate at list price. Canopy counts no tokens and calls no
API. The sprint 2.8 trial (Claude Code 2.1.337, read from a saved `pnpm e1 checks` run) found the total is kept per
conversation and moved by a switch:

- `/clear` starts it at 0, under the new conversation's id;
- `/resume <id>` inside a session, and `--resume <id>`, take that conversation's own saved total, which may be lower or
  higher than the counter before;
- `/compact` keeps counting, and adds its own cost;
- a session's last report before it exits can be lost.

Main sees the agent's states (`working`, `background`, `needs_you`, `turn_ended`, `idle`, `exited`); whether the user
has looked at a finished turn (*finished* or *idle*; *seen* since sprint 2.14) is decided in the window.

## Decision

- **A new file, `usage.json`,** in Canopy's app data folder, under ADR 0008's rules (version 1, atomic write, 0600, a
  bad file set aside, a newer one left alone). It holds:
  - `sessions`: for each Canopy session id, its `repoPath`, its `label` (from its first prompt) and `days`: for each
    local day (`YYYY-MM-DD`), `costUsd` and the ms spent in `working`, `background`, `needs_you` and `idle`;
  - `conversations`: for each agent conversation id, the last cost reported for it (`costUsd`) and when (`at`).
    Conversations not reported for 180 days are dropped.
- **Spend** is each status line report's increase, added to the session's day. The baseline is the session's last
  report for the same conversation; for a conversation it has just switched to (or reopened), the saved last cost for
  that conversation; for one Canopy never saw, the report itself. So a drop adds nothing, a resume adds only what the
  conversation gained since Canopy last saw it (a lost last report included), and spend from before Canopy saw a
  conversation isn't counted. The agent adapter reports the conversation with each cost (`SessionUsage.conversationId`,
  ADR 0004).
- **Time** is counted from the agent's state changes while a session runs, split at local midnight: `turn_ended` and
  `idle` both count as `idle`; `exited` counts nothing. Nothing counts while the machine sleeps (Electron's
  `powerMonitor`) or Canopy is closed.
- **Written** at most once a minute while something changed, and when Canopy quits: a crash loses at most a minute.
- **Read** only by main. The window asks with one call, `usageSummary(range)` (7, 30 or 90 days, or all), checked in
  main (ADR 0007), and gets totals per day, repo and session; it reads no file.
- **Kept** until the user deletes the file. Nothing in it leaves the machine.
- *Amended 2026-12-09 (sprint [2.14](../sprints/phase-2/sprint-2.14-seen-light.md), maintainer):* a seen turn is now
  the window's *seen* light, a green ring, and *idle* is left for a conversation with no turn yet. Main's states
  don't change, so *Usage* still counts `turn_ended` and `idle` as one, *idle*: *finished*, *seen* and *idle* alike.
- *Amended 2026-12-14 (sprint [7.5](../sprints/phase-7/sprint-7.5-project-settings.md); T7-1):* **Canopy's own
  session is counted**, as its own line. Its record is marked `canopy` (its folder in Canopy's data as `repoPath`),
  kept under its one Canopy id across launches, so a resume keeps counting on the same line. The summary gives it as
  a total of its own (`canopy`): in the days' totals, and in no repo's total, no session row and no spend figure,
  since it belongs to no repo. *Usage* shows it as *Canopy* under the repos.
- *Amended 2026-12-14 (sprint 7.5, P6):* **a repo's spend today** (its sessions' since local midnight, never
  Canopy's own) is compared with the repo's spend figure ([ADR 0015](0015-settings.md), amended) after each cost
  report. The first time it's more than the figure, *Activity* gets one row in that repo, and `usage.json` keeps the
  day and the figure (`spendPassed`, by the repo's folder), so it's told once a day, a relaunch included, and again
  that day only when a raised figure is passed. An older Canopy ignores both new fields. No version change.

## Alternatives considered

- **An append-only event log** (`usage.jsonl`, one line per cost increase or light change). It could be re-cut any
  way later, but grows without bound and needs a new kind of file in ADR 0008 (append-only, a partial last line). The
  maintainer chose daily totals (2026-12-06).
- **Count each report's increase per process, without saved conversations.** Simpler, but a reopened session's first
  report would be either all its earlier spend again (from 0) or lose its last unreported spend; `/resume` to a dearer
  conversation would count its whole past.
- **Read Claude Code's transcripts for token counts** (`~/.claude/projects/`). More of Claude Code's private files,
  an undocumented format, and a price list to keep (ADR 0011's alternatives).
- **SQLite.** Revisited from ADR 0008 for this, the first data that grows over time: still one small file per year of
  daily totals, so not worth a native module.
- **Record *finished* and *idle* apart,** from the window. Main doesn't know what the user has looked at; both mean
  Claude is waiting, so one bucket is enough for now.

## Consequences

- Canopy keeps a record of what sessions cost and their labels, which are personal: it stays in app data, readable by
  the user only, never sent anywhere. A user can delete `usage.json` to start afresh.
- The file grows by one entry per session per day it runs, roughly 100 bytes; about a megabyte after a year of heavy
  use. Revisit (pruning or SQLite) if it gets slow to load.
- The spend is only as right as Claude Code's own estimate, and only covers what ran in Canopy. A conversation also
  run outside Canopy adds what it gained there to the next report Canopy sees, once it's resumed in Canopy.
- The cost behaviour is a dependency: `pnpm e1 checks` re-measures it (`statusline-cost-switch`,
  `statusline-cost-resume`).
- Two Canopy sessions holding one conversation at once would count its increases twice; Canopy refuses to reopen a
  conversation that's open elsewhere (ADR 0010), so only an in-session `/resume` of a conversation running in another
  session could do it.
