# Contributing

Short version: a change is done when it is merged on `main`, deployed by the Pages workflow and
verified in production by the browser checks. A green branch is not done.

1. Read [AGENTS.md](AGENTS.md) (people too): this repository is supervised by
   [Majordomus](https://majordomus.dev); its rules live in [`.ai/repo/rules/`](.ai/repo/rules).
2. Branch with a `feature/`, `fix/` or `refactor/` prefix; commit in the conventional format
   `type(scope): description`.
3. Every line you add or change in `src/**` runs under a test. Unit tests are Vitest
   (`tests/unit`), UI is covered end to end by Playwright in a real Chromium (`tests/e2e`). The
   coverage gate (`node scripts/coverage.mjs`) refuses an untested line unless it carries
   `// untested: <reason>`.
4. Recognition thresholds are named constants. Change one only with a test that shows the motion
   it now gets right, and say so in [docs/recognition.md](docs/recognition.md).
5. UI is built on Flowbite Pro; controls used while training are at least 48 × 48 CSS px.
6. Numbers in the README and the docs are derived (`yarn readme`), never typed.
