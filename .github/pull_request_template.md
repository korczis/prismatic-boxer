## What changes, and why

## Evidence

- [ ] `yarn typecheck`, `yarn test --coverage`, `BASE=/ yarn build && COVERAGE=1 yarn test:e2e`
- [ ] `node scripts/coverage.mjs`: every changed line in `src/**` ran under a test, or says why not
- [ ] Figures and derived README regions regenerated (`yarn readme`) when data they read changed
- [ ] UI changes: Flowbite Pro markup, controls used during exercise at least 48 × 48 px
- [ ] Recognition changes: thresholds referenced by constant name, `docs/recognition.md` updated

Done means merged on main, deployed by the Pages workflow and verified in production.
