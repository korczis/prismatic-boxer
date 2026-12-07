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
- Tests: [`tests/unit/ar.test.ts`](../tests/unit/ar.test.ts) and
  [`tests/e2e/ar.spec.ts`](../tests/e2e/ar.spec.ts).
- Feature record: [`.ai/repo/features/ar-targets.md`](../.ai/repo/features/ar-targets.md).

## Using it

1. Prop the phone or laptop at chest height, portrait or landscape. Stand 1.5 to 2 m away,
   facing it, so the head, both shoulders and both hands stay in the picture at full reach.
   Light from the front: a window behind you hurts recognition most.
2. Choose the drill. Every setting is a key of the address, so a drill is a link:

   | Key | Meaning | Range ([`LIMITS`](../src/ar/pads.ts)) |
   | --- | --- | --- |
   | `level` | `easy`, `normal`, `hard`: pad size, how long it stays up, the speed a fist needs | |
   | `tempo` | pads per minute inside a combination | `LIMITS.tempo` |
   | `combo` | pads per combination | `LIMITS.combo` |
   | `rounds` | combinations in the drill | `LIMITS.rounds` |
   | `seed` | which combinations are drawn (the same seed, the same drill) | |
   | `src` | `demo` starts the sparring partner at once; `camera` with `go=1` the camera | |
   | `pad`, `round` | the pad or combination whose detail is open | |
   | `max` | `1`: the picture fills the screen (Escape returns it) | |

3. Once the shoulders are seen, the athlete gets `LEAD_IN` milliseconds in guard; then the
   pads come on the beat, `REST_BEATS` beats of rest between combinations. The last pad (or
   **Ukončit a uložit**) ends the drill and saves it.

## Where a pad goes

[`anchorOf`](../src/ar/pads.ts) reads the body frame of each pose from the image landmarks:
the shoulders' midpoint is the origin and one shoulder width the unit (never less than 1.5 times
the head's height above the shoulder line, so a body turned side-on keeps a sensible unit). The
lead side follows the stance the shadowbox analyser reads (orthodox until it knows). The anchor
follows the body with an exponential smoothing of `ANCHOR_SMOOTH` per frame, so a punch's
shoulder turn does not shake the pads.

A pad's centre is an offset in shoulder widths from that origin, towards the lead side and down.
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

| No. | Pad | Hand | Punch kinds it takes | Speed read | Centre (x, y) |
| --- | --- | --- | --- | --- | --- |
| 1 | `jab` | lead | `straight` | forward | 0.31, 0.02 |
| 2 | `cross` | rear | `straight`, `overhand` | forward | -0.38, 0.02 |
| 3 | `hook` | lead | `hook` | swing | 0.1, -0.02 |
| 6 | `uppercut` | rear | `uppercut` | swing | -0.29, -0.55 |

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
3. in the last `STRIKE_WINDOW` ms (the analyser's `PUNCH_WINDOW` plus the 150 ms it allows a
   straight punch to reach full extension) the wrist passed through the pad in the picture;
4. the fist's peak speed on that path reached the level's speed: towards the camera for the
   straight pads, the whole speed for the hook and the uppercut.

The earliest pad that all four hold for is hit. A recognised punch that hits nothing is *stray*.
A pad still up past its time is *missed*.

| Number | Meaning |
| --- | --- |
| Hits, misses | pads hit, and pads that came down unhit |
| Hit rate | hits / pads shown |
| Accuracy | hits / punches recognised during the drill (strays lower it) |
| Reaction | from the pad going up to the punch being recognised, ms |
| Speed | the fist's peak speed on the path that hit, m/s |
| Force estimate | `F = 2E / stroke`, `E = m v^2 / 2`, `m` = forearm and hand share of the body mass (de Leva, `FIST_MASS_SHARE`), the default mass of the biomechanics kernel; an order of magnitude, never a measurement |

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
  point: { x: number; y: number } | null;          // the wrist (hit) or the pad (miss), 0..1
  world: { x: number; y: number; z: number } | null; // the wrist, metres around the hips
  velocity: number | null;         // m/s
  forceEstimate: number | null;    // N
  reactionMs: number | null;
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
- The skeleton and the **HUD** switch are the biomechanics overlay of the training view.
- **Live charts** (ECharts, `ar-reaction` and `ar-accuracy` in the
  [chart registry](../src/ui/charts.ts)): reaction per pad against the pad's time, and the hit
  rate per pad type. A pad's bar opens the pad; a type's bar its glossary entry. Combination
  cards open the combination's pads; pad type cards lead to the glossary.

## The demo: a sparring partner

With `src=demo` the synthetic athlete ([`src/ar/sparring.ts`](../src/ar/sparring.ts)) waits
in an orthodox guard and throws each pad's punch after a reaction time from `REACTIONS`, cut
from its `boxOrthodox` drill, never two punches at once. The seventh reaction is slow on purpose:
on `normal` it misses, so the demo shows a miss too. It plays through the same
[`DemoSource`](../src/vision/demo.ts) as the training's demo, so the e2e test runs it on a fake
clock.

## Journal

The end of a drill saves one record ([`sessionFromPads`](../src/ar/record.ts)): a shadowboxing
block with the punch kinds the analyser counted and `padTargets`, `padHits`, `padMisses`,
`padReactionMs`, `padAccuracy` in its detail. Its id is the drill's run id, so saving again
is a duplicate, never a second record ([ADR 0002](../.ai/repo/adrs/)).

## WebXR

Where `navigator.xr` supports `immersive-ar` (else `immersive-vr`), an **XR** button appears
in the stage's header; elsewhere it stays hidden. It opens an immersive session
([`src/ar/xr.ts`](../src/ar/xr.ts)) that draws the drill's live pads at arm's reach in plain
WebGL: discs coloured by hand with a ring of the time left. The session only shows the pads; hits
are still judged from the camera. It needs no network and no library, so the site's Content
Security Policy holds. The e2e test stubs `navigator.xr` and `XRWebGLLayer` and checks that
frames are drawn and the session ends.

## Limits

- The camera sees a hand, not an impact: a hit is a fast pass through the pad.
- Depth is the pose model's weakest axis. Straight punches travel mostly towards the lens, so
  their speed is read in depth, and their pads sit just in front of the shoulder.
- Pad positions are measured on the demo athlete. How they fit people of other builds and
  other camera angles is not measured yet (roadmap: the pilot traces, R02).
- Pad offsets are in picture coordinates, so a 16:9 camera stretches them slightly on the
  vertical axis; the drawn ellipse is exactly the region the judge reads.
- Leaving the page mid-drill discards the drill; **Ukončit a uložit** saves what was shown.
