---
id: project.mobile-first
version: 1
kind: rule
title: Every page works from a 320 px phone up, in both themes, and a browser measures it
description: One blocking gate measures every page of the build and every view of the app at 320, 360, 390, 768, 1024 and 1440 px, dark and light - no sideways scroll, nothing wider than the viewport, 44 px targets below lg, 14 px text, one h1 and one main, no axe violation - and proves it refuses a bad build; a second, offline, refuses styles written downwards from a desktop.
statement: Write styles for the smallest screen first and grow them with min-width variants only, and keep tests/e2e/mobile-first.spec.ts and `node scripts/gates/mobile-first.mjs` green; a page or navigation entry is judged the day it exists, a state the navigation cannot reach is added to STATES in the spec, and no finding is exempted by raising a limit.
status: active
class: blocking
depends_on: [project.e2e-covers-ui@1, project.flowbite-gate@1]
tags: [ui, mobile, responsive, accessibility, axe, playwright]
x-majordomus:
  tests: [tests/e2e/mobile-first.spec.ts, scripts/gates/mobile-first.mjs, tests/unit/gates.test.ts]
---

# Rationale

The owner, 2026-12-06: "ujisti se ze splnuje vse z flowbite llm pro / je enforced mobile first /
responsive". The app is used at arm's length, in gloves, on a phone leaning on a bottle.

# Required behaviour

- The pages are the build's HTML entries and the app's own sidebar; two running trainings (auto
  with faults, and the routine) are opened as well.
- axe runs WCAG 2.2 A and AA and its best practices; any impact refuses.
- Exempt by definition, not by list: a link inside a sentence (WCAG 2.5.8) and the labels of a
  drawing, which scale with it.
- The full Flowbite Pro verifier runs in `node scripts/gates/run.mjs` wherever it is installed.

# Failure behaviour

`yarn verify` and the CI job `verify` fail, naming the page and each finding; Pages does not deploy.

# Verification

`BASE=/ yarn build && npx playwright test mobile-first --project=desktop`. Its last test serves the
real landing with one fault of each kind and requires each to be named.
