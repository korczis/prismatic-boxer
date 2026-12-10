---
schema: knowledge/v1
id: ci-timing-and-production-checks
kind: knowledge
class: fact
title: "Why CI fails where local runs pass: worker-computed views, swallowed lost-chunk events, a missing kernel in the production job, one test per item"
description: "Before writing or fixing an end-to-end test that waits on the demo analyses, a lost chunk, the landing's live parts or a long sweep, or a production check that computes an expected value in Node."
status: verified
epistemics: observed
date: 2026-12-10
tags:
  - testing
  - playwright
  - ci
  - production
provenance:
  origin: authored
---

# CI timing and production checks

Learned in trains 10 to 12 (PRs #125, #129, #134) and the Pages run of #132; each line names
the run that showed it.

## What is true

- **The demo analyses are computed in workers** (`src/store/demo-client`, since #127). The page
  shows a computing card first; the banner, the filters and the six charts come only with the
  drawn demo. On a loaded runner that takes longer than Playwright's 5 s default, so every wait
  on what the demo draws carries a CI-sized limit (`demoDrawn` in `tests/e2e/analyses.spec.ts`,
  30 s), and a test checks the banner after the charts, not before (train 11, run 48380490571;
  #131 and #133 failed on the same waits).
- **A listener that stops `vite:preloadError` must judge whose chunk was lost.** The background
  layer (`src/ambient/index.ts`) held back every lost-chunk event while its sketch loaded, so a
  view whose chunk a deploy removed showed "view lost" instead of the app's reload into the new
  version (`reloadOnLostChunk`, `src/pwa/register.ts`). Only the sketch's own chunks
  (`sketch-*`, `p5-*`) are held back now. On a fast machine the view's chunk fails before the
  sketch is asked for, so the defect showed only on slow runners (`update.spec.ts:172`, failing
  for days); its test forces the slow order by holding the history 404 until the sketch is
  requested, and fails without the fix.
- **A production check that computes the expected value in Node needs the kernel production
  serves.** The method replay check runs `runReplay` in Node, which reads
  `public/wasm/boxer_kernel.wasm`; the Verify production job builds nothing, so it failed with
  ENOENT (Pages run 48423744232). The job downloads `wasm/boxer_kernel.wasm` from the deployed
  site first, so the check judges the deployed kernel.
- **One test per item, each with its own budget.** A test that loops over every route or page
  with one timeout runs past it as soon as the app grows or the runner is loaded: the axe scan
  of ten pages (train 10, run 48336218641) and the card links of every route (#73, run
  48413617004, past 3 min). Split them per item; a serial group's last test can still judge the
  whole (cards: "the routes held cards at all").
- **A coverage gate counts lines no test ran, including the couplings between two controls.**
  #99's raw-pose switch turned the HUD on, and the HUD switch turned it off; no test pressed them
  in that order, and the gate refused 8 lines (train 11). The test clicks the switches' labels,
  because their inputs are `sr-only` and Playwright cannot click them.
- **The pose runner is slower in CI.** It delivered 1.3 poses/s against the 1.5 the desk film's
  margin assumed; `framing.spec.ts` judges recognition down to the 1.2 that
  `tests/unit/low-frame-rate.test.ts` proves.
- **The end-to-end step is the deploy's long pole.** It took 48.5 min on the Pages run of
  bcd31589, more after #132 added every route in both languages; a deploy then passes an hour.
  Sharding it (`ci/shard-e2e`) is the remedy, not a longer job timeout.
- **Integration trains under a strict up-to-date check.** Every landing makes the other open
  PRs BEHIND, and each update restarts a full CI run, so PRs land in trains: one branch that
  merges several, fixed inside the train, merged with `--match-head-commit <full sha>`; merging
  the train closes its members.
