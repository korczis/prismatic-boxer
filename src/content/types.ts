/** How a threshold reads in a sentence (content/schema/threshold.schema.json). */
export type Unit = 'deg' | 'share' | 'ms' | 'm' | 'rad' | 'rad/s' | 'hips' | 'shins';

/** content/thresholds/<NAME>.json */
export interface ThresholdFile {
  name: string;
  value: number;
  unit: Unit;
  doc: string;
}

/**
 * content/exercises/<id>.json: the interface of the script beside it, content/exercises/<id>.rhai
 * (content/schema/exercise.schema.json).
 */
export interface ExerciseFile {
  id: string;
  doc: string;
  /** The thresholds the script reads. */
  constants: string[];
  /** What the analyser reads from one frame, in the order the kernel receives them. */
  signals: string[];
  state: Record<string, number | boolean | string>;
  phases: string[];
  gauges: string[];
  faults: string[];
  /** The script's windows by name, each the names of its columns, the first its rows' time. */
  windows?: Record<string, string[]>;
}

/** What a measured quantity is (content/schema/budget.schema.json). */
export type Quantity = 'count' | 'repTime' | 'repDuration' | 'holdTime' | 'extremeAngle'
  | 'angularVelocity' | 'linearSpeed' | 'acceleration' | 'force' | 'power' | 'energy'
  | 'punchDuration' | 'defenceWindow';
/** What a quantity drives: the count, the cues, or a biomechanical readout. */
export type Tier = 'count' | 'cues' | 'biomech';

/** content/budgets/<NAME>.json: the largest error a quantity may have, from the literature. */
export interface BudgetFile {
  name: string;
  quantity: Quantity;
  tier: Tier;
  mode: 'absolute' | 'relative';
  value: number;
  unit: string;
  /** Ids of content/sources.json. */
  sources: string[];
  doc: string;
}

/** One pose rate of a quality file: the accuracy measured there. */
export interface QualityCell {
  lagMs: number;
  bias: number;
  /** The 95 % limits of agreement, [low, high]. */
  loa95: number[];
  rmse: number;
  p95abs: number;
  max: number | null;
  runs: number;
}

/** content/quality/<exercise>.<gauge>.json, written by scripts/quality.mjs. */
export interface QualityFile {
  budget: string;
  minFps: number | null;
  byFps: Record<string, QualityCell>;
  paces: number[];
  noiseCm: number[];
  truthFps: number;
  corpus: string;
}

/** One entry of content/sources.json. */
export interface SourceFile {
  id: string;
  kind: 'article' | 'book' | 'preprint' | 'documentation' | 'standard' | 'specification'
    | 'report' | 'legal' | 'simulation';
  authors: string;
  year: number;
  title: string;
  venue: string;
  url: string;
  /** The numbers the dossier takes from it. */
  numbers: string[];
  topics?: string[];
  usedFor?: string[];
}
