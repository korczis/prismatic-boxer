---
schema: adr/v1
id: adr-0006
kind: adr
title: A static site on GitHub Pages: the deployed artefact is the one CI tested, and production is checked in a browser
status: accepted
date: 2026-12-07
tags:
  - deploy
  - ci
provenance:
  origin: extracted
  derived_from:
    - file:.github/workflows/pages.yml
    - commit:9ce911e
---

# 6. A static site on GitHub Pages: the deployed artefact is the one CI tested, and production is checked in a browser

## Context

BoxER has no server of its own (ADR 0001): every byte it needs is static. The owner's standing
order is that work exists only once it is on `main`, deployed and verified in a real browser,
and that the tested build is the deployed build. A green pull request says nothing about what
production serves.

## Decision

- The site is a Vite build served by GitHub Pages at `https://korczis.github.io/prismatic-boxer/`.
- `.github/workflows/pages.yml` runs on every push to `main` in three jobs: `ci` (the reusable
  `ci.yml`: types, unit tests with coverage, the WebAssembly kernel, end-to-end tests with
  coverage, the new-code gate, the offline gates, the derived-docs check), then `deploy`, which
  downloads the very artefact `ci` built and checks it names this commit, then
  `verify production`, which waits until `revision.txt` serves the commit and runs the
  Playwright production project against the live site.
- The deploy is a `needs` of the quality gates, never a parallel workflow. A failed Pages deploy
  gets one second attempt in the same job.
- `scripts/revision.mjs` writes `dist/revision.txt` with the built commit; the gate
  `scripts/gates/published.mjs` reads it from production at finish (rule
  `project.production-verified`, fleet rule `fleet.done-means-deployed-and-verified`).

## Alternatives rejected

- A host with a server (Fly.io, a VPS): nothing would run there, and it adds a place where
  frames could be sent.
- Deploying from a separate workflow that does not depend on CI: the deployed build could differ
  from the tested one.
- Trusting the deploy job's success: GitHub reports success before the CDN serves the new files.

## Consequences

- Production is checked on every push, so a red `verify production` is a broken release that
  someone owns until production moves.
- The pose model and runtime are served from the same origin (`scripts/assets.mjs`, sha256
  pinned) and must fit what Pages serves.
- The app is public; the privacy guarantee comes from the code, not from access control.
