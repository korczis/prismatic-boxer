---
id: project.new-code-tested
version: 1
kind: rule
title: Every line a change adds runs under the tests, the UI in a real browser
description: A change ships tests that run every line it adds or modifies; browser code runs end to end in Chromium under Playwright, and scripts/coverage.mjs refuses a changed line no test ran unless the line says why it cannot.
statement: Cover every line a change adds or modifies under src/ with tests that run it - the analysers, the engine, the journal and the gates through Vitest, the app and the landing through Playwright in a real Chromium with V8 coverage (COVERAGE=1) - and keep `node scripts/coverage.mjs` green; a line that cannot run under the tests carries `// untested: <reason>` (or a block between `// untested-begin: <reason>` and `// untested-end`), and every exemption is listed in every run.
status: active
class: blocking
depends_on: []
tags: [testing, coverage, e2e, playwright, quality]
x-majordomus:
  tests: [scripts/coverage.mjs, tests/e2e/fixtures.ts, tests/e2e/coverage-self.spec.ts]
---

# Rationale

The owner's order of 2026-11-22: every change ships tests that run every line it adds, and the
UI is covered by real end-to-end Playwright tests in a real browser, never only by unit tests of
its helpers. Enforced, not advised.

# Required behaviour

- Vitest (`yarn test --coverage`) writes `coverage/unit/coverage-final.json`; Playwright with
  `COVERAGE=1` writes the e2e report through `tests/e2e/fixtures.ts` (monocart, source maps).
- `node scripts/coverage.mjs` reads both and refuses every changed executable line under `src/`
  that neither ran, measured from `COVERAGE_BASE` (CI: the push's before), else the merge base
  with `origin/main`.
- `node scripts/coverage.mjs --self-test` proves the gate refuses what it must, in CI.
- The fixture reads (and restarts) the coverage only before a `goto` that leaves the document,
  so a branch first taken after a hash-only `goto` counts; `tests/e2e/coverage-self.spec.ts`
  proves it through the gate.
- A line that a suite which ran the file has no record of is judged by that suite's narrowest
  statement, function or branch range around it, and listed in every run.

# Failure behaviour

The CI job `verify` (`.github/workflows/ci.yml`) fails, and the Pages workflow does not deploy.

# Verification

```sh
yarn test --coverage && BASE=/ yarn build && COVERAGE=1 yarn test:e2e && node scripts/coverage.mjs
node scripts/coverage.mjs --self-test
```
