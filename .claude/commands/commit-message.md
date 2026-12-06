---
description: Draft a commit message for the staged changes, after scanning them for secrets and personal data. Drafts only — commits when the maintainer asks.
argument-hint: "[optional extra context or framing]"
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*)
---

# Commit message draft

Draft a commit message for the currently staged changes. This command runs no `git commit`, `git add`, `git restore`
or `git push`. If the maintainer then says to commit, commit with the drafted message, **written to a file and passed
with `git commit -F <file>`** (maintainer, 2026-12-06, sprint 2.4 retro): a body built in the shell, such as `$'\n'`
inside double quotes, ran into the title of three commits.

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

```
<prefix>: <concise summary in imperative present tense>

- <imperative-present-tense bullet>
- <another bullet, optional for trivial changes>

<the Co-Authored-By line the harness specifies>
```

The first line is what `git log --oneline` shows — keep it scannable, soft cap ~72 chars.
Bullets explain the non-obvious *what* and, where useful, *why*. Omit them for trivial changes.

## Prefixes

The list in `CONTRIBUTING.md` → *Commit messages*: `feat:` · `fix:` · `refactor:` · `test:` · `docs:` · `adr NNNN:`
· `roadmap:` · `sprint <id> open|plan|close|amend:` · `brief:` · `meta:` · `chore:`. Within a sprint branch, use the
topic prefix; `sprint <id> …:` is for commits about the sprint file itself. Don't invent prefixes without raising it.
If the change spans prefixes that don't fold into one, propose splitting the commit.

## Rules

- **The repo is public.** Flag anything that shouldn't be published:
  - **Secrets:** files `.env`, `.env.*`, `credentials.json`, `id_rsa`, `id_ed25519`, `*.pem`, `*.p12`; `sk-ant-…`,
    `sk-` + 20+ alphanumerics, `AKIA` + 16+, `ghp_` / `ghs_` / `gho_` / `ghu_` / `ghr_`, `AIzaSy`, `xox[baprs]-`; any
    20+ char hex or base64 blob assigned to a name containing `key`, `token`, `secret` or `password`.
  - **Personal data:** email addresses, phone numbers, absolute home-directory paths (`/Users/<name>/`,
    `/home/<name>/`), names of the maintainer's private projects or repos.
  - **Third-party code:** a large pasted block that looks copied from another project — check its license
    (`CLAUDE.md` → *Product rules*).
- Bullets are direct and factual, imperative present tense ("Add X", "Fix Y"). No "Files changed" block.

Arguments: $ARGUMENTS
