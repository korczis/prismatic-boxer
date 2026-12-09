---
id: project.programme-careful
version: 1
kind: rule
title: A programme for a body in recovery is careful, honest and data, in both languages
description: The Po porodu programme starts only after a one-time confirmation of a clinician's clearance, makes no medical claims or promises, leaves out crunches and sit-ups and says so, times what a camera cannot count, and keeps every text as a {cs, en} pair in its data; programmeErrors() and the claims gate refuse the rest.
statement: Keep every text of content/postpartum/programme.json a LocalizedText (and of the page's chrome a message of content/i18n/postpartum.json) and every move, day and status in data; never add a crunch or a sit-up; count a move only where BoxER recognises it (an analyser's exercise or a script under content/exercises/), time the rest and say why; keep the confirmation one word on the device with no date; link a rule to a source only where a public guideline says it; and write nothing that diagnoses, treats or promises a result.
status: active
class: blocking
depends_on: [project.new-code-tested@1, project.user-data-stays-local@1]
tags: [postpartum, safety, honesty, i18n, data]
x-majordomus:
  tests: [tests/unit/postpartum.test.ts, tests/e2e/postpartum.spec.ts, scripts/gates/claims.mjs]
---

# Rationale

The owner asked on 2026-12-08 for a pink programme for mothers after birth, with callanetics,
yoga and pilates, and decided the same day that the site is bilingual. A person after birth may
be in recovery; an app that guesses at her condition, promises results or counts what it cannot
see would do harm, so caution is the rule and the reason is said, not implied.

# Required behaviour

- `programmeErrors(PROGRAMME)` is empty: every text a pair with both halves, every move of a day
  known, no move named like a crunch or a sit-up, the left-out list naming both, every source
  https and every rule's source declared.
- A move's status is derived (`statusOf`), never typed: `counted` exactly when BoxER recognises
  it, `timed` for a guided block, `coming` for an exercise still without its script.
- The page shows no start of a day before the confirmation, which is kept under
  `boxer.postpartum.v1` as the word `cleared` and can be taken back.

# Failure behaviour

The unit suite and the browser suite fail in CI, and the Pages workflow does not deploy.

# Verification

`npx vitest run tests/unit/postpartum.test.ts`; `npx playwright test postpartum`;
`node scripts/gates/claims.mjs`.
