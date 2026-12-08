import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLOSSARY } from '../../src/analysis/glossary';
import { TECHNIQUES } from '../../src/analysis/techniques';
import { appKind, BUSY_ROUTES, busyAt, ROUTE_KIND } from '../../src/ambient/app';
import { clampIntensity, MIN_INTENSITY, readPref } from '../../src/ambient/index';
import {
  FALLBACK, lookOf, LOOKS, MOTIONS, MOTION_TEXT, type AmbientKind,
} from '../../src/ambient/kinds';
import { Meter } from '../../src/ambient/meter';
import {
  AA, AA_MARGIN, bounds, budget, contrast, LIGHT_TINT, TINT_STEP, luminance, MAX_OPACITY, mixes, over, palette,
  parseRgb, readable, stillGradient, SURFACE_TOKENS, TEXT_TOKENS, toCss, type Rgb, type Theme,
} from '../../src/ambient/palette';
import {
  decide, degrade, FRAME_BUDGET_MS, LATE_FACTOR, limit, LOW_CORES, LOW_MEMORY_GB, makeWay,
  MEASURE_FRAMES, missing, REASON_TEXT, TIERS, tierText, WARMUP_FRAMES, type Env, type Reason,
} from '../../src/ambient/policy';
import { kindName, PAGE_NAME } from '../../src/ambient/settings';
import {
  flow, PULSE_GAP_MS, PULSE_MS, Signal, stage, TRACKED, TRAIL, type Joint,
} from '../../src/ambient/signal';
import { fits, KEEP_HEIGHT, scatter, STILL_AT, STILL_STEPS } from '../../src/ambient/sketch';
import { ROUTES } from '../../src/ui/routes';
import { COMBO_MS, DEMO, pose, programmeAt } from '../../src/demo/synth';
import { buildWorld, kinds } from '../../src/entities/registry';
import { entityHref } from '../../src/entities/route';

// ---- Theme tokens, read from the very stylesheets the pages ship ------------------------------

/** OKLCH (Tailwind's default palette) to sRGB, clamped. */
function oklch(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
  return lin.map((v) => {
    const x = Math.max(0, Math.min(1, v));
    return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  }) as unknown as Rgb;
}

/** name -> sRGB of every --color-* the stylesheet defines, on top of Tailwind's defaults. */
function tokens(sheet: string): Map<string, Rgb> {
  const out = new Map<string, Rgb>();
  const read = (css: string) => {
    for (const m of css.matchAll(/--color-([a-z]+(?:-\d+)?):\s*([^;]+);/g)) {
      const v = m[2].trim();
      const ok = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)$/.exec(v);
      const rgb = ok ? oklch(Number(ok[1]) / 100, Number(ok[2]), Number(ok[3])) : parseRgb(v);
      if (rgb) out.set(m[1], rgb);
    }
  };
  read(readFileSync('node_modules/tailwindcss/theme.css', 'utf8'));
  read(readFileSync(sheet, 'utf8'));
  return out;
}

const SHEETS = {
  app: { file: 'src/styles.css', body: { light: 'gray-50', dark: 'gray-900' } },
  landing: { file: 'src/landing/landing.css', body: { light: 'white', dark: 'gray-950' } },
} as const;

function paletteOf(sheet: keyof typeof SHEETS, theme: Theme, family: string) {
  const t = tokens(SHEETS[sheet].file);
  const get = (n: string) => t.get(n)!;
  return {
    p: palette(theme, get(`${family}-400`), get('primary-400'), get(SHEETS[sheet].body[theme]),
      SURFACE_TOKENS[theme].map(get), TEXT_TOKENS[theme].map(get)),
    surfaces: [SHEETS[sheet].body[theme], ...SURFACE_TOKENS[theme]].map(get),
    texts: TEXT_TOKENS[theme].map(get),
  };
}

describe('palette: colour maths', () => {
  it('parses hex and rgb(), and nothing else', () => {
    expect(parseRgb('#d9f63f')).toEqual([217, 246, 63]);
    expect(parseRgb('#fff')).toEqual([255, 255, 255]);
    expect(parseRgb('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(parseRgb('rgba(10 20 30 / 0.5)')).toEqual([10, 20, 30]);
    expect(parseRgb('lab(50% 0 0)')).toBeNull();
  });

  it('measures WCAG luminance and contrast', () => {
    expect(luminance([255, 255, 255])).toBeCloseTo(1);
    expect(luminance([0, 0, 0])).toBe(0);
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
    expect(contrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21);
  });

  it('blends, mixes and writes colours', () => {
    expect(over([255, 255, 255], [0, 0, 0], 0.5)).toEqual([127.5, 127.5, 127.5]);
    expect(mixes([[0, 0, 0], [255, 255, 255]])).toHaveLength(2 + 9);
    expect(toCss([1.4, 2.6, 3], 0.5)).toBe('rgba(1, 3, 3, 0.5)');
    expect(toCss([1, 2, 3])).toBe('rgba(1, 2, 3, 1)');
  });

  it('gives no budget when a text is unreadable even without the layer', () => {
    expect(budget([[255, 0, 0]], [[128, 128, 128]], [[120, 120, 120]])).toBe(0);
  });

  it('gives the most a theme allows, capped at MAX_OPACITY', () => {
    expect(budget([[250, 250, 250]], [[255, 255, 255]], [[0, 0, 0]])).toBe(MAX_OPACITY);
    const b = budget([[255, 255, 0]], [[0, 0, 0]], [[150, 150, 150]]);
    expect(b).toBeGreaterThan(0);
    expect(b).toBeLessThan(MAX_OPACITY);
    expect(readable([[255, 255, 0]], [0, 0, 0], [[150, 150, 150]], b)).toBe(true);
    expect(readable([[255, 255, 0]], [0, 0, 0], [[150, 150, 150]], b + 0.02)).toBe(false);
  });

  it('bounds colours channel by channel', () => {
    expect(bounds([[1, 200, 30.4], [90, 20, 30], [5, 50, 250]])).toEqual([[1, 20, 30],
      [90, 200, 250]]);
  });

  it('draws a still for save-data in the palette', () => {
    const { p } = paletteOf('app', 'dark', 'primary');
    const g = stillGradient(p);
    expect(g).toContain(toCss(p.field, 0.9));
    expect(g).toContain(toCss(p.accent, 0.7));
  });
});

describe('palette: every kind on every page and theme keeps text at AA', () => {
  const families = [...new Set(Object.values(LOOKS).map((l) => l!.family))];
  const cases = [
    ...families.flatMap((f) => (['dark', 'light'] as const).map((t) => ['app', t, f] as const)),
    ...(['dark', 'light'] as const).map((t) => ['landing', t, lookOf('brand').family] as const),
  ];
  it.each(cases)('%s, %s theme, %s', (sheet, theme, family) => {
    const { p, surfaces, texts } = paletteOf(sheet, theme, family);
    // Visible (the hue's share on screen: a light page leaves little room), and not two
    // hundredths more opaque than the text allows.
    expect(p.tint * p.opacity).toBeGreaterThanOrEqual(theme === 'dark' ? 0.1 : 0.04);
    for (const s of surfaces) {
      for (const c of [...mixes([p.field, p.accent]), ...mixes([p.lo, p.hi])]) {
        for (const t of texts) {
          expect(contrast(t, over(c, s, p.opacity))).toBeGreaterThanOrEqual(AA + AA_MARGIN);
        }
      }
    }
    if (p.opacity < MAX_OPACITY) {
      expect(surfaces.every((s) => readable([p.lo, p.hi], s, texts, p.opacity + 0.02)))
        .toBe(false);
    }
  });

  it('draws pastels in the light theme and the token itself in the dark', () => {
    const t = tokens(SHEETS.app.file);
    expect(paletteOf('app', 'dark', 'red').p).toMatchObject({ field: t.get('red-400'), tint: 1 });
    const light = paletteOf('app', 'light', 'red').p;
    expect(light.tint).toBeGreaterThan(0);
    expect(light.tint).toBeLessThanOrEqual(LIGHT_TINT);
    expect(light.field).toEqual(over(t.get('red-400')!, t.get('gray-50')!, light.tint));
    // No other tint shows more of the hue.
    for (let k = TINT_STEP; k <= LIGHT_TINT; k += TINT_STEP) {
      const { surfaces, texts } = paletteOf('app', 'light', 'red');
      const field = over(t.get('red-400')!, t.get('gray-50')!, k);
      const glow = over(t.get('primary-400')!, t.get('gray-50')!, k);
      expect(k * budget(bounds([field, glow, t.get('gray-50')!]), surfaces, texts))
        .toBeLessThanOrEqual(light.tint * light.opacity + 1e-9);
    }
  });
});

describe('policy', () => {
  const env = (e: Partial<Env> = {}): Env => ({ enabled: true, reducedMotion: false,
    saveData: false, ...e });

  it('runs the full tier on a capable device', () => {
    expect(decide(env({ cores: 8, memoryGb: 8 }))).toMatchObject({ mode: 'live', tier: 'full',
      reason: 'ok', ...TIERS.full });
    expect(decide(env())).toMatchObject({ mode: 'live', tier: 'full' });
  });

  it('honours the switch, save-data and reduced motion, in that order', () => {
    expect(decide(env({ enabled: false, saveData: true }))).toMatchObject({ mode: 'off',
      reason: 'user-off' });
    expect(decide(env({ saveData: true, reducedMotion: true }))).toMatchObject({ mode: 'css',
      reason: 'save-data' });
    expect(decide(env({ reducedMotion: true }))).toMatchObject({ mode: 'still', tier: 'full',
      reason: 'reduced-motion' });
    expect(decide(env({ reducedMotion: true, cores: LOW_CORES }))).toMatchObject({
      mode: 'still', tier: 'lite' });
  });

  it('gives a low-end device the lite tier, by cores or by memory', () => {
    expect(decide(env({ cores: LOW_CORES }))).toMatchObject({ mode: 'live', tier: 'lite',
      reason: 'low-end', ...TIERS.lite });
    expect(decide(env({ cores: 8, memoryGb: LOW_MEMORY_GB }))).toMatchObject({ tier: 'lite' });
    expect(decide(env({ cores: LOW_CORES + 1, memoryGb: LOW_MEMORY_GB * 2 })))
      .toMatchObject({ tier: 'full' });
  });

  it('stands still beside a 3D view, and is off where a pose is recognised', () => {
    for (const cores of [1, 8]) {
      const live = decide(env({ cores }));
      expect(makeWay(live, 'no')).toBe(live);
      expect(makeWay(live, '3d')).toMatchObject({ mode: 'still', tier: 'lite', reason: 'busy',
        ...TIERS.lite });
    }
    expect(TIERS.lite.blurPx).toBe(0);
    const still = decide(env({ reducedMotion: true }));
    expect(makeWay(still, '3d')).toBe(still);
    for (const e of [env(), env({ reducedMotion: true }), env({ saveData: true })]) {
      expect(makeWay(decide(e), 'pose')).toMatchObject({ mode: 'off', reason: 'pose' });
    }
  });

  it('steps down a tier only on a measured run that is too expensive or late', () => {
    const full = decide(env());
    const lite = decide(env({ cores: 1 }));
    const run = (o: Partial<Parameters<typeof degrade>[1]> = {}) => ({ costMs: FRAME_BUDGET_MS,
      gapMs: LATE_FACTOR * 1000 / TIERS.full.fps, measured: MEASURE_FRAMES, ...o });
    const slow = run({ costMs: FRAME_BUDGET_MS + 1 });
    const late = run({ gapMs: LATE_FACTOR * 1000 / TIERS.full.fps + 1 });
    expect(degrade(full, run())).toBeNull();
    for (const bad of [slow, late]) {
      expect(degrade(full, { ...bad, measured: MEASURE_FRAMES - 1 })).toBeNull();
      expect(degrade(decide(env({ reducedMotion: true })), bad)).toBeNull();
      expect(degrade(full, bad)).toMatchObject({ mode: 'live', tier: 'lite', reason: 'slow' });
    }
    expect(degrade(lite, slow)).toMatchObject({ mode: 'still', reason: 'slow' });
    // The lite tier asks for fewer frames, so it is late later.
    expect(degrade(lite, late)).toBeNull();
  });

  it('never asks more of the device than it has shown it can do', () => {
    const full = decide(env());
    const off = decide(env({ enabled: false }));
    const css = decide(env({ saveData: true }));
    const m = { costMs: FRAME_BUDGET_MS + 1, gapMs: 0, measured: MEASURE_FRAMES };
    const lite = degrade(full, m)!;
    const still = degrade(lite, m)!;
    expect(limit(full, null)).toBe(full);
    expect(limit(full, lite)).toBe(lite);
    expect(limit(full, still)).toBe(still);
    expect(limit(decide(env({ cores: 1 })), still)).toBe(still);
    // What asks no more keeps its own reason.
    const reduced = decide(env({ reducedMotion: true }));
    expect(limit(reduced, still)).toBe(reduced);
    expect(limit(css, still)).toBe(css);
    expect(limit(full, missing())).toMatchObject({ mode: 'css', reason: 'missing' });
    expect(limit(off, { ...full, mode: 'off', reason: 'error' })).toBe(off);
    expect(limit(full, { ...full, mode: 'off', reason: 'error' }).reason).toBe('error');
  });

  it('measures medians after a warm-up, so one stall is not a slow device', () => {
    const meter = new Meter();
    expect(meter.read()).toEqual({ costMs: 0, gapMs: 0, measured: 0 });
    for (let k = 0; k < WARMUP_FRAMES; k++) meter.add(500, 900);
    expect(meter.read().measured).toBe(0);
    for (let k = 0; k < MEASURE_FRAMES; k++) meter.add(k === 3 ? 800 : 1, k === 3 ? 800 : 33);
    expect(meter.read()).toEqual({ costMs: 1, gapMs: 33, measured: MEASURE_FRAMES });
    // The window moves with the frames.
    for (let k = 0; k < MEASURE_FRAMES; k++) meter.add(9, 70);
    expect(meter.read()).toEqual({ costMs: 9, gapMs: 70, measured: MEASURE_FRAMES });
    meter.reset();
    expect(meter.frames).toBe(0);
    expect(meter.read().measured).toBe(0);
  });

  it('explains every reason in Czech, with the tiers\' own numbers', () => {
    for (const r of Object.keys(REASON_TEXT) as Reason[]) expect(REASON_TEXT[r].length).toBeGreaterThan(20);
    expect(tierText('full')).toBe(`rozlišení 1/${1 / TIERS.full.scale} obrazovky, nejvýš `
      + `${TIERS.full.fps} snímků za sekundu, ${TIERS.full.particles} částic`);
    expect(REASON_TEXT.ok).toContain(tierText('full'));
    expect(REASON_TEXT['low-end']).toContain(tierText('lite'));
    // The brief's bounds: 1/4 to 1/8 of the resolution, at most 30 frames a second.
    for (const t of Object.values(TIERS)) {
      expect(t.scale).toBeLessThanOrEqual(1 / 4);
      expect(t.scale).toBeGreaterThanOrEqual(1 / 8);
      expect(t.fps).toBeLessThanOrEqual(30);
    }
  });
});

describe('kinds', () => {
  it('gives every entity kind and every page a look whose motion exists', () => {
    const all = [...kinds().map((k) => k.id), ...Object.keys(PAGE_NAME)] as AmbientKind[];
    expect(Object.keys(LOOKS).sort()).toEqual([...new Set(all)].sort());
    for (const k of all) {
      expect(LOOKS[k], k).toBeDefined();
      expect(MOTIONS[lookOf(k).motion]).toBeDefined();
      expect(MOTION_TEXT[lookOf(k).motion]).toBeTruthy();
      expect(kindName(k)).not.toBe(k);
    }
    expect(lookOf('no-such-kind')).toBe(FALLBACK);
    expect(kindName('no-such-kind' as AmbientKind)).toBe('no-such-kind');
  });

  it('gives every route of the route table a kind, and names only routes that exist', () => {
    const paths = ROUTES.map((r) => r.path);
    expect(Object.keys(ROUTE_KIND).sort()).toEqual([...paths].sort());
  });

  it('is off on every route that opens the camera, and a still on every 3D view', () => {
    // Read from the sources, so a new view with a camera or a 3D scene cannot be forgotten.
    const places = readFileSync('src/ui/places.ts', 'utf8');
    const viewFile = (path: string) => {
      const line = places.split('\n').find((l) => l.startsWith(`  '${path}': `))!;
      const from = /import\('([^']+)'\)/.exec(line)?.[1] ?? new RegExp(
        `import \\{ ${/render\w+/.exec(line)![0]} \\} from '([^']+)'`).exec(places)![1];
      return join('src/ui', `${from}.ts`);
    };
    const paths = ROUTES.map((r) => r.path);
    const of = (busy: string) => Object.entries(BUSY_ROUTES).filter(([, b]) => b === busy)
      .map(([p]) => p).sort();
    expect(of('pose')).toEqual(paths.filter((p) => readFileSync(viewFile(p), 'utf8')
      .includes('cameraSource(')).sort());
    expect(of('3d')).toEqual(paths.filter((p) => viewFile(p).startsWith('src/viz3d/')).sort());
    for (const [p, busy] of Object.entries(BUSY_ROUTES)) expect(busyAt(`#${p}`), p).toBe(busy);
    // A view elsewhere starts a 3D skeleton only on one technique's page (the next test);
    // another file here needs its own answer in busyAt().
    const starts = (readdirSync('src', { recursive: true }) as string[])
      .filter((f) => /^(?!viz3d\/|ui\/places).*\.ts$/.test(f)
        && /(?:from |import\()'[./]+\/viz3d\//.test(readFileSync(join('src', f), 'utf8')));
    // entity-html.ts is the HTML of entity.ts.
    expect(starts.sort()).toEqual(['ui/entity-html.ts', 'ui/entity.ts', 'ui/technique-guides.ts']);
  });

  it('stands on the pages that show one technique in 3D, and on no other entity or guide', () => {
    const world = buildWorld({ sessions: [] });
    for (const e of world.kinds.flatMap((k) => world.rows(k.id))) {
      expect(busyAt(entityHref(e)), entityHref(e)).toBe(e.hook?.technique ? '3d' : 'no');
    }
    for (const t of TECHNIQUES) expect(busyAt(`#/navody?t=${t.id}`)).toBe('3d');
    for (const hash of ['', '#/', '#/nikde', '#/navody', '#/navody?t=nic', '#/navody?ex=squats',
      '#/k', '#/k/technique', '#/k/technique/nic', '#/slovnik?term=jab']) {
      expect(busyAt(hash), hash).toBe('no');
    }
    expect(busyAt('#/trenink?src=demo')).toBe('pose');
  });

  it('reads an entity\'s kind from the address before the place', () => {
    expect(appKind('#/')).toBe('overview');
    expect(appKind('')).toBe('overview');
    expect(appKind('#/nikde')).toBe('overview');
    for (const [path, kind] of Object.entries(ROUTE_KIND)) expect(appKind(`#${path}`)).toBe(kind);
    expect(appKind('#/knihovna?kind=fault')).toBe('fault');
    expect(appKind('#/knihovna?kind=bogus')).toBe('library');
    expect(appKind('#/slovnik?group=metric')).toBe('metric');
    for (const e of GLOSSARY) expect(appKind(`#/slovnik?term=${e.id}`)).toBe(e.group);
    expect(appKind('#/k/technique/jab')).toBe('technique');
    expect(appKind('#/k/constant/PUSHUP_DOWN')).toBe('constant');
    expect(appKind('#/k')).toBe('library');
    expect(appKind('#/k/nic')).toBe('library');
    expect(appKind('#/ar?src=demo')).toBe('training');
  });
});

describe('signal', () => {
  /** Feeds a motion at 30 fps for `ms` and returns the signal. */
  const run = (motion: Parameters<typeof pose>[0], ms: number) => {
    const s = new Signal();
    let pulses = 0;
    for (let t = 0; t < ms; t += 1000 / 30) {
      const before = s.pulses.length;
      s.feed(pose(motion, t, t), t);
      if (s.pulses.length > before) pulses += s.pulses.length - before;
    }
    return { s, pulses };
  };

  it('pulses at the punches of the shadowboxing athlete and never while idle', () => {
    const combos = 4;
    const { s, pulses } = run('shadowbox', COMBO_MS * combos);
    // Four punches a combination; a hook's wide path may peak twice or not at all.
    expect(pulses).toBeGreaterThanOrEqual(2 * combos);
    expect(pulses).toBeLessThanOrEqual(6 * combos);
    expect(s.trails.every((t) => t.length <= TRAIL)).toBe(true);
    const idle = run('idle', COMBO_MS * 2);
    expect(idle.pulses).toBe(0);
    expect(s.energy).toBeGreaterThan(idle.s.energy);
  });

  it('keeps one pulse per hand within the gap, and lets pulses fade', () => {
    // Ended right after the uppercut of the second combination, while its pulses still live.
    const end = COMBO_MS + 2000;
    const { s } = run('shadowbox', end);
    expect(s.pulses.length).toBeGreaterThan(1);
    for (const hand of [0, 1]) {
      const times = s.pulses.filter((p) => p.hand === hand).map((p) => p.t);
      for (let i = 1; i < times.length; i++) {
        expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(PULSE_GAP_MS);
      }
    }
    for (const p of s.pulses) {
      expect(p.strength).toBeGreaterThan(0);
      expect(p.strength).toBeLessThanOrEqual(1);
    }
    s.feed(null, end + PULSE_MS + 1);
    expect(s.pulses).toHaveLength(0);
    expect(s.joints).toHaveLength(0);
    expect(s.trails.every((t) => t.length === 0)).toBe(true);
    expect(PULSE_GAP_MS).toBeLessThan(PULSE_MS);
  });

  it('tracks every joint with its velocity', () => {
    const s = new Signal();
    s.feed(pose('shadowbox', 0, 0), 0);
    expect(s.joints).toHaveLength(TRACKED.length);
    expect(s.joints.every((j) => j.vx === 0 && j.vy === 0)).toBe(true);
    s.feed(pose('shadowbox', 100, 100), 100);
    expect(s.joints.some((j) => j.vx !== 0 || j.vy !== 0)).toBe(true);
  });

  it('flows with a moving joint near it and drifts far from it', () => {
    const st = stage(400, 200);
    expect(st.size).toBeCloseTo(220);
    expect(st.x).toBeCloseTo((400 - 220) / 2);
    expect(st.y).toBeCloseTo((200 - 220) / 2);
    const m = MOTIONS.laminar;
    const calm = flow(0, 0, [], st, m, 0.3, 1);
    expect(calm[0]).toBeCloseTo(m.drift * st.size);
    expect(calm[1]).toBeCloseTo(0);
    const wrist: Joint = { x: 0.5, y: 0.5, vx: 2, vy: 0 };
    const at = [st.x + 0.5 * st.size, st.y + 0.5 * st.size] as const;
    const near = flow(at[0], at[1] + 1, [wrist], st, m, 0.3, 1);
    expect(near[0]).toBeGreaterThan(calm[0] + 100);
    const far = flow(at[0] + st.size, at[1], [wrist], st, m, 0.3, 1);
    expect(far[0]).toBeCloseTo(calm[0]);
    const weak = flow(at[0], at[1] + 1, [wrist], st, m, 0.3, MIN_INTENSITY);
    expect(weak[0]).toBeLessThan(near[0]);
    // Without a fixed direction the drift turns with the noise, and jitter shakes it.
    const a = flow(0, 0, [], st, MOTIONS.jitter, 0.1, 1);
    const b = flow(0, 0, [], st, MOTIONS.jitter, 0.6, 1);
    expect(a).not.toEqual(b);
  });

  it('shows the still mid-combination, inside the demo\'s shadowboxing', () => {
    let end = 0;
    const seg = DEMO.find((x) => (end += x.ms) > STILL_AT)!;
    expect(seg.motion).toBe('shadowbox');
    expect(STILL_AT + STILL_STEPS * 33).toBeLessThan(end);
    expect(programmeAt(DEMO, STILL_AT)).not.toBeNull();
  });
});

describe('the canvas', () => {
  it('keeps its size while only the height changes a little', () => {
    expect(fits(100, 200, 100, 200 * (1 - KEEP_HEIGHT))).toBe(true);
    expect(fits(100, 200, 100, 200 * (1 + KEEP_HEIGHT) + 1)).toBe(false);
    expect(fits(100, 200, 101, 200)).toBe(false);
  });

  it('scatters the particles evenly and always the same way', () => {
    const p = scatter(200, 100, 50);
    expect(p).toHaveLength(400);
    expect(scatter(200, 100, 50)).toEqual(p);
    const quarter = [0, 0, 0, 0];
    for (let i = 0; i < p.length; i += 2) {
      expect(p[i]).toBeLessThan(100);
      expect(p[i + 1]).toBeLessThan(50);
      quarter[(p[i] < 50 ? 0 : 1) + (p[i + 1] < 25 ? 0 : 2)] += 1;
    }
    for (const n of quarter) expect(n).toBeGreaterThan(40);
  });
});

describe('the stored choice', () => {
  it('reads on, off and the intensity, clamped', () => {
    expect(readPref(null)).toEqual({ on: true, intensity: 1 });
    expect(readPref('off')).toEqual({ on: false, intensity: 1 });
    expect(readPref('off:0.4')).toEqual({ on: false, intensity: 0.4 });
    expect(readPref('0.5')).toEqual({ on: true, intensity: 0.5 });
    expect(readPref('0')).toEqual({ on: true, intensity: MIN_INTENSITY });
    expect(readPref('7')).toEqual({ on: true, intensity: 1 });
    expect(clampIntensity(Number('nonsense'))).toBe(1);
  });
});
