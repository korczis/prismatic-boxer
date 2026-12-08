// What the background looks like on a page of each kind: its hue (a Tailwind colour family whose
// 400 token the layer resolves) and how its field moves. An entity's kind is its
// registry's (src/entities/registry.ts: exercise, technique, fault, metric, constant and so on);
// the other kinds are the app's own pages and the public pages. A unit test holds that every
// registered kind has a look here.

export type PageKind = 'brand' | 'overview' | 'training' | 'library' | 'session' | 'settings';
export type EntityKind = 'exercise' | 'technique' | 'combo' | 'defence' | 'stance' | 'fault'
  | 'metric' | 'measure' | 'grade' | 'rank' | 'term' | 'plan' | 'planDay' | 'joint'
  | 'segment' | 'constant' | 'budget';
export type AmbientKind = EntityKind | PageKind;

/**
 * How the field moves. `follow`: how much of a joint's velocity the particles near it take;
 * `swirl`: how much they circle a moving joint; `drift`: the calm flow everywhere (share of the
 * screen per second); `angle`: the drift's direction (radians, 0 = right, -PI/2 = up);
 * `jitter`: restlessness, 0..1.
 */
export interface Motion {
  follow: number;
  swirl: number;
  drift: number;
  angle: number | null;
  jitter: number;
}

export type MotionName = 'drift' | 'swirl' | 'laminar' | 'rise' | 'jitter' | 'calm';

export const MOTIONS: Record<MotionName, Motion> = {
  drift: { follow: 0.9, swirl: 0.6, drift: 0.02, angle: null, jitter: 0.1 },
  swirl: { follow: 0.7, swirl: 1.6, drift: 0.015, angle: null, jitter: 0.05 },
  laminar: { follow: 0.5, swirl: 0.2, drift: 0.04, angle: 0, jitter: 0 },
  rise: { follow: 0.6, swirl: 0.4, drift: 0.03, angle: -Math.PI / 2, jitter: 0.05 },
  jitter: { follow: 1, swirl: 0.8, drift: 0.02, angle: null, jitter: 0.6 },
  calm: { follow: 0.4, swirl: 0.3, drift: 0.01, angle: null, jitter: 0 },
};

/** Czech names of the motions, for the settings' explanation. */
export const MOTION_TEXT: Record<MotionName, string> = {
  drift: 'volně plyne a strhává se za pohybem',
  swirl: 'víří kolem rukou, jak se otáčí trup',
  laminar: 'teče rovnoměrně jako měřená veličina',
  rise: 'stoupá vzhůru',
  jitter: 'je neklidné a cuká',
  calm: 'skoro stojí',
};

export interface Look {
  family: string;
  motion: MotionName;
}

/** The look of each kind. A kind missing here (a new one) gets FALLBACK. */
export const LOOKS: Record<AmbientKind, Look> = {
  brand: { family: 'primary', motion: 'swirl' },
  overview: { family: 'primary', motion: 'drift' },
  training: { family: 'primary', motion: 'drift' },
  library: { family: 'primary', motion: 'calm' },
  session: { family: 'blue', motion: 'laminar' },
  settings: { family: 'primary', motion: 'calm' },
  exercise: { family: 'green', motion: 'drift' },
  plan: { family: 'blue', motion: 'laminar' },
  planDay: { family: 'blue', motion: 'drift' },
  technique: { family: 'primary', motion: 'swirl' },
  combo: { family: 'primary', motion: 'swirl' },
  defence: { family: 'sky', motion: 'swirl' },
  stance: { family: 'green', motion: 'calm' },
  fault: { family: 'red', motion: 'jitter' },
  metric: { family: 'sky', motion: 'laminar' },
  measure: { family: 'sky', motion: 'laminar' },
  joint: { family: 'green', motion: 'swirl' },
  segment: { family: 'sky', motion: 'calm' },
  constant: { family: 'sky', motion: 'calm' },
  budget: { family: 'sky', motion: 'calm' },
  grade: { family: 'green', motion: 'rise' },
  rank: { family: 'blue', motion: 'rise' },
  term: { family: 'primary', motion: 'calm' },
};

export const FALLBACK: Look = { family: 'primary', motion: 'drift' };

export const lookOf = (kind: string): Look => (LOOKS as Record<string, Look>)[kind] ?? FALLBACK;
