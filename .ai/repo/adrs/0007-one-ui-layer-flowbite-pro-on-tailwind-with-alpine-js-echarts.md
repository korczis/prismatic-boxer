---
schema: adr/v1
id: adr-0007
kind: adr
title: One UI layer: Flowbite Pro on Tailwind with Alpine.js; ECharts for charts, p5 for the athlete
status: accepted
date: 2026-12-07
tags:
  - ui
  - viz
provenance:
  origin: extracted
  derived_from:
    - file:package.json
---

# 7. One UI layer: Flowbite Pro on Tailwind with Alpine.js; ECharts for charts, p5 for the athlete

## Context

The owner's standing order: every UI of every project is built on the owner's licensed Flowbite
Pro on Tailwind; charts go through one component layer, ECharts in an app, D3 for bespoke
layouts, p5 for generative art. BoxER has a training view, a HUD over the camera, history
charts, plans, guides and a landing page, all of which would drift into three styles without one
layer.

## Decision

- Every view is Flowbite Pro markup on Tailwind CSS 4 (`@tailwindcss/vite`), with Alpine.js for
  small reactive state (`src/ui/stores.ts`, `src/ui/settings.ts`, `src/landing/main.ts`). The
  Flowbite gate (`scripts/gates/flowbite.mjs`, rule `project.flowbite-gate`) checks it in CI from
  the tree alone.
- Charts in the app and on the landing go through one ECharts layer, `src/ui/charts.ts`
  (`ecInit`, `themeTokens`); the biomechanics live charts call it (`src/biomech/charts.ts`)
  rather than importing ECharts themselves. Rule `project.viz-ergonomics`.
- The landing's athlete is drawn by p5.js (`src/landing/p5.ts`, `hero.ts`).
- Chart.js, D3 and Cytoscape run only at build time, for the README and docs figures
  (`scripts/readme/`); none of them ships to the browser.
- The Pro source files are not committed; markup is adapted (licence).

## Alternatives rejected

- A component framework (React, Vue): the app is a handful of views over plain TypeScript
  modules, and a framework would be a second layer beside Flowbite.
- Chart.js or D3 in the app: two chart layers with two themes; ECharts covers line, bar,
  heatmap and gauge with one theme and handles large live series.

## Consequences

- A new view starts from a Flowbite Pro block; ad-hoc component styling is a defect the gate
  refuses.
- The light and dark themes are one set of tokens; contrast is checked by axe in the end-to-end
  suite (`@axe-core/playwright`).
