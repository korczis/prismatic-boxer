import source from './definitions/pushup.json' with { type: 'json' };

/** Parameters of one synthetic push-up cycle. Distances are metres, times are milliseconds. */
export interface PushupDefinition {
  /** Stable identifier referenced by demo programme segments. */
  id: string;
  /** Time from the top of one push-up to the next top. */
  cycleMs: number;
  /** The shoulder-to-floor clearance at the bottom of the motion. */
  bottomHeightM: number;
}

export type PushupDefinitions = Readonly<Record<string, PushupDefinition>>;

export const MIN_PUSHUP_CYCLE_MS = 500;
export const MAX_PUSHUP_CYCLE_MS = 8000;
/** A near-floor position below this clearance is outside this synthetic kinematic model. */
export const MIN_PUSHUP_BOTTOM_HEIGHT_M = 0.1;
/** Existing shallow-motion fixture: above this clearance the elbow never reaches rep depth. */
export const MAX_PUSHUP_BOTTOM_HEIGHT_M = 0.45;

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Validate JSON from the bundled definition or a headless replay override. */
export function validatePushupDefinition(value: unknown): PushupDefinition {
  const rawId = object(value) ? value.id : undefined;
  const id = typeof rawId === 'string' && rawId.trim() ? rawId : '<unknown>';
  if (!object(value)) throw new Error(`push-up definition ${id}: expected an object`);
  if (typeof value.id !== 'string' || !/^pushups\.[a-z0-9][a-z0-9._-]*$/i.test(value.id)) {
    throw new Error(`push-up definition ${id}: invalid id`);
  }
  if (typeof value.cycleMs !== 'number' || !Number.isFinite(value.cycleMs)
    || value.cycleMs < MIN_PUSHUP_CYCLE_MS || value.cycleMs > MAX_PUSHUP_CYCLE_MS) {
    throw new Error(`push-up definition ${id}: cycleMs must be a finite number in `
      + `[${MIN_PUSHUP_CYCLE_MS}, ${MAX_PUSHUP_CYCLE_MS}]`);
  }
  if (typeof value.bottomHeightM !== 'number' || !Number.isFinite(value.bottomHeightM)
    || value.bottomHeightM < MIN_PUSHUP_BOTTOM_HEIGHT_M
    || value.bottomHeightM > MAX_PUSHUP_BOTTOM_HEIGHT_M) {
    throw new Error(`push-up definition ${id}: bottomHeightM must be a finite number in `
      + `[${MIN_PUSHUP_BOTTOM_HEIGHT_M}, ${MAX_PUSHUP_BOTTOM_HEIGHT_M}] metres`);
  }
  return Object.freeze({ id: value.id, cycleMs: value.cycleMs,
    bottomHeightM: value.bottomHeightM });
}

export const DEFAULT_PUSHUP_DEFINITION = validatePushupDefinition(source);
export const DEFAULT_PUSHUP_DEFINITIONS: PushupDefinitions = Object.freeze({
  [DEFAULT_PUSHUP_DEFINITION.id]: DEFAULT_PUSHUP_DEFINITION,
});

/** Resolve a programme's stable id, or fail with the missing id named. */
export function resolvePushupDefinition(id: string,
  definitions: PushupDefinitions = DEFAULT_PUSHUP_DEFINITIONS): PushupDefinition {
  const definition = definitions[id];
  if (!definition) throw new Error(`Unknown push-up definition id "${id}"`);
  return definition;
}

/** Add a validated variant to a registry for a replay without mutating the bundled defaults. */
export function withPushupDefinition(definition: PushupDefinition,
  definitions: PushupDefinitions = DEFAULT_PUSHUP_DEFINITIONS): PushupDefinitions {
  const validated = validatePushupDefinition(definition);
  return Object.freeze({ ...definitions, [validated.id]: validated });
}
