---
schema: knowledge/v1
id: recognition-tuned-on-a-model
kind: knowledge
class: lesson
title: "The recognition thresholds are tuned on the kinematic athlete; real-world accuracy is not yet measured"
description: "Before changing a threshold in src/analysis/, before claiming recognition accuracy, or when a real training disagrees with the count."
status: verified
epistemics: observed
date: 2026-12-06
tags:
  - recognition
  - testing
  - honesty
provenance:
  origin: authored
---

# The thresholds are tuned on a model, not on people

## What is true (2026-12-06)

- Every threshold in `src/analysis/` (`PUSHUP_UP`, `PUSHUP_DOWN`, `PUSHUP_SHALLOW`,
  `PUSHUP_LINE`, `LINE_VISIBILITY`, `PLANK_TILT`, `ARMS_STRAIGHT`, `CIRCLE_RADIUS`,
  `CIRCLING_SPEED`, `UPRIGHT_TILT`, `RETRACTED`, `EXTENDED`, `STRAIGHT_ELBOW`, `SWING`,
  `PUNCH_WINDOW`, `REFRACTORY`, `GUARD_GRACE`, `DETECT_HOLD`, `END_IDLE`) was chosen against the
  kinematic athlete in `src/demo/synth.ts` (two-bone inverse kinematics, ±2 mm noise) and holds
  the unit tests in `tests/unit/analysis.test.ts` and `tests/unit/coach.test.ts`.
- No count has yet been compared with a real person filmed by a phone. The first real training
  is the measurement; until then a claim of accuracy is not made anywhere.
- The synthetic athlete found real false positives that a person would also trigger: raising
  the guard from hanging arms read as an uppercut, dropping the hands read as a straight punch,
  the plank-to-standing transition read as punches. Each is now refused by a posture rule and a
  test.
- An independent Codex review found that `bodyLine()` averaged the hidden far side of a side-on
  push-up; it now reads the better-seen side and is not judged below `LINE_VISIBILITY`.

- 2026-12-06, the first real report: the owner circled their arms hard in front of the camera
  and nothing was recognised ("točím rukama jako blázen a nerozpozná se nic"). The arm circle
  reader looked only in the sagittal plane and averaged both wrists' positions, so windmills in
  the frontal plane (no depth for a camera to see) wound to nothing, and arms circling half a
  turn apart cancelled out. The synthetic athlete only ever circled both arms in step, forwards.
  The reader now winds per arm in both planes (`armSamples`, `PLANE_REACH`). The motions
  `circlesSide`, `circlesAlternate` and `circlesFlat` reproduce the report: the first two failed
  before the fix (4 of 10 circles; 63 phantom backward circles). Real-world accuracy is still
  unmeasured.
- The same day the owner's screen recordings showed the real blocker: the status read "Nikdo v
  záběru" (nobody in view) while the pose skeleton was drawn on them. A laptop camera sees only
  the upper body, and `present()` demanded a visible hip, so every analyser returned nothing.
  Presence now needs one shoulder; `torsoTilt()` reads upright when the hips are hidden
  (`hipsSeen`). Every synthetic frame had shown the whole body, so no test could see this; the
  `upperBody()` test helper now hides the hips the way a desk does.

- 2026-12-07, the real pose model on a rendered synthetic athlete (fake camera, 30 fps, 25 s of
  windmills face on): 1 of 17 slow circles and 16 of 25 faster ones were counted. The model draws
  a wrist crossing the chest in to its shoulder, where the angle is unreadable, and one jittery
  picture there read as a change of direction and dropped the circle. Gaps are now joined
  (`BRIDGE_MS`, `BRIDGE_TURN`) and a reversal is judged by the angle turned back (`TURN_BACK`):
  17 of 17 and 25 of 25. The kinematic athlete's perfect landmarks could not show this;
  `modelWindmill()` in the test helpers replays the model's own output. A CI failure that looked like a slow runner led
  here: look at the model's landmarks before loosening a test.

- 2026-12-06, boxing techniques: every technique came with a drill in `synth.ts` first, and the
  negatives found what the positives could not. Arm circles with squeezed depth read as body
  uppercuts until a body shot had to start from the guard (`FROM_GUARD`); the loops of separate
  punches added up to a phantom arm circle over a long round until resting arms forgot the turn
  (`CIRCLE_REST`). Write the negative motion, and run it for a minute, before trusting a
  threshold.

- 2026-12-07, the replay harness (roadmap R02, PR #16): landmark traces under
  `tests/fixtures/traces/` are replayed through the coach and scored against labelled counts, and
  CI holds recall to `baseline.json`. Its only trace is the demo athlete, labelled from the
  motion's own truth, so its perfect score measures nothing about people; it is where the pilot's
  traces (R01) will be measured (`docs/replay.md`).

## How to apply

- A threshold change ships with a synthetic case that fails before it and passes after.
- When the owner reports a miscount, reproduce it as a synthetic motion in `synth.ts` first.
- Record real-world measurements here (date, phone, distance, exercise, counted vs true), and
  with the person's consent add the labelled trace beside the demo athlete's, so the replay
  keeps measuring it.

See also: `docs/recognition.md`, `docs/replay.md`, rule `project.new-code-tested`.
