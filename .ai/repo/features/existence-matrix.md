---
schema: feature/v1
id: existence-matrix
kind: feature
title: Every feature shows whether it really exists, cell by cell, with its evidence
short_title: Existence matrix
headline: Does it really exist? For every feature, its tests, documents, build, explanation, landing card, API, MCP tool and production check, derived and linked.
summary: scripts/existence.mjs derives a matrix of evidence columns for every feature record from the repository and the build; scripts/gates/existence.mjs refuses a new gap and a baseline that grows; the project page shows the matrix, filterable and deep-linked, and docs/existence.md carries it.
status: stable
weight: 15
domain: project
rules: [project.existence-matrix, project.e2e-covers-ui, project.readme-derived]
docs: [docs/existence.md, README.md]
related: [landing, release-train]
tags: [existence, gates, docs, api, mcp]
---

## What it does

`scripts/existence.mjs` reads every record of `.ai/repo/features` and judges each column
(unit tests, e2e specs, documents, the build, an explanation at the place it opens, the landing,
the static API, the MCP registry and the production suite) by rules written in its `JUDGES`.
The gate `scripts/gates/existence.mjs` keeps the gaps of the day it came in a baseline that only
shrinks. The project page renders the matrix (`src/landing/existence.ts`) and filters it in the
browser (`src/landing/existence-view.ts`); `tests/unit/existence.test.ts` and
`tests/e2e/existence.spec.ts` drive both.

## What it does not do

It judges presence, not quality: a spec that reaches a place is evidence that the place is
tested, not that every behaviour of it is. The coverage gate (`scripts/coverage.mjs`) judges lines.

## On the landing

- Opens: `projekt/#existence`
