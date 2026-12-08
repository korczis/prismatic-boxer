---
schema: feature/v1
id: entity-pages
kind: feature
title: A page for everything the app knows, derived from its own tables
short_title: Entity pages
headline: Stránky - every exercise, technique, fault, metric, threshold, plan, plan day, term, joint and training has its own page with its relations and the way back, and a live chart where something moves.
summary: src/entities/ turns each source table into a kind and each row into a page at #/k/<kind>/<id>; the relations between pages are derived from the code (an analyser's constants, a fault's angle, a technique's exercise), never typed, and every one is walkable both ways.
status: stable
weight: 26
domain: learning
rules: [project.everything-interlinked, project.viz-ergonomics, project.mobile-first, project.new-code-tested, project.e2e-covers-ui, project.readme-derived]
docs: [docs/entities.md, docs/architecture.md]
adrs: [adr-0010]
related: [library, glossary, exercise-guides, training-plans, boxing-techniques, biomechanics-hud, journal-history]
tags: [entities, pages, relations, charts, library]
---

## What it does

`src/entities/registry.ts` lists the kinds; each kind reads one table (the exercises of
`src/vision/types.ts`, `TECHNIQUES`, `FAULTS`, `METRICS`, the glossary groups, `plans.json`, the
journal, the joint groups, the body segments, the constants of `src/guides/sources.json`) and
`buildWorld` joins their rows into one relation graph with backlinks. One renderer
(`src/ui/entity.ts`) draws every page: the summary, sections folded open from the address
(`open=`), a live ECharts chart of the TS kernel twin where the synthetic athlete moves the metric, and of
the journal where it knows something (`m=`, `side=`, `max=`),
the 3D skeleton doing the movement (`t=`; a 2D figure without WebGL), related pages, backlinks, breadcrumbs and
the neighbours within the kind. `#/k` lists the kinds, `#/k/<kind>` searches one of them
(`q=`, `f=`). The kinds table with page and relation counts in `docs/entities.md` is generated.

## What it does not do

It writes no page by hand: a new row in a source table is a new page, and a relation nobody can
derive from the code is not shown. A training page exists only on the device whose journal holds
it.

## On the landing

- Title: "Stránka pro každou věc"
- Title (en): "A page for everything"
- Line: "Každý cvik, technika, chyba, veličina, práh, plán a trénink má vlastní stránku se vztahy, cestou zpět a živým grafem."
- Line (en): "Every exercise, technique, fault, measure, threshold, plan and workout has its own page, with its relations, the way back and a live chart."
- Opens: `app/#/k`
- Action: "Otevřít rejstřík"
- Action (en): "Open the index"
