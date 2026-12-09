---
id: project.e2e-covers-ui
version: 1
kind: rule
title: Every page and view is exercised in a real browser, and again in production
description: Each route of the landing and the app has a Playwright spec that drives it with real clicks in Chromium (the camera through Chrome's fake device), at desktop and phone width; the production verify job runs prod.spec against the deployed site.
statement: Give every route and view (landing; app overview, training in auto, routine and single mode with the demo athlete and the fake camera, history drill-down, settings) a Playwright spec under tests/e2e/ that drives it through the UI at 1280 and 390 px, assert ≥ 48x48 px targets on the training controls and no horizontal scroll on phones, and keep tests/e2e/prod.spec.ts covering the landing, the demo and the camera path against production.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [testing, e2e, playwright, mobile, accessibility]
x-majordomus:
  tests:
    - playwright.config.ts
    - tests/e2e/prod.spec.ts
    - scripts/gates/sections.mjs
    - tests/e2e/regions.spec.ts
---

# Rationale

The owner, 2026-12-06: "vše musí být pokryto Playwright testy". The person trains in gloves
with a phone leaning on a bottle; a control that a unit test calls but a thumb cannot hit is a
defect only a browser at phone width finds.

# Required behaviour

- `playwright.config.ts` launches Chromium with the fake camera; projects `desktop` and `mobile`.
- Selectors use `data-testid`; the production suite relies on `start-camera`, `start-demo`,
  `start-routine`, `presence`, `detected-exercise`, `rep-count`, `model-status`, `camera-error`.
- A new route ships with its spec in the same change.
- Every `<section id>` and `data-testid` of the built pages is named by a spec under
  `tests/e2e/` (`scripts/gates/sections.mjs`, in `yarn gates`; owner order 2026-12-09: "co neni
  live a pokryto playwright testy neexistuje"). The list is read from `dist/`, never typed.
- Every link of the landing and the project page, in both languages, leads to a page or route
  that renders its heading (`linkFindings`, `tests/e2e/cards.spec.ts`); links to other sites
  answer (`node scripts/links.mjs --check`).
- `prod.spec.ts` visits every route of `ROUTES` in both languages and every live component of
  the landing on production.

# Failure behaviour

CI fails on any spec; the Pages workflow does not deploy, and Verify production fails the run.

# Verification

`BASE=/ yarn build && yarn test:e2e`; production: `BASE_URL=… npx playwright test --project=production`.
