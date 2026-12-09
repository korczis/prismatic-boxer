---
id: project.themes-as-data
version: 1
kind: rule
title: A theme is one entry of the registry, and every surface reads it from there
description: Dark, light and Růžová are entries of src/theme/themes.ts (colour families, chart tokens, the skeleton's accent); each page's head is written from it by the Vite plugin, and the mobile-first gate and axe judge every page in every theme of the registry.
statement: Define a theme only in src/theme/themes.ts, keep themeErrors() empty for each, never write a theme's colour, chart token or pre-paint script anywhere else, switch themes only through applyChoice() (src/theme/dom.ts), and keep the registry's lime equal to src/styles.css's @theme primary.
status: active
class: blocking
depends_on: [project.mobile-first@1, project.flowbite-gate@1]
tags: [ui, themes, data, accessibility]
x-majordomus:
  tests: [tests/unit/themes.test.ts, tests/e2e/mobile-first.spec.ts, tests/e2e/postpartum.spec.ts]
---

# Rationale

The owner asked on 2026-12-08 for a pink version of BoxER. A theme typed into each page, chart
and canvas drifts the day one of them is edited; one registry cannot.

# Required behaviour

- A page's head carries `<!--theme:head-->`, which src/theme/plugin.ts replaces with the colour
  overrides and the pre-paint script; a page without it stops the build.
- `?theme=<id>` opens any page in that theme and is remembered under `color-theme`.
- tests/e2e/mobile-first.ts takes its themes from the registry, so a new theme is judged the day
  it is added.

# Failure behaviour

The unit suite, the mobile-first gate or the build fails, and the Pages workflow does not deploy.

# Verification

`npx vitest run tests/unit/themes.test.ts`; `npx playwright test mobile-first postpartum`.
