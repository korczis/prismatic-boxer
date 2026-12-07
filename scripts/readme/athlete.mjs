// docs/athlete.md, derived from the engine itself: the motion registry, the observer defaults,
// and the committed example scenario run through a noisy camera and the coach, drawn as the truth
// beside what the camera reported and what the coach made of it.
import { renderSvg } from './charts.mjs';
import { table } from './regions.mjs';
import { BRAND, r } from './svg.mjs';

/** The committed example scenario the page draws. */
export const EXAMPLE = 'tests/fixtures/scenarios/southpaw-combination.json';

/** The camera the figure puts in front of the example: noisier and lossier than the default. */
export const EXAMPLE_CAMERA = { jitter: 0.02, dropout: 0.2 };

/** What each observer setting means; a setting nobody described stops the build. */
export const OBSERVER_DOCS = {
  noise: 'the noise generator: `hash/v1` is portable integer hashing, `sin/v1` the legacy '
    + 'athlete\'s sines, kept only for the demo',
  jitter: 'standard noise on every world coordinate (m)',
  imageJitter: 'extra noise on the image coordinates (share of the picture)',
  depth: 'how much of the body\'s depth the camera keeps: 1 all of it, 0.3 a flat front view',
  visibility: 'the visibility reported for a joint fully in view',
  unmodelled: 'the visibility of the landmarks the athlete does not model: face, fingers, and '
    + 'the heels and toes outside a boxing stance',
  occlude: 'joints the camera cannot see, by name (`lWrist`) or by boxing role (`leadWrist`, '
    + '`rearElbow` ...), each with the visibility reported for it, optionally `from`/`to` (ms)',
  dropout: 'the share of frames the camera loses outright',
  camera: 'where the hips sit in the picture (`cx`, `cy`, shares of its width and height) and '
    + 'how much of the picture a metre takes (`scale`). It follows the hips, unless a `distance` '
    + '(m, 0.5 to 50) is given: then it is a pinhole standing still that far in front of where '
    + 'the athlete starts, and it sees them travel, grow and shrink',
  crop: 'whether a landmark outside the picture is reported as not visible',
};

const cell = (s) => String(s).replace(/\|/g, '\\|');

/** A parameter: its name, its values or range, the default in bold. */
export function paramText(name, spec) {
  if (spec.kind === 'enum') {
    const values = spec.values.map((v) => (v === spec.default ? `**${v}**` : v));
    return `\`${name}\` ${values.join(' / ')}`;
  }
  return `\`${name}\` **${spec.default}** (${spec.min}–${spec.max})`;
}

/** Every motion of the registry with its parameters, sorted by id. */
export function motionsRegion(motions) {
  const defs = Object.values(motions).sort((a, b) => a.id.localeCompare(b.id));
  return table(['Motion', 'Kind', 'Parameters (default in bold)', 'What it is'], defs.map((d) => [
    `\`${d.id}\``,
    d.kind,
    Object.entries(d.params).map(([k, s]) => paramText(k, s)).join(' · ') || '—',
    cell(d.doc),
  ]));
}

/** The observer's defaults, each with what it means. */
export function observerRegion(defaults, docs = OBSERVER_DOCS) {
  return table(['Setting', 'Default', 'Meaning'], Object.entries(defaults).map(([k, v]) => {
    if (!docs[k]) throw new Error(`describe the observer setting ${k} in OBSERVER_DOCS`);
    return [`\`${k}\``, `\`${JSON.stringify(v)}\``, docs[k]];
  }));
}

/**
 * The example's series: the reach of each hand (wrist-to-shoulder distance over arm length) as
 * the engine moved it and as the camera reported it, frame by frame at `fps` (the frames the
 * coach is given), and every counted action with whether the coach recognised it.
 */
export function exampleSeries(mods, source, camera = EXAMPLE_CAMERA, fps = 30) {
  const { compile, sample, observe, compareScenario, LM } = mods;
  const c = compile(source);
  const observer = { ...c.scenario.observer, ...camera };
  const arm = c.scenario.athlete.proportions.upperArm + c.scenario.athlete.proportions.forearm;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const lead = sample(c, 0).lead;
  const sides = { lead: lead === 'left' ? 'l' : 'r', rear: lead === 'left' ? 'r' : 'l' };
  const series = { truth: { lead: [], rear: [] }, seen: { lead: [], rear: [] } };
  for (let i = 0; (i * 1000) / fps < c.duration; i++) {
    const t = (i * 1000) / fps;
    const g = sample(c, t);
    const o = observe(g, observer, c.scenario.seed, t);
    for (const [role, side] of Object.entries(sides)) {
      const s = `${side}Shoulder`;
      const w = `${side}Wrist`;
      series.truth[role].push([r(t / 1000, 3), r(dist(g.joints[s], g.joints[w]) / arm, 3)]);
      const ws = o.world[LM[w]];
      const ss = o.world[LM[s]];
      const seen = !o.quality.dropped && ws.visibility >= 0.5 && ss.visibility >= 0.5;
      series.seen[role].push([r(t / 1000, 3), seen ? r(dist(ss, ws) / arm, 3) : null]);
    }
  }
  const cmp = compareScenario(c, observer, fps);
  const verdict = (a) => {
    const m = cmp.matched.find((x) => x.truth === a);
    if (!m) return 'missed';
    return m.agrees ? 'recognised' : 'confused';
  };
  const at = (role, t) => {
    const g = sample(c, t);
    return r(dist(g.joints[`${sides[role]}Shoulder`], g.joints[`${sides[role]}Wrist`]) / arm, 3);
  };
  const actions = cmp.generated.map((a) => ({
    t: r(a.countAt / 1000, 3),
    action: a.action,
    role: a.role,
    reach: at(a.role, a.countAt),
    verdict: verdict(a),
  }));
  return {
    id: c.scenario.id,
    stance: c.scenario.athlete.stance,
    lead,
    hash: c.hash,
    duration: c.duration,
    camera,
    fps,
    series,
    actions,
    comparison: cmp,
  };
}

const VERDICT_COLOUR = { recognised: BRAND.lime, confused: BRAND.series[3], missed: '#ff5c5c' };

/** The example as an ECharts option: truth lines, camera dots, actions marked by verdict. */
export function exampleOption(d) {
  const colour = { lead: BRAND.series[0], rear: BRAND.series[1] };
  const text = (extra = {}) =>
    ({ color: BRAND.muted, fontFamily: BRAND.font, fontSize: 12, ...extra });
  const axis = (name, extra) => ({
    name, nameTextStyle: text(), axisLabel: text(),
    axisLine: { lineStyle: { color: BRAND.border } },
    splitLine: { lineStyle: { color: BRAND.border, type: 'dashed', opacity: 0.6 } }, ...extra,
  });
  const truth = (role) => ({
    name: `${role === 'lead' ? 'Lead' : 'Rear'} hand, truth`,
    type: 'line', showSymbol: false, data: d.series.truth[role],
    lineStyle: { color: colour[role], width: 2.2 }, itemStyle: { color: colour[role] },
    markPoint: {
      symbol: 'roundRect', symbolSize: [62, 20], symbolOffset: [0, -16],
      label: { color: BRAND.bg, fontFamily: BRAND.font, fontWeight: 700, fontSize: 11 },
      data: d.actions.filter((a) => a.role === role).map((a) => ({
        coord: [a.t, a.reach], value: a.action, itemStyle: { color: VERDICT_COLOUR[a.verdict] },
      })),
    },
  });
  const seen = (role) => ({
    name: `${role === 'lead' ? 'Lead' : 'Rear'} hand, camera`,
    type: 'scatter', symbolSize: 4, data: d.series.seen[role].filter((p) => p[1] !== null),
    itemStyle: { color: colour[role], opacity: 0.55 },
  });
  const count = (v) => d.actions.filter((a) => a.verdict === v).length;
  const lost = `${d.comparison.frames.dropped} of ${d.comparison.frames.total}`;
  return {
    title: {
      text: `Scenario ${d.id}: what the athlete did, what the camera saw, what the coach said`,
      subtext: `${d.stance} (lead hand ${d.lead}) · camera jitter ${d.camera.jitter * 100} cm, `
        + `${lost} frames lost · coach: ${count('recognised')} recognised, `
        + `${count('confused')} confused, ${count('missed')} missed`,
      left: 24, top: 14,
      textStyle: { color: BRAND.ink, fontFamily: BRAND.font, fontSize: 17, fontWeight: 700 },
      subtextStyle: text(),
    },
    legend: {
      data: ['Lead hand, truth', 'Lead hand, camera', 'Rear hand, truth', 'Rear hand, camera'],
      right: 24, top: 64, textStyle: text({ color: BRAND.ink }), itemWidth: 18, itemHeight: 8,
    },
    grid: { left: 72, right: 40, top: 110, bottom: 50 },
    xAxis: axis('time', {
      type: 'value', min: 0, max: r(d.duration / 1000),
      axisLabel: text({ formatter: '{value} s' }),
    }),
    yAxis: axis('reach', { type: 'value', min: 0, max: 1.2, interval: 0.2 }),
    series: [truth('lead'), seen('lead'), truth('rear'), seen('rear')],
  };
}

/** The example drawn to SVG. */
export const exampleSvg = (d) => renderSvg(exampleOption(d), 1200, 420);

/** The example's comparison as a table, one row per counted action. */
export function exampleRegion(d) {
  const c = d.comparison;
  return [
    table(['Time', 'Action', 'Hand', 'Coach'], d.actions.map((a) => [
      `${a.t} s`, a.action, a.role, a.verdict,
    ])),
    '',
    `Scenario hash \`${d.hash}\` · ${c.generated.length} counted actions generated, `
      + `${c.recognised.length} recognised by the coach, ${c.matched.length} matched, `
      + `${c.missed.length} missed, ${c.extra.length} extra · `
      + `${c.sessions.length} session(s), ${c.falseStarts} false start(s) · `
      + `${c.frames.dropped} of ${c.frames.total} frames lost at ${d.fps} fps.`,
  ].join('\n');
}
