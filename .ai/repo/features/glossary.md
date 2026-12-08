---
schema: feature/v1
id: glossary
kind: feature
title: Every term the app uses, explained with its figure and its limits
short_title: Glossary
headline: Slovník - every technique, fault, metric, grade, rank and training term, with a figure drawn from the athlete and what the camera cannot tell apart.
summary: src/analysis/glossary.ts holds the entries; the app's #/slovnik view and docs/glossary.md are both generated from it, so the app and the documentation define each term once.
status: stable
weight: 40
domain: learning
rules: [project.everything-interlinked, project.readme-derived, project.e2e-covers-ui]
docs: [docs/glossary.md]
adrs: [adr-0010]
related: [boxing-techniques, exercise-guides]
tags: [glossary, docs]
---

## What it does

Each term a view shows links to its entry; each entry names the analyser and the constants
behind it and what the camera confuses it with.

## What it does not do

It defines nothing the code does not recognise: an entry comes from the analysers' own tables.

## On the landing

- Title: "Slovník"
- Title (en): "Glossary"
- Line: "Každá technika, chyba, veličina, známka i pojem tréninku, s obrázkem ze sportovce a s tím, co kamera nerozliší."
- Line (en): "Every technique, fault, measure, grade and training term, with a figure drawn from the athlete and what the camera cannot tell apart."
- Opens: `app/#/slovnik`
- Action: "Otevřít slovník"
- Action (en): "Open the glossary"
