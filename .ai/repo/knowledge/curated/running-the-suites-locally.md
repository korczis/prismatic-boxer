---
schema: knowledge/v1
id: running-the-suites-locally
kind: knowledge
class: fact
title: "Running the end-to-end suite in a worktree: its own port, a root-based build, the pose specs alone"
description: "Before running Playwright locally, in a linked worktree, beside another checkout's preview server, or when a pose spec times out only locally."
status: verified
epistemics: observed
date: 2026-12-07
tags:
  - testing
  - playwright
  - worktrees
provenance:
  origin: authored
---

# Running the suites locally

## What is true

- The end-to-end suite tests the production build served by `vite preview`, not the dev server.
  The build must be made with `BASE=/` (the Pages build uses `/prismatic-boxer/`), or every
  asset 404s: `BASE=/ yarn build && yarn test:e2e`.
- `playwright.config.ts` reuses a running server outside CI. Two checkouts on the default port
  4173 would test each other's build, so a linked worktree sets its own: `PORT=4183 yarn test:e2e`.
- The specs that run the real pose model on a video (`framing`, `framing-close`,
  `biomech-camera`, `real-camera`, `ar-camera`) are the `pose` project with one worker. In parallel they
  starve each other and every other test of the processor, and fail on time, not on logic.
  `yarn test:e2e --project pose` runs them alone; `--project desktop --project mobile` skips them.
- `COVERAGE=1` turns on the V8 coverage that `scripts/coverage.mjs` reads; without it the
  new-code gate has nothing to judge. `yarn verify` sets it and runs the chain CI runs.
- `BASE_URL=https://korczis.github.io/prismatic-boxer/ yarn test:e2e` runs only the
  `production` project (`tests/e2e/prod.spec.ts`) against the live site.
- A real person's recording is opt-in: `BOXER_REAL_VIDEO` and `BOXER_REAL_LANDMARKS` must point
  outside the repository (ADR 0005).

## How to apply

Pick a free port per worktree, build with `BASE=/`, run the pose project alone when the machine
is busy, and read a pose spec's failure against the model's landmarks before loosening a timeout
(`recognition-tuned-on-a-model`).
