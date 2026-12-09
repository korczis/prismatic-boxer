---
id: project.changelog-visible
version: 1
kind: rule
title: The version and its changelog are visible in the product, derived from CHANGELOG.md
description: Every page of the app and the landing shows the running version beside the brand, leading to #/zmeny, which lists every release and change of CHANGELOG.md, parsed at build time, filterable and linked; tests refuse a version, a release or a change the page does not show.
statement: Show the version only through versionBadge() and versionHtml() in src/ui/version.ts, reading build().version and never a typed string; list changes only from pending() of scripts/release/changelog.mjs (CHANGELOG.md with the release being built on top) through src/changelog/changelog.ts, which refuses a section it cannot name and marks a release not yet tagged as coming, except the version a build of main is, which production serves and the Release job tags once it is verified (tagged() in scripts/release/changelog.mjs); keep the page's filter in the address and link every plan issue (I0xx) and pull request (#N) a change names.
status: active
class: blocking
depends_on: [project.semver-enforced@2]
tags: [release, changelog, ui, derived]
---

# Rationale

The owner's order of 2026-12-08: "enforced derived integrated generated semantic changelog
visible in ui, linked, dynamic, interactive", and a version clearly visible in the UI. A version
that only a footer shows is not seen, and a changelog that lives only in the repository is not
read.

# Required behaviour

- The app's header and the landing's navbar carry `versionBadge()`: `v<build().version>`, a
  Flowbite badge leading to `#/zmeny` (from 640 px and only while the fixed navbar stays one row, as fitBadge() measures it; otherwise the sidebar's version line says it).
- `#/zmeny` renders every release of CHANGELOG.md as a Flowbite timeline. The release that is
  running is marked; kind, area, version and words filter it, and the filter is in the address.
  Each release links its notes, and each plan issue and pull request a change names is linked.
- A new section heading in CHANGELOG.md is refused by the parser until it is given a kind.

# Failure behaviour

`tests/unit/changelog.test.ts` fails when a release or a change of CHANGELOG.md is not parsed,
when package.json's version is not in the changelog, or when an unknown section passes.
`tests/e2e/changelog.spec.ts` fails when the badge is missing, hidden or wrong on the app or the
landing, when the page shows a different number of releases or changes than the file, or when
a filter is not kept in the address. CI refuses the change in both cases.

# Verification

`npx vitest run tests/unit/changelog.test.ts` and
`npx playwright test tests/e2e/changelog.spec.ts`, both in CI's Verify job; the mobile-first
gate judges `#/zmeny` with every other view of the route table.
