# 0020 — Reading a repo's issues through `gh` and `glab`

- **Status:** Accepted
- **Date:** 2026-12-09
- **Sprint / PR:** [5.8](../sprints/phase-5/sprint-5.8-issues.md)

## Context

The [issues brief](../research/briefs/issues-design-brief.md) puts a repo's open GitHub or GitLab issues beside its
plan in *Plans*, linked both ways with the plan's rows, with *Add to plan* on each. Until now Canopy made no network
call of its own: the product rule is "nothing leaves the user's machine; no network calls except those the user asks
for". The PR badge on a card comes from Claude Code's status line (ADR 0011), not from Canopy. Reading issues is the
first call Canopy would make on a schedule of its own.

The hosts' own CLIs, `gh` and `glab`, list a repo's issues as JSON with the login the user already has, including on
a self-hosted GitLab. Canopy needs no token and no HTTP client of its own.

The P1 and P2 trials (sprint 5.8 Log, `gh` 2.106.1 and `glab` 1.131.0) measured what this rests on:

- both print issues as a JSON array; `glab` adds each issue's whole body, and gives at most 100 a page;
- run in a folder, `glab` picks the `upstream` remote over `origin`; `-R https://<host>/<path>` goes to that host, for
  both CLIs;
- `gh` logged out exits 4; `glab` prints its errors as JSON on stdout; with `-R`, a host `glab` has no login for
  answers `404 Not Found`, since a private project is hidden; unreachable, both say so in Go's words or `gh`'s own;
- `glab` checks for its own new version on a run, a call to gitlab.com, unless `GLAB_CHECK_UPDATE=false`;
- `gh` sends telemetry unless `GH_TELEMETRY=false`: on by default in gh 2.106 (`gh help environment`; T5-56);
- `gh issue view <n>` answers for pull requests too, from the same numbers.

## Decision

- **Off by default, per repo.** A repo's *Issues* setting, beside *Plan source*, kept in `repos.json` only when on
  ([ADR 0015](0015-settings.md), amended). Nothing runs for a repo with it off. *Plans* offers to turn it on for a repo
  whose `origin` is on github.com or gitlab.com, after reading the remote locally (`git remote get-url origin`).
- **The repo comes from `origin` only.** Canopy parses its URL (`https`, `ssh://` with a port, `git@host:path`) into a
  host and a path. Each path segment starts with a letter, digit or `_` and has only those, `.` and `-`, so nothing
  in it reads as an option or leaves the path. It passes the CLI an `https://<host>/<path>` it built, never the
  remote's text. A repo with no `origin`, or one that doesn't parse, has no section.
- **The host picks the CLI.** `github.com` reads with `gh`; every other host with `glab`, which says when it has no
  login there (maintainer, 2026-12-09). GitHub Enterprise and other hosts are deferred (brief).
- **Fixed arguments, never a shell, never a token.** Canopy runs, found on the login shell's PATH:
  - `gh issue list -R <url> --state open --limit 1000 --json number,title,labels,assignees,createdAt,url`;
  - `glab issue list -R <url> --output json --per-page 100 --page <n>`, up to 10 pages;
  - `gh issue view <n> -R <url> --json number,state,url` or `glab issue view <n> -R <url> --output json`, once for
    each issue the plan names that isn't in the open list.

  with Canopy's environment plus `GH_NO_UPDATE_NOTIFIER=1`, `GH_PROMPT_DISABLED=1`, `GH_TELEMETRY=false` (T5-56),
  `GLAB_CHECK_UPDATE=false`, `NO_COLOR=1` and `GIT_TERMINAL_PROMPT=0`, so neither CLI calls anywhere but the repo's
  host or waits on a prompt.
  Canopy never reads, stores or passes a token: each CLI uses its own login.
- **What's kept: in memory only** (maintainer, 2026-12-09). Of each issue, its number, title, labels, assignees,
  created time and an `https` page; the rest of the JSON, `glab`'s bodies included, is dropped. The last good list
  stays with its time through a failed read. A named issue's state (closed, a pull request, not found) is kept until
  the issue is in the open list again. Nothing about issues is written to disk.
- **When it reads:** as *Plans* opens, on a regained focus while it shows, every 5 minutes while it shows, and on the
  section's *Refresh*. Not while *Plans* is hidden or the window is in the background. A read is a call the user asked
  for by turning *Issues* on, which the brief allows.
- **Failures are states, not errors:** *missing* (with `brew install gh` or the CLI's page), *logged out* (with
  `gh auth login` or `glab auth login --hostname <host>`), *offline*, or the CLI's own words. None opens a dialog.
- **What the window gets and does.** It gets the parsed issues and names a repo and a number, never a command, host
  or URL. A click opens the page main read for that number, checked as ADR 0019 checks a link (`http` or `https`).
  Titles show as plain text: in a public repo, strangers write them.
- **What the plan names.** A task's `Source` cell and a sprint file's `issues:` ([ADR 0018](0018-plan-format.md),
  noted 2026-12-09).
- **_Add to plan_ types, never sends.** A session in the repo's folder, with `/canopy:task add #<n>` (plugin on),
  `/task add #<n>` (the folder's own `task`), or the issue's title and link with control characters removed, so a
  title can't send itself.
- `pnpm e1 checks` re-measures the CLIs' output after an upgrade (`issues-cli`).

- *Amended 2026-12-10 (sprint [5.11](../sprints/phase-5/sprint-5.11-session-actions.md), maintainer):* **a merged
  pull request, for `remove_worktree`.** When a branch's head isn't in `origin/<default>` (a squash or rebase merge),
  Canopy asks the same CLI, for a repo with *Issues* on only, with the same environment and `-R` URL:
  `gh pr list -R <url> --head <branch> --state merged --json number,headRefOid,baseRefName -L 20`, or
  `glab mr list -R <url> --source-branch <branch> --merged -F json -P 20`. The branch counts as merged only when one
  merged into the default branch at the branch's head (`headRefOid`, or `glab`'s `sha`, with `target_branch`). A
  failed or unreadable answer counts as not merged, and the refusal says why. Nothing of it is kept. `glab`'s fields
  are from GitLab's API reference; only `gh` was tried live.
- *Amended 2026-12-17 (sprint [7.4](../sprints/phase-7/sprint-7.4-full-auto.md), [ADR 0024](0024-merge-trains.md) amended):* **a full-auto
  batch's merge.** For a repo with *Issues* on only, with the same environment and `-R` URL, its lead's `merge` runs,
  per car: `gh pr list --head <branch> --state open --json number,headRefOid,isDraft,mergeable -L 5`, `gh pr ready <n>`
  for a draft, `gh pr merge <n> --merge --match-head-commit <sha>` and `gh pr view <n> --json state`; or `glab mr list
  --source-branch <branch> -F json -P 5`, `glab mr update <iid> --ready`, `glab mr merge <iid> --sha <sha>
  --auto-merge=false --yes` and `glab mr view <iid> -F json`. Fixed arguments; exit codes and fields are read, never
  the text. The user's choice of *Full-auto* at the batch's start is what allows them. `gh`'s were trialled in a
  throwaway repo (sprint 7.4, P1 (a)); `pnpm e1 checks`' `gh-merge-flags` re-reads each flag and field from the
  installed CLIs' help.

## Alternatives considered

- **Canopy's own HTTP client for the GitHub and GitLab APIs** — no CLI to install, but Canopy would have to get, keep
  and protect a token for each host, which the brief rules out. The CLIs already hold the user's logins.
- **Running the CLI in the repo's folder and letting it find the repo** — no URL to build, and `glab`'s message for a
  host it has no login for is clearer. But `glab` reads `upstream` before `origin`, so a fork would show its parent's
  issues, against the brief's "`origin` picks the host".
- **Keeping the last list on disk** (ADR 0008) — it would show after a restart while offline, but strangers' titles
  would be stored, in a new versioned file, for little gain.
- **Treating an issue missing from the open list as closed** — no extra call, but a pull request's number or a typo in
  a `Source` cell would show as a closed issue with no link.
- **Polling while the window is in the background** — fresher on return, but a call nobody is looking at. A regained
  focus reads at once.

## Consequences

- `CLAUDE.md`'s product rules name the read: what leaves the machine and what runs (`gh` and `glab` with fixed
  arguments).
- A new CLI version that changes its JSON or its errors breaks the section until the parsing follows. `pnpm e1 checks
  --only issues-cli` catches it after an upgrade.
- A repo with more than 1,000 open issues shows the newest 1,000 and says so; `cli/cli`'s 1,000 took 11.5 s.
- Each refresh of a repo whose plan names closed issues costs no more than the list read, after their first lookup.
- Revisit for another host (Bitbucket, Gitea, GitHub Enterprise), issue bodies in the window, or writing to issues:
  each is in the brief's Deferred pile with its trigger.
