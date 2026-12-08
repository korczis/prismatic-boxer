---
schema: feature/v1
id: training-plans
kind: feature
title: Training plans whose progress is read from the journal
short_title: Training plans
headline: Plans from a morning warm-up and a desk break to boxing rounds, each day with its own focus, run as guided routines and tick themselves off from the journal.
summary: A validated JSON catalogue of trainings with targets for each recognised exercise (every plan, its days and their totals are listed in docs/routine.md); a day runs through the routine engine and its journal record carries the plan and the day.
status: stable
weight: 25
domain: training
rules: [project.user-data-stays-local, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/routine.md]
adrs: [adr-0002]
related: [guided-routine, journal-history]
tags: [plans, routine, journal]
---

## What it does

`src/workout/plans.ts` loads `plans.json`, refuses an unknown exercise or a day without a focus,
builds a routine for each day and compares its journal records with the targets
(`tests/unit/plans.test.ts`). Each day names one thing to concentrate on, shown above its steps,
and no plan ends easier than it starts (a test holds both).

## What it does not do

It does not adapt targets to the person, and it keeps no state outside the journal.

## On the landing

- Title: "Tréninkové plány"
- Title (en): "Training plans"
- Line: "Plány od ranní rozcvičky a přestávky u stolu po boxerská kola; každý den se spustí jako sestava a odškrtne se z deníku."
- Line (en): "Plans from a morning warm-up and a desk break to boxing rounds; each day runs as a routine and ticks itself off from the journal."
- Opens: `app/#/plany`
- Action: "Vybrat plán"
- Action (en): "Pick a plan"
