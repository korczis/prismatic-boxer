---
id: project.existence-matrix
version: 1
kind: rule
title: Every feature is tested, documented, deployed, explained, shown, served and verified, or its gap is listed and shrinking
description: The existence matrix (scripts/existence.mjs) derives, for every feature record, evidence for each column; the gate scripts/gates/existence.mjs refuses a new gap, a gap that closed but stays listed, and a baseline that grows.
statement: Give every feature record of .ai/repo/features a unit test and a Playwright spec that reach it, a document that names it, its place built in both languages, an explanation at that place, a link on the landing, an API path and an MCP tool, and a production check, or declare a cell not applicable with its reason under `## Existence`; the gaps of 2026-12-10 are listed in scripts/gates/existence-baseline.json, which only shrinks.
status: active
class: blocking
depends_on: [project.e2e-covers-ui@1, project.readme-derived@1]
tags: [existence, testing, docs, landing, api, mcp, production]
x-majordomus:
  tests:
    - scripts/existence.mjs
    - scripts/gates/existence.mjs
    - tests/unit/existence.test.ts
    - tests/e2e/existence.spec.ts
---

# Rationale

The owner, 2026-12-05: "co neni pokryto testy, zmineno ve vsech relevantnich markdowns, enforced
via .ai, visible on landing / app page / home page tak neexistuje", and on 2026-12-10: "je to
tested? je to documented? je to na github pages? je to covered with tests? je to vysvetleno v ui /
gh pages? ma to mcp? api? je to v landing? pokud ne, tak pokracuj". A checklist answered by hand
is answered once and then drifts; a matrix derived on every build answers each time.

# Required behaviour

- `scripts/existence.mjs` reads every feature record and judges each column (`unit`, `e2e`,
  `docs`, `deployed`, `explained`, `landing`, `api`, `mcp`, `prod`) by the rules written in its
  `JUDGES`, each cell carrying its evidence as links. `deployed` and `landing` read `dist/`.
- A cell is not applicable only by a line `- <column>: not applicable, <reason>` under the
  record's `## Existence` heading; every declaration is listed in every run of the gate.
- `scripts/gates/existence.mjs` (in `scripts/gates/run.mjs`, gate `gates`) refuses a gap the
  baseline does not list, a listed gap that closed (write it down with `--shrink`), a baseline
  entry naming nothing, a baseline that grew against the base commit, a malformed declaration,
  a declaration contradicted by evidence and a record that names no place (`- Opens:`).
- The matrix is shown on the project page (`/projekt/#existence`, both languages, filterable,
  deep-linked, maximisable) and in `docs/existence.md`; README carries the gap counts.

# Failure behaviour

`node scripts/gates/run.mjs` exits 1 naming each finding as `path: message`; CI fails and the
Pages workflow does not deploy.

# Verification

`node scripts/gates/existence.mjs --self-test` (CI step and gate `existence-self-test`) breaks a
fixture repository one way at a time and proves each refusal; `tests/unit/existence.test.ts`
covers the generator, the gate and the page's render; `tests/e2e/existence.spec.ts` drives the
matrix on the project page in both languages.
