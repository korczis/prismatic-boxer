# Every change

Work exists once it is on `main`, served by https://korczis.github.io/prismatic-boxer/ and
verified there (rules `fleet.done-means-deployed-and-verified`, `project.production-verified`).

1. **Task.** `majordomus start "<task>" --scope <paths>`; `majordomus worktree create <branch>`
   for a branch (`feat/`, `fix/`, `docs/`, `refactor/`; `integrate/` for an integration train). Read the rules the scope touches.
2. **Change with its tests.** Every added line runs under Vitest or Playwright
   (`project.new-code-tested`); a new view ships its spec (`project.e2e-covers-ui`); a figure or
   number in README/docs is regenerated (`project.readme-derived`).
3. **Local gates**, the same chain CI runs (`project.verify-commands`):
   ```sh
   yarn typecheck
   yarn test --coverage
   BASE=/ yarn build && COVERAGE=1 yarn test:e2e
   node scripts/coverage.mjs
   node scripts/gates/run.mjs          # Flowbite signals, data stays local, no NDA name, semver
   node scripts/readme.mjs --check
   node ~/.claude/skills/flowbite-pro/verify.mjs .    # the full Flowbite Pro check, owner's machine
   ```
   The pre-commit hook runs `majordomus doctor`; the pre-push hook `majordomus finish --check`.
4. **Commit** in conventional form with the co-author line; never `--no-verify`.
5. **Integrate.** Merge into `main` (pull request or the integrator's merge) and push `main`.
6. **Pages workflow** (`.github/workflows/pages.yml`): `CI` (the whole gate) → `Deploy` (refuses
   an artefact whose `revision.txt` is not the commit) → `Verify production` (waits until
   `revision.txt` serves the commit, then runs `tests/e2e/prod.spec.ts` in Chromium against it).
   → `Release` (`project.semver-enforced`, ADR 0013 as amended: tags the verified commit with
   the version derived from the last tag and the commits since it when they release anything,
   else says why nothing is tagged).
   Read every job of the run; a red or cancelled run is this task's work until production moves.
7. **Finish.** `node scripts/gates/published.mjs` must exit 0, then
   `majordomus finish --outcome completed --verify-command "yarn verify" --note "<what, evidence>"`.
   A refusal is reported as it is, never worked around.
8. **Close the records** the trunk proves done (issues, intents) in one records-only change.
9. **Release.** Nothing to do: the version is derived and never typed (no `"version"` in
   package.json, no `chore(release)` commit; the semver gate refuses both). When the run's
   notice says CHANGELOG.md trails a release, run `node scripts/release/release.mjs sync` in the
   next pull request (it also writes the release records).

See also: `.ai/repo/ci/gates.yaml`, `.ai/repo/workflows/task-lifecycle.md`, `docs/testing.md`.
