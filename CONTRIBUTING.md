# Contributing

Short version: a change is done when it is merged on `main`, deployed by the Pages workflow and
verified in production by the browser checks. A green branch is not done; `yarn published` says
whether your head is there (0 done, 10 not yet, 12 cannot tell).

New to the code? [docs/getting-started.md](docs/getting-started.md) gets it running and points to
the page that explains each part. Before you push, `yarn quick` runs the checks that need no
build (types, unit tests, the derived docs and their links, the offline gates); `yarn verify` runs
everything CI runs.

1. Read [AGENTS.md](AGENTS.md) (people too): this repository is supervised by
   [Majordomus](https://majordomus.dev); its rules live in [`.ai/repo/rules/`](.ai/repo/rules).
2. Start work in a worktree, `majordomus worktree create <branch>`, on a branch named after
   the commit type (`feat/`, `fix/`, `docs/`, `refactor/`; `integrate/` for an integration train); commit in the conventional format
   `type(scope): description`.
3. Every line you add or change in `src/**` runs under a test. Unit tests are Vitest
   (`tests/unit`), UI is covered end to end by Playwright in a real Chromium (`tests/e2e`). The
   coverage gate (`node scripts/coverage.mjs`) refuses an untested line unless it carries
   `// untested: <reason>`, or sits in a block between `// untested-begin: <reason>` and
   `// untested-end`.
4. Recognition thresholds are named constants. Change one only with a test that shows the motion
   it now gets right, say so in [docs/recognition.md](docs/recognition.md), and replay the
   recorded traces (`yarn replay`, [docs/replay.md](docs/replay.md)): recall may not fall below
   the committed baseline.
5. UI is built on Flowbite Pro; controls used while training are at least 48 × 48 CSS px.
6. Numbers in the README and the docs are derived (`node scripts/readme.mjs`; `yarn readme` also
   renders the raster figures in Chromium), never typed
   ([ADR 0010](.ai/repo/adrs/0010-documentation-is-derived-from-the-repository-and-refused-in-.md)).
   Edit prose outside the `boxer:derived` markers. A feature record under
   [`.ai/repo/features/`](.ai/repo/features) types no count either: the generator refuses one.
7. A decision that shapes the code is an architecture decision record:
   `majordomus adr propose "<title>"` writes it as `proposed`, and only the owner accepts it.
   A lesson nobody else wrote down is a curated note under
   [`.ai/repo/knowledge/curated/`](.ai/repo/knowledge/curated). Both registers are listed in
   [docs/ai.md](docs/ai.md).
8. Versions are derived, never typed
   ([ADR 0013](.ai/repo/adrs/0013-a-release-is-a-tag-on-the-verified-commit-declared-by-a-relea.md),
   amended 2026-12-08). There is no release pull request and no version to bump: the last tag
   and the conventional commits since it decide the version (`feat` a minor, `fix` and `perf` a
   patch, a breaking change a major, `chore`, `docs`, `test`, `ci`, `build`, `refactor` and
   `style` nothing), every build shows it, and the Release job tags the verified commit with it
   after every merge that releases something. So the commit type is the release decision: mark
   a breaking change with `type!:` or a `BREAKING CHANGE:` footer. `package.json` carries no
   `"version"`, and the semver gate refuses one, a `chore(release)` commit and a hand-edited
   CHANGELOG. When a run's notice says CHANGELOG.md trails a release, run
   `node scripts/release/release.mjs sync` in your pull request: it derives the CHANGELOG again
   and writes the missing records under `.ai/repo/releases/`.
