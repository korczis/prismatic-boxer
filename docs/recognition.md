# Recognition rules

What each analyser reads, and when it counts or complains. Constant names refer to exports of
the named file under `src/analysis/`; their values live only there.

Coordinates come from MediaPipe Pose Landmarker. *Image* landmarks are normalised to the frame,
with y pointing down. *World* landmarks are in metres around the hips, oriented to the camera.
Angles are measured in world coordinates; up and down are judged in the image.

## Presence (`body.ts`)

A frame is analysed when at least one shoulder and one hip are visible (visibility ≥ 0.5).
Seen side-on, the far side is hidden, so one of each pair is enough. The better-seen arm is the
one whose shoulder, elbow and wrist have the higher minimum visibility. *Torso tilt* is the
angle of the shoulder-to-hip line from vertical in the image: 0 when standing, 90 when lying.

## Push-ups (`pushups.ts`)

- Analysed only while the torso tilt is at least `PLANK_TILT`.
- The elbow angle of the better-seen arm, smoothed, drives a state machine. The arms count as
  locked out at `PUSHUP_UP` or more. A descent to `PUSHUP_DOWN` or less is a full-depth rep,
  and it counts when the arms lock out again.
- A descent that passed `PUSHUP_SHALLOW` but not `PUSHUP_DOWN` is **shallow**. It is not
  counted; it adds a partial and the fault.
- The shoulder-hip-ankle angle below `PUSHUP_LINE` during a rep is a hip fault. If the hip lies
  below the shoulder-ankle line in the image, the fault is **hips sag**; otherwise it is
  **hips pike**.

## Arm circles (`armCircles.ts`)

- Analysed only while standing (torso tilt at most `UPRIGHT_TILT`).
- *Forward* is perpendicular to the shoulder line in the horizontal plane, towards the nose, so
  the reading does not depend on which way the person faces the camera. The wrist's direction
  from the shoulder, averaged over the visible arms, gives an angle in the sagittal plane: 0 is
  down, π/2 is forward, π is up.
- The angle is unwrapped and accumulated. Every full turn (2π) is one circle: a positive sign is
  **forward**, a negative sign **backward**. When the turning direction reverses at speed, the
  accumulator restarts, so half a turn the other way is never credited.
- Faults are judged per circle, from the frames turning at `CIRCLING_SPEED` or faster. When most
  of them have an elbow angle below `ARMS_STRAIGHT`, the fault is **bent arms**. When most have
  a sagittal reach below `CIRCLE_RADIUS` of the arm's length, it is **small circles**.
- The pace is circles per minute over the last few circles.

## Shadowboxing (`shadowbox.ts`)

- Analysed only while standing; leaving that posture forgets any half-thrown punch, so getting
  up from a push-up is never a punch.
- *Reach* is the wrist-to-shoulder distance as a share of the arm's length. A hand is *home*
  below `RETRACTED`.
- **Straight**: after the hand was home within `PUNCH_WINDOW` (+150 ms), the reach passes
  `EXTENDED`. The punch is judged at its peak, when the fist starts coming back. It counts only
  if the wrist stayed level with the shoulder: dropping the hands straightens the arm too. A
  peak elbow angle below `STRAIGHT_ELBOW` counts the punch and adds **bent punch**.
- **Uppercut**: a bent arm that started near the body rises by `SWING` within `PUNCH_WINDOW`
  and ends at or above shoulder height. Raising the guard from hanging arms starts from a
  straight arm, so it does not count.
- **Hook**: a bent arm at shoulder level sweeps in towards the body's midline by `SWING` within
  `PUNCH_WINDOW`. Winding up outwards does not count.
- After a punch, the same hand waits `REFRACTORY` before another one can count.
- **Guard**: judged only between punches, with both hands home and no punch in the last 300 ms.
  The guard is up when both wrists are near chin height and close to their shoulders. A guard
  down for `GUARD_GRACE` is one **guard down** fault per lapse. The guard share is the time
  with the guard up divided by the time between punches.

## Which exercise (`coach.ts`)

Every analyser sees every frame. Evidence is taken from the first rule that matches:

1. Torso tilt at least `PLANK_TILT`: push-ups.
2. Arms still turning at `CIRCLING_SPEED`, with a whole circle in the last 2 s: arm circles.
   Punches swing the arms fast too, but never through a full turn.
3. A punch in the last 2.5 s, or the guard up: shadowboxing.
4. Otherwise nothing.

Evidence must hold for `DETECT_HOLD` before it counts as detected. In automatic mode, a
detection opens a session. Counts are measured from where the previous stretch began, so the
reps that proved the exercise are not lost. The session closes when a different exercise is
detected, or after `END_IDLE` without it, and it ends at its last counted action. In fixed mode
(a routine step), the caller opens and closes the session.

## How the rules are tested

`tests/unit/` feeds the analysers poses from the kinematic athlete in `src/demo/synth.ts`:
clean motions, and variants with each fault (sagging hips, shallow reps, bent arms, dropped
guard), plus hand-edited poses (piked hips, small circles, a bent straight punch, a person
facing away). The expected counts are written into the tests.
