---
schema: feature/v1
id: library
kind: feature
title: One searchable shelf over exercises, plans, techniques and faults
short_title: Library
headline: Knihovna - every exercise, plan, technique, fault, metric, threshold and term on one shelf, searched without accents, each card leading to its own page.
summary: src/ui/library.ts builds the shelf from the entity world of src/entities/, so it describes nothing itself and every card is an entity page; the search and the chosen kind live in the address (#/knihovna?q=&kind=).
status: stable
weight: 27
domain: learning
rules: [project.everything-interlinked, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/app.md, docs/architecture.md, docs/glossary.md, docs/entities.md]
adrs: [adr-0010]
related: [entity-pages, glossary, exercise-guides, training-plans, boxing-techniques]
tags: [library, search, glossary, plans, guides]
---

## What it does

The shelf holds one item per page of the entity world (`src/entities/registry.ts`): exercises,
techniques, faults, metrics, constants, plans, plan days, terms and the rest, each shelf capped at
`SHELF` cards with a card that opens the kind's own index. `find` matches every word of the query with
case and accents ignored (`matches` in `src/ui/format.ts`). The overview links to it, since the
phone's bottom bar has no room (`tests/e2e/library.spec.ts`, `tests/unit/entities.test.ts`).

## What it does not do

It holds no text of its own and no item without a page; trainings stay off the shelf, since they
live in the journal of one device (`#/k/session` lists them there).

## On the landing

- Title: "Knihovna"
- Title (en): "Library"
- Line: "Cviky, plány, techniky, chyby, veličiny, prahy i pojmy na jedné polici; hledání bez diakritiky, každá karta vede na svou stránku."
- Line (en): "Exercises, plans, techniques, faults, measures, thresholds and terms on one shelf; search ignores accents and every card leads to its page."
- Opens: `app/#/knihovna`
- Action: "Otevřít knihovnu"
- Action (en): "Open the library"
