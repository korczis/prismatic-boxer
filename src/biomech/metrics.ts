import { ANGLES } from '../kernel';
import * as K from '../kernel/biomech';
import { at, OUT, S, SEGMENTS } from '../kernel/biomech';
import { CIRCLING_SPEED, PLANE_REACH } from '../analysis/armCircles';
import { evidenceOf, hypotheticalText, informative, isHypothetical, poseRate } from './evidence';
import type { Telemetry } from './telemetry';

/**
 * Every metric the biomechanics layer knows, in one table: what it is, where its value comes
 * from, its unit, which joints it needs, whether it is an estimate, where the overlay draws it,
 * which chart plots it, and the formula, written from the kernel's own constants. The HUD, the
 * live charts, the developer panel, the in-app help and docs/biomechanics.md are all generated
 * from this table; adding a metric to every one of them is one row.
 */

/** What a metric is about; the panels and the docs group by it. */
export type Group =
  | 'motion' | 'joint' | 'punch' | 'rep' | 'body' | 'energy' | 'detection' | 'kernel';

/** Where the overlay draws a metric: at a joint (the `joints` pair, left then right), at the
 *  centre of mass, in the peak meter, as the energy sparkline, in the corner panel, or not at
 *  all (developer panel, charts and docs only). */
export type Anchor = 'joint' | 'com' | 'meter' | 'spark' | 'panel' | 'none';

/** When a metric means something: standing (punches, circles), in a plank (push-ups), always.
 *  The kernel infers the plank from the pose itself. */
export type Context = 'standing' | 'plank' | 'any';

/** The live charts a metric can feed (src/biomech/charts.ts). */
export type ChartRole = 'speed' | 'angle' | 'energy' | 'force' | 'phase';

/** false: measured from the pose; 'estimate': a model of what the camera cannot see (masses,
 *  forces); 'crude': a rough model on top of an estimate (metabolic cost). */
export type Estimate = false | 'estimate' | 'crude';

export interface Metric {
  id: string;
  group: Group;
  symbol: string;
  /** English name (docs). */
  name: string;
  /** Czech label (overlay, panels, in-app help). */
  label: string;
  unit: string;
  digits: number;
  estimate: Estimate;
  /** Left and right side, or one value. */
  sided: boolean;
  /** The landmarks the metric needs; for a sided metric drawn at a joint the first two are
   *  where it is drawn, left then right. */
  joints: readonly number[];
  anchor: Anchor;
  context: Context;
  /** Drawn by the overlay: always, only on a 'wide' picture, or not (the metric panel lists
   *  every one). */
  hud: boolean | 'wide';
  chart?: ChartRole;
  /** For an angle metric: the index of its left row in ANGLES (the right row follows). */
  angle?: number;
  /** For a meter: the id of the live metric the bar fills with. */
  live?: string;
  /** The meter's or sparkline's full scale. */
  max?: number;
  /** Where the value comes from: a kernel output offset or a telemetry reading. */
  source: 'kernel' | 'telemetry';
  /** The kernel output offset of the left (or only) value; documents the slot. */
  slot?: number;
  /** Reads the value for a side (0 left, 1 right); null when it does not mean anything yet. */
  value(out: ArrayLike<number>, side: number, tel: Telemetry): number | null;
  formula(c: typeof K): string;
}

type Row = Omit<Metric, 'value' | 'source'> & Partial<Pick<Metric, 'value' | 'source'>>;

/** A kernel scalar, read at `slot` (+1 for the right side), shown only once `after` (a counter
 *  or flag slot, sided like the metric) is above zero. */
function kernel(r: Row & { slot: number; after?: number }): Metric {
  const { after, ...row } = r;
  return {
    source: 'kernel',
    value: (out, side, tel) => {
      // The kernel sees a fast hand, not a sport: a windmill is no punch, so the punch metrics
      // speak only while the analyser recognises shadowboxing.
      if (row.group === 'punch' && !tel.boxing) return null;
      const off = side && row.sided ? 1 : 0;
      if (after !== undefined && !(out[after + off] > 0)) return null;
      return out[row.slot + off];
    },
    ...row,
  };
}

/** A telemetry reading (not the kernel's: frame times, latency, the analysers' state). */
function telemetry(r: Row, read: (t: Telemetry) => number | null): Metric {
  return { source: 'telemetry', value: (_o, _s, t) => read(t), ...r };
}

const LIMBS = { wrist: [15, 16], elbow: [13, 14], shoulder: [11, 12] } as const;
const ARMS = [11, 12, 13, 14, 15, 16];
/** How far off the punch figures are at worst (%), measured on synthetic strokes of four shapes
 *  with a known speed, 3 to 9 m/s, at 25 to 60 fps with 5 mm of jitter; tests/unit/strokes.test.ts
 *  holds the kernel to it. */
export const PUNCH_ERROR = { speedLow: 45, speedHigh: 20, forceLow: 65, forceHigh: 60 } as const;
/** How far off the mean of many punches is at most (%), speed and force, on the same strokes. */
export const PUNCH_BIAS = { speed: 8, force: 18 } as const;

const ANGLE_NAMES: Record<string, { name: string; label: string; context: Context }> = {
  elbow: { name: 'Elbow', label: 'loket', context: 'any' },
  shoulder: { name: 'Shoulder', label: 'rameno', context: 'standing' },
  hip: { name: 'Hip', label: 'kyčel', context: 'plank' },
  knee: { name: 'Knee', label: 'koleno', context: 'plank' },
  bodyLine: { name: 'Body line', label: 'linie těla', context: 'plank' },
};

/** Four metrics per angle pair of the kernel's ANGLE_TABLE: angle, angular velocity, angular
 *  acceleration, range of motion. Derived from ANGLES, so a new angle row adds all four. */
function angleMetrics(): Metric[] {
  const out: Metric[] = [];
  for (let k = 0; k < ANGLES.length; k += 2) {
    const [name, a, v, c] = ANGLES[k];
    const base = name.replace(/Left$/, '');
    const n = ANGLE_NAMES[base];
    const right = ANGLES[k + 1];
    const joints = [v, right[2], a, c] as const;
    const vertex = `∠(${a}, ${v}, ${c})`;
    const shown = base === 'elbow' ? 'wide' : false;
    out.push(
      kernel({
        id: `${base}Angle`, group: 'joint', symbol: 'θ', name: `${n.name} angle`,
        label: n.label, unit: '°', digits: 0, estimate: false, sided: true, joints,
        anchor: 'joint', context: n.context, hud: shown,
        chart: base === 'elbow' || base === 'shoulder' ? 'angle' : undefined,
        slot: OUT.ANGLE + k, angle: k,
        formula: () => `θ = ${vertex} in 3D world coordinates (left; the right side mirrors it)`,
      }),
      kernel({
        id: `${base}Omega`, group: 'joint', symbol: 'ω', name: `${n.name} angular velocity`,
        label: `ω ${n.label}`, unit: '°/s', digits: 0, estimate: false, sided: true, joints,
        anchor: 'joint', context: n.context, hud: shown,
        chart: base === 'elbow' ? 'phase' : undefined, slot: OUT.OMEGA + k,
        formula: (c) => `ω = Δθ/Δt, low-passed at ${c.VEL_CUTOFF_HZ} Hz`,
      }),
      kernel({
        id: `${base}Alpha`, group: 'joint', symbol: 'α',
        name: `${n.name} angular acceleration`, label: `α ${n.label}`, unit: '°/s²', digits: 0,
        estimate: false, sided: true, joints, anchor: 'none', context: n.context, hud: false,
        slot: OUT.ALPHA + k,
        formula: (c) => `α = Δω/Δt, low-passed at ${c.ACC_CUTOFF_HZ} Hz`,
      }),
      {
        id: `${base}Rom`, group: 'joint', symbol: 'ROM', name: `${n.name} range of motion`,
        label: `rozsah ${n.label}`, unit: '°', digits: 0, estimate: false, sided: true, joints,
        anchor: 'none', context: n.context, hud: false, source: 'kernel', slot: OUT.ROM_MIN + k,
        value: (o, side) => o[OUT.ROM_MAX + k + side] - o[OUT.ROM_MIN + k + side],
        formula: () => 'ROM = max θ − min θ since the camera or the demo started, while all three '
          + 'joints are seen',
      },
    );
  }
  return out;
}

/** The kinetic energy of each of de Leva's segments, derived from SEGMENTS. */
function segmentMetrics(): Metric[] {
  return SEGMENTS.map((s, row) => kernel({
    id: `ke_${s.name}`, group: 'energy', symbol: `Eₖ(${s.name})`,
    name: `Kinetic energy: ${s.name}`, label: `Eₖ ${s.label}`, unit: 'J', digits: 2,
    estimate: 'estimate', sided: false, joints: [...new Set([...s.from, ...s.to])],
    anchor: 'none', context: 'any', hud: false, chart: 'energy', slot: OUT.KE + row,
    formula: (c) => `½ · ${s.massPct} % · m · |v|², v at ${s.comPct} % from the proximal end `
      + `(m default ${c.DEFAULT_MASS_KG} kg)`,
  }));
}

export const METRICS: readonly Metric[] = [
  // ---- motion ----
  kernel({
    id: 'wristSpeed', group: 'motion', symbol: 'v', name: 'Wrist speed', label: 'rychlost',
    unit: 'm/s', digits: 1, estimate: false, sided: true, joints: LIMBS.wrist, anchor: 'joint',
    context: 'standing', hud: true, chart: 'speed', slot: at(S.WRIST_SPEED_L),
    formula: (c) => `v = |Δx|/Δt over the last ${c.SPAN_MS} ms or more (one frame at 30 fps), `
      + `relative to the hips; 0 while the wrist is hidden (c < ${c.SEEN})`,
  }),
  kernel({
    id: 'peakSpeed', group: 'motion', symbol: 'v_max', name: 'Held peak wrist speed',
    label: 'špička', unit: 'm/s', digits: 1, estimate: false, sided: true, joints: LIMBS.wrist,
    anchor: 'meter', context: 'any', hud: true, max: 12, live: 'wristSpeed',
    slot: at(S.PEAK_SPEED_L),
    formula: (c) => `the highest v, held ${c.PEAK_HOLD_MS} ms, then falling ${c.PEAK_DECAY} m/s `
      + 'per second',
  }),
  kernel({
    id: 'sessionPeak', group: 'motion', symbol: 'v̂_session', name: 'Session peak wrist speed',
    label: 'rekord', unit: 'm/s', digits: 1, estimate: false, sided: true, joints: LIMBS.wrist,
    anchor: 'panel', context: 'standing', hud: false, slot: at(S.SESSION_PEAK_L),
    formula: () => 'max v, or a punch\'s peak, since the camera or the demo started',
  }),
  kernel({
    id: 'jerk', group: 'motion', symbol: 'j', name: 'Wrist jerk (smoothness)', label: 'ryv',
    unit: 'm/s³', digits: 0, estimate: false, sided: true, joints: LIMBS.wrist, anchor: 'none',
    context: 'standing', hud: false, slot: at(S.JERK_L),
    formula: (c) => `j = |Δa/Δt|, low-passed at ${c.JERK_CUTOFF_HZ} Hz; lower is smoother`,
  }),
  kernel({
    id: 'symSpeed', group: 'motion', symbol: 'SI_v', name: 'Symmetry of peak wrist speed',
    label: 'symetrie rychlosti', unit: '%', digits: 0, estimate: false, sided: false,
    joints: LIMBS.wrist, anchor: 'panel', context: 'standing', hud: false,
    slot: at(S.SYM_SPEED),
    formula: () => 'SI = 200 · |L − R| / (L + R) of the session peaks; 0 is symmetric',
  }),
  // ---- joints (four rows per angle pair) ----
  ...angleMetrics(),
  kernel({
    id: 'symElbowRom', group: 'joint', symbol: 'SI_ROM', name: 'Symmetry of elbow range',
    label: 'symetrie loktů', unit: '%', digits: 0, estimate: false, sided: false,
    joints: LIMBS.elbow, anchor: 'none', context: 'any', hud: false,
    slot: at(S.SYM_ELBOW_ROM),
    formula: () => 'SI = 200 · |ROM_L − ROM_R| / (ROM_L + ROM_R)',
  }),
  kernel({
    id: 'trunkRotation', group: 'joint', symbol: 'φ', name: 'Trunk rotation',
    label: 'rotace trupu', unit: '°', digits: 0, estimate: false, sided: false,
    joints: [11, 12, 23, 24], anchor: 'panel', context: 'standing', hud: false,
    slot: at(S.TRUNK_ROTATION), after: at(S.HIPS_SEEN),
    formula: (c) => 'φ = heading(shoulder line) − heading(hip line) in the horizontal plane; '
      + `only while both hips are seen (visibility ≥ ${c.SEEN})`,
  }),
  kernel({
    id: 'trunkRotationVel', group: 'joint', symbol: 'φ̇', name: 'Trunk rotation velocity',
    label: 'rotace trupu/s', unit: '°/s', digits: 0, estimate: false, sided: false,
    joints: [11, 12, 23, 24], anchor: 'none', context: 'standing', hud: false,
    slot: at(S.TRUNK_ROTATION_VEL), after: at(S.HIPS_SEEN),
    formula: (c) => `φ̇ = Δφ/Δt, low-passed at ${c.VEL_CUTOFF_HZ} Hz`,
  }),
  // ---- punches ----
  kernel({
    id: 'punchSpeed', group: 'punch', symbol: 'v̂', name: 'Punch peak speed', label: 'úder',
    unit: 'm/s', digits: 1, estimate: false, sided: true, joints: [...LIMBS.wrist, 11, 12],
    anchor: 'joint', context: 'standing', hud: 'wide', slot: at(S.PUNCH_SPEED_L),
    after: at(S.PUNCH_COUNT_L),
    formula: (c) => `max v from the moment the wrist leaves the shoulder faster than `
      + `${c.PUNCH_ON} m/s until it turns back or slows below ${c.PUNCH_OFF} m/s, raised by the `
      + 'share of the peak a span averages away from a minimum-jerk stroke of that path, the span '
      + `taken as at most ${c.SAMPLING_MAX} of the stroke; a hand rests `
      + `${c.PUNCH_REFRACTORY_MS} ms between punches`,
  }),
  kernel({
    id: 'punchForce', group: 'punch', symbol: 'F̄', name: 'Arm force, mean over the stroke',
    label: 'síla', unit: 'N', digits: 0, estimate: 'estimate', sided: true,
    joints: [...LIMBS.wrist, 13, 14], anchor: 'joint', context: 'standing', hud: true,
    chart: 'force', slot: at(S.PUNCH_FORCE_L), after: at(S.PUNCH_COUNT_L),
    formula: () => 'F̄ ≈ 2 · Eₚ / s, s the path of the wrist in the stroke: the mean force that '
      + 'speeds the forearm and hand up and stops them, not an impact force',
  }),
  kernel({
    id: 'punchEnergy', group: 'punch', symbol: 'Eₚ', name: 'Punch energy (forearm and hand)',
    label: 'energie úderu', unit: 'J', digits: 1, estimate: 'estimate', sided: true,
    joints: [...LIMBS.wrist, 13, 14], anchor: 'none', context: 'standing', hud: false,
    slot: at(S.PUNCH_ENERGY_L), after: at(S.PUNCH_COUNT_L),
    formula: (c) => `Eₚ ≈ max ½ · m · (${c.SEGMENTS[4].massPct} % · v_f² + `
      + `${c.SEGMENTS[6].massPct} % · v²), v_f the speed of the forearm's centre of mass, raised `
      + 'with the square of the punch speed\'s correction',
  }),
  kernel({
    id: 'punchReach', group: 'punch', symbol: 'r', name: 'Punch reach', label: 'dosah',
    unit: '× paže', digits: 2, estimate: false, sided: true, joints: ARMS, anchor: 'none',
    context: 'standing', hud: false, slot: at(S.PUNCH_REACH_L), after: at(S.PUNCH_COUNT_L),
    formula: () => 'r = max |wrist − shoulder| / (|shoulder − elbow| + |elbow − wrist|)',
  }),
  kernel({
    id: 'retraction', group: 'punch', symbol: 't_back', name: 'Retraction time',
    label: 'návrat', unit: 'ms', digits: 0, estimate: false, sided: true, joints: ARMS,
    anchor: 'none', context: 'standing', hud: false, slot: at(S.RETRACT_MS_L),
    after: at(S.PUNCH_COUNT_L),
    formula: (c) => `t from the furthest reach until r falls below ${c.REACH_BACK}`,
  }),
  kernel({
    id: 'chainShoulder', group: 'punch', symbol: 'Δt_sh', name: 'Kinetic chain: shoulder lead',
    label: 'řetězec rameno', unit: 'ms', digits: 0, estimate: 'estimate', sided: false,
    joints: [11, 12], anchor: 'none', context: 'standing', hud: false,
    slot: at(S.CHAIN_SHOULDER_MS), after: at(S.CHAIN_SHOULDER_OK),
    formula: (c) => 't(wrist peak) − t(shoulder-line yaw-rate peak), searched from '
      + `${c.CHAIN_WINDOW_MS} ms before the punch starts or the end of the punch before it; only `
      + `when the line turns at ${c.CHAIN_MIN_RATE} °/s or more. Two frames either way`,
  }),
  kernel({
    id: 'chainHip', group: 'punch', symbol: 'Δt_hip', name: 'Kinetic chain: hip lead',
    label: 'řetězec kyčel', unit: 'ms', digits: 0, estimate: 'estimate', sided: false,
    joints: [23, 24], anchor: 'none', context: 'standing', hud: false,
    slot: at(S.CHAIN_HIP_MS), after: at(S.CHAIN_HIP_OK),
    formula: () => 't(wrist peak) − t(hip-line yaw-rate peak), the same way; only while both '
      + 'hips are seen',
  }),
  kernel({
    id: 'punches', group: 'punch', symbol: 'n', name: 'Strikes the kernel measured', label: 'změřené údery (jádro)',
    unit: '', digits: 0, estimate: false, sided: true, joints: ARMS, anchor: 'none',
    context: 'standing', hud: false, slot: at(S.PUNCH_COUNT_L),
    formula: (c) => `counts every stroke faster than ${c.PUNCH_ON} m/s away from the shoulder, `
      + `while the wrist is seen (c ≥ ${c.SEEN})`,
  }),
  kernel({
    id: 'punchCadence', group: 'punch', symbol: 'f', name: 'Punch cadence', label: 'tempo',
    unit: '/min', digits: 0, estimate: false, sided: false, joints: ARMS, anchor: 'none',
    context: 'standing', hud: false, slot: at(S.PUNCH_CADENCE),
    formula: (c) => `60 000 / Δt̄, Δt̄ the average gap between punches (newest weighted `
      + `${c.CADENCE_WEIGHT}); a pause over ${c.SET_GAP_MS} ms starts a new set`,
  }),
  kernel({
    id: 'punchFatigue', group: 'punch', symbol: 'Δv̂%', name: 'Fatigue: punch speed trend',
    label: 'únava úderů', unit: '%', digits: 0, estimate: false, sided: false, joints: ARMS,
    anchor: 'panel', context: 'standing', hud: false, slot: at(S.PUNCH_FATIGUE),
    formula: () => 'least-squares slope of v̂ over the punches of the set × (n − 1) / mean v̂; '
      + 'negative when punches slow',
  }),
  // ---- body ----
  kernel({
    id: 'comHeight', group: 'body', symbol: 'h', name: 'Centre of mass above the hands',
    label: 'těžiště', unit: 'm', digits: 2, estimate: 'estimate', sided: false,
    joints: [0, 11, 12, 15, 16, 23, 24, 27, 28], anchor: 'com', context: 'plank', hud: true,
    slot: at(S.COM_HEIGHT),
    formula: () => 'h = ȳ(wrists) − y(CoM); CoM = Σ mᵢ·rᵢ / Σ mᵢ over de Leva\'s segments',
  }),
  kernel({
    id: 'sway', group: 'body', symbol: 'σ', name: 'Centre-of-mass sway over the feet',
    label: 'kolébání', unit: 'm', digits: 3, estimate: 'estimate', sided: false,
    joints: [11, 12, 23, 24, 27, 28], anchor: 'panel', context: 'standing', hud: false,
    slot: at(S.SWAY), after: at(S.FEET_SEEN),
    formula: (c) => 'σ = √(var x + var z) of the CoM from the midpoint of the ankles, averaged '
      + `with a ${c.SWAY_TAU_S} s time constant; only while the hips and ankles are seen`,
  }),
  kernel({
    id: 'mass', group: 'body', symbol: 'm', name: 'Body mass', label: 'hmotnost', unit: 'kg',
    digits: 0, estimate: 'estimate', sided: false, joints: [], anchor: 'panel',
    context: 'any', hud: 'wide', slot: at(S.MASS),
    formula: (c) => `from Settings; ${c.DEFAULT_MASS_KG} kg until it is set `
      + `(${c.MIN_MASS_KG}–${c.MAX_MASS_KG} kg accepted)`,
  }),
  kernel({
    id: 'punchMass', group: 'body', symbol: 'mₚ', name: 'Punching mass (forearm + hand)',
    label: 'hmotnost paže', unit: 'kg', digits: 2, estimate: 'estimate', sided: false,
    joints: [], anchor: 'none', context: 'any', hud: false, slot: at(S.PUNCH_MASS),
    formula: (c) => `mₚ = ${c.PUNCH_MASS_PCT} % · m`,
  }),
  // ---- push-ups ----
  kernel({
    id: 'reps', group: 'rep', symbol: 'n', name: 'Push-ups the kernel measured',
    label: 'změřené kliky (jádro)', unit: '', digits: 0, estimate: false, sided: false,
    joints: [11, 12, 15, 16, 27, 28], anchor: 'none', context: 'plank', hud: false,
    slot: at(S.REP_COUNT),
    formula: (c) => `counts falls and rises of h by at least ${c.REP_RISE_M} m while the body `
      + `is a plank (shoulder-to-ankle line ${c.PLANK_RATIO}× longer across than down)`,
  }),
  kernel({
    id: 'repWork', group: 'rep', symbol: 'W', name: 'Work per push-up rep', label: 'práce',
    unit: 'J', digits: 0, estimate: 'estimate', sided: false, joints: [11, 12, 15, 16, 27, 28],
    anchor: 'com', context: 'plank', hud: true, slot: at(S.REP_WORK), after: at(S.REP_COUNT),
    formula: (c) => `W ≈ m · g · Δh, g = ${c.GRAVITY} m/s², Δh the rise of h in the rep`,
  }),
  kernel({
    id: 'repPower', group: 'rep', symbol: 'P̄', name: 'Mean power of the rise', label: 'výkon',
    unit: 'W', digits: 0, estimate: 'estimate', sided: false, joints: [11, 12, 15, 16],
    anchor: 'com', context: 'plank', hud: true, slot: at(S.REP_POWER), after: at(S.REP_COUNT),
    formula: (c) => `P̄ ≈ m · g · Δh / Δt from the last moment within ${c.TOP_BAND_M} m of the `
      + `bottom to the last ${c.TOP_BAND_M} m climbed; a pause at either end is left out`,
  }),
  kernel({
    id: 'repTempo', group: 'rep', symbol: 't_rep', name: 'Rep tempo', label: 'trvání kliku',
    unit: 'ms', digits: 0, estimate: false, sided: false, joints: [11, 12, 15, 16],
    anchor: 'panel', context: 'plank', hud: false, slot: at(S.REP_TEMPO_MS),
    after: at(S.REP_COUNT),
    formula: (c) => `time from leaving the top (${c.TOP_BAND_M} m below it) to the last `
      + `${c.TOP_BAND_M} m of the rise; rest at the top is not counted`,
  }),
  kernel({
    id: 'repCadence', group: 'rep', symbol: 'f_rep', name: 'Rep cadence', label: 'tempo',
    unit: '/min', digits: 0, estimate: false, sided: false, joints: [11, 12, 15, 16],
    anchor: 'panel', context: 'plank', hud: false, slot: at(S.REP_CADENCE),
    formula: (c) => `60 000 / Δt̄ between reps, newest weighted ${c.CADENCE_WEIGHT}`,
  }),
  kernel({
    id: 'repFatigue', group: 'rep', symbol: 'ΔP̄%', name: 'Fatigue: rep power trend',
    label: 'únava kliků', unit: '%', digits: 0, estimate: 'estimate', sided: false,
    joints: [11, 12, 15, 16], anchor: 'panel', context: 'plank', hud: false,
    slot: at(S.REP_FATIGUE),
    formula: () => 'least-squares slope of P̄ over the reps of the set × (n − 1) / mean P̄',
  }),
  // ---- energy ----
  kernel({
    id: 'kineticEnergy', group: 'energy', symbol: 'Eₖ', name: 'Kinetic energy, whole body',
    label: 'Eₖ', unit: 'J', digits: 1, estimate: 'estimate', sided: false, joints: [],
    anchor: 'spark', context: 'any', hud: true, max: 40,
    slot: at(S.KE_TOTAL),
    formula: () => 'Eₖ ≈ Σ ½ · mᵢ · |vᵢ|², vᵢ the velocity of segment i\'s centre of mass '
      + '(translation only; rotation and travel of the whole body are not seen). A segment '
      + 'counts while all its landmarks are seen',
  }),
  ...segmentMetrics(),
  kernel({
    id: 'mechWork', group: 'energy', symbol: 'W_mech', name: 'Mechanical work, session',
    label: 'práce celkem', unit: 'J', digits: 0, estimate: 'estimate', sided: false,
    joints: [], anchor: 'none', context: 'any', hud: false, slot: at(S.MECH_WORK),
    formula: () => 'Σ max(0, ΔEₖ) + Σ W over push-up reps',
  }),
  kernel({
    id: 'met', group: 'energy', symbol: 'MET', name: 'Metabolic equivalent (crude)',
    label: 'MET', unit: '', digits: 1, estimate: 'crude', sided: false, joints: [],
    anchor: 'panel', context: 'any', hud: 'wide', slot: at(S.MET),
    formula: (c) => `1 + P̄_mech / ${c.EFFICIENCY} / (${c.MET_W_PER_KG} W/kg · m), P̄_mech the `
      + `positive mechanical power averaged over ${c.MET_TAU_S} s`,
  }),
  kernel({
    id: 'kcal', group: 'energy', symbol: 'kcal', name: 'Energy spent (crude)', label: 'kcal',
    unit: 'kcal', digits: 1, estimate: 'crude', sided: false, joints: [], anchor: 'panel',
    context: 'any', hud: true, slot: at(S.KCAL),
    formula: (c) => `Σ MET · ${c.MET_W_PER_KG} W/kg · m · Δt / ${c.J_PER_KCAL} J/kcal`,
  }),
  // ---- detection ----
  {
    id: 'visibility', group: 'detection', symbol: 'c', name: 'Joint confidence', label: 'jistota',
    unit: '', digits: 2, estimate: false, sided: true, joints: LIMBS.wrist, anchor: 'none',
    context: 'any', hud: false, source: 'kernel', slot: OUT.VIS + 15,
    value: (o, side) => o[OUT.VIS + 15 + side],
    formula: (c) => `the pose model's visibility, low-passed at ${c.VIS_CUTOFF_HZ} Hz; a `
      + 'missing or non-finite one reads as 0 (unknown is not seen); drawn as a ring at every '
      + `joint, dashed below ${c.SEEN}`,
  },
  kernel({
    id: 'visMean', group: 'detection', symbol: 'c̄', name: 'Mean body confidence',
    label: 'jistota těla', unit: '', digits: 2, estimate: false, sided: false,
    joints: [...K.BODY_JOINTS], anchor: 'panel', context: 'any', hud: false,
    slot: at(S.VIS_MEAN),
    formula: () => 'mean c over the 13 body joints the analysers read',
  }),
  kernel({
    id: 'jumps', group: 'detection', symbol: 'n_jump', name: 'Tracking jumps', label: 'skoky',
    unit: '', digits: 0, estimate: false, sided: false, joints: [...K.BODY_JOINTS],
    anchor: 'none', context: 'any', hud: false, slot: at(S.JUMPS),
    formula: (c) => `frames where a seen body joint moved faster than ${c.JUMP_SPEED} m/s: `
      + 'taken for a misdetection; the derivatives restart',
  }),
  kernel({
    id: 'gaps', group: 'detection', symbol: 'n_gap', name: 'Gaps', label: 'mezery',
    unit: '', digits: 0, estimate: false, sided: false, joints: [], anchor: 'none',
    context: 'any', hud: false, slot: at(S.RESETS),
    formula: (c) => `pauses longer than ${c.MAX_GAP_MS} ms between frames`,
  }),
  telemetry({
    id: 'framesPosed', group: 'detection', symbol: 'n_pose', name: 'Frames with a pose',
    label: 'snímky s postavou', unit: '', digits: 0, estimate: false, sided: false, joints: [],
    anchor: 'none', context: 'any', hud: false,
    formula: () => 'frames the source delivered with a pose',
  }, (t) => t.posed),
  telemetry({
    id: 'framesDropped', group: 'detection', symbol: 'n_miss', name: 'Frames without a pose',
    label: 'snímky bez postavy', unit: '', digits: 0, estimate: false, sided: false,
    joints: [], anchor: 'none', context: 'any', hud: false,
    formula: () => 'frames the source delivered without a pose (nobody seen)',
  }, (t) => t.missed),
  telemetry({
    id: 'detectMs', group: 'detection', symbol: 't_det', name: 'Detection latency',
    label: 'detekce', unit: 'ms', digits: 1, estimate: false, sided: false, joints: [],
    anchor: 'none', context: 'any', hud: false,
    formula: () => 'the pose model\'s time per frame (camera; 0 for the synthetic athlete), p50',
  }, (t) => t.detect.p50),
  telemetry({
    id: 'present', group: 'detection', symbol: 'present', name: 'Analysers see a body',
    label: 'v záběru', unit: '', digits: 0, estimate: false, sided: false,
    joints: [11, 12], anchor: 'none', context: 'any', hud: false,
    formula: () => 'present(): at least one shoulder with visibility ≥ 0.5',
  }, (t) => t.present),
  telemetry({
    id: 'circlingSpeed', group: 'detection', symbol: 'ω_c', name: 'Arm-circle speed',
    label: 'rychlost kroužení', unit: 'rad/s', digits: 1, estimate: false, sided: false,
    joints: ARMS, anchor: 'none', context: 'standing', hud: false,
    formula: () => `the arm-circle analyser's speed; circles count from ${CIRCLING_SPEED} rad/s`,
  }, (t) => t.circling),
  telemetry({
    id: 'planeReach', group: 'detection', symbol: 'r_c', name: 'Arm-circle reach',
    label: 'dosah kroužení', unit: '× paže', digits: 2, estimate: false, sided: false,
    joints: ARMS, anchor: 'none', context: 'standing', hud: false,
    formula: () => `the arms' reach in their better circling plane (sagittal or frontal), as a `
      + `share of arm length; an arm is read in a plane from ${PLANE_REACH}`,
  }, (t) => t.reach),
  // ---- kernel ----
  ...(['smooth', 'biomech', 'draw', 'frame'] as const).flatMap((fn) => [50, 95, 99].map((q) =>
    telemetry({
      id: `${fn}P${q}`, group: 'kernel', symbol: `t_${fn}`, name: `${fn} time, p${q}`,
      label: `${fn} p${q}`, unit: 'µs', digits: 0, estimate: false, sided: false, joints: [],
      anchor: 'none', context: 'any', hud: false,
      formula: () => `the ${q}th percentile of ${fn === 'frame' ? 'the whole frame (kernel, '
        + 'overlay, analysers)' : `the ${fn} step`} over the last 240 frames, measured in the `
        + 'page with performance.now()',
    }, (t) => t[fn][`p${q}` as 'p50'] * 1000))),
  telemetry({
    id: 'speedup', group: 'kernel', symbol: 'x', name: 'WebAssembly speed-up (biomechanics)',
    label: 'zrychlení WASM', unit: '×', digits: 2, estimate: false, sided: false, joints: [],
    anchor: 'none', context: 'any', hud: false,
    formula: () => 'p50 of the TypeScript twin on the same frames ÷ p50 of the Rust kernel',
  }, (t) => t.speedup),
];

/** What each group assumes and where it stops being true: docs/biomechanics.md. */
export const GROUP_NOTES: Record<Group, { title: string; assumes: string; limits: string }> = {
  motion: {
    title: 'Motion',
    assumes: 'world landmarks in metres around the hips, at 15 to 60 frames per second.',
    limits: 'speed is relative to the hips, so a step forward adds nothing; v is a mean '
      + 'over a frame, so a peak between two frames reads low, more so at a low frame rate. Jerk, '
      + 'a third derivative, is mostly noise in a short movement: compare long ones only.',
  },
  joint: {
    title: 'Joints',
    assumes: 'a joint is the angle between two straight segments.',
    limits: 'twist along a limb is not seen; an angle towards the camera rests on the model\'s '
      + 'depth, its weakest axis. Range of motion keeps the extremes of seen joints, outliers '
      + 'included.',
  },
  punch: {
    title: 'Punches',
    assumes: 'only the forearm and hand are accelerated; the body behind a punch is left out.',
    limits: 'force moves the arm in the air and is many times below the impact on a bag. On '
      + 'synthetic straights of known speed (3 to 9 m/s, 25 to 60 fps) one punch reads '
      + `${PUNCH_ERROR.speedLow} % low to ${PUNCH_ERROR.speedHigh} % high in speed and `
      + `${PUNCH_ERROR.forceLow} % low to ${PUNCH_ERROR.forceHigh} % high in force, as the frames `
      + 'happen to fall on its peak; the mean of many is within '
      + `${PUNCH_BIAS.speed} % in speed and ${PUNCH_BIAS.force} % in force, so compare averages, `
      + 'not single punches. The fastest frame is corrected for the share of the peak a frame '
      + 'averages away, from how long a stroke of that path takes. '
      + 'Hooks are found by the wrist leaving the shoulder, so a tight one can be missed. Arm '
      + 'circles move as fast, so these are shown only while the analyser sees shadowboxing. The '
      + 'count of strikes measured is the kernel\'s own; the diary and the big number are the '
      + 'analyser\'s.',
  },
  rep: {
    title: 'Push-ups',
    assumes: 'the hands stay on the floor and the camera is level.',
    limits: 'a tilted camera tilts gravity; the power of one rep moves by a third with the '
      + 'landmark jitter; a rep is closed when the body starts down again or after a second at '
      + 'the top; lowering the body costs effort but counts no work. '
      + 'The diary counts with the push-up analyser, by the elbow.',
  },
  body: {
    title: 'Body',
    assumes: 'de Leva\'s average male proportions, scaled by the body mass.',
    limits: 'real builds differ; with the hips hidden (a desk) the centre of mass is a guess. A '
      + 'step reads as sway, and landmark jitter alone gives a few millimetres of it.',
  },
  energy: {
    title: 'Energy',
    assumes: 'segments move as points; a quarter of metabolic energy becomes motion.',
    limits: 'rotation, holding a position and muscles working against each other are not '
      + 'counted, and jitter counts as motion. MET and kcal are orders of magnitude, not a diary.',
  },
  detection: {
    title: 'Detection',
    assumes: 'the model\'s visibility says how sure it is of a joint.',
    limits: 'the model can be confidently wrong; latency excludes the camera\'s own delay.',
  },
  kernel: {
    title: 'Kernel',
    assumes: 'performance.now() around each step in this browser.',
    limits: 'browsers round the clock (0.1 ms in Chrome without isolation), so steps of a few '
      + 'microseconds read as 0 here; the benchmark test measures them in nanoseconds.',
  },
};

export const metric = (id: string): Metric => {
  const m = METRICS.find((x) => x.id === id);
  if (!m) throw new Error(`no metric ${id}`);
  return m;
};

/**
 * A metric's value as text: digits, unit, '≈' for an estimate; '–' when it means nothing yet, and
 * when the pose rate (`fps`, the source's now unless given) is below the rate its quality file
 * shows it from, or its error there carries no information (src/biomech/evidence.ts says why,
 * beside it, where there is room).
 */
export function format(m: Metric, v: number | null, fps = poseRate()): string {
  const n = numberText(m, v, fps);
  // A model of an assumed mass says so beside its number, wherever it is written.
  return n !== '–' && isHypothetical(m) ? `${n} · ${hypotheticalText().cs}` : n;
}

/** The number alone, for a place that writes its label beside it once (the metric panel). */
export function numberText(m: Metric, v: number | null, fps = poseRate()): string {
  if (v === null || !Number.isFinite(v) || !informative(evidenceOf(m, fps), v)) return '–';
  // A rounded zero carries no sign: -0.04 reads 0.0, -0.5 stays -0.5.
  const n = v.toFixed(m.digits).replace(/^-(?=0(\.0*)?$)/, '');
  return `${m.estimate ? '≈' : ''}${n}${m.unit ? ` ${m.unit}` : ''}`;
}

/** Whether a metric applies to what the kernel sees now (plank or standing). */
export const applies = (m: Metric, plank: boolean): boolean =>
  m.context === 'any' || (m.context === 'plank') === plank;
