---
schema: adr/v1
id: adr-0009
kind: adr
title: One metric table declares every biomechanical measure, and every surface is generated from it
status: accepted
date: 2026-12-07
tags:
  - biomech
provenance:
  origin: extracted
  derived_from:
    - file:src/biomech/metrics.ts
    - commit:58cf605
---

# 9. One metric table declares every biomechanical measure, and every surface is generated from it

## Context

The biomechanics layer shows speeds, angles, energy, sway and rep tempo in four places: the
overlay on the camera, the live charts, the developer panel and the in-app help, plus
`docs/biomechanics.md`. Written separately they drifted: a metric with a formula in the docs
and another in the panel. On 2026-12-07 several numbers turned out not to be measurable from a
phone camera at all (a 5 Hz low-pass punch speed, peak power, the elbow lead), and they had to
leave every surface at once (commit `58cf605`).

## Decision

`src/biomech/metrics.ts` holds one table: every metric with what it is, where its value comes
from, its unit, the joints it needs, whether it is an estimate, where the overlay draws it,
which chart plots it, and the formula written from the kernel's own constants. The HUD, the live
charts, the developer panel, the in-app help and the metric tables of `docs/biomechanics.md`
(through `scripts/readme/biomech.mjs`) are generated from it. Adding or removing a metric is one
row.

A metric ships with a movement of known value: `tests/unit/strokes.test.ts` drives punches of a
known speed, the kinetic chain, sway and push-ups of a known work at 25, 30 and 60 fps, and both
kernels (Rust and TypeScript) must read them back.

## Alternatives rejected

- Per-surface definitions: every change touched five files, and the docs went stale first.
- Keeping estimates the camera cannot support, labelled as approximate: a number on the screen
  is read as measured however it is labelled.

## Consequences

- A metric the table does not hold cannot be shown anywhere.
- Hidden joints set no record, burn no energy and widen no range of motion: each metric names
  the joints it needs and is silent without them.
