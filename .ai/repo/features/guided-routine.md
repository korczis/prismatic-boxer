---
schema: feature/v1
id: guided-routine
kind: feature
title: One guided routine, one journal record
short_title: Guided routine
headline: Točení rukama, Kliky and Shadowboxing as one live-guided routine with sound cues, gloves-first controls and one record at the end.
summary: The runner advances phases on its own clock with at most one cue per tick, waits for "ready" between exercises without counting it, restores after a reload and saves once under the run id; the accounting of the control routine is derived in docs/routine.md and asserted by the unit suite with hand-typed numbers.
status: stable
weight: 20
domain: training
rules: [project.new-code-tested, project.e2e-covers-ui]
docs: [docs/routine.md]
adrs: [adr-0002, adr-0008]
related: [camera-recognition, journal-history]
tags: [routine, timer, journal, accessibility]
---

## What it does

`buildProgram` and `Runner` (`src/workout/`) drive the phases; the draft survives a reload; the
journal refuses a second record for the same run.

## What it does not do

It does not time push-up work; the record says so (`workIncomplete`).

## On the landing

- Title: "Vedená sestava"
- Title (en): "Guided routine"
- Line: "Točení rukama, kliky a shadowbox jako jedna sestava se zvukovými signály, ovladatelná v rukavicích, s jedním záznamem na konci."
- Line (en): "Arm circles, push-ups and shadowboxing as one routine with sound cues, run with gloves on, saved as one record at the end."
- Opens: `app/#/trenink?mode=routine`
- Action: "Spustit sestavu"
- Action (en): "Start the routine"
