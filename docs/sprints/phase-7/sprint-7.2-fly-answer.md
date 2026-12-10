---
sprint: "7.2"
phase: 7
title: Fly — answer every session in place
status: planned
planned: 2026-12-10
opened:
closed:
branch: sprint-7.2-fly-answer
base:
depends_on: ["7.1"]
touches:
  - src/main/fly/
  - src/main/agents/claude/
  - src/main/agents/adapter.ts
  - src/main/hook-listener.ts
  - src/main/pty-session.ts
  - src/main/sessions.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/fly.ts
  - src/preload/index.ts
  - src/renderer/src/FlyView.tsx
  - src/renderer/src/fly-view.ts
  - e2e/fake-agent/claude
  - e2e/fly.spec.ts
  - tools/e1-harness/
  - docs/adr/
  - docs/research/briefs/fly-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 7.2 — Fly — answer every session in place

- **Phase:** 7 — Fly
- **Artifact:** Fly's cards answer Claude's dialogs in place: a permission prompt with every choice the terminal
  offers, a question with its options and a typed answer, and a plan approval. Each kind is answered the way 7.1's
  trial decided. A *turn ended* card takes the next prompt. Every answer is matched to the request it was given for,
  and refused once that request is gone. Its own ADR and `pnpm e1 checks` cover it.
- **Goal:** the maintainer answers every session from Fly without looking for the session that waits (the Fly brief's
  *Done when*).
- **Seed:** the [Fly brief](../../research/briefs/fly-design-brief.md): decisions 4–6, its accepted defaults (the race
  rule, matching each answer to its request), its pre-registered criteria for 7.2, and its *Touchpoints*. 7.1's trial
  verdicts, written into the brief as a dated note.

### Decisions at planning (maintainer, 2026-12-10)

- **A question card offers a typed answer** beside its options, as the terminal does, if the trial shows the answer
  path carries free text (a hook's `updatedInput.answers`, or keys). If it doesn't, the card offers *Open* for a typed
  answer.
- **A prompt from a card is multi-line, at most 8 KiB.** Shift+Enter adds a line and Enter sends. It is typed into
  the session's terminal as one paste, as if typed there (brief, decision 5), the same cap as 5.11's `start_session`.

### How each kind is answered (from 7.1's trial; brief, decision 4)

This is filled at `/sprint-start` from the brief's dated note, one line per kind: a permission prompt, a question, a
plan approval. Each kind gets one of three:

- **a hook's answer:** where the hook's reply applies the choice and the terminal still shows the dialog while the
  hook waits;
- **measured keys:** where the hook can't wait but keys typed into the terminal can answer it, measured from the
  real `claude`;
- ***Open* only:** where neither works.

P2 and P3 below are written for both answering paths. `/sprint-start` keeps the one each kind needs and drops what no
kind uses.

## Plan

- [ ] **P1 Answers in the Claude adapter** (ADR 0004). The dialog kinds, the choices each offers and how each is
  answered (a hook's reply or keys) live in the adapter. Fly's queue in main names a card and a choice, and never
  builds a reply or a key itself. A kind the adapter doesn't recognise keeps *Open* only.
- [ ] **P2 A hook's answer, for each kind the trial passed by it:**
  - Canopy passes a synchronous hook for that kind. It waits for main's reply on the hook socket, and no other hook
    does (ADR 0006 amended).
  - The hook returns at once, with no decision, when Fly has nothing to say: Canopy isn't listening, or the session
    has no card for it.
  - The hook's timeout is set so that a wait ends with the dialog still answerable in the terminal (Open questions).
  - An answer typed in the terminal closes the dialog, and the hook's later reply is ignored, as the trial found.
- [ ] **P3 Measured keys, for each kind answered that way.** Canopy's hook returns at once, and Fly types the keys
  measured from the real `claude` for the choice. The sequences are cited in the adapter's comments, never invented
  ones (`CLAUDE.md`).
- [ ] **P4 Permission prompts: every choice** (brief, decision 6). The card offers allow, deny, and each "don't ask
  again" choice from `permission_suggestions`, with the scope the terminal shows. A lasting rule lands only where the
  terminal would put it. *Open* stays.
- [ ] **P5 Questions:** each question with its options. `multiSelect` allows several picks, and a typed answer is
  offered as in *Decisions at planning*. A card with several questions sends them all in one answer.
- [ ] **P6 Plan approvals:** the choices the terminal offers for `ExitPlanMode`, if the trial found an answer path.
  If not, *Open* only.
- [ ] **P7 A prompt from a *turn ended* card,** as in *Decisions at planning*. It reaches the session once, typed as a
  paste into its terminal, and the card leaves when the turn starts. It is refused if the session isn't waiting for a
  prompt any more (a turn started, or the session ended).
- [ ] **P8 The race rule** (brief, accepted defaults). Each answer carries the exact request it was given for, matched
  as T1-10 matches a `PermissionRequest` to its `PreToolUse` (the tool and its input). Main refuses an answer when:
  - the session's light has left *needs you*;
  - a different request now waits;
  - the card is gone.

  A refused answer is never typed or sent, and the card says why. Every answer and every refusal is a line in 7.1's
  feed.
- [ ] **P9 `CanopyApi`** (ADR 0007): `flyAnswer(cardId, request, choice)` and `flySendPrompt(cardId, text)`, each
  checked in main. The choice must be one the card offered, the typed text plain, and the prompt at most 8 KiB. The
  window names a card and a choice, never a key sequence or a hook reply.
- [ ] **P10 `pnpm e1 checks`:** a scenario for each kind answered in place, which answers it the shipped way and checks
  Claude got that choice. It is short Haiku turns in a session pinned by flags. After a Claude Code upgrade, a FAIL
  names the change before a user answers wrongly.
- [ ] **P11 Docs:**
  - A new ADR: answering sessions from the window. It covers which kinds are answered how, the measured keys or the
    hook's reply, the race rule, and what's refused.
  - ADR 0006 amended if a hook answers: the transport is two-way for that hook only.
  - ADR 0003 amended if the hooks Canopy passes change (a synchronous hook).
  - A dated note on the Fly brief.
  - `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: the adapter's answer for each kind and choice (a hook reply's JSON, or a key sequence), from the trial's
  fixtures; the race rule's refusals (light left *needs you*, a different request, the card gone); `flyAnswer`'s and
  `flySendPrompt`'s checks in main (a choice not offered, text over 8 KiB); the synchronous hook returning at once
  with no decision when main isn't listening
- [ ] e2e (`e2e/fly.spec.ts`, the fake `claude` replaying sequences measured in 7.1's trial and this sprint's, in the
  measured order):
  - **(brief)** an answer from Fly for each kind the trial passed closes the dialog with that choice, and the light
    leaves *needs you* within 3 s;
  - **(brief)** an answer in the terminal while Fly's card shows: the card leaves within 2 s, and a click on it after
    that is refused with nothing typed;
  - **(brief)** a prompt sent from a card reaches the session once, and the light is *working* within 2 s;
  - a "don't ask again" choice from a permission card;
  - a question card with `multiSelect` and a typed answer;
  - a prompt over 8 KiB is refused in the window and in main
- [ ] Each test of a fix is run once with the fix taken out, and fails (`CLAUDE.md`, sprint 2.12 retro); the race
  rule's e2e step is run that way
- [ ] **(brief)** `pnpm e1 checks` passes with P10's scenarios on the installed Claude Code. After a Claude Code
  upgrade, it gives a PASS, or a FAIL that names the change.

### Manual verification
- [ ] A check with the real `claude` in the hidden window (`CLAUDE.md`, sprint 2.4 retro): for each kind answered by
  keys, the keys land on the dialog and pick the choice, with the smallest turn that raises it.
- [ ] In a dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), the maintainer answers, from Fly only:
  - a permission prompt, "don't ask again" included;
  - a question;
  - a plan approval;
  - the next prompt after a turn ends.

  Each answer picks the choice clicked (the feed against the session).

## Parallel work

This sprint starts after 7.1 merges. By then the Phase 5 sprints planned beside 7.1 (5.14, 5.13, 5.12) may still be
open. They edit `src/main/index.ts`, `src/shared/api.ts`, `src/preload/index.ts`, `e2e/fake-agent/claude` and the
Claude adapter. Each keeps the others' blocks, and the order goes in with `merge_after` once on the branch (ADR 0023).
Phase 6's 6.3 phone-act carries this sprint's answers to the phone afterwards (Fly brief, decision 7).

## Open questions

- **Each kind's answer path** (P2, P3, P6): from 7.1's trial, filled in at `/sprint-start`.
- **The synchronous hook's timeout** (P2): Claude Code's default is 600 s, after which the hook's output is discarded.
  Should the hook give up sooner, or wait longer, so a card answered after a long wait still lands? This is decided
  from the trial's finding on (b).
- **The new ADR's number:** the next free one when it's written, since 5.11–5.14 may add ADRs first.

## Log

- 2026-12-10 — planned; seed: the [Fly brief](../../research/briefs/fly-design-brief.md) and the Execution queue's
  row 40; the maintainer's two choices at planning (above)

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
  ```yaml
  - action:
    target:
    change:
    rationale:
  ```
- **Next hint:**
