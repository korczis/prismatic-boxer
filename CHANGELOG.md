# Changelog

## v1.1.0 — 2026-12-07

Generated from the conventional commits since the previous release
(`git log --no-merges v1.0.0..v1.1.0`).

### Features

- **glossary** Pojmy, the words of training and of measuring it
- **plans** nine plans, each day with its focus; milestone M008 for the owner's requests
- **replay** landmark traces and a replay harness, the demo athlete as the first trace
- **library** one searchable shelf over exercises, plans, techniques and faults
- **landing** the owner's projects in the footer; decisions, features and knowledge derived
- **landing** plans, guides, glossary and live biomechanics are linked in
- **landing** add illustrated technique guides
- **gates** one blocking mobile-first gate for every page, in both themes
- **glossary** derived glossary page with figures, and its end-to-end checks
- **training** HUD, live charts, metrics and help; overlay follows the crop
- **ui** glossary view, live technique panel, session grade and rank
- **recognition** body shots, overhand, defence, combinations, stance and punch grading
- **ui** plans, guides and the framing overlay
- **guides** guides filled from the analysers, figures from the athlete
- **landing** laboratory, carousel, news, family and algoglyph
- **workout** training plans as a validated catalogue
- **gates** the head, social card and site files are checked
- **readme** illustrated figures, social card, icons and link check
- **vision** judge the camera's framing; recordings of people stay outside
- **biomech** live charts through the one ECharts layer
- **landing** family, algoglyph snapshot and laboratory models
- **biomech** overlay layers, skeleton and developer panel
- **biomech** one metric table, telemetry, hints and preferences
- **kernel** biomechanics in the Rust kernel with its TypeScript twin

### Fixes

- **gates** the offline gates skip the e2e suite's own report
- **overview** quick-start cards stack while the sidebar narrows the page
- **vision** reject unknown landmark confidence
- **pushups** reset phase after tracking loss
- **adr** decisions 0005-0010 were written, not extracted by the tool
- **biomech** measure punches, sway, energy and reps against known motion
- **camera** space frame times as the camera did, not as the page called back
- **biomech** numbers that match the motion; hidden joints measure nothing
- **plans** a plan's trainings are second-level headings
- **recognition** circles count while the wrists cross the chest
- **biomech** charts are opt-in, readouts hold their side, axe findings
- **landing** contrast, drawer, laboratory deep link and winding; README shots
- **ui** accent text passes AA in the light theme; pose specs run alone
- **kernel** hidden joints neither restart nor punch; rest is no rep tempo
- **shell** navigation, skip link, live regions, contrast and targets are accessible
- **ui** drawers, targets and roles the mobile-first gate asks for
- **docs** ml.md links ADR 0004 by its file name
- **recognition** a person at a desk is in view without their hips
- **recognition** arm circles are read in both body planes, per arm

### Tests

- **recognition** confidence clamping, overlay alpha and push-up reacquisition
- **biomech** HUD layers, hidden joints and a person at the camera
- **glossary** render every entry; drop an unused lookup
- **biomech** overlay, charts, panels and accessibility in Chromium
- **e2e** plans, guides and the camera path on a synthetic athlete

### Documentation

- every page written out; storage keys, gates, projects and the glossary index derived
- **app** what the app does at the edges, the signal limits derived
- **getting-started** link the reliability audit
- newcomer path, app and replay pages, derived counts, generator fixes
- **plan** the roadmap becomes milestones and issues
- **audit** one audit folder, every finding re-checked against main
- **library** feature record, README entry and derived figures for the library
- **audit** record forensic baseline
- every Markdown checked against the code and corrected
- **ai** curated knowledge on frame timing and local suites; feature records
- **adr** decisions 0005-0010, every decision accepted by the owner
- **readme** screenshots of the merged site
- **biomech** every metric with formula, unit, assumptions and limits
- plans, guides, framing and the local real-camera check
- **readme** expanded README with derived sections
- **roadmap** converged roadmap from three rounds of advisor review
- **adr** record that Axon 0.9 on Nx 1.1 trains and exposes raw weights
- **ml** plan learned recognition with Axon on Nx in the WebAssembly kernel

### Maintenance

- **mesh** enrol this machine
- **ai** refresh the vendored fleet pack (v3) via majordomus init --extend
- **biomech** one timed() helper; drop a camera test no portrait can pass

## v1.0.0 — 2026-12-06

The first release: live at https://korczis.github.io/prismatic-boxer/. Generated from the
conventional commits from the first one to the tag (`git log --no-merges v1.0.0`).

### Features

- **landing** the hero skeleton keeps off the portrait's face
- **gates** publication, Flowbite, local-only and NDA gates with replayed tests
- **ui** WASM pose kernel on the camera path, Pro drawer and shell breadcrumb
- **ui** Flowbite Pro app with camera, guided routine, history and settings
- **kernel** Rust pose kernel compiled to WebAssembly, with a TypeScript twin
- **landing** BoxER landing page with live simulators and the ER story
- **workout** routine runner, accounting and an idempotent journal
- **vision** camera and pose model runtime, demo source, sound and screen
- **core** pose analysers, exercise recognition and the synthetic athlete

### Fixes

- **ui** counted words agree with the number (2 kliky, not 2 kliků)
- **types** declare @types/node; CI type-checks the Node-side tests and configs
- **landing** the source page carries the Pro marketing navbar and footer
- **training** the thirteen review findings, each with the test that holds it
- **coverage** judge a file by the suites that ran it; count called functions' headers
- **coverage** judge lines, not statement starts, from an unminified coverage build
- **pushups** judge the body line from the side the camera sees

### CI and deployment

- **gates** offline gates, kernel and README gates in CI and the .ai gate model
- **kernel** test the Rust kernel and build it to WebAssembly before every build
- **pages** CI gate, new-code coverage gate, Pages deploy verified in production

### Build

- **site** landing at the root, app under app/; e2e coverage survives navigation
- **deps** add flowbite-typography for long-form pages
- **deps** add Chart.js and D3 for README figures
- **deps** add Cytoscape for README figures
- **deps** add Alpine.js and p5.js for the landing page and app widgets

### Tests

- **coach** a direct switch between exercises closes one session and opens the next

### Documentation

- **stack** @types/node in the derived stack table
- regenerate the derived docs after the training fixes
- **wasm** the Rust kernel in the README and docs/wasm.md, with a derived figure
- **readme** derived, illustrated README and an interlinked docs set
- **repo** issue forms, PR checklist, Dependabot, contributing and security policy

### Maintenance

- **ai** project rules, CI model, at-finish gate, features, knowledge and ADRs
- **ai** supervise the repository with Majordomus
- **git** ignore agent worktrees
