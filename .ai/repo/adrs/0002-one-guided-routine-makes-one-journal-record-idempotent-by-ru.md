---
schema: adr/v1
id: adr-0002
kind: adr
title: One guided routine makes one journal record, idempotent by run id
status: accepted
date: 2026-12-06
tags:
  - routine
  - journal
provenance:
  origin: authored
---

# 2. One guided routine makes one journal record, idempotent by run id

## Context

The owner's SIG-NIHL brief (2026-12-06): one routine Točení rukama → Kliky → Shadowboxing,
guided live, ends in one journal record; a lost save response must not create a second record;
a reload in the middle of work, rest, the ready wait or the final save must restore the run;
the control routine adds up to 900 s of measured work, 285 s of measured rest, 20 reps and 8
sets, with countdowns, ready waits and the rest after the last round excluded.

## Decision

- `buildProgram` (`src/workout/program.ts`) turns a routine into phases; `Runner`
  (`src/workout/runner.ts`) advances them on an injected clock, returns at most one cue per
  tick, counts paused time and ready waits as nothing, and confirms an open-ended phase once by
  its index.
- The run's state is a serialisable draft saved on every change (`src/workout/draft.ts`).
- The journal (`src/store/journal.ts`) saves a session under the run id: the same id with the
  same content hash is a duplicate, a different content is a conflict the person resolves.
- The accounting is tested with numbers typed by hand from the owner's table, never computed by
  the code under test (`tests/unit/workout.test.ts`).

## Alternatives rejected

- One record per exercise: three records for one visit to the gym, the weekly goal counts days
  and the history would show a training as three.
- Saving at every phase: a half-finished routine would appear in the journal before the person
  confirms it.

## Consequences

- Untimed push-up work makes `workIncomplete` true: the 900 s is a lower bound of the visit,
  never its length.
- A conflict is surfaced, not merged silently.
