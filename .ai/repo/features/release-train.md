---
schema: feature/v1
id: release-train
kind: feature
title: Releases derived from the commits, published on the verified commit, shown in the UI
short_title: Release train
headline: The version follows the conventional commits under a blocking semver gate, every release is tagged on the commit production was verified to serve, and the app and landing show the version and commit they run.
summary: scripts/release/lib.mjs derives the version from the last tag and the conventional commits since it, every build shows it (scripts/release/build-info.mjs, src/ui/version.ts), and the Release job, which needs Verify production, tags the verified commit with it and publishes the deployed site; there is no release pull request; scripts/gates/semver.mjs refuses each semver fault by name; CHANGELOG.md is derived from the tags.
status: stable
weight: 25
domain: project
rules: [project.semver-enforced, project.production-verified, project.new-code-tested]
docs: [README.md, docs/testing.md]
adrs: [adr-0013]
related: [landing, readme-figures]
tags: [release, semver, changelog, ci, version]
---

## What it does

It makes a release a fact the repository derives rather than a decision someone types, the way
Elm's package manager does. The last tag and the conventional commits since it decide the
version (`node scripts/release/release.mjs plan`): `feat` a minor, `fix` and `perf` a patch, a
breaking change a major, housekeeping nothing. Every build shows that version, so a preview
names the version its commit becomes. After every merge that releases something, the Release
job tags the commit production was just verified to serve with it and publishes the GitHub
release, with the deployed site attached; a merge that releases nothing is tagged with nothing,
and the job says so. CHANGELOG.md is derived from the tags, and `release.mjs sync` brings it and
the release records up to date in any pull request. The app's sidebar and the landing's footer
show the version, the short commit and its date, linked to the release notes and the commit;
Playwright checks they equal the derived version and revision.txt, locally and on production.

## What it does not do

It never pushes to main, so CHANGELOG.md and the release records trail the newest release until
a pull request runs `sync` (the gate gives that a notice). It records no release from before the
train: v1.0.0 and v1.1.0 carry no site asset to take a digest of.

## On the landing

- Opens: `projekt/#f-release-train`
