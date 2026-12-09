# Embedding the 3D skeleton

The 3D skeleton is a transparent body with its bones and joints that plays a boxing technique,
a recording or frames you give it, with the hits marked where they land. It is one component
(`src/viz3d/`, [ADR 0011](../.ai/repo/adrs/0011-three-js-draws-the-3d-biomechanics-scenes-one-shared-render.md))
with three doors: an `<iframe>` for any site, the `<boxer-skeleton>` element for pages of this
app, and `mountSkeleton()` for code. All three read the same spec.

See it first: the [3D gallery](https://korczis.github.io/prismatic-boxer/app/#/galerie) shows
every technique, the [3D laboratory](https://korczis.github.io/prismatic-boxer/app/#/laborator?technique=cross&speed=0.5)
has every control, and the [embed page](https://korczis.github.io/prismatic-boxer/embed/?technique=hook&camera=top&speed=0.25)
is what an iframe shows.

## Three ways in

### An iframe, on any site

```html
<iframe src="https://korczis.github.io/prismatic-boxer/embed/?technique=cross&speed=0.5&camera=side"
  title="3D kostra: direkt zadní rukou" width="480" height="420"
  loading="lazy" style="border:0"></iframe>
```

The parameters are the attributes below, in the query (`?`) or the hash (`#`). The page fills
the frame; a sidebar lists the other techniques and keeps your parameters; "Otevřít v BoxER"
opens the same view in the laboratory, in a new tab.

### The element, in this app

```ts
import { defineBoxerSkeleton } from './viz3d';
defineBoxerSkeleton();
```

```html
<boxer-skeleton technique="hook" layers="body,skeleton,trails,hits"
  camera="top" speed="0.25" autoplay loop></boxer-skeleton>

<boxer-skeleton controls="none">
  <script type="application/json">
    { "sequence": ["jab", "cross", "hook"], "playback": { "speed": 0.5 } }
  </script>
</boxer-skeleton>
```

Registering the element loads nothing heavy: three.js loads with the first element that
connects. Many elements on a page share one WebGL context and one animation loop, so a page of
cards is as cheap as one. A child `<script type="application/json">` or the `spec` property
carries a whole spec (frames, events); attributes win over it. A source attribute (`technique`,
`sequence`, `trace`) replaces the JSON's source and the events that belonged to it. Problems
with the spec (an unknown field, a technique that does not exist) are listed in `el.errors` and `data-errors`;
the element still draws what it could read. Two events, both bubbling: `skeleton-ready` (detail:
the view), or `skeleton-error` (detail: the message) when the recording or the renderer did not
load; the place of the skeleton then says so.

A page that plays skeletons with `controls="none"` gives its reader a way to stop them
(WCAG 2.2.2), as the gallery does with one button that calls `el.view.pause()` and `play()`.

### The figure of a page

[`src/viz3d/panel.ts`](../src/viz3d/panel.ts) is the moving figure of every page that explains a
movement: the technique and exercise guides, the entity pages, the glossary and the landing's live
cards. `panelHtml(panel,
at, max)` writes it and `mountPanel(root, panel, params)` drives it: one slider, one pause and one
full-screen button, with the moment and the full screen in the address. The page starts with the
2D figure of [`src/ui/figure.ts`](../src/ui/figure.ts); three.js loads when the figure comes near
the screen and the skeleton takes its place. Without WebGL or a connection the 2D figure stays and
the same buttons drive it. Importing the module loads no three.js.

### The module

```ts
import { mountSkeleton } from './viz3d';

const view = await mountSkeleton(el, {
  frames: [{ t: 0, joints: [[0, -0.7, 0] /* … 33 landmarks, metres */] }],
  events: [{ t: 400, kind: 'hit', joint: 16, force: 180 }],
  camera: 'follow', playback: { speed: 0.5, loop: true },
});
view.seek(400);
view.setLayers(['body', 'skeleton', 'hits', 'com']);
view.onChange((i) => console.log(i.state, i.time));
```

`mountSkeleton(el, spec, { live: true })` makes a live view: no clip, frames come through
`view.push(frame, t, raw)`, as the laboratory does with the demo athlete (`#/laborator?src=demo`)
and the training view with the camera (`#/trenink?3d=1`, off by default).
The view's API: `play`, `pause`, `seek(ms)`, `setSpeed`, `setLayers`, `setStyle`,
`setCamera(preset | {yaw, pitch, dist})`, `setMirror`, `push`, `info`, `onChange`, `error` (why
there is nothing to see, or null), `dispose`. A pushed frame without world landmarks is lifted
from its image points by the shoulder width, and the view says that its depth is a guess.

## The spec

A JSON object; its schema is `SPEC_SCHEMA` in [`src/viz3d/spec.ts`](../src/viz3d/spec.ts)
(JSON Schema draft 2020-12). What moves is the first of these that is present:

| Field | What it is |
|---|---|
| `frames` | `[{ t, joints: [[x, y, z, visibility?] × 33] }]`: MediaPipe world landmarks in metres, x right, y down, z away from the camera. |
| `trace` | A `boxer.trace/v1` recording, as an object or a URL on this site. `scripts/replay.mjs` makes one from a video; its frames carry world landmarks. The first 3600 frames are played, and the view says how many it left out. |
| `sequence` | Technique ids played one after another. |
| `technique` | One technique id from [`src/analysis/techniques.ts`](../src/analysis/techniques.ts); `jab` when nothing else is given. |

Techniques are generated by the demo athlete from the technique table, so a technique added
there plays here with no edit. The other fields:

| Field | What it is |
|---|---|
| `events` | `[{ t, kind?: 'hit' \| 'block', joint?, point?: [x, y, z], force? }]`. Without events, a hit is a punch the kernel counted while boxing (a technique, a labelled part of a trace, or what the coach recognises), placed where the fist was furthest from the shoulder, with the kernel's force estimate. A technique that is one punch lands once. |
| `layers` | Layer ids, below. |
| `style` | `{ body: 'glass' \| 'none', opacity, colorBy, highlight: 'auto' \| 'none' \| [joints], target }`. `colorBy` is `speed` or the id of a metric drawn at joints. |
| `camera` | `three-quarter`, `front`, `side`, `top`, `follow` (turns with the hips), or `{ yaw, pitch, dist }`. |
| `playback` | `{ autoplay, loop, speed: 0.1–2, at: 0–1, ghosts: 0–4 }`; `at` is the moment a still picture shows. |
| `controls` | `full` (play, time, speed, camera), `compact` (play and time), `none` (a picture that plays). |
| `renderer` | `webgl` (default) or `2d` (no WebGL: bones, joints and hits only; the view says so). |
| `label` | The accessible name; by default it says what plays and the hits. |

### Attributes and parameters

The flat form of the spec, the same names for element attributes and embed parameters. Lists
are comma separated; a boolean is on when present and not `0` or `false`.

| Name | Spec field |
|---|---|
| `technique`, `sequence`, `trace`, `layers`, `camera`, `controls`, `renderer`, `label` | the same |
| `speed`, `loop`, `autoplay`, `ghosts`, `at` | `playback.*` |
| `body`, `opacity`, `color-by`, `highlight`, `target` | `style.*` |

## The layers

The layers are a registry in [`src/viz3d/registry.ts`](../src/viz3d/registry.ts). A layer that
draws metrics selects them from the metric table ([ADR 0009](../.ai/repo/adrs/0009-one-metric-table-declares-every-biomechanical-measure-and-ev.md))
by what each metric declares, never by name, so a new metric of the right kind appears in its
layer, its readout and the laboratory's table with no edit here.

| Id | Draws | Selects metrics where |
|---|---|---|
| `body` | A glass shell per body segment, its thickness from the segment's mass (de Leva) and the body's density; the rim glows more than the middle. | none |
| `skeleton` | Bones and joints; joints below 0.5 confidence are hidden; the active chain lights up. | detection group, from the kernel, at joints |
| `ghosts` | Faint skeletons 80 to 320 ms earlier, as many as `ghosts` says; a bone not seen then is not drawn. | none |
| `trails` | The last 600 ms of each joint charted as speed (the wrists). | `chart` is speed |
| `hits` | Flash, shockwave, force arrow and the target pad where a hit lands. | none (events) |
| `angles` | An arc at each joint whose angle the kernel measures, in 3D. | an `angle` is declared |
| `segments` | An arrow from each segment's centre of mass along its velocity. | a kernel segment slot |
| `com` | The whole body's centre of mass, its plumb line to the floor, and a ring there: green over the support area, orange outside it. | anchored at the COM |
| `balance` | The support area (feet and hands on the floor) and the COM sway circle. | body group, panel, with joints |
| `force` | The last punch's force and energy estimate. | punch group, sided estimates |
| `chain` | Shoulder and hip lines on the floor and the separation between them. | joint ROM of four joints, or the punch timing |
| `labels` | The values drawn at joints or the COM, in the scene. | shown at a joint or the COM |

The embed and the gallery show `body,skeleton,trails,hits` by default; the laboratory adds the
measuring layers.

## Controls

The controls stand under the picture. Drag to orbit; on a touch screen a finger moving up or down
scrolls the page and one moving sideways turns the body. Pinch to zoom, or use the wheel with
Ctrl, or after a click into the skeleton; otherwise the wheel scrolls the page. With the
skeleton focused: arrows turn, `+` and `-` zoom, space plays and pauses, Home returns to the start. Under `prefers-reduced-motion` a
skeleton does not play by itself: it shows the moment of the first hit, with a play button unless `controls` is `none`.

## VR and AR

Where the browser offers a WebXR `immersive-vr` session (the Quest browser, Android Chrome with a
headset), the laboratory and every figure in full screen show **Prohlédnout ve VR**. A sheet says
what follows; its button starts the session. The person stands 1.3 m in front of the skeleton,
at its true size, on its floor (`local-floor`), and can walk around it. The values of the joints
float beside them, 3 cm a line, and a model's estimate carries the same note as on the page.

| Controller | Does |
|---|---|
| Trigger | Plays and stops |
| Grip | Slower: 1×, ½×, ¼×, then real time again |
| Thumbstick sideways | Moves time, 1 s of the clip per second held fully over |
| B or Y | Leaves the session |

Where the device also offers `immersive-ar`, **Postavit do pokoje (AR)** stands the same skeleton
on the floor of the room, 1.3 m ahead; it is not anchored to a found plane. `view.enterXr(mode)`
starts either session from code. The page's one renderer and context go into the session and
come back after it: the other skeletons of the page wait meanwhile. The button appears only when
`navigator.xr.isSessionSupported()` says yes ([`src/viz3d/xr-button.ts`](../src/viz3d/xr-button.ts)),
and the session's code ([`src/viz3d/immersive.ts`](../src/viz3d/immersive.ts)) loads on its
click: without WebXR nothing more is downloaded. The suite drives it in Meta's IWER emulator.

## Performance

One renderer draws every skeleton of a page in one loop; a skeleton off screen or in a hidden
tab is not drawn. The quality tier follows the device (cores, memory, touch) and caps the pixel
ratio; when the 95th percentile of the frame time exceeds 14 ms over 90 frames, the pixel ratio
steps down by a fifth, to half at most. A lost WebGL context is restored for every view, and
without WebGL the skeleton is drawn in 2D. Each view reports `data-frame-ms` (95th percentile),
`data-fps`, `data-tier` and `data-dpr` on its root.

## Offline

The service worker stores the gallery and the laboratory with the app, but not three.js: that
chunk is stored when a skeleton is first shown online, or when the app is installed
(`LAZY_MODULES` in [`src/pwa/precache.ts`](../src/pwa/precache.ts)). Until then a page without a
connection says why the skeleton is missing.

## Limits

- Depth from one camera is MediaPipe's estimate. A body turned away from the lens, or an arm in
  front of the trunk, is drawn as the model guesses it.
- The force of a hit is the mean force of the forearm and hand over the stroke (2·E/s from the
  kernel's energy), not a measured impact.
- A trace is read only from this site, so a page cannot make the embed fetch from elsewhere.

## See also

- [Biomechanics](biomechanics.md): every metric, formula and limit.
- [Architecture](architecture.md): where `src/viz3d/` sits.
