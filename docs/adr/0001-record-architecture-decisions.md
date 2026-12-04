# 0001 — Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-04
- **Sprint / PR:** 0.1 foundation

## Context

Canopy is public and expects contributors who weren't in the room when it was designed. Decisions made in sessions
and briefs are invisible to them unless written down where the code lives, and an undocumented decision tends to be
silently reversed.

## Decision

Hard-to-reverse and cross-cutting technical decisions are recorded as ADRs in `docs/adr/`, following the process in
[`README.md`](README.md). Product-level decisions stay in design briefs (`docs/research/briefs/`); an ADR points to
the brief decision it implements.

## Alternatives considered

- **Decisions only in the brief** — the brief is written once per interview; it doesn't track how decisions evolve
  during the build.
- **Decisions in issues or PR descriptions** — scattered and hard to find later.

## Consequences

A small writing cost per decision. Sprint close checks for decisions made without an ADR. Reversing a decision means
writing a superseding ADR, which makes the change deliberate.
