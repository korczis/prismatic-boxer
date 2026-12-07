import { ANGLES } from '../kernel';
import * as K from '../kernel/biomech';
import { at, OUT, S, SEGMENTS } from '../kernel/biomech';
import { CIRCLING_SPEED, PLANE_REACH } from '../analysis/armCircles';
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
 *  slot, sided like the metric) is above zero. */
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
        formula: () => 'ROM = max θ − min θ since this source started, while the joint is seen',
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
    formula: () => 'v = |Δx|/Δt between two frames, relative to the hips; only while '
      + 'the wrist is seen',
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
    formula: () => 'the highest v since this source (camera or demo) started',
  }),
  kernel({
    id: 'symSpeed', group: 'motion', symbol: 'SI_v', name: 'Symmetry of peak wrist speed',
    label: 'symetrie rychlosti', unit: '%', digits: 0, estimate: false, sided: false,
    joints: LIMBS.wrist, anchor: 'panel', context: 'standing', hud: false,
    slot: at(S.SYM_SPEED),
    formula: (c) => 'SI = 200 · |L − R| / (L + R) of the peaks since this source started; 0 is '
      + `symmetric, and 0 until a hand passes ${c.PUNCH_OFF} m/s`,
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
      + `only while shoulders and hips are seen (visibility ≥ ${c.SEEN})`,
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
    formula: (c) => 'the peak of a parabola through the three fastest neighbouring frame speeds of '
      + `the stroke; it starts when the wrist leaves the shoulder faster than ${c.PUNCH_ON} m/s, `
      + `and ends under ${c.PUNCH_OFF} m/s or when the hand turns back; a hand rests `
      + `${c.PUNCH_REFRACTORY_MS} ms between punches`,
  }),
  kernel({
    id: 'punchForce', group: 'punch', symbol: 'F', name: 'Punch force', label: 'síla',
    unit: 'N', digits: 0, estimate: 'estimate', sided: true, joints: [...LIMBS.wrist, 13, 14],
    anchor: 'joint', context: 'standing', hud: true, chart: 'force',
    slot: at(S.PUNCH_FORCE_L), after: at(S.PUNCH_COUNT_L),
    formula: (c) => `F ≈ ${c.STROKE_FORCE} · mₚ · v̂² / d, d the length of the stroke: the peak `
      + 'deceleration of a smooth (minimum-jerk) stroke of that speed and length; mₚ = '
      + `${c.PUNCH_MASS_PCT} % of m (forearm + hand, de Leva). The force that stops the arm, not `
      + 'an impact force',
  }),
  kernel({
    id: 'punchPower', group: 'punch', symbol: 'P', name: 'Punch power', label: 'výkon',
    unit: 'W', digits: 0, estimate: 'estimate', sided: true, joints: [...LIMBS.wrist, 13, 14],
    anchor: 'joint', context: 'standing', hud: false, slot: at(S.PUNCH_POWER_L),
    after: at(S.PUNCH_COUNT_L),
    formula: (c) => `P ≈ ${c.STROKE_POWER} · mₚ · v̂³ / d, the peak power of the same `
      + 'smooth stroke',
  }),
  kernel({
    id: 'punchEnergy', group: 'punch', symbol: 'Eₚ', name: 'Punch energy (work per punch)',
    label: 'energie úderu', unit: 'J', digits: 1, estimate: 'estimate', sided: true,
    joints: [...LIMBS.wrist, 13, 14], anchor: 'none', context: 'standing', hud: false,
    slot: at(S.PUNCH_ENERGY_L), after: at(S.PUNCH_COUNT_L),
    formula: () => 'Eₚ ≈ ½ · m(hand) · v̂² + ½ · m(forearm) · v_c², v_c the speed of the '
      + 'forearm\'s centre at the same moment',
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
    id: 'punches', group: 'punch', symbol: 'n', name: 'Strikes the kernel measured',
    label: 'změřené údery (jádro)',
    unit: '', digits: 0, estimate: false, sided: true, joints: ARMS, anchor: 'none',
    context: 'standing', hud: false, slot: at(S.PUNCH_COUNT_L),
    formula: (c) => `counts every rise of v above ${c.PUNCH_ON} m/s away from the shoulder, while `
      + `the wrist is seen (c ≥ ${c.SEEN})`,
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
    formula: (c) => `counts falls and rises of h by at least ${c.REP_RISE_M} m while the body is a `
      + `plank (shoulder-to-ankle line ${c.PLANK_RATIO}× longer across than down, an ankle seen); `
      + `a rise ends within ${c.REP_NEAR_TOP_M} m of the top, or when the body sinks again`,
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
    formula: (c) => `P̄ ≈ m · g · Δh′ / t over the rise without its first ${c.TOP_BAND_M} m and `
      + `last ${c.REP_NEAR_TOP_M} m, which are too slow to time; pauses in between are included`,
  }),
  kernel({
    id: 'repTempo', group: 'rep', symbol: 't_rep', name: 'Rep tempo', label: 'trvání kliku',
    unit: 'ms', digits: 0, estimate: false, sided: false, joints: [11, 12, 15, 16],
    anchor: 'panel', context: 'plank', hud: false, slot: at(S.REP_TEMPO_MS),
    after: at(S.REP_COUNT),
    formula: (c) => `time from leaving the top (${c.TOP_BAND_M} m below it) to the end of the `
      + 'rise; rest at the top is not counted',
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
      + '(translation only; rotation and travel of the whole body are not seen)',
  }),
  ...segmentMetrics(),
  kernel({
    id: 'mechWork', group: 'energy', symbol: 'W_mech',
    name: 'Mechanical work since the source started',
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
    formula: (c) => `the pose model's visibility, low-passed at ${c.VIS_CUTOFF_HZ} Hz; drawn as `
      + `a ring at every joint, dashed below ${c.SEEN}`,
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
    formula: (c) => `frames where a seen body joint moved faster than ${c.JUMP_SPEED} m/s: a `
      + `misdetection, not motion; that joint is then not measured for ${c.SETTLE_MS} ms`,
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
    limits: 'speed is relative to the hips, so a step forward adds nothing. A hidden joint is a '
      + 'guess, so it has no speed, and none for 0.25 s after it returns.',
  },
  joint: {
    title: 'Joints',
    assumes: 'a joint is the angle between two straight segments.',
    limits: 'twist along a limb is not seen; an angle towards the camera rests on the model\'s '
      + 'depth, its weakest axis. Range of motion keeps the extremes, outliers included.',
  },
  punch: {
    title: 'Punches',
    assumes: 'only the forearm and hand are accelerated, and the stroke speeds up and slows down '
      + 'smoothly (minimum jerk).',
    limits: 'a fast punch lasts three frames at 30 fps. On synthetic smooth strokes of 0.445 m the '
      + 'speed reads 3.5 for 3.3 m/s, 5.3 for 5.2, 6.5 to 7.3 for 7.6 and 7.0 to 8.5 for 9.3; '
      + 'force doubles that error and power triples it. A punch that brakes late reads up to 30 % '
      + 'slower than it is, and its force about half. Frame times that wander by 15 ms move the '
      + 'speed by up to half. The force stops the arm in the air, many times below the impact on '
      + 'a bag. Arm circles move as fast, so punches are read only while the analyser sees '
      + 'shadowboxing. The count of strikes measured is the kernel\'s own; the diary and the big '
      + 'number are the analyser\'s.',
  },
  rep: {
    title: 'Push-ups',
    assumes: 'the hands stay on the floor and the camera is level.',
    limits: 'a tilted camera tilts gravity; lowering the body costs effort but counts no work. '
      + 'Power leaves out the slow ends of the rise, so it is above work over the whole '
      + 'time. '
      + 'A rep that stops short of the top is counted only when the body sinks again. The diary '
      + 'counts with the push-up analyser, by the elbow.',
  },
  body: {
    title: 'Body',
    assumes: 'de Leva\'s average male proportions, scaled by the body mass.',
    limits: 'real builds differ; with the hips hidden (a desk) the centre of mass is a guess.',
  },
  energy: {
    title: 'Energy',
    assumes: 'segments move as points; a quarter of metabolic energy becomes motion.',
    limits: 'rotation, holding a position and muscles working against each other are not '
      + 'counted; jitter counts as motion, hidden limbs as still, and fast motion is smoothed '
      + 'low. MET and kcal are orders of magnitude, not a diary.',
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

/** Quantities that were tried and are not shown, because the number would mislead. */
export const NOT_SHOWN: ReadonlyArray<{ name: string; why: string }> = [
  {
    name: 'Kinetic chain (hip, shoulder, elbow, wrist timing)',
    why: 'the leads are 10 to 60 ms and a frame at 30 fps is 33 ms; and in a straight punch the '
      + 'elbow opens fastest after the wrist peaks, so "elbow before wrist" rejects good punches',
  },
  {
    name: 'Sway of the centre of mass',
    why: 'the landmarks are centred on the hips, which sway with the body: 5 cm read as 2 mm',
  },
  {
    name: 'Jerk of the wrist',
    why: 'the third derivative of three frames is mostly filter and noise',
  },
  {
    name: 'Force at each instant',
    why: 'needs the acceleration inside a stroke, which 30 fps cannot sample',
  },
];

export const metric = (id: string): Metric => {
  const m = METRICS.find((x) => x.id === id);
  if (!m) throw new Error(`no metric ${id}`);
  return m;
};

/** A metric's value as text: digits, unit, '≈' for an estimate; '–' when it means nothing yet. */
export function format(m: Metric, v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '–';
  // A rounded zero carries no sign: -0.04 reads 0.0, -0.5 stays -0.5.
  const n = v.toFixed(m.digits).replace(/^-(?=0(\.0*)?$)/, '');
  return `${m.estimate ? '≈' : ''}${n}${m.unit ? ` ${m.unit}` : ''}`;
}

/** Whether a metric applies to what the kernel sees now (plank or standing). */
export const applies = (m: Metric, plank: boolean): boolean =>
  m.context === 'any' || (m.context === 'plank') === plank;
