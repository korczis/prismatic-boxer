// Computes and draws the illustrated figures (scripts/readme/figures.mjs) in both languages, from
// the modules the generator loaded: the demo athlete, the kernel, the routine engine, the coach,
// the landing's own copy (src/landing/story.ts, live.ts, family.ts). Returns {path: svg}.
import {
  bridgeSvg, cardSvg, deskSvg, familySvg, hudSvg, journeySvg, planesSvg, timelineSvg,
} from './figures.mjs';
import { project } from './skeleton.mjs';
import { r } from './svg.mjs';

export const FIG = 'public/fig';

/** The words inside the figures; every number comes from the data, never from here. */
export const WORDS = {
  en: {
    journey: {
      label: 'How one camera frame becomes a count, station by station',
      title: 'One frame, six stations',
      names: ['Camera', 'Landmarks', 'Kernel', 'Analysers', 'Coach', 'Journal'],
      raw: 'raw', smooth: 'smoothed',
    },
    desk: {
      label: 'A camera at a desk: the same pose in full view and with the hips out of frame',
      full: 'In full view', desk: 'At a desk', table: 'desk', presence: 'one shoulder is enough',
    },
    planes: {
      label: 'Arm circles seen from the side and from the front, forward circles and a windmill',
      forward: 'Forward circles', windmill: 'Windmill', side: 'From the side',
      front: 'From the front', circle: 'circle', line: 'line',
      note: 'One turn of the demo athlete\'s left wrist around its shoulder; the windmill is the '
        + 'same path turned a quarter turn.',
    },
    hud: {
      label: 'A preview of the biomechanics display on the demo athlete\'s jab',
      title: 'Biomechanics preview', subtitle: 'demo athlete · jab · one frame',
      elbowL: 'ELBOW L', elbowR: 'ELBOW R', shoulderL: 'SHOULDER L', reach: 'REACH',
      speed: 'WRIST SPEED',
      note: 'Angles from the kernel\'s TypeScript twin, speed from two frames a thirtieth of a '
        + 'second apart. The live display is being built.',
    },
    timeline: {
      label: 'The default routine, phase by phase', title: 'The default routine, phase by phase',
      work: 'work', rest: 'rest', wait: 'ready or countdown (untimed)',
    },
    family: { label: 'BoxER and the Prismatic family', boxer: 'camera training diary' },
    bridge: {
      label: 'BoxER\'s mechanics next to the algoglyph plates that explain them',
      what: {
        'driven-oscillator': 'Shoulder height in the demo push-ups: an oscillation.',
        lissajous: 'The wrist around the shoulder in arm circles: a 1 : 1 figure.',
        'human-pointing': 'The demo jab\'s reach against a minimum-jerk reach.',
        'biquad-filters': 'A jab\'s reach with camera jitter, raw and through the One Euro '
          + 'filter.',
      },
      halfSine: 'demo jab', minJerk: 'minimum jerk', raw: 'raw', smooth: 'smoothed',
    },
  },
  cs: {
    journey: {
      label: 'Jak se ze snímku kamery stane počet, stanice po stanici',
      title: 'Jeden snímek, šest stanic',
      names: ['Kamera', 'Body těla', 'Jádro', 'Analyzátory', 'Trenér', 'Deník'],
      raw: 'surové', smooth: 'vyhlazené',
    },
    desk: {
      label: 'Kamera u stolu: stejná póza celá a s boky mimo záběr',
      full: 'Celé tělo v záběru', desk: 'U stolu', table: 'stůl',
      presence: 'stačí jedno rameno',
    },
    planes: {
      label: 'Točení rukama z boku a zepředu, kruhy dopředu a mlýnek',
      forward: 'Kruhy dopředu', windmill: 'Mlýnek', side: 'Z boku', front: 'Zepředu',
      circle: 'kruh', line: 'čára',
      note: 'Jedna otáčka levého zápěstí ukázkového sportovce kolem ramene; mlýnek je tatáž '
        + 'dráha otočená o čtvrt otáčky.',
    },
    hud: {
      label: 'Náhled biomechanického displeje na direktu ukázkového sportovce',
      title: 'Náhled biomechaniky', subtitle: 'ukázkový sportovec · direkt · jeden snímek',
      elbowL: 'LOKET L', elbowR: 'LOKET P', shoulderL: 'RAMENO L', reach: 'DOSAH',
      speed: 'RYCHLOST ZÁPĚSTÍ',
      note: 'Úhly z dvojčete jádra v TypeScriptu, rychlost ze dvou snímků třicetinu sekundy od '
        + 'sebe. Živý displej se staví.',
    },
    timeline: {
      label: 'Výchozí sestava fázi po fázi', title: 'Výchozí sestava fázi po fázi',
      work: 'práce', rest: 'pauza', wait: 'čekání nebo odpočet (neměří se)',
    },
    family: { label: 'BoxER a rodina Prismatic', boxer: 'tréninkový deník s kamerou' },
    bridge: {
      label: 'Mechanika BoxERu vedle tabulí algoglyphu, které ji vysvětlují',
      what: {
        'driven-oscillator': 'Výška ramen při ukázkových klicích: kmitání.',
        lissajous: 'Zápěstí kolem ramene při točení: obrazec 1 : 1.',
        'human-pointing': 'Dosah ukázkového direktu proti dosahu s minimálním trhnutím.',
        'biquad-filters': 'Dosah direktu s třesem kamery, surový a přes filtr One Euro.',
      },
      halfSine: 'ukázkový direkt', minJerk: 'minimum jerk', raw: 'surové', smooth: 'vyhlazené',
    },
  },
};

/** The figures' file names, in the order the README and the landing show them. */
export const FIGURES = ['journey', 'desk-view', 'arm-planes', 'hud', 'routine-timeline',
  'family', 'algoglyph-bridge'];

/** `${FIG}/<name>.svg` for English, `${FIG}/<name>.cs.svg` for Czech. */
export const figPath = (name, lang) => `${FIG}/${name}${lang === 'cs' ? '.cs' : ''}.svg`;

/**
 * Everything the figures show, measured once. `x` carries {m, kern, analysers, sessions, acc,
 * phases, family, live, secs}.
 */
export function measure(x) {
  const { m } = x;
  const LM = m.types.LM;
  const fps = 30;
  const dt = 1000 / fps;
  const jabAt = 90;
  const pose = (motion, t) => m.synth.pose(motion, t, t);
  const reach = (f) => {
    const a = m.body.arm(f, 'left');
    return m.geometry.dist(a.wrist, a.shoulder) / a.length;
  };
  const speedAt = (t) => m.geometry.dist(pose('shadowbox', t + dt).world[LM.lWrist],
    pose('shadowbox', t).world[LM.lWrist]) / (dt / 1000);
  const jabSpeeds = Array.from({ length: 9 }, (_, i) => speedAt(i * dt));
  const frame = pose('shadowbox', jabAt);
  const angles = m.kernel.createTsKernel().angles(frame);
  const wristPath = [];
  for (let t = 0; t <= 1000; t += 20) {
    const f = pose('circlesForward', t).world;
    wristPath.push({
      x: r(f[LM.lWrist].x - f[LM.lShoulder].x, 3),
      y: r(f[LM.lWrist].y - f[LM.lShoulder].y, 3),
      z: r(f[LM.lWrist].z - f[LM.lShoulder].z, 3),
    });
  }
  const jabReach = [];
  for (let t = 0; t <= 300; t += 10) jabReach.push([t / 300, reach(pose('shadowbox', t))]);
  const lo = Math.min(...jabReach.map((p) => p[1]));
  const hi = Math.max(...jabReach.map((p) => p[1]));
  const hips = [];
  for (let t = 0; t <= 4000; t += 50) {
    hips.push([t / 1000, -pose('pushups', t).image[LM.lShoulder].y]);
  }
  return {
    view: { jab: project(frame, 70, 6), next: project(pose('shadowbox', jabAt + dt), 70, 6) },
    guard: project(pose('shadowbox', 900), 20, 6),
    desk: project(pose('shadowbox', 900), 20, 6),
    hidden: new Set([LM.lHip, LM.rHip, LM.lKnee, LM.rKnee, LM.lAnkle, LM.rAnkle]),
    shoulders: [LM.lShoulder, LM.rShoulder],
    angles,
    speed: r(speedAt(jabAt), 1),
    maxSpeed: Math.max(...jabSpeeds),
    reach: reach(frame),
    wristPath,
    jab: jabReach.map(([t, v]) => [t, r((v - lo) / (hi - lo || 1), 3)]),
    hips: hips.map(([t, v]) => [r(t, 2), r(v, 3)]),
    LM,
  };
}

/** Every illustrated figure in both languages, as {path: svg}. */
export function illustrations(x) {
  const { m, kern, analysers, sessions, acc, phases, family, live, secs, story } = x;
  const d = measure(x);
  const bones = m.types.BONES;
  const out = {};
  for (const lang of ['en', 'cs']) {
    const W = WORDS[lang];
    const names = lang === 'cs' ? live.EXERCISE_LABEL : x.names;
    const details = [
      lang === 'cs' ? 'getUserMedia, snímek v paměti' : 'getUserMedia, a frame in memory',
      `${m.types.LANDMARK_COUNT} × (image + world)`,
      `${m.kernel.CHANNELS} ch · ${m.kernel.ANGLES.length} ∠ · ${kern.factor}× ${
        lang === 'cs' ? 'méně třesu' : 'less jitter'}`,
      `${analysers.length} × ${lang === 'cs' ? 'čistá funkce' : 'pure function'}`,
      `${lang === 'cs' ? 'uzná po' : 'holds'} ${r(m.coach.DETECT_HOLD / 1000, 1)} s · ${
        lang === 'cs' ? 'zavře po' : 'ends after'} ${r(m.coach.END_IDLE / 1000, 1)} s`,
      lang === 'cs' ? 'jeden záznam, localStorage' : 'one record, localStorage',
    ];
    out[figPath('journey', lang)] = journeySvg({
      frame: d.guard,
      bones,
      kern: { raw: kern.raw, smooth: kern.smooth },
      analysers: analysers.map((a) => ({ name: names[a.exercise], n: a.readNames.length })),
      sessions: sessions.map((s) => ({ ...s, name: names[s.exercise] })),
      totals: [
        [lang === 'cs' ? 'práce' : 'work', secs(acc.totals.workMs)],
        [lang === 'cs' ? 'pauzy' : 'rest', secs(acc.totals.restMs)],
        [lang === 'cs' ? 'opakování' : 'reps', String(acc.totals.reps)],
        [lang === 'cs' ? 'série' : 'sets', String(acc.totals.sets)],
      ],
    }, { ...W.journey, steps: W.journey.names.map((name, i) => ({ name, detail: details[i] })) });
    out[figPath('desk-view', lang)] = deskSvg({
      frame: d.desk, bones, hidden: d.hidden, shoulders: d.shoulders,
    }, W.desk);
    out[figPath('arm-planes', lang)] = planesSvg({ path: d.wristPath }, W.planes);
    const a = d.angles;
    out[figPath('hud', lang)] = hudSvg({
      frame: d.view.jab,
      next: d.view.next,
      bones,
      wrist: d.LM.lWrist,
      speed: d.speed,
      callouts: [
        { at: d.LM.lElbow, label: W.hud.elbowL, value: r(a.elbowLeft, 0) },
        { at: d.LM.rElbow, label: W.hud.elbowR, value: r(a.elbowRight, 0) },
      ],
      rows: [
        [W.hud.elbowL, r(a.elbowLeft, 0), '°', a.elbowLeft / 180],
        [W.hud.elbowR, r(a.elbowRight, 0), '°', a.elbowRight / 180],
        [W.hud.shoulderL, r(a.shoulderLeft, 0), '°', a.shoulderLeft / 180],
        [W.hud.reach, r(d.reach * 100, 0), ' %', d.reach],
        [W.hud.speed, d.speed, ' m/s', d.speed / d.maxSpeed],
      ],
    }, W.hud);
    out[figPath('routine-timeline', lang)] = timelineSvg({ phases, names }, W.timeline);
    out[figPath('family', lang)] = familySvg({
      family: family.FAMILY, shared: family.SHARED, lang,
    }, W.family);
    out[figPath('algoglyph-bridge', lang)] = bridgeSvg({
      hips: d.hips,
      wrist: d.wristPath.map((p) => [p.z, p.y]),
      jab: d.jab,
      kern: { raw: kern.raw, smooth: kern.smooth },
      plates: family.PLATES.map((p) => ({ ...p, title: family.plateTitle(p.id) })),
    }, W.bridge);
  }
  void story;
  return { files: out, measured: d };
}

/** The README banner and the social card, from the same athlete and copy. */
export function cards(x) {
  const { m, kern, story, trailOf, names, live } = x;
  const bones = m.types.BONES;
  const facts = (lang) => (lang === 'cs'
    ? [`${m.types.LANDMARK_COUNT} bodů těla · ${m.types.EXERCISES.length} cviky · jádro Rust → `
      + 'WebAssembly', 'snímky neopustí zařízení · jeden trénink, jeden záznam']
    : [`${m.types.LANDMARK_COUNT} landmarks per frame · MediaPipe Pose in your browser`,
      `Rust → WebAssembly kernel, ${kern.factor}× less jitter · no frame leaves the device`]);
  const panels = (lang) => trailOf.map((p) => ({
    label: (lang === 'cs' ? live.EXERCISE_LABEL : names)[p.exercise].toUpperCase(),
    frames: p.frames,
  }));
  const strip = [
    'camera', `${m.types.LANDMARK_COUNT} landmarks`,
    `kernel · ${m.kernel.CHANNELS} ch · ${m.kernel.ANGLES.length} angles`,
    `coach · ${m.types.EXERCISES.length} analysers`, 'routine runner', 'journal',
  ];
  return {
    'docs/img/banner.svg': cardSvg({
      width: 1280, height: 480, panels: panels('en'), bones,
      kicker: story.STORY.hero.kicker.toUpperCase(),
      tagline: 'An emergency room for your technique.',
      sub: 'It recognises the exercise, counts it and names what is wrong.',
      facts: facts('en'), strip,
      label: 'Prismatic BoxER: an emergency room for your technique',
    }),
    'public/og/og.svg': cardSvg({
      width: 1200, height: 630, panels: panels('cs'), bones,
      kicker: story.STORY.hero.kicker.toUpperCase(),
      tagline: story.STORY.card.tagline,
      sub: story.STORY.card.sub,
      facts: facts('cs'),
      url: story.SITE_URL.replace(/^https:\/\//, '').replace(/\/$/, ''),
      label: story.STORY.meta.title,
    }),
  };
}
