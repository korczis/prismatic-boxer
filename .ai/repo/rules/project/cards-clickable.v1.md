---
id: project.cards-clickable
version: 1
kind: rule
title: Every card is one link or button that leads to the page of what it shows
description: A blocking browser gate visits every route of the app's route table (src/ui/routes.ts) and the states the navigation cannot list, at 375 and 1280 px, and refuses a card (data-card, or a surface the browser draws rounded and raised) that is not one named a or button with no control inside, a visible keyboard focus, a 44 px target and a destination that resolves; it proves it refuses a bad card of each kind.
statement: Build a card with CARD_LINK on the a or button itself and mark it data-card; build a surface that holds controls, a chart or a form as a flat section (PANEL); keep tests/e2e/cards.spec.ts green and add a state the navigation cannot reach to its STATES.
status: active
class: blocking
depends_on: [project.e2e-covers-ui@1, project.mobile-first@1]
tags: [ui, cards, navigation, accessibility, playwright]
x-majordomus:
  tests: [tests/e2e/cards.spec.ts, tests/e2e/cards.ts, tests/unit/routes.test.ts]
---

# Rationale

The owner, 2026-12-07: "kazda karta klikatelna; max interactivity". A card that looks clickable
and is not is a dead end; a card that is clickable but has a button inside is two targets in one.

# Required behaviour

- Elevation means clickable: a shadow on a rounded, bordered surface in `#main` makes it a card.
- A card is one `<a href>` or `<button>`, named, with nothing interactive inside, visibly
  changed by keyboard focus, at least 44 x 44 CSS px. A hash address names a route of the route
  table and an exercise, plan or term that exists; any other address on the site is served; a
  button, pressed, leads to such an address.
- The routes are read from `ROUTES`, so a new route is judged the day it exists.

# Failure behaviour

The CI job `verify` fails naming the route and each card; Pages does not deploy.

# Verification

`BASE=/ yarn build && npx playwright test cards --project=desktop`. Its last test injects one bad
card of each kind into a real page and requires each finding by name.
