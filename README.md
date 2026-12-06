# Prismatic BoxER

A boxing training diary that watches you. Turn on the camera and BoxER recognises what you are
doing (push-ups, arm circles or shadowboxing), counts it, and tells you what is wrong with your
form while you train. A guided routine (arm circles, then push-ups, then shadowboxing) runs as one
session and ends as one journal record.

Live: <https://korczis.github.io/prismatic-boxer/>

## What it does

- **Camera first.** One tap starts the camera. The pose model finds the body, and the coach
  decides which exercise is happening. It opens a session when you start and closes it when you
  stop.
- **Counting.** Push-up reps (only full-depth ones), arm circles per direction, and punches by
  hand and by kind (straight, hook, uppercut).
- **Form diagnosis.** Shallow reps, sagging or piked hips, bent arms or small arm circles, a
  dropped guard, and a straight punch thrown with a bent arm. Each is spoken as a short cue and
  stored with the session.
- **Guided routine.** Arm circles, push-ups and shadowboxing in one run, with work, rest and a
  "ready" wait between exercises (gloves on). The wait never counts as work. The run survives a
  reload and is saved once, under a stable id, so a retry never writes a second record.
- **Demo without a camera.** A kinematic athlete performs every exercise, so you can see the
  recognition work before you stand in front of the lens.

## Privacy

Every frame stays in the browser: the pose model runs locally (WebAssembly, GPU when available)
and no image or landmark is sent anywhere. The journal lives in the browser's `localStorage`. The
site is static: GitHub Pages serves files and receives no data.

## How recognition works

[MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)
returns 33 body landmarks per frame, in image coordinates and in metres around the hips. The
analysers in `src/analysis/` read them. Every threshold is a named, exported constant, and
[docs/recognition.md](docs/recognition.md) gives the full rules.

| Exercise | Signal | Constants |
|----------|--------|-----------|
| Push-ups (`pushups.ts`) | Elbow angle of the better-seen arm, with a state machine from up to down to up. Shoulder-hip-ankle line for the hips. | `PUSHUP_UP`, `PUSHUP_DOWN`, `PUSHUP_SHALLOW`, `PUSHUP_LINE`, `PLANK_TILT` |
| Arm circles (`armCircles.ts`) | Wrist angle around the shoulder in the body's sagittal plane, unwrapped. A full turn is one circle; its sign gives the direction. | `CIRCLING_SPEED`, `ARMS_STRAIGHT`, `CIRCLE_RADIUS`, `UPRIGHT_TILT` |
| Shadowboxing (`shadowbox.ts`) | Reach as a share of arm length, judged at full extension, gives straight punches. Inward and upward sweeps of a bent arm give hooks and uppercuts. Wrist height near the chin between punches gives the guard. | `RETRACTED`, `EXTENDED`, `STRAIGHT_ELBOW`, `SWING`, `PUNCH_WINDOW`, `REFRACTORY`, `GUARD_GRACE` |
| Which exercise (`coach.ts`) | A lying torso means push-ups, whole circles still turning mean arm circles, and recent punches or a raised guard mean shadowboxing. The evidence must hold before a session opens. | `DETECT_HOLD`, `END_IDLE` |

## Architecture

```mermaid
flowchart LR
  subgraph device[device]
    cam[camera<br/>getUserMedia]
    snd[sound cues<br/>Web Audio + speech]
  end
  subgraph vision[vision]
    pose[Pose Landmarker<br/>WASM / GPU]
    demo[demo athlete<br/>src/demo/synth.ts]
  end
  subgraph analysis[analysis]
    an[analysers<br/>push-ups, circles, boxing]
    coach[coach<br/>recognise + sessions]
  end
  subgraph workout[workout]
    runner[routine runner<br/>phases, restore]
  end
  subgraph store[store]
    journal[(journal<br/>localStorage)]
  end
  ui[ui<br/>Flowbite Pro]
  cam --> pose --> an
  demo --> an
  an --> coach --> runner --> journal
  runner --> snd
  coach --> ui
  runner --> ui
  journal --> ui
```

| Directory | Owns |
|-----------|------|
| `src/analysis/` | Geometry, the three analysers, and the coach that recognises the exercise |
| `src/vision/` | Landmark types, frame sources (camera with the pose model, demo athlete) |
| `src/demo/` | The kinematic athlete used by the demo and the tests |
| `src/workout/` | Routine model, phase runner, accounting of work, rest and reps |
| `src/store/` | Journal records, idempotent saves, weekly goal |
| `src/device/` | Sound cues and other device APIs |
| `src/ui/` | Views on Flowbite Pro (Tailwind 4) |

## Commands

```sh
yarn install
yarn dev                    # model + runtime assets, then the Vite dev server
yarn build                  # assets, types, production build (base /prismatic-boxer/), revision.txt
yarn typecheck
yarn test                   # Vitest unit suite (add --coverage for coverage/unit/)
BASE=/ yarn build && yarn test:e2e   # Playwright, Chromium with a fake camera, desktop + mobile
node scripts/coverage.mjs   # the new-code coverage gate
```

`scripts/assets.mjs` downloads the pose model from a versioned URL and refuses it unless it
matches the pinned `MODEL_SHA256`. It also copies the MediaPipe WebAssembly runtime into
`public/`. Neither file is committed.

## Testing and the coverage gate

- **Unit (Vitest):** the analysers, the coach, the runner and the journal run against the
  demo athlete's poses, with expected counts written into the tests. They are never derived
  from the code under test.
- **End to end (Playwright, Chromium):** real pages, real clicks, and a real camera stream
  from Chromium's fake device, in a desktop and a mobile viewport. With `COVERAGE=1`,
  `tests/e2e/fixtures.ts` records V8 coverage of the app's bundles. Monocart maps it through
  the source maps back to `src/**` (`coverage/e2e/`).
- **New code is tested:** `scripts/coverage.mjs` takes the `git diff` of `src/**` against the
  change's base. It refuses any changed executable line that neither suite ran. A line that
  cannot run under the tests carries `// untested: <reason>`, and every such exemption is
  listed in every run. `node scripts/coverage.mjs --self-test` proves on a throwaway
  repository that the gate refuses an untested line, rejects a marker without a reason, and
  fails on a missing report.

Parallel checkouts pick their own preview port with `PORT=<n>`, because a reused server on the
default port would be someone else's build.

## Deployment and production verification

A push to `main` runs `.github/workflows/pages.yml`:

1. **CI** (`ci.yml`, also run on every pull request) runs types, unit tests, end-to-end tests,
   the coverage gate and its self-test. It then builds the site, and `dist/revision.txt` names
   the commit.
2. **Deploy** needs CI. It checks that the artefact names this commit and deploys it to GitHub
   Pages, with one retry over a freshly uploaded artefact.
3. **Verify production** needs Deploy. It waits until
   <https://korczis.github.io/prismatic-boxer/revision.txt> serves this commit, then runs
   `tests/e2e/prod.spec.ts` against the live site (`BASE_URL=… npx playwright test
   --project=production`). The demo athlete must be recognised and counted, and the camera path
   must load the pose model.

A change is done when it is on `main`, production serves its commit, and the production checks
passed on it.

## Limitations

- The thresholds were tuned on the kinematic demo athlete. How accurate they are with a real
  person, camera angle and lighting is still to be confirmed in the owner's training. Side-on
  framing works best for push-ups, and front-on framing for arm circles and shadowboxing.
- The Flipper Zero companion of the earlier ChatGPT-built version is not ported. Its source was
  not available ([docs/decisions/0001-source-and-visibility.md](docs/decisions/0001-source-and-visibility.md)).

## Licence

MIT, see [LICENSE](LICENSE). The UI is built on Flowbite Pro under the owner's licence; Pro
source files are not part of this repository.

## AI agents

This repository is supervised by Majordomus. An agent starts at [AGENTS.md](AGENTS.md).
