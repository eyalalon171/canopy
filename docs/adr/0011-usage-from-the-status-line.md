# 0011 — Usage from Claude Code's status line

- **Status:** Accepted (2026-12-05, maintainer)
- **Date:** 2026-12-05
- **Sprint / PR:** [2.1](../sprints/phase-2/sprint-2.1-tabs.md)

## Context

The maintainer asked for each session's usage (how full its context is, what it has cost) and for the plan's limits
(the 5-hour window and the week) in Canopy's window. Hooks (ADR 0003) carry neither.

Claude Code's `statusLine` setting runs a command at session start and after each reply, debounced 300 ms, with a
JSON object on stdin ([status line docs](https://code.claude.com/docs/en/statusline)). The sprint 2.1 trial (real
`claude` 2.1.337, one prompt; sprint Log) measured:

- **Before the first reply:** `cost.total_cost_usd` is 0, `context_window.used_percentage` is null, and there is no
  `rate_limits`.
- **After it:** `used_percentage` 10 (of the auto-compact limit, as Claude Code shows it), a cost, and
  `rate_limits.five_hour` and `seven_day`, each with `used_percentage` and `resets_at` (seconds since 1970).
  `rate_limits` comes only for Pro, Max and Ultra subscribers.
- **One status line wins:** a `statusLine` passed with `--settings` replaces the user's and the project's. The
  folder's own command never ran.

The maintainer chose to keep the user's own status line (2026-12-05).

## Decision

- **Canopy's status line:** each session's `--settings` file (now one per session, `claude-<id>.json` in Canopy's
  run folder, removed when the session ends) adds a `statusLine` command beside the hooks. It runs Canopy's script,
  `canopy-statusline.sh`, written to the run folder at startup.
- **Forwarding:** the script sends the JSON to the hook socket (ADR 0006) in the background, wrapped as
  `{"canopy_status": …}` so it can't be taken for a hook, and discards any error. *Amended 2026-12-05 (sprint 2.1,
  P13):* beside `canopy_session`, Canopy's id for the session (ADR 0006, amended); usage follows the conversation the
  session holds. A missing socket never holds up
  the status line.
- **The user's own status line stays:** when a session starts, Canopy reads the `statusLine` key, read-only, from
  Claude Code's settings files in its order: the folder's `.claude/settings.local.json`, then
  `.claude/settings.json`, then the user's `settings.json` (in `$CLAUDE_CONFIG_DIR`, or `~/.claude`). The first file
  that has the key wins. Only that key is used; nothing else in those files is read or kept, and none is written.
  *Amended 2026-12-09 (T2-26):* one more key, `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, is read the same way, below.
  - Its command is passed to the script in `CANOPY_USER_STATUSLINE`. The script runs it with `sh -c` and the same
    input, and prints its output, so the terminal shows what it shows outside Canopy.
  - Its `padding` and `refreshInterval` go into Canopy's `statusLine`.
  - With no status line of the user's, nothing is printed.
- **Agent-neutral usage** (ADR 0004): the Claude adapter turns the JSON into Canopy's own `SessionUsage` (context %,
  estimated cost) and `PlanLimits` (each window's % used and reset time), and reports them through
  `SessionEvents.usage`. Main sends them to the window (`session:usage`, `app:limits`). An adapter that can't tell
  never calls it. *Amended 2026-12-08 (sprint 2.11):* the adapter also reads two more of the JSON's fields.
  - `context_window.total_input_tokens` gives the point where the session compacts on its own
    (`SessionUsage.compactPercent`). `used_percentage` is that count over the auto-compact window, so each report
    gives the window. A session compacts about 33k tokens below it (trial on 2.1.339; the docs' 367K of 400K), and
    the point is that as a % of the window. A `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` in the environment Canopy starts
    the session with lowers it. *Amended 2026-12-09 (T2-26):* so does one in the `env` of the same three settings
    files, read-only and in the same order, and only that key of `env`. A trial on 2.1.340 (no prompt) found a
    settings file's `env` beats the environment Claude Code is launched with, and the files merge key by key, the
    folder's local file over its project file; a number is taken as its string. So the first file whose `env` sets
    the key gives the session's value, even one outside 1–100 (no override then), and only with none does Canopy's
    launch environment count. The user's file wasn't in the trial, as a trial never writes it; it ranks below the
    folder's as for `statusLine`. Managed settings aren't read, as for `statusLine`.
  - `pr` (`number`, `url`, `review_state`, `kind`) is the open pull request for the session's branch, or a GitLab
    merge request (`SessionUsage.pullRequest`). The window gets the number, the kind and the state. The URL stays in
    main, which opens it in the browser when the window asks for the session's PR, only `http` or `https` as
    [ADR 0019](0019-links-and-drops-in-the-terminals.md) allows.
- **Shown:** each session's row and header show its context as a bar with its %, and its cost, once it has replied.
  The bottom of the sidebar shows the limits, each as a bar, dropping a window whose reset time has passed.
  *Amended 2026-12-05 (sprint 2.1):* each window shows the freshest report any session sent, not the latest. A
  session reports the limits as of its own last reply and re-sends them unchanged on a `refreshInterval` or a
  `/clear` (trial on 2.1.337), so the latest can be stale. Within a window usage only grows, and a new window resets
  later: the later reset time wins, then the higher %. Bars are blue under 75%, yellow up to 90% and red above, with the % always beside them. Nothing is saved:
  a closed row from an earlier run shows none. *Amended 2026-12-06 (sprint 2.8):* the rows still show nothing for an
  earlier run, but each report's increase in cost is now saved as daily totals for the Usage view
  ([ADR 0017](0017-usage-over-time.md)), with the conversation it counts for (`SessionUsage.conversationId`).
  *Amended 2026-12-08 (sprint 2.11):* the cost leaves the rows and stays in the header. The rows' and the header's
  context bars have a tick at the compaction point, and its levels are read against the tick: yellow from 80% of the way to it, red from
  95%. A row with an open PR shows its badge.
- **The cost is labelled an estimate** at list price, not what a subscription bills.

## Alternatives considered

- **Read Claude Code's transcripts** (`~/.claude/projects/`) and count tokens. More of Claude Code's private files
  to read, a format that isn't documented, and no plan limits.
- **Run `/usage` or `/cost` in the session.** It would type into the user's conversation.
- **Call Anthropic's API for the limits.** A network call the user didn't ask for, and a credential Canopy would
  need (product rule: nothing leaves the machine).
- **Replace the user's status line with Canopy's.** Simpler, but it takes away something the user set up (maintainer,
  2026-12-05).
- **Read the user's status line once at Canopy's start.** Project settings differ per folder, so it's read per
  session.

## Consequences

- Canopy now reads one more key of Claude Code's files: `statusLine`, in three settings files. CLAUDE.md's product
  rule lists it. Settings are still never modified. *Since T2-26* it also reads `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`
  in the same files, and the rule lists that too.
- The status line JSON's shape is a dependency, as hooks are. If a release renames a field, the usage lines go
  blank; the state lights don't depend on it. The fake `claude` in `e2e/` replays the measured JSON, and the trial is
  quick to repeat after an upgrade (sprint 2.1 Log). *Since sprint 2.7,* `pnpm e1 checks` repeats it
  (`statusline-shape`, `statusline-replaces`, `statusline-refresh`; since sprint 2.8 also `statusline-cost-switch`
  and `statusline-cost-resume`, for how the cost moves on `/clear`, `/resume`, `--resume` and `/compact`; since
  sprint 2.11 `statusline-pr` and `autocompact-point`; since T2-26 `settings-env`). Its first run on 2.1.337 also found that
  the plan's limits now come before the first reply, from the second report at start, and that a report can come
  mid-turn with a cost but no context yet. Neither changes what Canopy shows: limits show as soon as they come, and
  a session's context bar waits for a number.
- A user's status line runs in `sh -c` instead of Claude Code's own shell. A command that relies on something only
  Claude Code's shell sets up may behave differently; the trial's ran unchanged.
- A setting changed while a session runs takes effect at its next start, not at once as in Claude Code.
- A session whose user status line is slow still sends its usage first, so Canopy's lines don't wait on it.
