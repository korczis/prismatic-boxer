---
schema: adr/v1
id: adr-0013
kind: adr
title: A release is a tag on the verified commit, declared by a release pull request
status: proposed
date: 2026-12-07
tags:
  - release
  - ci
provenance:
  origin: authored
  derived_from:
    - file:scripts/release/release.mjs
    - file:scripts/gates/semver.mjs
    - file:.github/workflows/pages.yml
---

# 13. A release is a tag on the verified commit, declared by a release pull request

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
