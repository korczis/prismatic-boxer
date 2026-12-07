---
schema: adr/v1
id: adr-0010
kind: adr
title: Documentation is derived from the repository and refused in CI when stale
status: accepted
date: 2026-12-07
tags:
  - docs
provenance:
  origin: extracted
  derived_from:
    - file:scripts/readme.mjs
---

# 10. Documentation is derived from the repository and refused in CI when stale

## Context

The owner's order of 2026-12-04: published Markdown is derived and top-notch, with figures
rendered at build time from repository data and a check in CI that refuses a stale one.
Before it, the README stated counts, constants and module lists that moved with every change,
and the figures were screenshots nobody could reproduce.

## Decision

- `scripts/readme.mjs` writes every figure under `docs/img/` and every region between
  `boxer:derived` markers in `README.md` and `docs/*.md`. It loads the app's own TypeScript
  through Vite's SSR loader, so the numbers come from the code that runs: the demo athlete
  through the real analysers, the control routine through the real engine, the module graph
  parsed from `src/`, the rules and gates read from `.ai/` and `.github/workflows/`.
- ECharts renders SVG on the server; Cytoscape lays out the module graph; D3 draws the body map;
  p5.js and Chart.js render rasters in Chromium. Mermaid diagrams are native Markdown.
- `yarn readme:check` (CI step "README and docs are derived") refuses any SVG or region that
  differs from what the generator would write. Rasters must exist but are not compared byte for
  byte, because they differ by pixels between platforms.
- `tests/unit/readme.test.ts` runs the generator's pieces. Rule `project.readme-derived`.

## Alternatives rejected

- Hand-written tables reviewed by eye: they went stale within a day.
- Live widgets in Markdown: GitHub runs no script in a README, so a figure is an SVG or PNG.

## Consequences

- Prose lives outside the markers and is written by hand; a number inside prose that the data
  could give is a defect.
- A new folder under `src/`, a storage key or a package without a stated purpose stops the
  generator until it is described (`FOLDERS`, `KEYS`, the stack table).
