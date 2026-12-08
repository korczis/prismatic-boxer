---
schema: feature/v1
id: release-train
kind: feature
title: Releases derived from the commits, published on the verified commit, shown in the UI
short_title: Release train
headline: The version follows the conventional commits under a blocking semver gate, every release is tagged on the commit production was verified to serve, and the app and landing show the version and commit they run.
summary: scripts/release/release.mjs prepares a release pull request (package.json and a CHANGELOG section derived from the commits since the last tag) and, as the Release job that needs Verify production, publishes it with the deployed site as its asset; scripts/gates/semver.mjs refuses each semver fault by name; src/ui/version.ts shows the version, commit and commit date.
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

It makes a release a fact the repository derives rather than a decision someone types. The
commits since the last tag decide the next version; `prepare` writes it into package.json and
CHANGELOG.md in a release pull request; after that lands, the Release job publishes it on the
commit production was just verified to serve, with the deployed site attached. On every other
push to main the job says which version is due. The app's sidebar and the landing's footer show
the version, the short commit and its date, linked to the release notes and the commit;
Playwright checks they equal package.json and revision.txt, locally and on production.

## What it does not do

It does not open the release pull request itself: CI may not, and a pull request made with
`GITHUB_TOKEN` would never be checked (see the decision this record names). It records no
release from before the train: v1.0.0 and v1.1.0 carry no site asset to take a digest of.

## On the landing

- Title: "Vydání na ověřeném commitu"
- Title (en): "Releases on a verified commit"
- Line: "Verze plyne z konvenčních commitů pod blokující bránou; vydání se označí na commitu, který produkce prokazatelně servíruje."
- Line (en): "The version follows the conventional commits under a blocking gate, and a release is tagged on the commit production is proven to serve."
- Opens: `projekt/#f-release-train`
- Action: "Záznam funkce"
- Action (en): "Feature record"
