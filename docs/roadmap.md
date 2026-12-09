# Roadmap

Before BoxER learns another punch, it has to show that it counts a real person correctly. Every
threshold today was tuned on the synthetic athlete
([recognition-tuned-on-a-model](../.ai/repo/knowledge/curated/recognition-tuned-on-a-model.md)),
so the roadmap starts by measuring real people, then adds guards that refuse to count when the
input is bad, then makes the coaching quieter and more trustworthy. New features come after that.

This order came out of three rounds of independent review on 2026-12-06: proposals, a critique
of the anonymised union, and a converged list with acceptance tests. Who said what, where
reviewers disagreed and how each disagreement was settled are in the
[consultation record](../.ai/repo/project/consultations/2026-12-06-roadmap-consultation.md).
The record is advice. An item is not done until its acceptance test runs in CI or on the named
device and passes, and the change is merged, deployed and verified.

The thresholds in the acceptance tests are starting targets, set before any real data exists.
The first pilot (R01) confirms or revises them. A change to a threshold is a reviewed commit to
this page, never a quiet edit to a test.

The plan this page became is in [`.ai/repo/project/`](../.ai/repo/project/): milestones and
issues (the roadmap items titled with their `Rnn`, later owner requests beside them), with the dependency edges that decide
what may be worked on next. That plan, not this page, says where an item stands:
`majordomus plan status` for the milestones, `majordomus plan next` for the one issue that is
ready, `majordomus plan show I0nn` for an item's acceptance and evidence. This page keeps the
reasoning; when the two disagree about status, the plan is right.

## Who backed what

| Reviewer | How it was reached | Rounds answered |
| --- | --- | --- |
| Codex | `scripts/advisor-consult` of Majordomus (its reasoning layer, its ADR 0098), read-only sandbox in this repository | 1, 2, 3 |
| Claude Sonnet | independent subagent with a fresh context, read-only | 1, 2, 3 |
| Claude Haiku | independent subagent with a fresh context, read-only | 1, 2, 3 |
| algoglyph session | mesh peer (Claude session on the algoglyph repository), one question | the algoglyph items only |

ChatGPT (HTTP 401), Gemini (the account tier no longer admits the CLI), Ollama (no model pulled)
and LM Studio (no server on 127.0.0.1:1234) were selected by the plan and failed in every round.
A mesh review request was sent, and no mesh runtime answered.

## The roadmap

Each item names the branch that was in flight when the consultation ran (2026-12-06), or
*new*. "Backed by" lists the reviewers whose final round kept the item, with the rank each gave
it.

### Where it stands on 2026-12-08

`feat/plans-guides`, `feat/boxing-techniques`, `docs/axon-nx-plan` and the arm-circle fixes are
merged to `main`; the biomechanics HUD is on `main` too. So:

- **R05** is in: the framing check runs on every frame ([`src/vision/framing.ts`](../src/vision/framing.ts),
  [`framing.spec.ts`](../tests/e2e/framing.spec.ts)). Its acceptance numbers are still to be
  measured as written.
- **R09** is in: [`src/analysis/quality.ts`](../src/analysis/quality.ts) hides the score below
  `SCORE_MIN_FPS` or above `SCORE_MAX_LATENCY`, and the "signal quality (R09)" tests replay
  punches at several frame rates.
- **R11** is in part: the training plans are merged; the rest of R11 is open.
- **R13** is the accepted direction of
  [ADR 0004](../.ai/repo/adrs/0004-learned-recognition-trained-with-axon-on-nx-run-in-the-depen.md);
  nothing of it runs yet.
- **R02** is done: [the replay harness](replay.md) (plan I002).
- **R07** is in part: the page policy, the request audit (`local-only.spec.ts`) and delete-all
  ship ([privacy](privacy.md)); consent before trace capture waits for the recorder.
- **R14** is in part: `feat/landing-v2` is merged (PR #13); method and sample size, the claims
  gate, the framing check on the visitor's camera and the installable offline app ship.
- Everything else is open, and no roadmap branch is in flight. `majordomus plan list` is the
  current status.

### 1. R07: Local-only you can verify, and consent before any recording (new)

The pilot (R01) adds the first feature that keeps data about a person beyond one session: a
landmark trace. The guarantee that nothing leaves the device is therefore proved before that
capture exists.

- Build: a Playwright test that fails on any request other than a same-origin static asset during
  a whole session and during trace capture; a Content Security Policy whose `connect-src` is
  `'self'` and does not let the session talk to another origin; a visible "0 bytes sent" state;
  a consent screen before trace capture; and delete-all.
- **Acceptance:** a Playwright run of the full routine with trace capture on records 0 requests
  that are not same-origin assets. The CSP is asserted on every page. After delete-all and a
  reload, `localStorage` and IndexedDB hold 0 trace keys.
- Backed by: Codex (1), Sonnet (6, "in parallel with R01"), Haiku (7).

### 2. R01: A real-camera pilot (new)

- Build: opt-in, on-device recording of landmark streams only (never video), with rep boundaries
  labelled by hand. Conditions: a phone leaned on a bottle, gloves on, side and front views,
  good and poor light, plus negative clips (lying on a sofa, kneeling, stretching, walking past).
- **Acceptance, stage A (the owner, which unblocks the guards):** at least 30 labelled reps per
  exercise for each view and light, and 20 minutes of negative clips. The report gives precision
  and recall per exercise, and the rules reach at least 0.90 on both, with at most 1 false session
  start per 20 negative minutes. When they do not, the report is the finding that R03 and R04 fix.
- **Acceptance, stage B (before any public accuracy claim or classifier):** at least 300
  labelled reps from at least 6 people on at least 2 phones, and at least 60 negative segments.
  10% of the labels are labelled a second time, and the two labellers agree on at least 95% of them.
- Backed by: Codex (2), Sonnet (1), Haiku (1).

### 3. R02: A replay harness, with the demo athlete as a trace fixture (new)

- Build: pilot traces and their labels replayed through the analysers in CI. The demo athlete
  becomes a recorded trace that CI, the landing page and the README figures all read, so the
  number on the landing page and the number in the tests come from the same data.
- **Acceptance:** 3 consecutive runs give identical counts. The job fails when recall for any
  exercise drops more than 2 points below the committed baseline, or when the false-start rate
  on negative segments rises above it. A test proves that CI, the landing page and the README
  read the same fixture bytes.
- Backed by: Codex (3), Sonnet (2), Haiku (2).

### 4. R03: A guard before a session opens (new)

Until 4a84c69 a torso tilt of `PLANK_TILT` or more opened a push-up session for any lying
posture, such as someone on a sofa; now a session opens only on a whole rep. The rest of R03 is
open: arming on visible hands and feet after a stand-to-plank, and the minimum-session rule. PR #3 (`fix/arm-circles-any-plane`)
accepts a person who is in view without their hips. That makes the guard more urgent, so its
negative clips must include a person sitting at a desk.

- Build: the push-up analyser arms only when hands and feet are visible, the body line is stable
  and the person moved from standing into a plank. A session shorter than 3 reps or 20 s is not
  written to the journal, or is written marked unverified.
- **Acceptance:** replaying the R01 negative clips opens 0 sessions. Vitest fixtures of a sofa, a
  bed and a desk open 0 sessions. At least 9 of 10 valid push-up starts open a session within 3
  reps. Playwright asserts that a session below the minimum adds no record to `localStorage`.
- Backed by: Codex (4), Sonnet (3), Haiku (3). Proposed as new in round 2 by all three.

### 5. R04: A quality gate in front of the analysers (new)

- Build: visibility, jitter and frame-rate scores. While a key joint is unreliable, counts and
  cues are suppressed and one spoken recovery prompt plays. A fallback from the wrist to the elbow
  and shoulder for gloved hands is built only if the pilot shows that it stays accurate.
- **Acceptance:** in 20 replay cases with a key joint below 0.5 visibility for at least 1 s, or
  below the exercise's frame-rate limit, the analysers add 0 reps and 0 cues while the input is
  unreliable, and play at most 1 prompt per 10 s. On clean traces the gate suppresses fewer than
  2% of true reps. The limit was 15 fps for everything until the corpus showed that five exercises
  count correctly at 8 fps. Reps now pause only below the rate where the corpus starts inventing
  counts, and between that and the cue limit the view says that reps may be missing; the limits
  and their measurement are in
  [recognition.md](recognition.md#the-quality-gate-gatets), the decision in
  [I007](../.ai/repo/project/issues/I007.yaml).
- Backed by: Codex (6), Sonnet (4), Haiku (4).

### 6. R05: A framing check before training (`feat/plans-guides`, the AR framing guide)

- Build: a check that the whole body and the exercise's key joints are in view and that the view
  suits the exercise (push-ups side-on), with one spoken fix such as "move the phone back". It
  extends the AR framing guide on `feat/plans-guides` rather than adding a second one.
- **Acceptance:** with a fake camera, Playwright accepts at least 9 of 10 well-framed fixtures,
  rejects 10 of 10 fixtures with cropped feet or an unsuitable view, and shows the fix within 2 s.
- Backed by: Codex (5), Sonnet (5), Haiku (5, with the person lock merged in).

### 7. R08: Measure performance before rebuilding it (new; the measurement covers `feat/biomechanics-hud`)

- Build: a measurement harness, used in the first week together with R01. It runs on the owner's
  phone and on one mid-range Android, with the biomechanics HUD switched on and off. A Worker,
  OffscreenCanvas and adaptive resolution are built only when a budget is missed.
- **Acceptance:** over 20 minutes on each device, at least 24 fps median, p95 pose latency of at
  most 100 ms, a battery drain of at most 15 percentage points, and the throttle state logged.
  A replay with 30% of frames dropped keeps counts within 1 rep per 20, which proves the One Euro
  `dt` and the rep timing hold when frames are skipped.
- Backed by: Codex (7), Sonnet (7), Haiku (8).

### 8. R09: Confidence for fast punches, and a gate before the technique score ships (`feat/boxing-techniques`)

Punches blur at webcam frame rates. The technique score and rank on `feat/boxing-techniques` are
shown only where the input can support them.

- Build: a minimum frame rate and maximum latency for each exercise. Below them, the technique
  score and rank are hidden or marked as low confidence.
- **Acceptance:** Playwright hides the score whenever the frame rate is below 24 fps or p95 latency
  exceeds 100 ms. A replay at 15, 24 and 30 fps reports punch recall at each rate, and the score
  is hidden at any rate where recall is below 90%. The score and rank merge only after this test
  is green.
- Backed by: Codex (8), Sonnet (8, "a hard blocker for the score and rank branch"), Haiku (9).

### 9. R06: One cue at a time, and no medical claims (new; it binds the copy of `feat/boxing-techniques`)

- Build: at most one corrective cue, spoken at a rest boundary. A cue is switched on only after
  its trigger is validated on R02 traces. No copy anywhere, including the score and rank labels,
  claims an injury or makes a medical statement.
- **Acceptance:** Vitest allows at most 1 cue per rest boundary and per 8 s. A cue ships only when
  its trigger has at least 85% precision on R02 traces. A copy check finds 0 prohibited medical or
  injury phrases in the UI strings. A person reviews the copy too, because a word list cannot
  judge meaning.
- Backed by: Codex (9), Sonnet (9), Haiku (6).

### 10. R10: The trust ledger and one-tap recovery (new)

- Build: the confidence of each set shown on the summary. A one-tap count correction rewrites the
  run's idempotent record and keeps the correction as a local label. One tap recovers after the
  pose is lost, without writing a second record.
- **Acceptance:** Playwright corrects a set, recovers once from a lost pose and reloads 20 times.
  Afterwards the journal holds exactly 1 record for the run, with the corrected count and the
  label. 20 consecutive losses and recoveries create 0 duplicate records.
- Backed by: Codex (10), Sonnet (10), Haiku (10).

### 11. R14: An honest landing page and an installable app (`feat/landing-v2`)

- Build: the landing page states the method and sample size. It shows no accuracy figure until
  the stage B data exists. The framing check runs on the visitor's own camera. A service worker
  makes the app installable and lets it work offline. Deep links to the algoglyph One Euro plate
  are derived (R15a).
- **Acceptance:** Playwright finds the method and sample size on the page. A lint finds 0
  accuracy figures without a stated sample size. The framing check runs from start to end on a
  fake device. With the network cut, the installed app still serves a training session.
- Backed by: Codex (11), Sonnet (12), Haiku (14; Haiku would drop the installable app as growth
  rather than trust).

### 12. R11: The summary after a set, and progression (`feat/plans-guides`, training plans)

- Build: after each set, the most important fix, the trend against the last session, and a next
  target taken from the last clean set.
- **Acceptance:** with 10 replayed sessions, Vitest shows exactly 1 fix per summary, the trend
  equal to an independently computed difference, and the next target equal to the last clean set
  plus 1. When confidence is low, no trend is shown. Playwright shows the summary within 1 s of
  the end of the set.
- Backed by: Codex (12), Sonnet (11), Haiku (11).

### 13. R16: Locking onto one person (new)

- Build: the tracker stays on the person it calibrated on, and ignores a partner, a child or a
  pet that walks into the frame.
- **Acceptance:** on traces with two people, where the second is in view for more than 50% of the
  frames, the counts of the locked person are within 1 rep per 20, and 0 counts go to the second
  person.
- Backed by: Sonnet (13), Haiku (inside 5). Codex left it out of its list, then named it as a
  remaining risk.

### 14. R12: Personal calibration, built only if the pilot calls for it (new)

- **Condition:** R01 shows a systematic count error of more than 10% for one person across 3
  sessions.
- **Acceptance:** on a held-out session, calibration reduces the mean absolute count error by at
  least 20% and the spread of per-person error by at least 30%, compared with the global
  thresholds. When it does not, calibration is not built.
- Backed by: Codex (13), Sonnet (conditional), Haiku (12).

### 15. R13: An Axon/Nx classifier as a gated second opinion (`docs/axon-nx-plan`)

- Build: a classifier trained locally on R01 stage B landmark features. The rules stay the oracle
  and the fallback, and disagreements between the two are logged on the device.
- **Acceptance:** the classifier ships only if, on at least 100 held-out reps from people absent
  from its training data, it beats the rules by at least 5 F1 points per exercise, with a 95%
  bootstrap interval that excludes 0 and no higher false-positive rate.
- Backed by: Codex (14), Sonnet (14), Haiku (13). All three rank it last.

### 16. R15: algoglyph, owed by algoglyph and BoxER together (new)

From the algoglyph session. algoglyph is the owner's public gallery of seeded, interactive p5.js
simulations of algorithms and physics, in which every number is measured from the running state.

- **R15a, now:** links derived from BoxER's docs (`docs/wasm.md`) to a One Euro filter plate in
  algoglyph's signals wing. BoxER's CI checks those links. The plate uses only synthetic data,
  never camera data, and never the athlete's rendering, because algoglyph is public.
  **Acceptance:** the link check in CI finds 0 broken links.
- **R15b, after R02 is green:** the One Euro filter moves into a shared Rust crate
  (`algoglyph-kernels`, capability `algoglyph.filter.one-euro`), and BoxER uses that WebAssembly
  instead of its own copy, so the two implementations cannot drift apart.
  **Acceptance:** native output equals WebAssembly output on the shared fixtures in both
  repositories' CI. BoxER's TypeScript oracle equivalence test (ADR 0003) still passes. The plate
  passes algoglyph's catalogue-claim tests and its budget and pacing harness.
- Backed by: the algoglyph session (both parts). Sonnet and Haiku accepted R15a and put R15b in a
  later milestone, because it couples the releases of the two repositories. Codex placed the deep
  links inside R14.

## Deferred until real data exists

- A ghost reference pose with the gap at each joint: a dense overlay on joints nobody has
  validated, against the agreed preference for a lighter display.
- Voice commands: a tap-only path is proved first. A loud room or a shouting trainer triggers
  false commands.
- Shareable session cards: only after R01, rendered on the device, with the user approving each
  field and seeing exactly what the card holds. No frame and no landmarks go on a card.
- An open library for the trace format and the analyser API: freezing a format before the corpus
  exists would fix the wrong one.
- Confidence intervals, and any reading of symmetry or fatigue drift as a diagnosis: only after
  R01 shows that the landmarks support them. The symmetry and punch-fatigue readouts already in
  the biomechanics panel are observations, not judgements.
- The kinetic-energy HUD (`feat/biomechanics-hud`): recommended as an optional view, not the
  default training screen, with its cost measured in R08. On `main` the overlay is on by default
  (`?hud=0` or the switch turns it off) and the charts are opt-in; R08 decides whether the
  default stays.

## See also

- [Consultation record](../.ai/repo/project/consultations/2026-12-06-roadmap-consultation.md):
  the three rounds, condensed.
- [Recognition rules](recognition.md): the thresholds this roadmap puts to the test.
- [Testing](testing.md): the suites and the coverage gate that the acceptance tests join.
- [Privacy](privacy.md): the promise that R07 turns into a test.
- [The pose kernel](wasm.md): the One Euro filter that R08 and R15 measure and share.
