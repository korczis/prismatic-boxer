# Changelog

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
