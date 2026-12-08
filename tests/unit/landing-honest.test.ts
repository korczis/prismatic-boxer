import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scan } from '../../scripts/gates/claims.mjs';
import { GLOSSARY } from '../../src/analysis/glossary';
import { DEMO, programmeAt, programmeLength } from '../../src/demo/synth';
import {
  PRESETS, presetsOf, readReplayNoise, readView, REPLAY_NOISE_MAX, REPLAY_NOISE_STEP, SHIFT, VIEW_DEFAULTS, VIEW_MOTIONS,
  writeReplayNoise, writeView, ZOOM,
} from '../../src/landing/controls';
import {
  cameraTrace, GLOSSARY_COUNT, GLOSSARY_SHOWN, glossarySamples, mayClaimAccuracy, partsOf,
  pendingHtml, PLAN_COUNT, REAL, replayHtml, replayView, runReplay, sampleOf, STAGE_B, SYNTHETIC,
} from '../../src/landing/evidence';
import { framing } from '../../src/landing/live';
import { appHref, esc, exerciseHref, method, renderPage, termHref } from '../../src/landing/render';
import { APP_ROUTES, exerciseWord, STORY } from '../../src/landing/story';
import {
  ASPECT, skeletonSvg, STILL_AT, viewProgramme, virtualFrame,
} from '../../src/landing/viewfinder';
import { demoTrace } from '../../src/replay/demo';
import { score } from '../../src/replay/score';
import type { Trace } from '../../src/replay/trace';
import { parseEntityPath } from '../../src/entities/route';
import { EXERCISE_NAME, JOINT_TEXT } from '../../src/ui/labels';
import { assessFraming, GROUPS } from '../../src/vision/framing';
import { BONES, EXERCISES } from '../../src/vision/types';
import { PLANS } from '../../src/workout/plans';

// Plan issues I014 and I025: the landing states its method and the sample behind every number,
// shows no accuracy figure before the pilot's stage B, runs the framing check on a camera the
// visitor drives, and links the plans, the glossary and the replay into the app.

const TRACES = 'tests/fixtures/traces/';
const traces = readdirSync(TRACES).filter((f) => f.endsWith('.trace.json'))
  .map((f) => JSON.parse(readFileSync(TRACES + f, 'utf8')) as Trace);

const page = renderPage('/b/');

describe('the evidence the page states', () => {
  it('derives the synthetic sample from the labels the replay is scored on', () => {
    const demo = traces.find((t) => t.name === 'demo')!;
    expect(demo.source).toBe('synthetic');
    for (const e of EXERCISES) {
      expect(SYNTHETIC.byExercise[e]).toBe(demo.labels.filter((l) => l.exercise === e)
        .reduce((n, l) => n + l.count, 0));
    }
    expect(SYNTHETIC.events).toBe(demo.labels.reduce((n, l) => n + l.count, 0));
    expect(SYNTHETIC.negatives).toBe(demo.labels.filter((l) => l.exercise === null).length);
    expect(SYNTHETIC.seconds * 1000).toBe(demo.labels.at(-1)!.to);
    expect(sampleOf(DEMO)).toEqual(SYNTHETIC);
    expect(partsOf(SYNTHETIC)).toBe('16 kruhů, 6 kliků, 20 úderů');
  });

  it('counts the real people behind the numbers from the committed traces', () => {
    const real = traces.filter((t) => t.source !== 'synthetic');
    expect(REAL.traces).toBe(real.length);
    expect(REAL.reps).toBe(real.reduce((n, t) => n + t.labels
      .reduce((m, l) => m + l.count, 0), 0));
    expect(REAL.negatives).toBe(real.flatMap((t) => t.labels)
      .filter((l) => l.exercise === null).length);
    expect([REAL.people, REAL.phones, REAL.matched]).toEqual([0, 0, 0]);
  });

  it('reads stage B out of the roadmap and claims no accuracy before it', () => {
    const roadmap = readFileSync('docs/roadmap.md', 'utf8');
    expect(roadmap).toContain(`at least ${STAGE_B.reps}\n  labelled reps from at least `
      + `${STAGE_B.people} people on at least ${STAGE_B.phones} phones, and at least `
      + `${STAGE_B.negatives} negative segments`);
    expect(mayClaimAccuracy()).toBe(false);
    const enough = { ...REAL, ...STAGE_B, matched: 290 };
    expect(mayClaimAccuracy(enough)).toBe(true);
    for (const k of ['reps', 'people', 'phones', 'negatives'] as const) {
      expect(mayClaimAccuracy({ ...enough, [k]: STAGE_B[k] - 1 }), k).toBe(false);
    }
    // The page itself asks: the figure appears with its n once stage B is met, not before.
    const figure = STORY.method.accuracyBody(enough);
    expect(figure).toContain(`290 z n = ${STAGE_B.reps}`);
    expect(method('/', enough)).toContain(figure);
    expect(method('/', { ...enough, phones: 1 })).toContain(STORY.method.accuracyHeld);
    expect(STORY.hero.method(1, 1, true)).toContain('neuvádíme');
    expect(STORY.hero.method(1, 1, false)).not.toContain('neuvádíme');
  });

  it('replays the synthetic trace through the coach, with and without camera noise', () => {
    const clean = runReplay(0);
    expect(clean.events).toBe(SYNTHETIC.events);
    expect(clean.negatives).toBe(SYNTHETIC.negatives);
    // With no noise everything labelled is counted, as the page says (replayLead).
    for (const r of clean.rows) expect([r.counted, r.matched]).toEqual([r.labelled, r.labelled]);
    // What every slider position counts (circles, push-ups, punches).
    const at = Array.from({ length: REPLAY_NOISE_MAX / REPLAY_NOISE_STEP + 1 },
      (_, i) => runReplay(i * REPLAY_NOISE_STEP));
    expect(at.map((v) => v.rows.map((r) => r.counted).join(' '))).toEqual([
      '16 6 20', '16 6 20', '16 6 20', '16 6 20', '16 6 19', '16 6 19', '16 6 19',
      '16 5 20', '16 5 20', '16 5 20', '16 5 20',
    ]);
    for (const v of at) {
      expect(v.falseStarts).toBe(0);
      for (const r of v.rows) {
        expect(r.labelled).toBe(SYNTHETIC.byExercise[r.exercise]);
        expect(r.matched).toBeLessThanOrEqual(r.counted);
      }
    }
    expect(at.at(-1)!.noise).toBe(REPLAY_NOISE_MAX);
    const html = replayHtml(clean);
    expect(html).toContain('data-exercise="pushups" data-labelled="6"');
    expect(html).toContain('data-false-starts="0"');
    expect(html).toContain(STORY.method.falseStarts(0));
    // Before it ran the same rows stand in the page, with no result claimed.
    const rows = (x: string) => x.match(/data-exercise="\w+" data-labelled="\d+"/g);
    expect(rows(pendingHtml())).toEqual(rows(html));
    expect(pendingHtml()).not.toMatch(/data-(counted|false-starts)="\d/);
    expect(page).toContain(pendingHtml());
    expect(html).not.toMatch(/\d\s?%/);
  });

  it('shakes the frames a person is in, and keeps the empty ones', () => {
    const base = demoTrace([{ motion: 'absent', ms: 100 }, { motion: 'idle', ms: 100 }]);
    expect(cameraTrace(0, base).frames).toEqual(base.frames);
    const noisy = cameraTrace(2, base);
    expect(noisy.frames[0]).toEqual(base.frames[0]);
    expect(noisy.frames.at(-1)).not.toEqual(cameraTrace(0, base).frames.at(-1));
    expect(replayView(score(base), 0, sampleOf([{ motion: 'idle', ms: 100 }])).negatives).toBe(1);
  });

  it('counts the exercises in words that agree with how many there are', () => {
    expect([1, 2, 4, 5, 7].map((n) => exerciseWord(n)))
      .toEqual(['cvik', 'cviky', 'cviky', 'cviků', 'cviků']);
    expect(STORY.teaser.stats).toContainEqual({ value: String(EXERCISES.length),
      label: `${exerciseWord()}, každý s vlastním analyzátorem` });
    const { lead } = STORY.techniques;
    expect(lead).toContain(`${EXERCISES.length} ${exerciseWord()}:`);
    for (const e of EXERCISES) expect(lead).toContain(EXERCISE_NAME[e].toLowerCase());
  });

  it('links the plans and the glossary the app ships', () => {
    expect(PLAN_COUNT).toBe(PLANS.length);
    expect(GLOSSARY_COUNT).toBe(GLOSSARY.length);
    expect(glossarySamples().map((e) => e.group)).toEqual([...GLOSSARY_SHOWN]);
  });
});

describe('the address keeps the interactive models', () => {
  it('reads and writes the virtual camera, clamped to its sliders', () => {
    expect(readView('')).toEqual(VIEW_DEFAULTS);
    expect(readView('?vf=pushups&vz=9&vx=-9')).toEqual({ motion: 'pushups', zoom: ZOOM.max,
      shift: SHIFT.min });
    expect(readView('?vf=nope&vz=x&vx=0.12')).toEqual({ ...VIEW_DEFAULTS, shift: 0.1 });
    expect(writeView('?a=1', { motion: 'shadowbox', zoom: 1.234, shift: -0.3 }))
      .toBe('?a=1&vf=shadowbox&vz=1.2&vx=-0.3');
  });

  it('reads and writes the replay noise', () => {
    expect(readReplayNoise('')).toBe(0);
    expect(readReplayNoise('?rnoise=-1')).toBe(0);
    expect(readReplayNoise('?rnoise=x')).toBe(0);
    expect(readReplayNoise('?rnoise=1.3')).toBe(1);
    expect(readReplayNoise('?rnoise=99')).toBe(REPLAY_NOISE_MAX);
    expect(writeReplayNoise('?a=1', 2)).toBe('?a=1&rnoise=2');
    expect(writeReplayNoise('?rnoise=2', 0)).toBe('');
    expect(writeReplayNoise('?a=1&rnoise=2', 0)).toBe('?a=1');
  });
});

describe('the virtual camera', () => {
  it('puts the athlete in the middle at the default, and moves it with the camera', () => {
    const prog = viewProgramme('circles');
    const box = framing(prog);
    const f = programmeAt(prog, STILL_AT)!;
    const centre = { ...f, image: f.image.map((l) => ({ ...l, x: box.cx, y: box.cy })) };
    const v = virtualFrame(centre, box, { motion: 'circles', zoom: 2, shift: 0.1 });
    // Right on the mirrored screen is left in the image.
    expect(1 - v.image[0].x).toBeCloseTo(0.6);
    expect(v.image[0].y).toBeCloseTo(0.5);
    expect(ASPECT).toBe(4 / 3);
  });

  it('gives each situation the answer it names, in every frame of every motion', () => {
    for (const { id: motion } of VIEW_MOTIONS) {
      const prog = viewProgramme(motion);
      const box = framing(prog);
      expect(presetsOf(motion).length, motion).toBeGreaterThan(2);
      for (const p of presetsOf(motion)) {
        for (let t = 0; t < programmeLength(prog); t += 100) {
          const f = virtualFrame(programmeAt(prog, t)!, box, { motion, ...p.params });
          expect(assessFraming(f, ASPECT, true).advice, `${motion} ${p.id} ${t}`).toBe(p.expect);
        }
      }
    }
    expect(VIEW_MOTIONS.map((m) => m.id)).toContain(VIEW_DEFAULTS.motion);
    // "Ankles out" means the ankles, with the head still seen.
    const cut = PRESETS.find((p) => p.id === 'lying-cut')!;
    const lying = viewProgramme('pushups');
    const { seen } = assessFraming(virtualFrame(programmeAt(lying, STILL_AT)!, framing(lying),
      { motion: 'pushups', ...cut.params }), ASPECT, true);
    expect([seen.ankles, seen.head]).toEqual([0, 1]);
  });

  it('names every joint group the check reads, the head included', () => {
    for (const g of GROUPS) expect(STORY.framing.reads).toContain(JOINT_TEXT[g].toLowerCase());
    expect(STORY.framing.reads).not.toContain('obličej');
  });

  it('draws the skeleton mirrored, one line per bone', () => {
    expect(skeletonSvg(null)).toBe('');
    const f = programmeAt(viewProgramme('pushups'), 0)!;
    const svg = skeletonSvg(f);
    expect(svg.match(/<line /g)).toHaveLength(BONES.length);
    // A joint with no, NaN or infinite confidence is unknown, so its bones are not drawn.
    const [ja] = BONES[0];
    const bonesOf = BONES.filter((b) => b.includes(ja)).length;
    for (const visibility of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      const blind = { ...f, image: f.image.map((l, i) => (i === ja ? { ...l, visibility } : l)) };
      expect(skeletonSvg(blind).match(/<line /g)).toHaveLength(BONES.length - bonesOf);
    }
    const [a] = BONES[0];
    expect(svg).toContain(`x1="${((1 - f.image[a].x) * 100).toFixed(1)}"`);
  });
});

describe('the honest landing markup', () => {
  it('states the method and the sample in the hero and in its own section', () => {
    expect(page).toContain('data-testid="hero-method"');
    expect(page).toContain(`n = ${SYNTHETIC.events} označených opakování`);
    for (const id of ['method', 'sample', 'sample-synthetic', 'sample-real', 'sample-accuracy',
      'sample-stage-b', 'landing-replay', 'replay-noise', 'landing-plans', 'landing-glossary']) {
      expect(page, id).toContain(`data-testid="${id}"`);
    }
    expect(page).toContain(`data-reps="${REAL.reps}"`);
    expect(page).toContain(`aspoň n = ${STAGE_B.reps} označených opakování`);
  });

  it('carries no figure the claims gate refuses', () => {
    expect(scan('dist/index.html', page)).toEqual([]);
    expect(scan('dist/index.html', method('/'))).toEqual([]);
  });

  it('runs the framing check on a camera the visitor drives, then on their own', () => {
    expect(APP_ROUTES.framing).toContain('src=camera');
    expect(APP_ROUTES.framing).toContain('go=1');
    for (const id of ['landing-framing-check', 'framing-cta', 'viewfinder', 'vf-zoom', 'vf-shift',
      'vf-fullscreen', 'vf-pause', 'vf-details', ...PRESETS.map((p) => `vf-preset-${p.id}`),
      ...VIEW_MOTIONS.map((m) => `vf-motion-${m.id}`)]) {
      expect(page, id).toContain(`data-testid="${id}"`);
    }
    expect(page).toContain(`href="${esc(appHref('/b/', 'framing'))}" data-testid="framing-cta"`);
  });

  it('links each technique card to its exercise\'s page', () => {
    for (const x of STORY.techniques.items) {
      const link = exerciseHref('/b/', x.exercise);
      expect(parseEntityPath(link.split('#')[1])).toEqual({ kind: 'exercise', id: x.exercise });
      expect(page).toContain(`href="${link}" data-testid="technique-page-${x.id}"`);
    }
  });

  it('links plans and glossary terms into the app', () => {
    expect(page).toContain(`href="${appHref('/b/', 'plans')}" data-card `
      + `data-testid="landing-plans" data-count="${PLAN_COUNT}"`);
    for (const e of glossarySamples()) {
      expect(page).toContain(`href="${termHref('/b/', e.id)}" data-testid="landing-term-${e.id}"`);
    }
    expect(termHref('/', 'a b')).toBe('/app/#/slovnik?term=a%20b');
  });
});
