# Changelog

## v1.2.0 — 2026-12-08

Generated from the conventional commits since the previous release
(`git log --no-merges v1.1.0..v1.2.0`).

### Features

- **viz3d** live skeletons read punches from the pose before the filter
- **pwa** three.js is stored when wanted, and a page offline says why a skeleton is missing
- **viz3d** technique guides and entity pages show the 3D skeleton; footwork travels
- **entities** footwork, pivots and technique guides on the entity pages
- **landing** technique cards open their exercise's page
- **analyser** the laboratory chart maximises; no listener outlives its exercise
- **analyser** a laboratory per exercise, every threshold a slider (I041)
- **release** enforced semver, derived changelog, releases on the verified commit, version in the UI (I034, I035)
- **settings** the settings explain themselves, every default and range from the code (I033)
- **overview** the home page explains itself, from the journal and the grading table (I033)
- **glossary** the glossary explains itself, its counts from the code (I033)
- **ui** pages explain themselves, the plans pages first (I033)
- **train** a live step and pivot timeline in the training view
- **entities** a page for every row of every source table
- **viz3d** transparent 3D skeleton component, gallery, laboratory and embed page
- **guides** a structured guide for every technique and combination
- **overlay** one analyser overlay per exercise, thresholds on a gauge (I032)
- **exercises** recognise lunges, jumping jacks and a plank
- **ar** AR pads with hit detection, detection overlays and optional WebXR (I026)
- **techniques** body straights, footwork, pivots and combos that close on footwork
- **analyses** analyses page derived from the journal, with demo, drills and insights (I028)
- **app** installable offline app, route table, explained 404 and the card gate
- **viz3d** data model, layer registry and three.js stage of the 3D skeleton
- **squats** squats, the fourth exercise, counted from the knee angle (I022)
- **landing** honest claims, the framing check on a virtual and the visitor's camera
- **overview** the home page leads with the next training, or suggests where to begin
- **privacy** prove nothing leaves the device: page policy, request audit, delete-all

### Fixes

- **viz3d** two lines the coverage report could not see
- **replay** match a session over two labelled stretches only once
- **landing** replay the trace the way the training view reads the camera
- **readme** generate the docs after a new constant without seeding sources.json
- **replay** credit a punch only to the hand that threw it, state the jitter limits
- **shadowbox** no punch nobody threw on the unfiltered path, measured and tested (#53)
- **overlay** the gauge counts what the journal has, and nothing in a rest
- **shadowbox** read punches before the jitter filter, everything slower after it
- **analyser** count right when Safari refuses the address, follow the theme
- **settings** delete-all draws the form again, without the deleted values
- **ui** entity cards do not animate under reduced motion
- **audio** speak corrections only with a Czech voice on the device
- **framing** style the guide's phone form upwards, as the mobile-first gate asks
- **entities** watch a demo motion long enough for the two-squat rule
- **overlay** the gauge, arrows, guard zones and phone layout tell the truth
- **analysis** count each action once and only real squats
- **pwa** the service worker refuses every request to another origin
- **privacy** refuse MediaPipe's usage report before it is a request
- **landing** exercise counts read right however many there are
- **landing** the hero promises only what the page can hold
- **train** the automatic counter reads the session, and keeps its last count
- **analysis** only whole movements open a session, and no rep counts twice
- **ar** judge where a punch lands, start from a held guard, keep the drill honest
- **entities** a gap in the live curve reads as a dash; production proves the stream runs
- **entities** apply the review of #39
- **viz3d** kernel hits, a touch exit from maximise, isolated faults and the review of #38
- **landing** honest replay, presets that fit push-ups, a virtual camera that pauses
- **gates** the claims gate reads whole strings, neighbours and attributes
- **release** the release job proves its tag, and a range ships only what stands (I034, I035)
- **guides** derive a unit for every numeric constant, refuse a shared comment with two units
- **pwa** open pages keep their build after a deploy; review findings on PR #31
- **analyses** a date field left by Tab or a click keeps that focus and click
- **footwork** pivots on the ball of the foot, gaps, aspect and runs with a step in them
- **release** thumb-sized version links, the last release read from HEAD's tags, notes from the tagged range (I034, I035)
- **docs** regenerate the module graph after two merges met on main
- **landing** stack every replay row so it stays inside its card at 1024 px
- **release** fixture repositories carry their own git identity and say why git failed (I034)
- **analyses** address the review of the analyses page
- **entities** phone-first crumbs, no address write on load, long words break
- **biomech** the slow-device hint measures frames on the page's clock, not the athlete's
- **landing** a missing or NaN confidence is unseen, never fully visible
- **viz3d** a view reports a change at once, even scrolled away
- **ar** tiles named by their own text, Safari-like maximise test, lazy chart chunk
- **landing** fit the replay result at 320 px and keep the moving frame in view
- **recognition** say when the device is too slow to read motion; test the low frame rate (#18)
- **analyses** tiles animate only their press, so the theme switch keeps contrast
- **e2e** the card gate tells a fallback page from a served one
- **plans** import the catalogue with a JSON import attribute
- **ar** charts are images to assistive tech; set ranges by value in the e2e
- **kernel** an unknown landmark confidence is not seen, in Rust and its twin (#19)

### Performance

- **framing** measure the advice badge only when it or the picture changes

### Tests

- allow slow replays 20 seconds
- **viz3d** the laboratory counts with the body mass of the settings
- **coach** the long boxing sweep gets 30 s, a busy machine needs more than 5
- **overlay** the live squat count equals the saved one
- **entities** cache repeated chart simulations
- **guides** render every section of every technique guide
- **privacy** audit a camera session past the first usage report and its close
- **settings** the timed exercises say sets, seconds and rest
- **landing** drive the virtual camera's loop frame by frame
- **viz3d** every changed line run: keys and colour choices as tested helpers, the error and leave-while-loading paths, the 2D hit ring on screen
- **release** fixture repositories get the time a loaded machine needs (I034)
- low frame rates over ten seeds, a pose-rate floor in the desk spec, wasm on unknown confidence
- **ar** drive the WebXR session loop in a unit test
- **e2e** the desk windmill circles once every two seconds, as a slow runner can sample (#18)
- **e2e** a missing page keeps the server's answer while the worker is active
- **e2e** the training view names footwork and pivots of the demo athlete
- **e2e** keep the framing spec's landmark trace as evidence; sample the flake (#18)

### Documentation

- **recognition** state how often a recognised punch gets the wrong name
- **privacy** the policy has been live since it was served
- **plan** record deployed analyses acceptance
- **privacy** claim only what the policy, the gate and the tests show
- **recognition** wrap the session rule at 100 characters
- **ml** name the squats programme in the corpus table
- **release** the release train in README, CONTRIBUTING and the derived docs (I034, I035)
- **readme** regenerate derived regions
- **landing** name the narrowest width by its gate, not a typed number
- **landing** the replay result is a stacked list, not a table
- regenerate derived docs for the explainers
- **testing** regenerate after merging main
- **readme** regenerate derived regions
- **audit** R-01's kernel follow-up is done; the confidence metric says unknown is 0 (#19)
- regenerate derived architecture and testing tables
- **plan** I029, every basic punch, pivots and footwork (p2)

### CI and deployment

- give the Verify job an hour

### Maintenance

- **plan** I034 implemented, awaiting production evidence
- **ai** ADR 0013, rule project.semver-enforced, feature release-train, the Release gate and step (I034)
- **plan** M010 release train, version in the UI, data per file; close I002, I020, I021
- **landing** exercise and fault labels come from the app's own tables
- **landing** exercise and fault labels come from the app's own tables
- **mesh** enrol this machine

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

- **changelog** include the documentation revision (PR #26) in v1.1.0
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
