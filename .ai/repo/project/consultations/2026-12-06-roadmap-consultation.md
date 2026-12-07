# Roadmap consultation, 2026-12-06: three rounds

The owner asked, in Czech: "consult for 3 rounds with the other peers, AIs, LLMs, nodes and the
mesh, so they develop it as far as possible". This record condenses what each reviewer said and
how the disagreements were settled. The converged result is [docs/roadmap.md](../../../../docs/roadmap.md).
Reviewers' statements are opinions. A claim about the code is marked when it was checked.

## How the rounds ran

- **Tooling.** A Majordomus task (`majordomus start`) was opened in this repository's worktree
  `docs/roadmap-consult`. Each round was recorded as a reasoning assessment (critical
  materiality, low confidence), and `scripts/advisor-consult` of prismatic-majordomus (ADR 0098)
  carried the question to the advisors that each recorded plan selected:
  `MAJORDOMUS_REASONING_MODE=strict` for the cloud advisors and `offline` for the local runtimes.
  The plans, the consultations and their typed failures are under `.ai/local/state/reasoning/`,
  which is local to the checkout and never tracked. This file is the tracked summary.
- **Independence.** In round 1 every reviewer answered alone. Round 2 gave every reviewer the
  same anonymised union of the round-1 proposals (U01-U27) and asked it to critique and rank them
  without counting votes. Round 3 gave every reviewer a draft converged list (R01-R16) and asked
  for a final order with one measurable acceptance test per item.
- **Reviewers that answered.** Codex (through `advisor-consult`, in a read-only sandbox) and two
  Claude subagents on different models (Sonnet and Haiku), each started with a fresh context and
  told to read only. Those two were added because only one catalogue advisor answered, and three
  independent voices were wanted. Answers from one vendor would count as one opinion. These come
  from two vendors and two model sizes.
- **Mesh.** The Claude session working on algoglyph was asked one question: what algoglyph is,
  and how BoxER should connect to it. Its answer arrived through the coordinating session. A mesh
  review request (`majordomus_mesh_review_request`, round 1) was replicated to the runtimes, and
  none answered within the session.

## Who answered, per round

| Advisor | Round 1 | Round 2 | Round 3 |
| --- | --- | --- | --- |
| Codex | answered (opposes the hypothesis, high confidence) | answered (opposes vote-count ranking, medium) | answered (an alternative order, medium) |
| Claude Sonnet | answered | answered | answered |
| Claude Haiku | answered | answered | answered |
| ChatGPT | failed: `auth_failed`, the API answered HTTP 401 | not selected: the 1-hour authentication circuit was open | not selected: the circuit was open |
| Gemini | failed: `auth_failed`, "the account's tier no longer admits" the CLI | not selected: the circuit was open | not selected: the circuit was open |
| Ollama | failed: `unavailable`, no model pulled (pulling one would take the disk below the 35 GiB floor) | failed, for the same reason | failed, for the same reason |
| LM Studio | failed: `unavailable`, no server on 127.0.0.1:1234, and the only downloaded model is an embedding model | failed, for the same reason | failed, for the same reason |
| algoglyph session (mesh) | answered, on algoglyph only | n/a | n/a |
| Mesh review request | no runtime answered | n/a | n/a |

Codex was also probed with other models (`-m gpt-5.5`, `-m gpt-5`). The ChatGPT account behind
it refuses both, so every Codex answer comes from the configured default model.

## Round 1: what would make it ten times better (condensed)

- **Codex:** the breadth in flight does not touch the clearest risk, which is whether recognition
  and coaching work for real people at real phone placements. Measure a consented real-camera set
  first. Gate counts by joint visibility. Add a spoken framing check, validation of the expected
  view, one cue at a time, measured latency on real phones, one-tap recovery without a duplicate
  record, and a framing silhouette rather than a dense HUD. Report asymmetry only when both sides
  are seen. Shareable summaries without frames.
- **Sonnet:** ground-truth capture of landmarks only, with a one-tap human count, as the first
  milestone. Per-session calibration. A quality gate that says "step back" instead of miscounting.
  A replay harness in CI. Audio as the primary interface. Phase features (tempo, range of motion,
  fatigue). A Worker with a thermal budget. The classifier only as a second opinion. Local-only
  made verifiable (CSP, a network-fail test). An honest landing page with an accuracy table, and a
  PWA. An open trace format.
- **Haiku:** a labelled corpus from the owner and volunteers. Wrist fallback for gloved hands.
  Personal baselines in place of 145/0.6/0.85. One cue per set, at rest. A progressive routine. A
  framing check and a ghost reference pose. A Worker and a thermal governor. A classifier in place
  of the tilt-first priority. Local labels from confirm and reject. A Playwright network-abort
  test. A "does it see me?" check on the landing page.
- **Risks every reviewer raised:** thresholds that never met a real body; scope sprawl; phone
  heat; punch blur at webcam rates. Haiku added a specific one: `PLANK_TILT ≥ 55` opens a push-up
  session for a person lying on a sofa and writes a false record.
- **Checked:** Haiku said the journal has no export. That is wrong: `docs/privacy.md` documents
  JSON export and import. The union carried the correction, and the claim was dropped.

## Round 2: critique of the union (condensed)

- **Every reviewer ranked first:** real-camera ground truth plus replay (U01, U02), then the
  quality gate (U03). The classifier (U19) was ranked last or gated by all three.
- **New in round 2:** a session-open guard against the false plank (all three); a minimum frame
  rate per exercise, with the technique score hidden below it (Haiku, and Sonnet as "fast-motion
  handling"); a session admission rule (Haiku); a deterministic demo fixture shared by CI, the
  landing page and the README (Haiku); a person lock and a per-set trust ledger with one-tap
  correction (Sonnet); consent and delete-all for traces (Sonnet).
- **Judged wrong or overvalued:** the ghost pose (Sonnet); voice control (Haiku); an accuracy
  table before data exists (Haiku: it looks fabricated); share cards before data (both); an open
  library, which would freeze the wrong schema (both); the shared algoglyph crate, which couples
  two repositories' releases (both); asymmetry and the inferred cause of a fault as diagnoses
  (Haiku). The ban on medical claims should be a hard copy rule (Sonnet).
- **Codex:** against ranking by votes. Start with a narrow pilot on the owner and build the
  Worker, calibration and classifier only when that pilot calls for them. Codex added the
  session-open guard itself.

## Round 3: convergence (condensed)

The three final lists agree on the spine R01 → R02 → R03, on R04/R05 → R08 → R09 → R06 → R10,
and on putting the classifier last. Codex moved R07 to the front. The thresholds differed, and
how each difference was settled is below.

## Disagreements and how they were settled

The number of reviewers on a side never decided anything. Each one was settled by a dependency,
by evidence in the repository, or by keeping the stricter test.

1. **Privacy before or after the pilot.** In the draft, R07 came after R01. Codex said it must
   come first, because the pilot adds the first stored data about a person. Sonnet said to run it
   in parallel. *Settled by dependency:* trace capture is a new data path, and ADR 0001 promises
   that nothing leaves the device, so R07 is rank 1.
2. **CSP `connect-src 'none'` (Sonnet) against a policy that does not break asset loading
   (Codex).** The pose model and its WebAssembly are fetched at run time (ADR 0001). *Settled by
   the repository:* `connect-src 'self'`, and the Playwright network test is what proves nothing
   leaves the device.
3. **The size of the pilot.** Codex: the owner, about 30 reps per exercise. Sonnet: at least 300
   reps and at least 60 negative segments. Haiku: at least 300 reps from 6 people. *Settled by
   what each item needs:* stage A, from the owner only, unblocks the guards. Stage B, the large
   multi-person set, is required before any public accuracy figure (R14) and before the classifier
   (R13).
4. **The Worker and thermal governor early (Sonnet, round 2) or after a measurement (Codex,
   Haiku).** *Settled:* the measurement starts in week one together with the pilot, and the
   Worker is built only if a budget is missed (R08).
5. **Latency and battery limits.** p95 latency: 100 ms (Codex) or 120 ms (Sonnet). Battery: 12
   percentage points (Sonnet) or 15 (Codex, Haiku). *Settled:* 100 ms, because R09 uses the same
   limit and one number serves both, and 15 percentage points over 20 minutes. Both are starting
   targets that R01 revises.
6. **The bar for the classifier.** +3 F1 points with a bootstrap interval (Sonnet), or +5 points
   with no higher false-positive rate (Codex, Haiku). *Settled on the stricter test,* which
   combines all three conditions, because the rules remain the oracle.
7. **The technique score on `feat/boxing-techniques`.** Sonnet made R09 a hard blocker on merging
   the score and the rank. Codex and Haiku ranked R09 without saying so. *Adopted:* the score and
   the rank merge only after R09's test is green. This follows the agreed principle of no
   confident output from input that cannot support it.
8. **The person lock.** Haiku merged it into the framing check. Sonnet kept it as an item. Codex
   left it out, then named it as a remaining risk. *Settled:* it is a separate item (R16), since it
   needs traces with two people that the framing check does not.
9. **The installable app on the landing page.** Haiku would drop it as growth. Codex and Sonnet
   kept it. *Settled:* kept, because an offline service worker also strengthens the local-only
   proof (R07).
10. **algoglyph.** The algoglyph session proposed a shared One Euro crate with BoxER using its
    WebAssembly, derived deep links checked in CI, and synthetic data only. Sonnet and Haiku called
    the crate release coupling with no gain for the user. *Settled:* the deep links now (R15a);
    the crate after the replay harness is green, with native/WebAssembly parity tested in both
    repositories' CI and BoxER's TypeScript oracle test kept (R15b). The owner asked for these
    items to be owned by algoglyph and BoxER together.
11. **Fewer HUD elements (Codex, round 1) against the biomechanics HUD in flight.** *Settled:* the
    HUD is an optional view, not the default training screen, and R08 measures its cost.

## What algoglyph is, and what the session answered

algoglyph (`~/dev/algoglyph`, <https://korczis.github.io/algoglyph/>) is a public static gallery
of "plates". Each plate is one algorithm or physical system running live in the browser as a
seeded, interactive p5.js simulation, and every readout is measured from the running state. The
catalogue has no One Euro filter and no Kalman filter. The algoglyph session answered with three
points:

1. A One Euro filter plate in the signals wing, on a shared Rust crate, `algoglyph-kernels`, as
   the capability `algoglyph.filter.one-euro`. BoxER would use that WebAssembly instead of its own
   copy, so the two cannot drift. The plate owes tested catalogue claims, a pass through
   algoglyph's budget and pacing harness, and native output equal to the WebAssembly output.
2. Links from BoxER's docs to the plate, derived rather than typed, with a link check in BoxER's CI.
3. No shared rendering of the athlete, and synthetic data only, never camera data, because
   algoglyph is public.

## See also

- [docs/roadmap.md](../../../../docs/roadmap.md): the converged roadmap with acceptance tests.
- [recognition-tuned-on-a-model](../../knowledge/curated/recognition-tuned-on-a-model.md): why
  ground truth comes first.
- [advisors-on-this-machine](../../knowledge/curated/advisors-on-this-machine.md): what each
  advisor did when it was asked.
