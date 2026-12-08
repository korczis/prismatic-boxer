---
schema: feature/v1
id: analyses
kind: feature
title: The journal turned into analysis the person drives
short_title: Analyses
headline: Analýzy - trends per exercise, punch mix, grades, faults with their fixes, weekly load, personal bests, biomechanics and inferred insights, every chart, table row and best drilling to the trainings behind it and every insight leading to its trend or fix.
summary: src/store/analyses.ts derives every aggregate from the journal, EXERCISES, PUNCH_KINDS, GRADES, FAULTS and the biomechanics metric table; the #/analyza view draws them through the one ECharts layer with filters, drill-downs and the demo athlete's journal in the address.
status: stable
weight: 35
domain: analysis
rules: [project.viz-ergonomics, project.everything-interlinked, project.e2e-covers-ui, project.mobile-first, project.user-data-stays-local, project.new-code-tested]
docs: [docs/analyses.md]
adrs: [adr-0007, adr-0009]
related: [journal-history, glossary, biomechanics-hud, exercise-guides]
tags: [analyses, echarts, journal, demo]
---

## What it does

Each chart, tile, insight and best opens the trainings behind it; filters, measures and drills
live in the URL; a training saved in another tab updates the page; with an empty journal a
deterministic demo of the synthetic athlete streams in and is saved only on request. A session
drill leaves a `skeleton-replay` slot for the generic 3D component.

## What it does not do

It infers nothing the records do not hold: the person's own biomechanics appear only once a
training saves the kernel's summary, and it never sends the journal anywhere.

## On the landing

- Title: "Analýzy"
- Title (en): "Analyses"
- Line: "Trendy cviků, skladba úderů, známky, chyby s opravou, týdenní zátěž a osobní rekordy; každý graf vede k tréninkům za ním."
- Line (en): "Trends per exercise, punch mix, grades, faults with their fixes, weekly load and personal bests; every chart leads to the workouts behind it."
- Opens: `app/#/analyza?demo=1`
- Action: "Analýzy na ukázkovém deníku"
- Action (en): "Analyses on a demo journal"
