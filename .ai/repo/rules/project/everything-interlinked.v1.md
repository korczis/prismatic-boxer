---
id: project.everything-interlinked
version: 1
kind: rule
title: Every rule, term, chart and claim links to where it is defined
description: Pages and documents link each exercise rule, threshold, chart and claim to its source file, document or rule; nothing that data can give is hand-typed.
statement: Link every recognition rule, threshold, chart, feature and claim on the landing page, in the app's explanations, in README.md and docs/*.md to its source (the file and line on GitHub, the doc, the rule under .ai/repo/rules/), derive every number from the code or the engine instead of typing it, and end every document with links to its neighbours.
status: active
class: blocking
depends_on: []
tags: [docs, links, derivation]
---

# Rationale

The owner's order of 2026-11-14: everything derived, generic, inferred; everything interlinked.
A claim without a link cannot be checked, and a typed number drifts the day the code changes.

# Required behaviour

- The landing's copy lives in `src/landing/story.ts`; every section links to the mechanism it
  names (`src/analysis/coach.ts`, the analysers, `src/workout/runner.ts`, `src/store/journal.ts`).
- README.md and docs/*.md carry figures and numbers inside derived regions written by
  `scripts/readme.mjs`; authored prose never repeats a count.
- Each document ends with "See also".

# Failure behaviour

An unlinked claim or a typed number is a review finding; `scripts/readme.mjs --check` refuses a
derived region that no longer matches the code.

# Verification

`node scripts/readme.mjs --check` in CI; the landing's e2e spec follows its links to the app.
