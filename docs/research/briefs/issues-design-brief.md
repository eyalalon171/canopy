# Issues in Plans — design brief

- **Produced by:** `/interview`, 2026-12-09, 2 rounds.
- **Subject:** the *Plans* view shows a repo's open GitHub or GitLab issues beside its plan, says which ones the plan
  already names, and turns one into a plan row through the workflow.
- **Seed:** the maintainer's note "Maybe we should also add GitHub issues to the Plan page?". The
  [plans brief](plans-design-brief.md)'s Deferred row "GitHub Issues as a plan source" was triggered by that ask.
- **Settles:** that Deferred row, as issues shown **beside** the plan, not as a plan source in place of the roadmap.
- **Next step:** `/sprint-plan 5.8 issues` with this brief as seed, queued before 5.4.

## Terrain (what is physically here)

- **Load-bearing, shipped:**
  - *Plans* reads a repo's plan in Canopy's format across its open branches (ADR 0018), turned on per repo with
    *Plan source* (ADR 0015).
  - *Start* and its typed prompt (sprints 5.2, 5.5): `/canopy:task start <id>` with the workflow plugin on,
    `/task start <id>` in a repo with its own `task` command, an uncut fallback otherwise; typed, never sent.
  - Links open only as ADR 0019 allows: `http` and `https` URLs go to the browser.
  - The PR badge on a card comes from Claude Code's status line (sprint 2.11); Canopy itself calls no network.
- **The product rule:** "Nothing leaves the user's machine. No telemetry, no network calls except those the user asks
  for (e.g. git push)." Reading issues is the first call Canopy would make on its own schedule.
- **How the plan names issues today:** a task row's *Source* cell carries `#<n>` (`/task add` links the issue there,
  `CLAUDE.md`: "Link the GitHub issue if there is one"), and a sprint file's front matter has `issues: [12, 15]`. Other
  cells cite pull requests the same way (`Done …, #28`), and GitHub numbers issues and pull requests from one
  sequence, so only those two places can be read as naming an issue.
- **The hosts' own CLIs:** `gh` (GitHub) and `glab` (GitLab, including self-hosted instances it's logged in to) list
  a repo's open issues as JSON with the user's own login. Canopy never needs a token.

## Decisions

1. **An *Issues* section in each repo's *Plans* view lists every open issue,** with a filter box: number, title,
   labels, assignee and age, one line each. A click opens the issue in the browser. The body isn't fetched.
2. **The plan and the issues point at each other:**
   - an issue the plan names shows where ("→ T2-17", "→ 2.11");
   - a task row whose *Source* names `#<n>`, and a sprint whose `issues:` lists it, show that issue's state (open or
     closed) and link to it.
3. **From an issue, *Add to plan*, never *Start*:** it types the workflow's add step into a session, as 5.5's rule
   picks the prompt: `/canopy:task add #<n>` with the plugin on, `/task add #<n>` in a repo with its own `task`
   command, else the issue's title and link. Typed, never sent. The row it adds is then started as any row is, which
   keeps "issues become roadmap rows only when the maintainer schedules them".
4. **GitHub and GitLab, both in the first version,** through `gh` and `glab`. The repo's `origin` remote picks the
   host. Canopy runs the CLI with fixed arguments, never through a shell, and never reads or stores a token. When the
   CLI is missing or not logged in to that host, the section says so and shows the command that fixes it.
5. **Off by default, turned on per repo:** a repo setting, *Issues*, beside *Plan source*. *Plans* suggests it for a
   repo whose remote is on GitHub or GitLab. Nothing is fetched for a repo until it's on.
6. **Freshness:** read when *Plans* opens, when the window regains focus, and every 5 minutes while *Plans* shows,
   plus a refresh button. Offline or on an error, the last list stays, marked with the time it was read.
7. **Issue text is shown as plain text,** never rendered as HTML or Markdown: in a public repo, strangers write it.

*Amended 2026-12-09 (sprint [5.8](../../sprints/phase-5/sprint-5.8-issues.md), maintainer):* the section sits at the
bottom of *Plans*, full width, below the columns; a repo with *Issues* on but no plan source gets no section for now
(5.9's *Start a plan* is its way in). Every host other than github.com reads with `glab`, which says when it has no
login there (decision 4). The last list is kept in memory only, not in Canopy's data. *Plans* offers *Issues* for a
repo on github.com or gitlab.com (decision 5): a self-hosted GitLab can't be told from its remote alone, and is turned
on in *Settings*. A named issue missing from the open list is read once with `issue view` (decision 2).
[ADR 0020](../../adr/0020-reading-issues.md) has the rest.

## Accepted defaults (stated with veto; not vetoed)

- A row names an issue only in its *Source* cell, and a sprint only in its `issues:` front matter, since other cells
  cite pull requests with the same `#<n>`. The plan format (`docs/plan-format.md`) says so.
- The host is detected from `origin` only; a repo with no `origin`, or one on another host, shows no section.
- The issues sprint runs before 5.4 and can run beside it: it shares nothing with the session API.

## Pre-registered criteria

| Step | Criterion | Pass |
|---|---|---|
| Issues | A GitHub repo with *Issues* on (trial, real `gh`) | Every open issue listed within 3 s of opening *Plans*, matching `gh issue list --state open` |
| Issues | A GitLab repo with *Issues* on (trial, real `glab`) | The same, matching `glab issue list` |
| Issues | A repo with *Issues* off | No `gh` or `glab` process started for it, in a test |
| Issues | The CLI missing, or not logged in to the host | The section says so and shows the command to fix it; no error dialog |
| Issues | Offline, after one good read | The last list stays, marked with its time |
| Issues | A task row whose *Source* names an open issue, then the issue closed | The row shows it closed within one refresh |
| Issues | An issue title with HTML and Markdown in it | Shown as the literal text |
| Issues | *Add to plan* with the plugin on | `/canopy:task add #<n>` typed in a session, not sent |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| An issue's body inside *Plans* | The maintainer opens issues in the browser just to read them more than a few times a week |
| Changing issues from Canopy (close, label, comment) | The maintainer asks |
| Open pull requests and merge requests in *Plans* | The maintainer asks; the card's PR badge covers a session's own |
| *Start* straight from an issue, with no row | Scheduling first proves to be friction in daily use |
| Issues as a plan source, for a repo with no roadmap | A repo that plans only in issues is added to Canopy |
| Other hosts (Bitbucket, Gitea, Azure DevOps) | A user asks |

## Touchpoints (what the build must change on purpose, not drift from)

- **`CLAUDE.md`, product rule** "Nothing leaves the user's machine": gains "and a repo's open issues, read through the
  user's own `gh` or `glab` once its *Issues* setting is on". **"Settings run only what ADR 0015 names"** gains `gh`
  and `glab` with fixed arguments.
- **A new ADR** for reading issues: running `gh` and `glab`, the host from `origin`, never a token, what's kept (the
  last list, in memory or in Canopy's data per ADR 0008), the refresh schedule.
- **ADR 0015, amended:** the per-repo *Issues* setting.
- **ADR 0018 and `docs/plan-format.md`:** a row names an issue in its *Source* cell; a sprint in `issues:`.
- **The plans brief:** its Deferred row "GitHub Issues as a plan source" is settled here; the rest of that row's
  idea (a plan source made of issues) stays deferred above.
- **The workflow** (`.claude/commands/task.md` and `plugin/skills/task/`): `/task add #<n>` reads the issue (title,
  body) through `gh` or `glab` and fills the row, its *Source* `#<n>`.

## Roadmap implications

One sprint in Phase 5, queued before 5.4:

| Sprint | Ships |
|---|---|
| 5.8 issues | The *Issues* setting; reading open issues through `gh` and `glab`; the section in *Plans* with its filter; the links both ways between rows and issues; *Add to plan*; the ADR; `/task add #<n>` filling a row from the issue |

**Done when:** the maintainer triages a repo's open issues from *Plans* and schedules one into the plan without
leaving Canopy.

## Success measures (after two weeks of use, pre-registered)

- Every issue the maintainer schedules in a repo with *Issues* on is added through *Add to plan*.
- No issue the plan names shows the wrong state for longer than one refresh.
- No error dialog from reading issues; problems show in the section only.
