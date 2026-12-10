---
schema: feature/v1
id: analyser-lab
kind: feature
title: Every analyser replayed with its thresholds on sliders
short_title: Analyser laboratory
headline: Analyzátor - each exercise done well and with each fault, counted by its real analyser and drawn by its overlay, every threshold a slider that recounts the run, the tuning in the address.
summary: src/analyser/ runs the demo athlete through a coach fixed on one exercise and tuned from the page's address; src/ui/analyser.ts shows the overlay frame by frame, the count against the code's defaults, the faults, the events and an ECharts curve of the gauge's signal with its thresholds.
status: stable
weight: 25
domain: analysis
rules: [project.new-code-tested, project.e2e-covers-ui, project.viz-ergonomics, project.everything-interlinked, project.readme-derived]
docs: [docs/biomechanics.md]
adrs: []
related: [biomechanics-hud, exercise-guides, glossary]
tags: [analysers, overlay, echarts, thresholds, analyser]
---

## What it does

Shows how each analyser decides: the signal it counts from, the thresholds it applies, what it
counted and which faults it flagged, and what changes when a threshold moves.

## What it does not do

It changes nothing in the training: a tuning lives only in the laboratory's address, and the
coach of a real training always uses the constants in the code.

## On the landing

- Opens: `app/#/analyzator`
