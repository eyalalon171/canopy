---
name: interview
description: Structured design interview before decision-dense work — recon, unknown-unknowns first, rounds of at most 4 questions, then a written brief that seeds /canopy:sprint-plan, /canopy:sprint-start or, in a repo with no plan yet, /canopy:plan-init.
argument-hint: "[topic or sprint id]"
disable-model-invocation: true
---

Interview the user to shape a decision-dense piece of work *before* planning or building it. The output is a written
brief in the repo's briefs folder (by default `docs/research/briefs/`) that seeds `/canopy:sprint-plan` or
`/canopy:sprint-start` (or a task directly), or `/canopy:plan-init` in a repo with no plan yet.

First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` and follow it.

**When to use:** the work is decision-dense — an unfamiliar domain, several open design forks, it touches or reverses
recorded decisions, it is hard to undo, or the user says "I want to discuss this first". The gate is decision
density, not size.

**When NOT to use:** work whose answers already live in the roadmap, a decision record, a brief or a sprint file, or
an obvious one-off. An interview that asks what the files already answer is ceremony — decline and say why.

**Cost note:** each round costs the user real answers. Keep rounds tight; don't pad.

## Steps

1. **Scope the subject.** From `$ARGUMENTS` or by asking: what is being shaped, and what is already decided? Restate
   it in one or two sentences.

2. **Recon first — informed-fresh, not amnesiac-fresh.** Before asking anything, read what bears on it: the repo's
   own rules, any product brief, the roadmap, related decision records, sprint files and code, open issues on the
   topic (`gh issue list --search`), and how comparable tools solve it. Research the domain on the web when it is
   unfamiliar. Treat earlier conclusions as raw material — **requirements kept, mechanisms re-derivable** — but name
   what is **physically load-bearing** (shipped code, a published format, a decision other work builds on) so the
   fresh look knows its terrain.

3. **Open with unknown-unknowns — BEFORE any questions.** Present:
   - the separate decisions hiding inside the one-line ask (they often have very different costs);
   - what a domain expert would ask that the user hasn't;
   - typical failure modes and hidden costs (maintenance, platform gaps, licensing, lock-in, upstream changes);
   - what "good" looks like and how it would be measured.

   Teaching the domain before presenting choices is welcome, not patronizing.

4. **Interview in rounds — at most ~4 questions per round.** Each round's answers shape the next; never fire the
   whole list at once. Sketch the round plan up front (a typical arc: intent and success → trust and safety
   boundary → architecture → scope → evaluation → sequencing — adapt it). For each question say *why it matters*.

5. **Recommend with veto for defaults; real questions only for real forks.** Where a sane default exists, state it
   with the reasoning and let the user veto. Where the framing looks off, push back with reasons. Honest trade-offs,
   stated costs, no overselling.

6. **Pre-register how evidence will decide, before it exists.** Anything decided later by evidence (a spike, a
   benchmark, a trial period) gets its pass/fail criteria written during the interview, so the verdict can't be
   fitted after the fact. A failed criterion triggers diagnosis and discussion, not automatic abandonment.

7. **Write the brief — the interview isn't done until this file exists.**
   `<briefs folder>/<topic>-design-brief.md`: terrain, numbered decisions, accepted defaults, the deferred pile (each
   item with a *named trigger* — no silent drops), pre-registered criteria, touchpoints (decision records, rules in
   the repo's instructions and roadmap rows the work must change on purpose rather than drift from), roadmap
   implications, success measures. No personal data in it when the repo is public. Don't commit unless the user asks.

8. **Hand off.** Point at the next step (`/canopy:sprint-plan` or `/canopy:sprint-start` with the brief as seed, or
   `/canopy:task`; in a repo with no plan yet (*Where the plan is* in `conventions.md`), `/canopy:plan-init`, which
   drafts one from the brief) and say whether the brief is committed. When `/canopy:plan-init` is running this
   interview, skip the hand-off and go back to its steps.

Arguments: $ARGUMENTS
