---
id: project.production-verified
version: 1
kind: rule
title: Done means on main, served by korczis.github.io/prismatic-boxer and verified there
description: This repository's wiring of fleet.done-means-deployed-and-verified - the Pages workflow deploys only after CI passed, Verify production runs the production Playwright suite against the live site, and scripts/gates/published.mjs answers the at-finish question from git, revision.txt and GitHub.
statement: Report work as done only when `node scripts/gates/published.mjs` exits 0 for its head (on origin/main, contained in the commit https://korczis.github.io/prismatic-boxer/revision.txt names, and the job "Verify production" of a Pages run for that commit succeeded); a red or cancelled Pages run is the task's own work until production moves.
status: active
class: blocking
depends_on: [fleet.done-means-deployed-and-verified@1]
tags: [deploy, verification, playwright, production]
x-majordomus:
  tests: [scripts/gates/published.mjs, tests/unit/gates.test.ts, tests/e2e/prod.spec.ts]
---

# Rationale

The owner, 2026-12-03: "co není integrated na main/master, deployed na web, verified using
playwright a testy, tak neexistuje". This repository is public and deployed by GitHub Pages
from `.github/workflows/pages.yml`.

# Required behaviour

- `pages.yml`: `ci` (the whole gate, `ci.yml`) → `deploy` (refuses an artefact whose
  `revision.txt` is not this commit) → `verify` ("Verify production": waits until production
  serves the commit, then runs `tests/e2e/prod.spec.ts` against it in Chromium).
- The policy lists `publication_current` in `verification.finish_requires`; the gate `published`
  in `.ai/repo/ci/gates.yaml` is `at-finish: true`.
- `scripts/gates/published.mjs` exits 0 done, 10 not yet, 12 could not tell, and reads every fact
  through a runner so `tests/unit/gates.test.ts` replays each verdict.

# Failure behaviour

`majordomus finish --outcome completed` is refused while the gate answers 10 or 12.

# Verification

```sh
node scripts/gates/published.mjs            # 0, 10 or 12
majordomus served observe --url https://korczis.github.io/prismatic-boxer/ --identity revision.txt
```
