---
schema: feature/v1
id: readme-figures
kind: feature
title: README and docs figures computed by the code they describe
short_title: README figures
headline: Every figure in the README and docs is rendered from the repository - the engine, the analysers, the import graph - and CI refuses a stale one.
summary: scripts/readme.mjs renders ECharts SVG, Cytoscape and D3 figures byte-stably, p5.js and Chart.js figures as PNG, plus native Mermaid, and rewrites the README's derived regions; --check runs in CI.
status: stable
weight: 20
domain: project
rules: [project.readme-derived, project.everything-interlinked]
docs: [docs/testing.md, README.md]
adrs: [adr-0010]
related: [landing]
tags: [readme, docs, echarts, cytoscape, d3, p5, chartjs, mermaid]
---

## What it does

It makes the README a page a reader can trust: each number and figure comes from running the
code, and a change that alters them without regenerating them fails CI. The generator also
refuses a count typed into a feature record (`featureCounts` in `scripts/readme/pages.mjs`): a
number belongs on a page it derives, such as the plan catalogue in `docs/routine.md`.

## What it does not do

GitHub runs no script in Markdown, so the figures are files, not live widgets; the live versions
are on the landing page.

## On the landing

- Title: "Odvozené obrázky"
- Title (en): "Derived figures"
- Line: "Každý obrázek v README a dokumentaci se kreslí z repozitáře; CI odmítne zastaralý."
- Line (en): "Every figure in the README and the docs is drawn from the repository, and CI refuses a stale one."
- Opens: `projekt/#f-readme-figures`
- Action: "Záznam funkce"
- Action (en): "Feature record"
