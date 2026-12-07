// docs/biomechanics.md: its tables from the metric table (src/biomech/metrics.ts) and its figures
// from the biomechanics' TypeScript twin over the synthetic athlete. No recording of a person is
// read. The twin is bit-tested against the Rust build, so the figures need no WASM.
import { renderSvg, figure } from './charts.mjs';
import { BRAND, r } from './svg.mjs';
import { table } from './regions.mjs';

/** Runs one motion of the synthetic athlete through the twin: [{t (s), out}] at 30 fps. */
function play({ synth, bio }, motion, ms) {
  const b = bio.createTsBiomech();
  const rows = [];
  for (let i = 0; (i * 1000) / 30 < ms; i++) {
    const t = (i * 1000) / 30;
    rows.push({ t: r(t / 1000, 2), out: b.step(synth.pose(motion, t)).slice() });
  }
  return rows;
}

/** Wrist speed of both hands over one combination, every punch marked with its force. */
export function punchSeries(m, ms = 3600) {
  const { at, S } = m.bio;
  const rows = play(m, 'shadowbox', ms);
  const marks = [[], []];
  rows.forEach(({ t, out }, i) => [0, 1].forEach((side) => {
    const n = at(S.PUNCH_COUNT_L + side);
    if (i && out[n] > rows[i - 1].out[n]) {
      marks[side].push([t, r(out[at(S.PUNCH_SPEED_L + side)], 1),
        r(out[at(S.PUNCH_FORCE_L + side)], 0)]);
    }
  }));
  return {
    speed: [0, 1].map((s) => rows.map(({ t, out }) => [t, r(out[at(S.WRIST_SPEED_L + s)], 2)])),
    marks,
    energy: rows.map(({ t, out }) => [t, r(out[at(S.KE_TOTAL)], 2)]),
    on: m.bio.PUNCH_ON,
    mass: m.bio.DEFAULT_MASS_KG,
  };
}

/** The centre of mass above the hands over a set of push-ups, every rep with its work. */
export function repSeries(m, ms = 8200) {
  const { at, S } = m.bio;
  const rows = play(m, 'pushups', ms);
  const n = at(S.REP_COUNT);
  return {
    height: rows.map(({ t, out }) => [t, r(out[at(S.COM_HEIGHT)], 3)]),
    marks: rows.filter(({ out }, i) => i && out[n] > rows[i - 1].out[n])
      .map(({ t, out }) => [t, r(out[at(S.COM_HEIGHT)], 3), r(out[at(S.REP_WORK)], 0)]),
    mass: m.bio.DEFAULT_MASS_KG,
  };
}

const line = (name, data, color) => ({
  name, type: 'line', showSymbol: false, data, lineStyle: { color, width: 2.2 },
  itemStyle: { color },
});
const mark = (name, data, color, unit) => ({
  name, type: 'scatter', symbolSize: 11, data, itemStyle: { color },
  label: { show: true, position: 'top', color: BRAND.ink, formatter: (p) =>
    `≈${p.value[2]} ${unit}` },
});

export function punchSvg(d) {
  const [left, right] = BRAND.series;
  return renderSvg(figure({
    title: 'Four punches: wrist speed and the estimated force',
    sub: `Synthetic athlete, ${d.mass} kg · marks at the end of each punch: its peak speed and `
      + 'the mean force that moves the forearm and hand, not an impact force',
    y: 'm/s',
    series: [line('Left wrist', d.speed[0], left), line('Right wrist', d.speed[1], right),
      mark('Left punch', d.marks[0], left, 'N'), mark('Right punch', d.marks[1], right, 'N')],
  }), 1200, 380);
}

export function repSvg(d) {
  return renderSvg(figure({
    title: 'Push-ups: the centre of mass and the work of each rep',
    sub: `Synthetic athlete, ${d.mass} kg · height above the hands from de Leva's segments · `
      + 'W ≈ m·g·Δh, an estimate',
    y: 'm',
    series: [line('Centre of mass', d.height, BRAND.lime),
      mark('Rep', d.marks, BRAND.series[0], 'J')],
  }), 1200, 380);
}

const cell = (s) => String(s).replace(/\|/g, '\\|');
const KIND = { estimate: '≈ estimate', crude: '≈ crude estimate' };
const DRAWN = { joint: 'overlay', com: 'overlay', meter: 'overlay', spark: 'overlay',
  panel: 'overlay' };

/** The derived regions of docs/biomechanics.md. */
/**
 * The exercise layer, one row per exercise: the gauge each analyser shows (read off an overlay
 * run on a standing pose, so the thresholds are the ones the code draws) and what it draws.
 */
function overlayRows({ overlays, coach, synth }) {
  const f = synth.pose('idle', 0);
  const pose = {
    x: f.image.map((l) => l.x), y: f.image.map((l) => l.y), vis: f.image.map(() => 1),
  };
  return overlays.OVERLAY_LIST.map((o) => {
    const g = o.marks({ pose, frame: f, coach: new coach.Coach(), ppm: 1, s: 1 })
      .find((m) => m.kind === 'gauge');
    return [`\`${o.exercise}\``, `${g.title} (${g.unit})`,
      g.ticks.map((t) => `\`${t.name}\` ${r(t.at, 3)}`).join(', '), cell(o.help)];
  });
}

export function biomechRegions({ bio, metrics, diagnose, overlays, coach, synth }) {
  const rows = (g) => metrics.METRICS.filter((x) => x.group === g).map((x) => [
    cell(`${x.name} (${x.symbol})`),
    x.unit || '—',
    cell(x.formula(bio)),
    x.joints.length ? x.joints.join(', ') : '—',
    x.estimate ? KIND[x.estimate] : 'measured',
    [x.hud && DRAWN[x.anchor], x.chart && 'chart', 'panel'].filter(Boolean).join(', '),
  ]);
  const byGroup = Object.entries(metrics.GROUP_NOTES).map(([g, n]) => [
    `### ${n.title}`, '', `**Assumes:** ${n.assumes}`, '', `**Limits:** ${n.limits}`, '',
    table(['Metric', 'Unit', 'Formula', 'Landmarks', 'Kind', 'Shown in'], rows(g)),
  ].join('\n')).join('\n\n');
  return {
    metrics: byGroup,
    segments: table(['Segment', 'Share of body mass', 'Centre of mass from the proximal end',
      'From → to (landmarks)'], bio.SEGMENTS.map((s) => [s.name, `${s.massPct} %`,
      `${s.comPct} %`, `${[...new Set(s.from)].join('+')} → ${[...new Set(s.to)].join('+')}`])),
    constants: table(['Constant', 'Value'], Object.entries(bio)
      .filter(([k, v]) => /^[A-Z][A-Z_]+$/.test(k) && typeof v === 'number')
      .sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [`\`${k}\``, String(r(v, 5))])),
    hints: table(['Hint', 'Shown when'], diagnose.DIAGNOSES.map((d) =>
      [cell(d.text), cell(d.why)])),
    overlays: table(['Exercise', 'Gauge', 'Thresholds on it', 'Drawn on the body (in-app help)'],
      overlayRows({ overlays, coach, synth })),
  };
}
