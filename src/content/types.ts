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
