---
id: project.semver-enforced
version: 2
kind: rule
title: The version is derived from the last tag and the conventional commits since it, never typed
description: The version every build shows and the Release job tags is the newest release tag raised by what the conventional commits since it demand; package.json carries no version, CHANGELOG.md is derived from the tags, no release pull request exists, and every tag raises exactly what its commits demand; scripts/gates/semver.mjs refuses each fault by name.
statement: Never type a version and never open a release pull request (`chore(release): ...`); package.json carries no "version"; CHANGELOG.md is only ever written by `node scripts/release/changelog.mjs --write` or `node scripts/release/release.mjs sync`; release tags are vX.Y.Z, created only by the Release job of .github/workflows/pages.yml on the commit production was verified to serve, with the version lib.mjs derive() gives; a breaking change (`type!:` or a `BREAKING CHANGE:` footer) raises the major, `feat` the minor, `fix`, `perf` and an unconventional subject the patch, and `chore`, `docs`, `test`, `ci`, `build`, `refactor` and `style` release nothing.
status: active
class: blocking
depends_on: [project.production-verified@1]
tags: [release, semver, changelog, ci]
---

# Rationale

The owner's order of 2026-12-08, verbatim: "velice rad bych mimo jine asap via .ai majordomus
agnes enforce elm like automaticke version bumping a zretelne videl verzi v ui asap" (above
all, as soon as possible: automatic, elm-bump-like versioning enforced through .ai, and the
version clearly visible in the UI). Version 1 of this rule (2026-12-07) still let a person
declare the version in a release pull request; that step was the one place a version could be
typed, forgotten or go stale (ADR 0013, amended 2026-12-08).

# Required behaviour

- The version is derived, never stored: `scripts/release/lib.mjs` `derive()` reads the newest
  release tag HEAD contains and the bump the commits since it demand. `build-info.mjs` gives
  that version to every build, preview and production page; the Release job tags it.
- `scripts/gates/semver.mjs` holds: it runs in `scripts/gates/run.mjs` (gate `gates`) on every
  pull request and push, and again in the Release job before it tags.
- The Release job `needs` Verify production; it is the only thing that creates a release tag,
  and it tags nothing when no commit since the last tag releases anything.
- CHANGELOG.md is derived from the tags by `scripts/release/changelog.mjs`; it may trail the
  newest release (the tag is created after the merge and CI never pushes to main) until a pull
  request runs `node scripts/release/release.mjs sync`, which also writes the release records.

# Failure behaviour

The gate exits 1 and names each fault: `version-hand-typed`, `release-commit`,
`changelog-not-derived`, `tag-not-semver`, `tags-not-monotonic`, `version-skips`,
`bump-too-small`, `bump-too-large`. CI fails, and the Release job does not publish. A
CHANGELOG.md that only lacks the newest releases is a notice (`changelog-trails`), never a
refusal, so a release does not turn main red. The Release job refuses to publish over a tag
that exists on another commit, below a higher release, or over a leftover draft.

# Verification

`node scripts/gates/semver.mjs --self-test` (a CI step) builds a fixture repository for each
fault and proves the gate refuses it by name and holds for clean ones;
`tests/unit/release.test.ts` runs the same cases, the derivation, the bump rules and the
Release job's decisions against stubbed `gh` and fixture git repositories.
