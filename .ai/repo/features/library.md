---
schema: feature/v1
id: library
kind: feature
title: One searchable shelf over exercises, plans, techniques and faults
short_title: Library
headline: Knihovna - every exercise, plan, technique, fault, metric, grade and rank on one shelf, searched without accents, each card leading to its own page.
summary: src/ui/library.ts builds the shelf from the guides, the plan catalogue and the glossary, so it describes nothing itself; the search and the chosen kind live in the address (#/knihovna?q=&kind=).
status: stable
weight: 27
domain: training
rules: [project.everything-interlinked, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/app.md, docs/architecture.md, docs/glossary.md]
adrs: [adr-0010]
related: [glossary, exercise-guides, training-plans, boxing-techniques]
tags: [library, search, glossary, plans, guides]
---

## What it does

`LIBRARY` holds one item per exercise (`src/guides/catalogue.ts`), plan (`src/workout/plans.ts`)
and glossary entry (`src/analysis/glossary.ts`); `find` matches every word of the query with case
and accents ignored (`matches` in `src/ui/format.ts`, shared with the glossary). The overview
links to it, since the phone's bottom bar has no room (`tests/e2e/library.spec.ts`,
`tests/unit/library.test.ts`).

## What it does not do

It holds no text of its own and no item without a page: the biomechanics metrics, which live in
the training view's panels and have no address, are not on the shelf.
