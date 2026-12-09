import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import {
  CHARTS, chartEvidence, chartMetrics, optionFor, seriesFor,
} from '../../src/biomech/charts';
import {
  assumedMass, coarseText, compare, errorText, evidenceOf, evidenceText, GAUGE_OF, HYPOTHETICAL_DEPTH, hypotheticalText,
  isHypothetical, LABELS,
  NEVER_MEASURED, peakRecovery, poseRate, PULSES_MS, relativeOnly, setPoseRate, SIMULATED_FPS,
  simulatedRate, slowText, UNINFORMATIVE_BUDGETS, UNINFORMATIVE_SHARE, versusAverage, VERSUS,
  VERSUS_PREVIOUS,
} from '../../src/biomech/evidence';
import { format, metric, METRICS } from '../../src/biomech/metrics';
import { translate } from '../../src/i18n/t';
import { devPanelHtml, evidenceBadge, helpHtml, updateDevPanel } from '../../src/biomech/panel';
import { Recorder } from '../../src/biomech/series';
import { EMPTY } from '../../src/biomech/telemetry';
import {
  BUDGET_FILES, QUALITY_FILES, ratesOf, shownFrom, SOURCE_FILES,
} from '../../src/content';
import { buildWorld } from '../../src/entities/registry';
import { OUT_LEN } from '../../src/kernel/biomech';
import { GAUGES, gaugeId } from '../../src/replay/accuracy';
import { LIVE, LiveSeries, liveEvidence } from '../../src/ui/exerciseChart';

afterEach(() => setPoseRate(0));

/** The theme's tokens as the charts read them, without a page. */
const themeTokensStub = { ink: '#000', muted: '#666', grid: '#ccc', accent: '#f00',
  palette: ['#111', '#222', '#333', '#444'] } as unknown as Parameters<typeof optionFor>[2];

/** The bullets of the dossier's section 8b, each joined over its wrapped lines. */
function dossierBullets(): string[] {
  const doc = readFileSync(new URL('../../docs/evidence/forensic-biomechanics.md',
    import.meta.url), 'utf8');
  const part = doc.slice(doc.indexOf('### 8b.'), doc.indexOf('**Labels.**'));
  return part.split('\n- ').slice(1).map((b) => b.replace(/\s*\n\s*/g, ' ').trim());
}

describe('the classes of the dossier (section 8b)', () => {
  it('names every bullet the dossier never lets a phone show as measured, verbatim', () => {
    expect(NEVER_MEASURED.map((n) => n.bullet)).toEqual(dossierBullets());
  });

  it('never calls a number from those bullets measured, at any rate the quality files hold', () => {
    const rates = [0, ...new Set(Object.values(QUALITY_FILES).flatMap(ratesOf)), 240];
    for (const m of METRICS) {
      const never = NEVER_MEASURED.find((n) => n.applies(m));
      for (const fps of rates) {
        const ev = evidenceOf(m, fps);
        if (never) {
          expect(ev.label, `${m.id} at ${fps}`).toBe(never.label);
          expect(ev.never).toBe(never.bullet);
        }
        expect(ev.label === 'measured' && !ev.gauge, m.id).toBe(false);
      }
    }
  });

  it('keeps force, energy, work and power a model of an assumed mass', () => {
    for (const id of ['punchForce', 'punchEnergy', 'punchMass', 'repWork', 'repPower',
      'kineticEnergy', 'ke_hand', 'mechWork', 'met', 'kcal'].filter((x) =>
      METRICS.some((m) => m.id === x))) {
      expect(evidenceOf(metric(id)).label, id).toBe('hypothetical');
    }
    expect(LABELS.hypothetical).toEqual({ cs: 'Hypotetické: model, předpokládaná hmotnost',
      en: 'Hypothetical: model, assumed mass' });
  });

  it('keeps peaks, acceleration, depth and rotation indicative, a side an estimate', () => {
    for (const id of ['peakSpeed', 'sessionPeak', 'punchSpeed', 'symSpeed', 'elbowAlpha', 'jerk',
      'punchReach', 'trunkRotation', 'shoulderAngle', 'chainHip']) {
      expect(evidenceOf(metric(id), 30).label, id).toBe('indicative');
    }
    expect(evidenceOf(metric('kneeAngle'), 60).label).toBe('estimate');
    expect(evidenceOf(metric('wristSpeed'), 60).label).toBe('estimate');
  });

  it('gives an instrument reading no class, and never hides it', () => {
    for (const id of ['detectMs', 'framesPosed', 'visMean', 'smoothP50']) {
      const ev = evidenceOf(metric(id), 1);
      expect(ev.label, id).toBeNull();
      expect(ev.slow).toBe(false);
      expect(evidenceText(ev)).toBeNull();
    }
  });
});

describe('the measured error and the slowest rate, from the quality files', () => {
  it('ties each gauge-backed metric to a gauge of its unit', () => {
    for (const [m, id] of Object.entries(GAUGE_OF)) {
      const g = GAUGES.find((x) => gaugeId(x) === id)!;
      expect(g, id).toBeDefined();
      expect(g.unit).toBe(metric(m).unit);
      expect(QUALITY_FILES[id]).toBeDefined();
    }
  });

  it('hides arm-circle speed below the rate its file shows it from, and says so', () => {
    const m = metric('circlingSpeed');
    const q = QUALITY_FILES[GAUGE_OF.circlingSpeed];
    const from = shownFrom(q).fps!;
    expect(from).toBeGreaterThan(0);
    const below = evidenceOf(m, from - 1);
    expect(below.slow).toBe(true);
    expect(below.error).toBeNull();
    expect(evidenceText(below)).toEqual(slowText(from));
    expect(slowText(from)).toEqual({
      cs: `kamera je na toto měření pomalá (potřeba ≥ ${from} snímků/s)`,
      en: `the camera is too slow for this measurement (needs ≥ ${from} fps)`,
    });
    expect(format(m, 3.2, from - 1)).toBe('–');
    expect(format(m, 3.2, from)).toBe('3.2 rad/s');
    // An unknown rate hides nothing: the number waits for no warm-up.
    expect(format(m, 3.2, 0)).toBe('3.2 rad/s');
  });

  it('states the 95th-percentile error at the highest measured rate not above the current one',
    () => {
      const m = metric('circlingSpeed');
      const q = QUALITY_FILES[GAUGE_OF.circlingSpeed];
      const rates = ratesOf(q);
      const from = shownFrom(q).fps!;
      for (const fps of [from, from + 1, rates.at(-1)!, 1000]) {
        const at = rates.filter((r) => r <= fps).at(-1)!;
        const ev = evidenceOf(m, fps);
        expect(ev.error).toEqual({ value: q.byFps[at].p95abs, relative: true, unit: 'rad/s',
          fps: at });
        const pct = Math.round(q.byFps[at].p95abs * 100);
        const b = BUDGET_FILES[q.budget];
        // An error over twice the budget, or over half the value, carries no information.
        const coarse = q.byFps[at].p95abs > UNINFORMATIVE_BUDGETS * b.value
          || q.byFps[at].p95abs > UNINFORMATIVE_SHARE || q.byFps[at].max === null;
        expect(ev.uninformative, `${fps}`).toBe(coarse);
        expect(evidenceText(ev)).toEqual(coarse ? {
          cs: `${LABELS.indicative.cs} · ${coarseText(ev).cs}`,
          en: `${LABELS.indicative.en} · ${coarseText(ev).en}`,
        } : {
          cs: `${LABELS[ev.label!].cs} ±${pct} % při ${at} snímcích/s`,
          en: `${LABELS[ev.label!].en} ±${pct} % at ${at} fps`,
        });
        if (coarse) expect(format(m, 3.2, fps)).toBe('–');
      }
      // Its file has no rate within budget, so it is an estimate wherever it shows.
      expect(evidenceOf(m, from).label).toBe(shownFrom(q).measured ? 'measured' : 'estimate');
      // No simulation gives circles a rate, so the note says the error is too large.
      expect(coarseText(evidenceOf(m, 1000)).en).toBe('the error at this rate is larger than the '
        + 'number can carry');
    });

  it('never writes a punch peak as a number: its error carries nothing at any measured rate',
    () => {
      const q = QUALITY_FILES[GAUGE_OF.punchSpeed];
      const b = BUDGET_FILES[q.budget];
      expect(b.mode).toBe('relative');
      // The quality file itself: at every rate, lost events or an error over 2 budgets or 50 %.
      for (const r of ratesOf(q)) {
        const c = q.byFps[r];
        expect(c.max === null || c.p95abs > UNINFORMATIVE_BUDGETS * b.value
          || c.p95abs > UNINFORMATIVE_SHARE, `${r} fps`).toBe(true);
      }
      // At a phone's 30 fps the error is more than half the value itself (src/replay/accuracy.ts
      // against the synthetic athlete, content/quality/): no number survives it.
      expect(q.byFps[30].p95abs).toBeGreaterThan(UNINFORMATIVE_SHARE);
      // Below the rate its events are found at it is hidden as too slow, from it on as carrying
      // nothing: at no rate is it a number.
      const from = shownFrom(q).fps ?? Infinity;
      for (const id of ['punchSpeed', 'peakSpeed', 'sessionPeak']) {
        for (const fps of [0, 1, ...ratesOf(q), 240]) {
          const ev = evidenceOf(metric(id), fps);
          const slow = fps > 0 && fps < from;
          expect([ev.slow, ev.uninformative], `${id} at ${fps}`).toEqual([slow, !slow]);
          expect(ev.label).toBe('indicative');
          expect(format(metric(id), 6.1, fps)).toBe('–');
        }
      }
      // The rate it would need is the dossier's: 120 fps for a 5 % bias.
      const at30 = evidenceOf(metric('punchSpeed'), 30);
      expect(at30.needs).toBe(120);
      expect(evidenceText(at30)).toEqual({
        cs: 'Orientačně · kamera je na toto měření pomalá (potřeba ≥ 120 snímků/s)',
        en: 'Indicative · the camera is too slow for this measurement (needs ≥ 120 fps)',
      });
    });

  it('takes the rate a punch peak needs from the dossier\'s simulation', () => {
    const sim = readFileSync(new URL('../../scripts/evidence/sim-output.txt', import.meta.url),
      'utf8');
    const rows = peakRecovery(sim);
    expect(rows.find((r) => r.pulseMs === 80 && r.fps === 30)?.mean).toBe(0.569);
    for (const [name, fps] of Object.entries(SIMULATED_FPS)) {
      expect(simulatedRate(BUDGET_FILES[name], sim), name).toBe(fps);
    }
    expect(Object.keys(SIMULATED_FPS)).toEqual(Object.keys(PULSES_MS));
    expect(simulatedRate(BUDGET_FILES.BUDGET_REP_COUNT, sim)).toBeNull();
  });

  it('compares an uninformative number with the session\'s average only', () => {
    const m = metric('punchSpeed');
    setPoseRate(0);
    expect(versusAverage(m, 0, null)).toBeNull();
    expect(versusAverage(m, 0, 6)).toBeNull();
    // The same value again is the same punch, held: still one to compare with.
    expect(versusAverage(m, 0, 6)).toBeNull();
    // Within the budget's 5 % of the average: the same.
    expect(versusAverage(m, 0, 6.1)).toEqual(VERSUS.same);
    expect(versusAverage(m, 0, 8)).toEqual(VERSUS.above);
    expect(versusAverage(m, 0, 4)).toEqual(VERSUS.below);
    // The other hand has its own average; a new source forgets both.
    expect(versusAverage(m, 1, 9)).toBeNull();
    setPoseRate(30);
    setPoseRate(0);
    expect(versusAverage(m, 0, 8)).toBeNull();
    expect(VERSUS.above).toEqual({ cs: 'rychlejší než tvůj průměr',
      en: 'faster than your average' });
    // A metric with no budget behind it compares exactly.
    expect(versusAverage(metric('wristSpeed'), 0, 1)).toBeNull();
    expect(versusAverage(metric('wristSpeed'), 0, 2)).toEqual(VERSUS.above);
  });

  it('writes an absolute error in the unit, two digits', () => {
    expect(errorText({ value: 15.49, relative: false, unit: '°', fps: 30 })).toEqual({
      cs: '±15 ° při 30 snímcích/s', en: '±15 ° at 30 fps' });
    expect(errorText({ value: 0.5, relative: false, unit: 'm/s', fps: 24 }).cs)
      .toBe('±0,5 m/s při 24 snímcích/s');
    // Two significant digits, however small: no digit is rounded away by the catalogue.
    expect(errorText({ value: 0.01234, relative: false, unit: 'm', fps: 60 })).toEqual({
      cs: '±0,012 m při 60 snímcích/s', en: '±0.012 m at 60 fps' });
  });

  it('says every class, comparison and reason in Czech and English, from content/i18n', () => {
    const en = (key: string) => translate(`evidence.${key}`, undefined, 'en');
    const cs = (key: string) => translate(`evidence.${key}`, undefined, 'cs');
    for (const label of ['measured', 'estimate', 'indicative', 'hypothetical'] as const) {
      expect(LABELS[label]).toEqual({ cs: cs(`label.${label}`), en: en(`label.${label}`) });
    }
    expect(HYPOTHETICAL_DEPTH).toEqual({ cs: 'Hypotetické: hloubka z jedné kamery',
      en: 'Hypothetical: depth from one camera' });
    expect(hypotheticalText(82.5)).toEqual({
      cs: 'Hypotetické: model, předpokládaná hmotnost 82,5 kg',
      en: 'Hypothetical: model, assumed mass 82.5 kg' });
    for (const k of ['above', 'below', 'same'] as const) {
      expect(VERSUS[k]).toEqual({ cs: cs(`versus.${k}`), en: en(`versus.${k}`) });
      expect(VERSUS_PREVIOUS[k]).toEqual({ cs: cs(`previous.${k}`), en: en(`previous.${k}`) });
    }
    expect(VERSUS_PREVIOUS.below.en).toBe('slower than the previous training');
    expect(slowText(120).en).toBe('the camera is too slow for this measurement (needs ≥ 120 fps)');
    // The developer panel's badge in English.
    expect(translate('evidence.from', { fps: 60 }, 'en')).toBe('from 60 fps');
  });

  it('follows the source\'s rate, which an unusable one resets', () => {
    setPoseRate(15);
    expect(poseRate()).toBe(15);
    expect(format(metric('circlingSpeed'), 3)).toBe('–');
    setPoseRate(Number.NaN);
    expect(poseRate()).toBe(0);
    expect(format(metric('punchForce'), 23.4)).toMatch(/^≈23 N · Hypotetické: model, /);
  });
});

describe('where the numbers are shown', () => {
  /** A rendered panel, as far as updateDevPanel reads it. */
  function panel() {
    const cells = new Map<string, { textContent: string; dataset: Record<string, string> }>();
    const el = { querySelector: (sel: string) => {
      if (!cells.has(sel)) cells.set(sel, { textContent: '', dataset: {} });
      return cells.get(sel);
    } } as unknown as HTMLElement;
    return { el, cell: (sel: string) => cells.get(sel)! };
  }

  it('puts the class and the error beside each number, or why the camera is too slow', () => {
    expect(devPanelHtml()).toContain('data-ev="circlingSpeed"');
    const p = panel();
    const tel = { ...EMPTY, circling: 3 };
    const out = new Float32Array(OUT_LEN);
    setPoseRate(15);
    updateDevPanel(p.el, out, tel);
    const from = shownFrom(QUALITY_FILES[GAUGE_OF.circlingSpeed]).fps!;
    expect(p.cell('[data-m="circlingSpeed"]').textContent).toBe('–');
    expect(p.cell('[data-m="circlingSpeed"]').dataset.slow).toBe(String(from));
    expect(p.cell('[data-ev="circlingSpeed"]').textContent).toBe(slowText(from).cs);
    expect(p.cell('[data-ev="circlingSpeed"]').dataset.label).toBe('slow');
    expect(p.cell('[data-ev="punchForce"]').dataset.label).toBe('hypothetical');
    expect(p.cell('[data-ev="detectMs"]').textContent).toBe('');
    setPoseRate(from);
    updateDevPanel(p.el, out, tel);
    expect(p.cell('[data-m="circlingSpeed"]').textContent).toBe('3.0 rad/s');
    expect(p.cell('[data-m="circlingSpeed"]').dataset.slow).toBe('');
    expect(p.cell('[data-ev="circlingSpeed"]').textContent)
      .toMatch(/^Odhad ±\d+ % při \d+ snímcích/);
  });

  it('badges every metric of the help with its class and the rate it is shown from', () => {
    expect(evidenceBadge(metric('detectMs'))).toBe('');
    expect(evidenceBadge(metric('punchForce'))).toContain('data-label="hypothetical"');
    expect(evidenceBadge(metric('circlingSpeed'))).toMatch(/Odhad, od \d+ snímků\/s/);
    expect(helpHtml()).toContain('Hypotetické: model, předpokládaná hmotnost');
  });

  it('labels every chart with its metrics\' classes, and empties a line too slow to draw', () => {
    const speed = CHARTS.find((c) => c.role === 'speed')!;
    expect(chartMetrics(speed).map((m) => m.id)).toEqual(expect.arrayContaining(['wristSpeed',
      'punchSpeed', 'punchForce']));
    expect(chartEvidence(speed, 30)).toContain(`${metric('punchForce').label}: `
      + LABELS.hypothetical.cs);
    expect(chartEvidence(speed, 30)).toContain(`${metric('punchSpeed').label}: Orientačně · `
      + 'kamera je na toto měření pomalá (potřeba ≥ 120 snímků/s)');
    // No punch is drawn at a rate its speed carries nothing at, so no speed is plotted.
    const punched = new Recorder();
    setPoseRate(30);
    expect((seriesFor(speed, punched) as Array<{ id: string; data: unknown[] }>)
      .find((x) => x.id === 'punches')?.data).toEqual([]);
    const phase = CHARTS.find((c) => c.role === 'phase')!;
    expect(chartMetrics(phase).map((m) => m.id)).toEqual(['elbowAngle', 'elbowOmega']);
    const rec = new Recorder();
    rec.push(0, new Float32Array(OUT_LEN), true);
    for (const spec of CHARTS) {
      const series = seriesFor(spec, rec) as Array<{ data: unknown[] }>;
      expect(series.length, spec.id).toBeGreaterThan(0);
    }
  });
});

describe('the error budgets as pages (I007 item 6)', () => {
  const world = buildWorld({ sessions: [] });

  it('gives every budget a page with its limit, its sources and its gauges', () => {
    const rows = world.rows('budget');
    expect(rows.map((e) => e.id).sort()).toEqual(Object.keys(BUDGET_FILES).sort());
    for (const e of rows) {
      const b = BUDGET_FILES[e.id];
      const text = JSON.stringify(e.sections);
      for (const id of b.sources) expect(text, `${e.id} ${id}`).toContain(SOURCE_FILES[id].title);
      for (const [g, q] of Object.entries(QUALITY_FILES)) {
        if (q.budget === b.name) expect(text, e.id).toContain(g);
      }
    }
    expect(world.broken).toEqual([]);
  });

  it('is reached from the glossary: the gate from the count and cue budgets, the rate from '
    + 'the biomechanical ones', () => {
    for (const b of Object.values(BUDGET_FILES)) {
      const term = b.tier === 'biomech' ? 'fps' : 'inputGate';
      expect(world.out({ kind: 'term', id: term }).some((r) => r.kind === 'budget'
        && r.id === b.name), `${term} → ${b.name}`).toBe(true);
    }
    // A budget behind a metric leads to it.
    expect(world.out({ kind: 'budget', id: QUALITY_FILES[GAUGE_OF.punchSpeed].budget })
      .some((r) => r.kind === 'metric' && r.id === 'punchSpeed')).toBe(true);
  });
});

describe('the live exercise chart (I007)', () => {
  it('labels the circle-speed line, and leaves it empty where the camera cannot carry it', () => {
    const spec = LIVE.armCircles;
    const from = shownFrom(QUALITY_FILES[GAUGE_OF.circlingSpeed]).fps!;
    expect(liveEvidence(spec, from - 1)).toBe(`Rychlost: ${slowText(from).cs}`);
    expect(liveEvidence(spec, from)).toMatch(new RegExp(`^Rychlost: Odhad ±\\d+ % při ${from} `));
    expect(liveEvidence(LIVE.squats, from)).toBe('');
    const series = new LiveSeries(spec);
    setPoseRate(from - 1);
    series.push(new Coach(), 0);
    setPoseRate(from);
    series.push(new Coach(), 1000);
    const speed = spec.lines.findIndex((l) => l.metric === 'circlingSpeed');
    expect(series.values[speed][0]).toBeNull();
    expect(series.values[speed][1]).not.toBeNull();
  });
});

describe('stored readings and the AR pads (I007)', () => {
  it('keeps a stored punch speed relative: above, at or below within the budget, never a number',
    () => {
      const m = metric('punchSpeed');
      expect(relativeOnly(m)).toBe(true);
      expect(relativeOnly(metric('punchForce'))).toBe(false);
      expect(relativeOnly(null)).toBe(false);
      expect(compare(m, 6.2, 6)).toBe('same');
      expect(compare(m, 7, 6)).toBe('above');
      expect(compare(m, -5, 6)).toBe('below');
      expect(compare(metric('wristSpeed'), 6.01, 6)).toBe('above');
      expect(VERSUS_PREVIOUS.below).toEqual({ cs: 'pomalejší než minulý trénink',
        en: 'slower than the previous training' });
    });

  it('labels the fist\'s speed towards the camera as resting on monocular depth', () => {
    expect(HYPOTHETICAL_DEPTH).toEqual({ cs: 'Hypotetické: hloubka z jedné kamery',
      en: 'Hypothetical: depth from one camera' });
    // The dossier's bullet it rests on.
    expect(NEVER_MEASURED.some((n) => n.bullet.startsWith('Any quantity built on monocular depth')))
      .toBe(true);
  });
});

describe('a model of an assumed mass says so beside every number (I007)', () => {
  const models = METRICS.filter(isHypothetical);

  it('covers every force, energy, work and power, and nothing measured from the pose', () => {
    const ids = models.map((m) => m.id);
    for (const id of ['punchForce', 'punchEnergy', 'punchMass', 'repWork', 'repPower',
      'kineticEnergy', 'mechWork', 'met', 'kcal']) expect(ids, id).toContain(id);
    for (const m of METRICS) {
      if (['N', 'J', 'W', 'kcal'].includes(m.unit)) expect(ids, m.id).toContain(m.id);
    }
    expect(ids).not.toContain('wristSpeed');
  });

  it('writes the label and the person\'s mass after every number, in format() (the HUD too), '
    + 'the panel\'s note, the charts and the entity pages', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ massKg: 82.5 }) });
    assumedMass(Date.now() + 10_000);
    const label = 'Hypotetické: model, předpokládaná hmotnost 82,5 kg';
    expect(hypotheticalText().cs).toBe(label);
    expect(hypotheticalText().en).toBe('Hypothetical: model, assumed mass 82.5 kg');
    const world = buildWorld({ sessions: [] });
    for (const m of models) {
      expect(format(m, 12.3, 30), m.id).toMatch(new RegExp(`^≈?[\\d.]+[^·]* · ${label}$`));
      expect(evidenceText(evidenceOf(m, 30))?.cs, m.id).toBe(label);
      const e = world.get({ kind: 'metric', id: m.id })!;
      expect(e.badges.map((b) => b.text), m.id).toContain(label);
      expect(e.summary, m.id).toContain(label);
      for (const c of e.charts) expect(c.title, m.id).toContain(label);
    }
    // The chart of the energies labels every value its tooltip writes.
    const energy = CHARTS.find((c) => c.role === 'energy')!;
    const opt = optionFor(energy, new Recorder(), themeTokensStub) as unknown as {
      tooltip: { valueFormatter: (v: number) => string } };
    expect(opt.tooltip.valueFormatter(4.25)).toBe(`4.3 (${label})`);
    expect(opt.tooltip.valueFormatter(Number.NaN)).toBe('–');
    const speed = CHARTS.find((c) => c.role === 'speed')!;
    expect((optionFor(speed, new Recorder(), themeTokensStub) as unknown as {
      tooltip: { valueFormatter: (v: number) => string } }).tooltip.valueFormatter(4.25))
      .toBe('4.3');
    vi.unstubAllGlobals();
    assumedMass(Date.now() + 20_000);
  });
});
