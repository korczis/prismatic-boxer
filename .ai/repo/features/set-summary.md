---
schema: feature/v1
id: set-summary
kind: feature
title: After each set, what to fix, how the form changed and what to aim for
short_title: Set summary
headline: When a set ends, a card names the most important fix, the change in faults against the last session and the next target.
summary: Pure rules over the set just done and the journal (src/workout/summary.ts) pick the most frequent fault, compare fault rates with the last session of the exercise and raise the last clean set; a set the camera did not see well gets no trend, and a demo never becomes a person's target. The definitions are in docs/routine.md.
status: stable
weight: 22
domain: training
rules: [project.new-code-tested, project.e2e-covers-ui, project.mobile-first, project.user-data-stays-local]
docs: [docs/routine.md]
adrs: [adr-0002]
related: [guided-routine, camera-recognition, journal-history]
tags: [routine, coaching, progression, journal, workout]
---

## What it does

`src/workout/summary.ts` works over every exercise the coach counts, without naming any
(`tests/unit/summary.test.ts` replays sessions through the coach). `src/ui/summary.ts` shows the
card over the picture in the routine, a single exercise and the automatic mode
(`tests/e2e/summary.spec.ts`).

## What it does not do

It stores no targets and changes no setting or plan. It does not compare rep counts of single sets
across sessions, because the journal keeps totals.

## On the landing

- Opens: `app/#/trenink?mode=routine&src=demo&go=1`

## Existence

- api: not applicable, the card is computed from the set just done and the person's journal, which never leave the device (project.user-data-stays-local)
- mcp: not applicable, the card is computed from the person's own sets, which never leave the device; the MCP server holds nothing about a person
