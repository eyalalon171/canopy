---
name: commit-message
description: Draft a commit message for the staged changes in the repo's own commit format, after scanning them for secrets and personal data. Drafts only — commits when the user asks.
argument-hint: "[optional extra context or framing]"
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*)
---

# Commit message draft

Draft a commit message for the currently staged changes. This skill runs no `git commit`, `git add`, `git restore`
or `git push`. If the user then says to commit, commit with the drafted message **written to a file and passed with
`git commit -F <file>`**: a body built in the shell, such as `$'\n'` inside double quotes, can end up in the title.

First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md`: the commit format is one of the repo's own rules.

## Process

1. `git diff --staged --name-status` — the staged files. Empty → report "no staged changes" and stop.
2. `git diff --staged` — the full diff.
3. `git log --oneline -10` — the repo's style.
4. **Scan the staged content first** (Rules below). Any hit → flag it loudly at the top, before the draft, with file
   and line, and recommend unstaging it.
5. Understand the change: scope, intent, which files carry it. If `$ARGUMENTS` adds context, weight the message
   toward it.
6. Pick a prefix (below) and draft the message in the format below. **Present it.**

## Message format

Unless the repo says otherwise:

```
<prefix>: <concise summary in imperative present tense>

- <imperative-present-tense bullet>
- <another bullet, optional for trivial changes>

<any trailer the repo or the harness asks for, such as Co-Authored-By>
```

The first line is what `git log --oneline` shows — keep it scannable, soft cap ~72 characters. Bullets explain the
non-obvious *what* and, where useful, *why*. Omit them for trivial changes.

## Prefixes

The repo's own list wins (`CONTRIBUTING.md`, the repo's instructions, or the style `git log` shows). Without one, use
conventional prefixes for code (`feat:` · `fix:` · `refactor:` · `test:` · `docs:` · `chore:`) and the plan prefixes
from the conventions for the plan itself (`sprint <id> plan|open|close:` for a sprint file and its rows, `roadmap:`
or `task:` for task rows). Within a sprint branch, use the topic prefix; `sprint <id> …:` is for commits about the
sprint file itself. Don't invent prefixes without raising it. If the change spans prefixes that don't fold into one,
propose splitting the commit.

## Rules

- **Flag anything that shouldn't be published**, the more so when the repo is public:
  - **Secrets:** files `.env`, `.env.*`, `credentials.json`, `id_rsa`, `id_ed25519`, `*.pem`, `*.p12`; `sk-ant-…`,
    `sk-` + 20+ alphanumerics, `AKIA` + 16+, `ghp_` / `ghs_` / `gho_` / `ghu_` / `ghr_`, `AIzaSy`, `xox[baprs]-`;
    any 20+ character hex or base64 blob assigned to a name containing `key`, `token`, `secret` or `password`.
  - **Personal data:** email addresses, phone numbers, absolute home-directory paths (`/Users/<name>/`,
    `/home/<name>/`), names of private projects or repos.
  - **Third-party code:** a large pasted block that looks copied from another project — check its licence against
    what the repo allows.
- Bullets are direct and factual, imperative present tense ("Add X", "Fix Y"). No "Files changed" block.

Arguments: $ARGUMENTS
