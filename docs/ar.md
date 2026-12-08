# AR pads

A coach with focus mitts holds them where a punch should land and calls a number. The AR pads
mode does the same over the camera picture: virtual pads appear next to your own body, sized by
your shoulders, and you hit them. A hit counts only for a punch the camera training itself
recognises, so the pads train reaction, accuracy and combinations with the same judge the
journal trusts. Nothing leaves the device.

- In the app: <https://korczis.github.io/prismatic-boxer/app/#/ar> (camera), or the demo athlete
  sparring with the pads, no camera needed:
  <https://korczis.github.io/prismatic-boxer/app/#/ar?src=demo>.
- Code: [`src/ar/`](../src/ar/) (placement, judge, sparring partner, record, WebXR),
  [`src/ui/ar.ts`](../src/ui/ar.ts) (the view), [`src/ui/ar-guide.ts`](../src/ui/ar-guide.ts)
  (the page's Czech manual), [`src/vision/draw.ts`](../src/vision/draw.ts) (the detection layer).
- Tests: [`tests/unit/ar.test.ts`](../tests/unit/ar.test.ts),
  [`tests/e2e/ar.spec.ts`](../tests/e2e/ar.spec.ts) and, with the real pose model on a synthetic
  video, [`tests/e2e/ar-camera.spec.ts`](../tests/e2e/ar-camera.spec.ts).
- Feature record: [`.ai/repo/features/ar-targets.md`](../.ai/repo/features/ar-targets.md).

## Using it

1. Prop the phone or laptop at chest height, portrait or landscape. Stand about 2 m away,
   facing it, so the head, both shoulders and both hands stay in the picture at full reach; the
   framing advice of the training view is shown until the picture is right.
   Light from the front: a window behind you hurts recognition most.
2. Choose the drill. Every setting is a key of the address, so a drill is a link:

   | Key | Meaning | Range ([`LIMITS`](../src/ar/pads.ts)) |
   | --- | --- | --- |
   | `level` | `easy`, `normal`, `hard`: pad size, how long it stays up, the speed a fist needs | |
   | `tempo` | pads per minute inside a combination | `LIMITS.tempo` |
   | `combo` | pads per combination | `LIMITS.combo` |
   | `rounds` | combinations in the drill | `LIMITS.rounds` |
   | `seed` | which combinations are drawn (the same seed, the same drill) | |
   | `stance` | `auto` (read from the camera), `orthodox`, `southpaw`; a southpaw squarely facing the lens should set it, because the stance is read from depth | |
   | `src` | `demo` starts the sparring partner at once; `camera` with `go=1` the camera | |
   | `pad`, `round` | the pad or combination whose detail is open | |
   | `max` | `1`: the picture fills the screen (Escape returns it) | |
   | `speed` | the demo partner's playback speed (`1` is real time) | |
   | `hud`, `panel` | the biomechanics overlay off (`hud=0`) and its open panel, as in the training view | |

3. The drill waits for the person: the framing must be right and the guard held for
   `GUARD_HOLD` ms, then a countdown of `LEAD_IN` ms beeps every second. The pads come on the
   beat, `REST_BEATS` beats of rest between combinations; each pad, hit and miss has its sound.
   The last pad (or **Ukončit a uložit**) ends the drill and saves it. A drill without one
   recognised punch is not saved.

The drill runs on its own clock ([`ArSession.clock`](../src/ar/judge.ts)). It stands still while
nobody is in view and while the tab is hidden, and moves at most `MAX_STEP` ms between two frames.
After `AWAY` ms without anybody the drill waits for a held guard again. The journal gets this
clock's time, so a pause is never training time.

## Where a pad goes

[`anchorOf`](../src/ar/pads.ts) reads the body frame of each pose from the image landmarks:
the shoulders' midpoint is the origin and one shoulder width the unit (never less than 1.5 times
the head's height above the shoulder line, so a body turned side-on keeps a sensible unit). Both
axes are measured in heights of the picture, with the camera's own aspect ratio, so a pad is the
same circle on the body in 4:3, 16:9 and 9:16; the shadowbox analyser gets the same ratio. The
lead side follows the stance the shadowbox analyser reads (orthodox until it knows) or the one
set. The anchor follows the body with the time constant `ANCHOR_TAU` (ms), so a punch's shoulder
turn does not shake the pads at any frame rate.

A pad's centre is an offset in shoulder widths from that origin, towards the lead side, down and
out towards the camera. A lens shows a nearer fist larger and further from the picture's centre,
so [`placePad`](../src/ar/pads.ts) moves the pad to where the fist will show: the distance of the
shoulders follows from their size in the picture and an assumed focal length (`FOCAL`, 67 degrees
across the longer side; a browser does not tell the real one). The demo's picture is flat and
square and needs no correction.
The offsets are the one hand-measured part: where the demo athlete's fist is at the peak of each
punch. A unit test holds them there (every peak inside its pad even on `hard`). The pad's
number and the punch kind it takes come from `TECHNIQUES`
([`src/analysis/techniques.ts`](../src/analysis/techniques.ts)); the combinations come from its
`COMBOS`, cut to the chosen length or carried on with the pads they do not yet end on, in number
order (`patternsFor`).

| Level | Pad radius (shoulder widths) | Pad up (ms) | Fist speed (m/s) |
| --- | --- | --- | --- |
| `easy` | 0.45 | 2000 | 1 |
| `normal` | 0.33 | 1400 | 1.5 |
| `hard` | 0.24 | 1000 | 2 |

| No. | Pad | Hand | Punch kinds it takes | Speed read | Centre (x, y, out) |
| --- | --- | --- | --- | --- | --- |
| 1 | `jab` | lead | `straight` | forward | 0.31, 0.02, 1.8 |
| 2 | `cross` | rear | `straight`, `overhand` | forward | -0.38, 0.02, 1.65 |
| 3 | `hook` | lead | `hook` | swing | 0, 0, 1 |
| 6 | `uppercut` | rear | `uppercut` | swing | -0.29, -0.55, 0.85 |

The two tables are written by `docTables()` in [`src/ar/pads.ts`](../src/ar/pads.ts); the unit
test refuses this page when they no longer match the constants.

## How a hit is judged

Every frame goes through the camera training's
[`ShadowboxAnalyzer`](../src/analysis/shadowbox.ts) and through the judge
([`ArSession`](../src/ar/judge.ts)), which also keeps each wrist's recent path: its position in
the picture, its speed towards the camera (world z per second) and its whole speed (m/s). A pad
is hit when, at the moment the analyser recognises a punch:

1. the pad is up and takes that punch kind (`accepts`);
2. the punch came from the pad's hand: lead or rear by the recognised stance;
3. the fist landed on the pad ([`landing`](../src/ar/judge.ts)): for a straight punch, where the
   arm reached furthest in the last `STRIKE_WINDOW` ms; for a hook or an uppercut, where the
   sweep turned back (by `SWEEP_BACK` m, at the latest `SWEEP_MS` after recognition). A fist
   resting in guard in front of a pad lands nowhere;
4. on its way from the guard the fist's peak speed reached the level's speed: towards the camera
   for the straight pads, the whole speed for the hook and the uppercut. A straight punch thrown
   at the lens loses its depth in the pose model, and its speed with it. The judge knows it by the
   analyser's own `FORESHORTENED` test and then asks for no speed: recognition and the landing
   point decide.

The earliest pad that all four hold for is hit. A recognised punch that hits nothing is *stray*.
A pad still up past its time is *missed*.

| Number | Meaning |
| --- | --- |
| Hits, misses | pads hit, and pads that came down unhit |
| Hit rate | hits / pads shown |
| Accuracy | hits / punches recognised during the drill: the share that landed on a pad |
| Reaction | from the pad going up to the fist landing, ms; under `MIN_REACTION` the hit counts and the time is left out of the mean (the punch was already under way) |
| Speed | the fist's peak speed on its way from the guard, m/s; none for a punch at the lens |

## The events other code reads

The judge is a pure function of frames. [`padHitEvents(frames, config)`](../src/ar/judge.ts)
returns one `PadHitEvent` per pad that came down:

```ts
interface PadHitEvent {
  t: number;                       // frame time, ms
  result: 'hit' | 'miss';
  hand: 'left' | 'right';
  joint: 15 | 16;                  // MediaPipe wrist landmark
  target: 'jab' | 'cross' | 'hook' | 'uppercut';
  number: number;                  // boxing number of the pad
  index: number;                   // the pad's place in the drill
  point: { x: number; y: number } | null;          // the landing (hit) or the pad (miss), 0..1
  world: { x: number; y: number; z: number } | null; // the wrist, metres around the hips
  velocity: number | null;         // m/s; null when the arm pointed at the lens
  reactionMs: number | null;       // null under MIN_REACTION
}
```

The live page dispatches each as a `boxer:pad-hit` DOM event from the stage, and keeps the
round's list as JSON in `data-events` of the hidden `[data-slot="boxer-skeleton"]` element of
the results: the hook a 3D replay of the round's hits attaches to.

## On screen

- **Pads**: red with the punch number, a white ring that empties as the pad's time runs out;
  lime and growing on a hit (`FLASH_MS`), grey and struck through on a miss.
- **Wrist trails** ([`drawDetection`](../src/vision/draw.ts)): the last `TRAIL_MS` of each
  wrist, lime left and cyan right, thick where the fist was fast enough to hit.
- **Hit cones**: from each live pad's shoulder to the pad, brighter while that hand is fast.
- **Guard**: an arc under the chin, a closed green ring with both fists up, an open amber one
  with the guard down (the analyser's own guard reading).
- With `prefers-reduced-motion` the trails, the brightening cones and the growing, fading flash
  are left out; a pad's outcome simply stands for `FLASH_MS`.
- The picture is shown whole, in the camera's own shape, and fills the screen when maximised.
- The skeleton and the **HUD** switch are the biomechanics overlay of the training view.
- **Live charts** (ECharts, `ar-reaction` and `ar-accuracy` in the
  [chart registry](../src/ui/charts.ts)): reaction per pad against the pad's time, and the hit
  rate per pad type. A pad's bar opens the pad; a type's bar its glossary entry. Combination
  cards open the combination's pads; pad type cards lead to the glossary.

## The demo: a sparring partner

With `src=demo` the synthetic athlete ([`src/ar/sparring.ts`](../src/ar/sparring.ts)) waits
in an orthodox guard and throws each pad's punch after a reaction time from `REACTIONS`, cut
from its `boxOrthodox` drill, never two punches at once. It throws by the drill's clock, so a
pause stops both. The seventh reaction is slow on purpose:
on `normal` it misses, so the demo shows a miss too. It plays through the same
[`DemoSource`](../src/vision/demo.ts) as the training's demo, so the e2e test runs it on a fake
clock.

## Journal

The end of a drill saves one record ([`sessionFromPads`](../src/ar/record.ts)): a shadowboxing
block with the punch kinds the analyser counted and `padTargets`, `padHits`, `padMisses`,
`padReactionMs`, `padAccuracy` in its detail. Its id is the drill's run id, so saving again
is a duplicate, never a second record ([ADR 0002](../.ai/repo/adrs/0002-one-guided-routine-makes-one-journal-record-idempotent-by-ru.md)). A failed write keeps the
result on the page with a retry; the toast can take the record back. If the camera fails during a
drill, what was played is saved.

## WebXR

Where `navigator.xr` supports `immersive-ar` (else `immersive-vr`), an **XR** button appears
in the stage's header; elsewhere it stays hidden. It is a **preview driven by the demo athlete**:
a phone held up or a headset worn has no camera facing the person, so it judges nobody's punches,
and it is disabled while a drill runs on the camera. The session
([`src/ar/xr.ts`](../src/ar/xr.ts)) draws the drill's live pads at arm's reach, on the side the
stance asks for, in plain WebGL: discs coloured by hand with a ring of the time left. It closes
with the drill, on an error and when the page is left. It needs no network and no library, so the
site's Content Security Policy holds. The tests stub `navigator.xr` and `XRWebGLLayer`; no real
headset has run it.

## Explained on algoglyph

<!-- boxer:derived:begin algoglyph -->
Live simulations in the sister gallery [algoglyph](https://korczis.github.io/algoglyph/), on synthetic data; none of them sees a camera. Written by `scripts/readme.mjs` from `PLATES` in [`src/landing/family.ts`](../src/landing/family.ts).

- [Reaction time through a camera](https://korczis.github.io/algoglyph/#/p/reaction-time): The pads drill times a reaction from the pad going up to the landing of the punch recognition accepts, so the time holds the movement and the recogniser's delay too; the plate shows how a detector's threshold and the frame rate shift such a time. Here: [How a hit is judged](#how-a-hit-is-judged).
<!-- boxer:derived:end algoglyph -->

## Limits

- The camera sees a hand, not an impact: a hit is a landing point and a speed, never a force.
- Depth is the pose model's weakest axis; a straight punch at the lens is judged without a speed.
- The judge reads punches and fists from the pose model's own landmarks, as the training does
  ([recognition.md](recognition.md)); the app's One Euro filter steadies the guard, the framing,
  the pads' place and the drawn skeleton. On the synthetic athlete facing the lens (depth cut to
  30 %) the filtered pose alone lets at most 2 of 16 punches through; read before the filter, 14
  of 16 pads are hit at 30 poses a second, with or without 4 cm of jitter; the partner is too slow
  for the other two ([`ar.test.ts`](../tests/unit/ar.test.ts)).
- A slow device sees fewer punches. How many fewer is not measured for the pads; the training's
  punch recall at 15, 24 and 30 poses a second is ([recognition](recognition.md)).
- Another exercise in front of the pads (a plank, lunges, jumping jacks) neither starts a drill
  nor hits a pad. Dropping the guard to begin one may count as one punch beside the pads.
- Pad positions are measured on the demo athlete. The tests also judge it as a southpaw, squarely
  at the lens, and through a pinhole camera at three shapes and two distances, but it is one
  kinematic model. **No real person's punches have been measured.** A labelled trace of real
  punches from a person who consented is the condition for this feature to leave `experimental`.
- The perspective correction assumes a level camera and a usual field of view. A camera tilted
  far up or down shifts where a fist shows.
- Leaving the page mid-drill discards the drill; **Ukončit a uložit** saves what was shown.
