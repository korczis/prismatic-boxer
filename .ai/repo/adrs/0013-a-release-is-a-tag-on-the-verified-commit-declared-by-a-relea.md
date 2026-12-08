---
schema: adr/v1
id: adr-0013
kind: adr
title: A release is a tag on the verified commit, its version derived from the commits since the last tag
status: proposed
date: 2026-12-07
tags:
  - release
  - ci
provenance:
  origin: authored
  derived_from:
    - file:scripts/release/release.mjs
    - file:scripts/release/lib.mjs
    - file:scripts/release/changelog.mjs
    - file:scripts/release/build-info.mjs
    - file:scripts/gates/semver.mjs
    - file:.github/workflows/pages.yml
---

# 13. A release is a tag on the verified commit, its version derived from the commits since the last tag

Amended on 2026-12-08: the release pull request is gone and the version is derived on every
merge (see [Amendment](#amendment-2026-12-08-every-merge-derives-its-version)). The sections
below the amendment record the decision of 2026-12-07 as it was taken; where they disagree, the
amendment holds.

## Context

The owner's order of 2026-12-07: release new versions often, enforce semantic versioning, show
the version in the UI, everything derived. Until then v1.0.0 was the only tag; v1.1.0 was cut by
hand (PR #25) after 70 landed commits, and Majordomus' `release.currency` called the trunk
overdue. package.json and CHANGELOG.md were typed by hand, and nothing compared them with the
commits or the tags.

The constraints:

- CI never pushes to main. Every change reaches the trunk through a pull request.
- CI has no secret but `GITHUB_TOKEN`. A pull request or a push made with it starts no
  workflow, so a release pull request opened by CI would never be checked. This repository also
  keeps "Allow GitHub Actions to create pull requests" off (`can_approve_pull_request_reviews:
  false` in `actions/permissions/workflow`), so CI cannot open one at all.
- Quality gates are `needs` of the deploy, never a parallel workflow (owner principle 55).

Three ways were weighed: the tag as the only source with the version injected at build; a
release pull request; the Majordomus release record.

## Decision

- **The trunk declares, the verified commit is tagged.** A release is declared in a release
  pull request: `node scripts/release/release.mjs prepare` raises package.json to the version
  the commits since the last tag demand and prepends the CHANGELOG section generated from them
  (`scripts/release/changelog.mjs`). After it lands, the Release job of
  `.github/workflows/pages.yml`, which `needs` Verify production, sees package.json above the
  last tag, creates the tag on the commit production was just verified to serve and publishes
  the GitHub release: the notes are derived from the commits the tag holds, the asset is the
  deployed site (`site-vX.Y.Z.tar.gz`). Work that landed between the release pull request and
  the tagged commit is therefore in the notes; the next `prepare` derives that CHANGELOG section
  again from the tag's range. The tag is created through the API with `GITHUB_TOKEN`; nothing is
  pushed to main.
- **Release often, measured.** On every other push to main the Release job states in its
  summary which version is due and why (`::notice`). Majordomus' `release.currency` holds the
  same measurement against its six-hour limit; the release seat answers it with a release pull
  request. A release pull request that went stale because main moved is derived again by
  running `prepare` after merging main.
- **Semantic versioning, enforced.** `scripts/gates/semver.mjs` (in `scripts/gates/run.mjs`, so
  gate `gates`, and again in the Release job) refuses by name: a package.json version that is
  not a plain X.Y.Z, a CHANGELOG top section that does not match it, a tag that is not vX.Y.Z, tags
  that are not monotonic along the history, a version that skips, a bump smaller than the
  commits of its range demand (breaking -> major, `feat` -> minor, anything else -> patch), and
  package.json below the last tag. `--self-test` proves each refusal on fixture repositories in
  CI. Rule `project.semver-enforced`.
- **The Majordomus release record follows.** `prepare` writes `.ai/repo/releases/<tag>.yaml`
  (`release/v1`) for the last release when that release carries its site asset, from the digest
  read off the downloaded file, so the record lands with the next release pull request.
- **The version is derived in the UI.** `vite.config.ts` injects package.json's version, the
  commit (`GITHUB_SHA`, the same one `revision.txt` names) and that commit's date
  (`scripts/release/build-info.mjs`); `src/ui/version.ts` shows them in the app's sidebar and
  the landing's footer, linked to the release search (a tag's own page is a
  404 until the release exists) and the commit.

## Alternatives rejected

- **The tag as the only source, the version injected at build.** Fully automatic, but
  package.json and CHANGELOG.md would trail every tag with nothing to bring them back, and
  the notes would live only on GitHub.
- **CI opens the release pull request.** Not allowed by the repository's setting, and with
  `GITHUB_TOKEN` it would start no workflow, so it would land unchecked.
- **A version bump in every feature pull request.** Every open pull request would conflict on
  package.json and CHANGELOG.md with every other.

## Consequences

- Between releases production shows the last released version and the commit it serves; the
  commit link says how far past the release it is.
- After a patch release lands and before it is tagged, a `feat` on main makes the declared
  version too small. That refuses only where a release is made: the pull request that declares
  the version, and the Release job. Main and every other pull request get a notice, so deploys
  go on; the release waits for a new `prepare`.
- The Release job publishes nothing when the tag already exists, when a higher version is
  released, or when a draft of the release was left behind; it reads the tag back from origin
  and fails when it is not on the verified commit. It deletes nothing; a person clears a draft.
- What a range ships is read from its history: a change reverted within the range is dropped
  with its revert, and each `* type: ...` line of a squash merge counts.
- A release needs one human or agent step, the merge of the release pull request; publishing is
  automatic and only happens on a commit production was verified to serve.
- v1.0.0 and v1.1.0 have no site asset, so they get no release record; the first release
  published by the Release job is the first one recorded.

## Amendment 2026-12-08: every merge derives its version

### Motivation

The owner's order of 2026-12-08, verbatim: "velice rad bych mimo jine asap via .ai majordomus
agnes enforce elm like automaticke version bumping a zretelne videl verzi v ui asap". In
English: automatic, elm-bump-like version bumping, enforced through `.ai`, with the version
clearly visible in the UI, as soon as possible. Elm's package manager computes the next version
from what changed and leaves nobody a version to type; the release pull request of 2026-12-07
was the one step left where a person declared a version, and it went stale whenever main moved
before it landed.

### Decision

- **The version is derived, never typed.** `scripts/release/lib.mjs` `derive()` takes the newest
  release tag HEAD contains and raises it by what the conventional commits since it demand: a
  breaking change (`type!:`, a `BREAKING CHANGE:` footer, a breaking `* type!:` line of a squash
  merge) the major, `feat` the minor, `fix`, `perf` and an unconventional subject (a plain
  revert) the patch. `chore`, `docs`, `test`, `ci`, `build`, `refactor` and `style` release
  nothing, so a housekeeping merge cuts no release. Before the first tag it counts from 0.0.0. A
  shallow clone is refused, since it has neither the tags nor the history.
- **Every build shows the version its commit is released as.** `build-info.mjs` returns the
  derived version, so a pull request preview, a local build and production all name the version
  their commit becomes. Every job that builds or compares the version checks out the whole
  history with its tags (`fetch-depth: 0` in `ci.yml`, and in `pages.yml`'s Verify production and
  Release jobs).
- **The Release job tags what was verified.** After Verify production, the Release job runs the
  semver gate and `release.mjs ci`: when the commits since the last tag release something, it
  creates the tag on the commit production was verified to serve, through the API with
  `GITHUB_TOKEN`, and publishes the GitHub release with notes derived from those commits and the
  deployed site as its asset. When they release nothing, it tags nothing and says so in the job
  summary. A run cancelled by a newer push leaves its commits to the next run's range, which the
  derivation from the last tag covers. Two runs cannot both take one version: the job refuses
  when the tag already exists on origin, when a higher version is released, and when the tag it
  created landed on any other commit.
- **package.json carries no version.** The package is private and published nowhere, so the
  field had one reader, the build, which now derives it. A version kept "equal to the last tag"
  would need a commit after every release, and CI never pushes to main; a sentinel would be a
  number that lies. The gate refuses any `"version"` (`version-hand-typed`).
- **CHANGELOG.md stays, derived from the tags.** `changelog.mjs --write` generates it whole:
  one section per release tag, newest first, in the same format as before (`## vX.Y.Z — date`,
  `### Kind`, `- **scope** text`), dated by the tagged commit, so a regeneration is byte-stable
  and two pull requests that regenerate it agree. The tag is created after the merge, so the
  file trails the newest release until a later pull request runs `release.mjs sync`; the gate
  refuses a file that is not derived (`changelog-not-derived`) and gives a trailing one a
  notice. `changelog.mjs --pending` (and `pending()`) puts the coming release on top exactly as
  its tag will derive it, for a page that shows what a build ships.
- **Release records follow with `sync`.** `.ai/repo/releases/<tag>.yaml` stays evidence read
  off the published asset; `release.mjs sync` writes the record of every published release that
  has none, in the same pull request that brings CHANGELOG.md up to date.
- **No release pull request.** The gate refuses a `chore(release): ...` commit since the last
  tag (`release-commit`), and `release.mjs prepare` is gone. Every tag raises exactly what its
  commits demand: more is refused as `bump-too-large`, less as `bump-too-small`. Rule
  `project.semver-enforced` version 2.

### Alternatives rejected

- **Keep the release pull request, opened by an agent seat.** It is a step that can be
  skipped, and its declaration went stale whenever main moved; it is what the order removes.
- **Retire CHANGELOG.md in favour of the GitHub releases.** The app reads the file at build time
  to show what changed, and the notes would live only on GitHub.
- **Write the pending release into CHANGELOG.md in every pull request.** Every open pull request
  would then conflict with every other on the top section.

### Consequences

- The first release under the amendment is the one train 9 lands: v1.3.0 is the last tag and
  its commits carry `feat`, so the derived version is v1.4.0.
- Between a merge and its Release job, and on a merge that releases nothing, production shows
  the derived version with the commit it serves; the commit link says how far it is past the
  tag.
- CHANGELOG.md and the release records lag the newest release by up to one pull request; a
  notice on every run says so until `sync` lands.
- Majordomus' `release.currency` and the release seat have nothing to declare any more: a
  release is due exactly when a releasable commit lands, and it is published by the same run.
