---
schema: context/v1
id: ai.repo.ci
kind: context
title: CI model
description: The CI model Majordomus reads (gates.yaml) - which job runs which gate, and which gate `majordomus finish` asks live (published, at-finish); every change runs every gate.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
---

# CI model

`gates.yaml` tells Majordomus what this repository's CI runs, so `doctor`, `evidence` and
`finish` judge from the declaration instead of guessing.

It describes `.github/workflows/ci.yml` (`build` → `checks` beside the end-to-end shards
`e2e` → `verify`, the required check that needs all of them) and the deploy chain in
`.github/workflows/pages.yml` (`ci` → `deploy` → "Verify production"). Every push runs every
gate, so the single class matches every path. The gate `published` is asked by `majordomus
finish`, not by CI: it reads origin/main, the served `revision.txt` and the Pages run's
"Verify production" job (`scripts/gates/published.mjs`, exit 0 / 10 / 12).

A job or gate added to or removed from the workflows is changed here in the same commit. The
gate `doctor` runs locally (the pre-commit hook); the CI runner has no majordomus.

See also: `.ai/repo/workflows/every-change.md`, rules `project.production-verified`,
`project.new-code-tested`, `fleet.done-means-deployed-and-verified`.
