---
id: project.sidebar-derived
version: 1
kind: rule
title: The sidebar is one Flowbite Pro shell component drawn from the route table
description: The app's sidebar and its phone sheet Víc are drawn by one component (src/ui/sidebar.ts) from the route table (src/ui/routes.ts) and nothing hand-written per place; every group is a heading and a list labelled by it, every place one item with its icon, its label and the badge its data gives, a subgroup one collapsible item with aria-expanded; the sidebar is a drawer under Tailwind's lg and pinned from lg, as Flowbite Pro's application shell. A unit test holds the markup and a browser test holds the page at 320, 768 and 1440 px with axe in both themes.
statement: Add a place to the navigation only as an entry of ROUTES in src/ui/routes.ts (its group, its icon from PATHS in src/ui/dom.ts, optionally its subgroup `sub` from SUBGROUPS); name a new group in GROUP_IDS and a new subgroup in SUBGROUPS with its words in content/i18n/shell.json (`shell.group.<id>`, `shell.sub.<id>`); give a place a badge only as a function of BADGES in src/ui/places.ts reading the same data its page lists; draw the navigation only through sideNav and sheetNav of src/ui/sidebar.ts; keep tests/unit/sidebar.test.ts and tests/e2e/sidebar.spec.ts green.
status: active
class: blocking
depends_on: [project.mobile-first@1, project.e2e-covers-ui@1, project.flowbite-gate@1, project.bilingual-web@1]
tags: [ui, navigation, sidebar, flowbite, accessibility, playwright]
x-majordomus:
  tests: [tests/unit/sidebar.test.ts, tests/e2e/sidebar.spec.ts, tests/e2e/shell.spec.ts]
---

# Rationale

The owner, 2026-12-08: "oprav sidebar menu, kazda group vypada jinak, nejsou subgroups, chybi
badges, nektere maji ikony, nektere ne, to nepouziva komponenty nejake to neni enforced? proc to
vypada nekonzistne a nepouziva spravne responsive mobile first flowbite pro app shells + rules ?"
A navigation written place by place drifts: one group gets a rule and another a gap, one place an
icon and the next none, the sheet a markup of its own. Drawn from one table by one component, a
new place cannot look different from the others, and a test that reads the same table finds the
day it would.

# Required behaviour

- **One source.** The sidebar and the sheet Víc list exactly the routes of `ROUTES` with a group
  (`group !== null`), in the table's order; the sheet leaves out the bottom bar's places (`tab`).
  Nothing in `app/index.html` names a place.
- **One shape per group.** Each group is a `<div data-group>` holding a heading
  (`shell.group.<id>` of `GROUP_IDS`) and a `<ul>` labelled by it (`aria-labelledby`); groups are
  apart by one rule, the same for all.
- **One item.** Every place is the same link: its icon from `PATHS` (an unknown icon fails the
  unit test), its label, its badge if it has one, `p-2 rounded-lg` with a gray hover, the page
  shown marked `aria-current="page"` and lit, at least 44 CSS px high.
- **Subgroups.** A route's `sub` folds it with its siblings under one Flowbite collapse: a button
  with the subgroup's icon, name and a chevron, `aria-expanded` and `aria-controls`. It opens by
  default, is always open while it holds the page shown, and the reader's folding is kept.
- **Badges.** A count comes from the data the page lists (`PLANS`, `GLOSSARY`, the library's
  items, `TECHNIQUES`), never typed; a screen reader hears it in words (`shell.badgeCount`). A new
  place says `shell.badgeNew`. A badge that cannot be read is left out, never an error.
- **Responsive, mobile first.** Under Tailwind's `lg` the sidebar is a Flowbite drawer opened by
  the header's menu button, with the bottom bar and the sheet; from `lg` it is pinned and the
  content moves aside (`lg:ml-64`). Nothing scrolls sideways at any width.

# Failure behaviour

`tests/unit/sidebar.test.ts` (Vitest, `yarn test`) and `tests/e2e/sidebar.spec.ts` (Playwright,
the CI job `verify`) fail naming the place, group or subgroup; Pages does not deploy.

# Verification

`npx vitest run tests/unit/sidebar.test.ts` draws the navigation from the real route table and
checks every icon, item, heading, subgroup and badge in the markup. `BASE=/ yarn build && npx
playwright test sidebar shell --project=desktop` opens the app: every group's heading and list,
every item's icon and 44 px height, one current page, the badges equal to the data's counts, a
subgroup folding, kept across a reload and reopened by its page, axe in both themes, and no
sideways scroll at 320, 768 and 1440 px.
