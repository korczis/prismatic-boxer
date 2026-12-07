import { TECHNIQUES } from '../analysis/techniques';
import { LANDMARK_COUNT } from '../vision/types';

/**
 * The one declarative input of the 3D skeleton (`<boxer-skeleton>`, the embed page, the ES
 * module API): what to show, which layers, the look, the camera and the playback. Everything the
 * renderer draws follows from this object; nothing in it names a technique.
 */

/** A named view of the athlete. `follow` turns with the hips, so a pivot stays face on. */
export const CAMERA_PRESETS = ['three-quarter', 'front', 'side', 'top', 'follow'] as const;
export type CameraPreset = (typeof CAMERA_PRESETS)[number];

/** Degrees about the vertical and above the horizon, and the distance (m) from the hips. */
export interface CameraState {
  yaw: number;
  pitch: number;
  dist: number;
}

/** The figure's angle of view (src/ui/figure.ts uses the same three-quarter view). */
export const PRESET_VIEWS: Record<Exclude<CameraPreset, 'follow'>, CameraState> = {
  'three-quarter': { yaw: 35, pitch: 10, dist: 3.2 },
  front: { yaw: 0, pitch: 5, dist: 3.2 },
  side: { yaw: 90, pitch: 5, dist: 3.2 },
  top: { yaw: 0, pitch: 80, dist: 3.6 },
};
export const DIST_RANGE = [1.2, 8] as const;
export const PITCH_RANGE = [-20, 85] as const;

export const SPEED_RANGE = [0.1, 2] as const;
export const GHOST_MAX = 4;

/** One frame given as data: world landmarks in metres (MediaPipe: x right, y down, z away),
 *  `[x, y, z]` or `[x, y, z, visibility]` per landmark, up to 33 of them. */
export interface FrameInput {
  t: number;
  joints: number[][];
}

/** Something that happened at a moment: a hit (a punch landing), or a block. `point` is where
 *  (world metres); without it the joint's position at `t` is used. `force` in newtons. */
export interface EventInput {
  t: number;
  kind?: 'hit' | 'block';
  joint?: number;
  point?: [number, number, number];
  force?: number;
}

export interface StyleSpec {
  /** The translucent body around the bones, or none. */
  body?: 'glass' | 'none';
  /** The glass's opacity, 0.05 to 1. */
  opacity?: number;
  /** What colours the joints: nothing, each joint's speed, or a metric id of the metric table. */
  colorBy?: string;
  /** The joints lit as the active chain: 'auto' (derived from the motion), 'none', or indices. */
  highlight?: 'auto' | 'none' | number[];
  /** A pad where the first hit lands. */
  target?: boolean;
}

export interface PlaybackSpec {
  autoplay?: boolean;
  loop?: boolean;
  /** 0.1 (slow motion) to 2. */
  speed?: number;
  /** Earlier poses drawn faintly behind the current one, 0 to GHOST_MAX. */
  ghosts?: number;
  /** Where a still picture stops, a share 0..1 of the clip; default the first hit. */
  at?: number;
}

export interface SkeletonSpec {
  /** A technique id of src/analysis/techniques.ts, played from its synthetic drill. */
  technique?: string;
  /** Technique ids played one after another. */
  sequence?: string[];
  /** Frames given as data. */
  frames?: FrameInput[];
  /** A boxer.trace/v1 recording: its URL (same origin) or the parsed object. */
  trace?: string | object;
  events?: EventInput[];
  /** Layer ids (src/viz3d/registry.ts); absent: the defaults. */
  layers?: string[];
  style?: StyleSpec;
  camera?: CameraPreset | CameraState;
  playback?: PlaybackSpec;
  /** Controls under the picture: all, play and scrub only, or none (a picture in a card). */
  controls?: 'full' | 'compact' | 'none';
  /** The accessible description; absent: derived from what is shown. */
  label?: string;
  /** 'webgl' (default) or '2d', the drawing without WebGL that is also the fallback. */
  renderer?: 'webgl' | '2d';
}

/** The JSON Schema of SkeletonSpec (draft 2020-12), published in docs/embedding.md. A unit test
 *  keeps its properties equal to what parseSpec reads. */
export const SPEC_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://korczis.github.io/prismatic-boxer/schema/skeleton.json',
  title: 'BoxER 3D skeleton',
  type: 'object',
  additionalProperties: false,
  properties: {
    technique: { type: 'string', enum: TECHNIQUES.map((t) => t.id) },
    sequence: { type: 'array', items: { type: 'string', enum: TECHNIQUES.map((t) => t.id) } },
    frames: {
      type: 'array',
      items: {
        type: 'object', required: ['t', 'joints'],
        properties: {
          t: { type: 'number' },
          joints: { type: 'array', maxItems: LANDMARK_COUNT,
            items: { type: 'array', minItems: 3, maxItems: 4, items: { type: 'number' } } },
        },
      },
    },
    trace: { type: ['string', 'object'] },
    events: {
      type: 'array',
      items: {
        type: 'object', required: ['t'],
        properties: {
          t: { type: 'number' }, kind: { enum: ['hit', 'block'] },
          joint: { type: 'integer', minimum: 0, maximum: LANDMARK_COUNT - 1 },
          point: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          force: { type: 'number', minimum: 0 },
        },
      },
    },
    layers: { type: 'array', items: { type: 'string' } },
    style: {
      type: 'object',
      properties: {
        body: { enum: ['glass', 'none'] }, opacity: { type: 'number', minimum: 0.05, maximum: 1 },
        colorBy: { type: 'string' },
        highlight: { oneOf: [{ enum: ['auto', 'none'] }, { type: 'array', items: { type: 'integer' } }] },
        target: { type: 'boolean' },
      },
    },
    camera: {
      oneOf: [
        { enum: [...CAMERA_PRESETS] },
        { type: 'object', required: ['yaw', 'pitch', 'dist'],
          properties: { yaw: { type: 'number' }, pitch: { type: 'number' }, dist: { type: 'number' } } },
      ],
    },
    playback: {
      type: 'object',
      properties: {
        autoplay: { type: 'boolean' }, loop: { type: 'boolean' },
        speed: { type: 'number', minimum: SPEED_RANGE[0], maximum: SPEED_RANGE[1] },
        ghosts: { type: 'integer', minimum: 0, maximum: GHOST_MAX },
        at: { type: 'number', minimum: 0, maximum: 1 },
      },
    },
    controls: { enum: ['full', 'compact', 'none'] },
    label: { type: 'string' },
    renderer: { enum: ['webgl', '2d'] },
  },
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const TECH = new Set(TECHNIQUES.map((t) => t.id));

/**
 * Reads a spec from anything (JSON, an object built in code): every known field checked and
 * clamped, every problem named in Czech-free English for the console and the docs. Unknown fields
 * and bad values are dropped, never fatal: an embed with a typo still shows the athlete.
 */
export function parseSpec(input: unknown): { spec: SkeletonSpec; errors: string[] } {
  const errors: string[] = [];
  const spec: SkeletonSpec = {};
  if (!isObj(input)) return { spec, errors: ['the spec is not an object'] };
  const known = Object.keys(SPEC_SCHEMA.properties);
  for (const k of Object.keys(input)) if (!known.includes(k)) errors.push(`unknown field ${k}`);
  const tech = (id: unknown, where: string) => {
    if (typeof id === 'string' && TECH.has(id)) return true;
    errors.push(`${where}: no technique ${String(id)}`);
    return false;
  };
  if (input.technique !== undefined && tech(input.technique, 'technique')) {
    spec.technique = input.technique as string;
  }
  if (Array.isArray(input.sequence)) {
    spec.sequence = input.sequence.filter((id) => tech(id, 'sequence')) as string[];
  }
  if (Array.isArray(input.frames)) {
    spec.frames = input.frames.filter((f): f is FrameInput => {
      const ok = isObj(f) && num(f.t) && Array.isArray(f.joints) && f.joints.length <= LANDMARK_COUNT
        && f.joints.every((j) => Array.isArray(j) && j.length >= 3 && j.length <= 4
          && j.every(num));
      if (!ok) errors.push('frames: a frame needs t and up to 33 joints of 3 or 4 numbers');
      return ok;
    });
  }
  if (typeof input.trace === 'string' || isObj(input.trace)) spec.trace = input.trace;
  if (Array.isArray(input.events)) {
    spec.events = input.events.filter((e): e is EventInput => {
      const ok = isObj(e) && num(e.t)
        && (e.joint === undefined || (Number.isInteger(e.joint) && (e.joint as number) >= 0
          && (e.joint as number) < LANDMARK_COUNT))
        && (e.point === undefined || (Array.isArray(e.point) && e.point.length === 3
          && e.point.every(num)))
        && (e.force === undefined || (num(e.force) && e.force >= 0))
        && (e.kind === undefined || e.kind === 'hit' || e.kind === 'block');
      if (!ok) errors.push('events: an event needs t, and joint, point, force, kind as documented');
      return ok;
    });
  }
  if (Array.isArray(input.layers)) spec.layers = input.layers.filter((l) => typeof l === 'string');
  if (isObj(input.style)) spec.style = parseStyle(input.style, errors);
  if (input.camera !== undefined) {
    const c = parseCamera(input.camera);
    if (c) spec.camera = c;
    else errors.push(`camera: ${JSON.stringify(input.camera)} is no preset or {yaw, pitch, dist}`);
  }
  if (isObj(input.playback)) {
    const p = input.playback;
    spec.playback = {};
    if (typeof p.autoplay === 'boolean') spec.playback.autoplay = p.autoplay;
    if (typeof p.loop === 'boolean') spec.playback.loop = p.loop;
    if (num(p.speed)) spec.playback.speed = clamp(p.speed, SPEED_RANGE[0], SPEED_RANGE[1]);
    if (num(p.ghosts)) spec.playback.ghosts = clamp(Math.round(p.ghosts), 0, GHOST_MAX);
    if (num(p.at)) spec.playback.at = clamp(p.at, 0, 1);
  }
  if (input.controls === 'full' || input.controls === 'compact' || input.controls === 'none') {
    spec.controls = input.controls;
  }
  if (typeof input.label === 'string') spec.label = input.label;
  if (input.renderer === 'webgl' || input.renderer === '2d') spec.renderer = input.renderer;
  return { spec, errors };
}

function parseStyle(s: Record<string, unknown>, errors: string[]): StyleSpec {
  const out: StyleSpec = {};
  if (s.body === 'glass' || s.body === 'none') out.body = s.body;
  if (num(s.opacity)) out.opacity = clamp(s.opacity, 0.05, 1);
  if (typeof s.colorBy === 'string') out.colorBy = s.colorBy;
  if (s.highlight === 'auto' || s.highlight === 'none') out.highlight = s.highlight;
  else if (Array.isArray(s.highlight)) {
    out.highlight = s.highlight.filter((j): j is number => Number.isInteger(j) && j >= 0
      && j < LANDMARK_COUNT);
  } else if (s.highlight !== undefined) errors.push('style.highlight: auto, none or joint indices');
  if (typeof s.target === 'boolean') out.target = s.target;
  return out;
}

/** A preset name, a {yaw, pitch, dist} object, or "yaw,pitch,dist" text; null when none. */
export function parseCamera(v: unknown): CameraPreset | CameraState | null {
  if (typeof v === 'string' && (CAMERA_PRESETS as readonly string[]).includes(v)) {
    return v as CameraPreset;
  }
  const parts = typeof v === 'string' ? v.split(',').map(Number) : isObj(v)
    ? [v.yaw, v.pitch, v.dist] : [];
  if (parts.length !== 3 || !parts.every(num)) return null;
  const [yaw, pitch, dist] = parts as number[];
  return { yaw: ((yaw % 360) + 360) % 360, pitch: clamp(pitch, PITCH_RANGE[0], PITCH_RANGE[1]),
    dist: clamp(dist, DIST_RANGE[0], DIST_RANGE[1]) };
}

export const cameraText = (c: CameraState): string =>
  `${Math.round(c.yaw)},${Math.round(c.pitch)},${c.dist.toFixed(1)}`;

/**
 * The flat form of a spec: element attributes and URL parameters use the same names
 * (technique, sequence, layers, camera, speed, loop, autoplay, ghosts, at, body, opacity,
 * color-by, highlight, target, controls, trace, label, renderer). Lists are comma separated.
 */
export const ATTRIBUTES = ['technique', 'sequence', 'layers', 'camera', 'speed', 'loop',
  'autoplay', 'ghosts', 'at', 'body', 'opacity', 'color-by', 'highlight', 'target', 'controls',
  'trace', 'label', 'renderer'] as const;

/** A spec from attributes or URL parameters (`get` returns null for an absent one). A boolean
 *  is on when present and not "0" or "false". */
export function specFromAttributes(get: (name: string) => string | null): {
  spec: SkeletonSpec; errors: string[] } {
  const raw: Record<string, unknown> = {};
  const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);
  const bool = (v: string) => v !== '0' && v !== 'false';
  const v = (k: string) => get(k);
  if (v('technique')) raw.technique = v('technique');
  if (v('sequence')) raw.sequence = list(v('sequence')!);
  if (v('layers') !== null) raw.layers = list(v('layers')!);
  if (v('camera')) raw.camera = v('camera');
  if (v('trace')) raw.trace = v('trace');
  if (v('label')) raw.label = v('label');
  if (v('controls')) raw.controls = v('controls');
  if (v('renderer')) raw.renderer = v('renderer');
  const playback: Record<string, unknown> = {};
  if (v('speed')) playback.speed = Number(v('speed'));
  if (v('ghosts')) playback.ghosts = Number(v('ghosts'));
  if (v('at')) playback.at = Number(v('at'));
  if (v('loop') !== null) playback.loop = bool(v('loop')!);
  if (v('autoplay') !== null) playback.autoplay = bool(v('autoplay')!);
  if (Object.keys(playback).length) raw.playback = playback;
  const style: Record<string, unknown> = {};
  if (v('body')) style.body = v('body');
  if (v('opacity')) style.opacity = Number(v('opacity'));
  if (v('color-by')) style.colorBy = v('color-by');
  if (v('target') !== null) style.target = bool(v('target')!);
  const h = v('highlight');
  if (h) style.highlight = h === 'auto' || h === 'none' ? h : list(h).map(Number);
  if (Object.keys(style).length) raw.style = style;
  return parseSpec(raw);
}

/** The fields that say what moves; a spec plays the first present, in this order. */
export const SOURCES = ['frames', 'trace', 'sequence', 'technique'] as const;

/** A spec with attributes laid over it. An attribute that says what moves replaces whatever the
 *  base moved, with the base's events: those were moments of that movement. */
export function mergeSpec(base: SkeletonSpec, attrs: SkeletonSpec): SkeletonSpec {
  const under = { ...base };
  if (SOURCES.some((k) => attrs[k] !== undefined)) {
    for (const k of [...SOURCES, 'events'] as const) delete under[k];
  }
  return { ...under, ...attrs, style: { ...base.style, ...attrs.style },
    playback: { ...base.playback, ...attrs.playback } };
}

/** The flat form of a spec, for an address or an element; the inverse of specFromAttributes
 *  for every field it carries (frames, events and an inline trace do not fit an address). */
export function attributesOf(spec: SkeletonSpec): Record<string, string> {
  const out: Record<string, string> = {};
  const p = spec.playback ?? {};
  const s = spec.style ?? {};
  if (spec.technique) out.technique = spec.technique;
  if (spec.sequence?.length) out.sequence = spec.sequence.join(',');
  if (spec.layers) out.layers = spec.layers.join(',');
  if (spec.camera) out.camera = typeof spec.camera === 'string' ? spec.camera : cameraText(spec.camera);
  if (typeof spec.trace === 'string') out.trace = spec.trace;
  if (spec.label) out.label = spec.label;
  if (spec.controls) out.controls = spec.controls;
  if (spec.renderer) out.renderer = spec.renderer;
  if (p.speed !== undefined) out.speed = String(p.speed);
  if (p.ghosts !== undefined) out.ghosts = String(p.ghosts);
  if (p.at !== undefined) out.at = String(p.at);
  if (p.loop !== undefined) out.loop = p.loop ? '1' : '0';
  if (p.autoplay !== undefined) out.autoplay = p.autoplay ? '1' : '0';
  if (s.body) out.body = s.body;
  if (s.opacity !== undefined) out.opacity = String(s.opacity);
  if (s.colorBy) out['color-by'] = s.colorBy;
  if (s.target !== undefined) out.target = s.target ? '1' : '0';
  if (s.highlight !== undefined) {
    out.highlight = Array.isArray(s.highlight) ? s.highlight.join(',') : s.highlight;
  }
  return out;
}

/** The parameters of an embed address: its query, or, as in the app, its hash. */
export function embedParams(loc: Pick<Location, 'search' | 'hash'>): URLSearchParams {
  const q = loc.search.length > 1 ? loc.search.slice(1) : loc.hash.replace(/^#\/?\??/, '');
  return new URLSearchParams(q);
}
