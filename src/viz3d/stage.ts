import {
  AdditiveBlending, ArrowHelper, BufferAttribute, BufferGeometry, Color, CylinderGeometry,
  DirectionalLight, DoubleSide, GridHelper, Group, HemisphereLight, InstancedMesh, Line,
  LineBasicMaterial, LineLoop, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  Object3D, Quaternion, RingGeometry, Scene, ShaderMaterial, SphereGeometry, Vector3,
  type Material,
} from 'three';
import { ANGLES } from '../kernel';
import { applies, numberText, type Metric } from '../biomech/metrics';
import { HUD_COLORS } from '../biomech/hud';
import { currentTheme } from '../theme/dom';
import type { Theme } from '../theme/themes';
import { at, DEFAULT_MASS_KG, OUT, S, SEGMENTS, type Segment } from '../kernel/biomech';
import { BONES, LANDMARK_COUNT } from '../vision/types';
import { BODY_DENSITY } from './common';
import { colourValues, scaleOf, velocityOf, type Sample, type Track } from './clip';
import {
  arcInto, contactPoints, convexHull, dist3, floorOf, heading, margin, midInto, N3, SEEN,
} from './geometry';
import { layerMetrics, LAYERS, type LayerKind } from './registry';
import { GHOST_MAX, type StyleSpec } from './spec';

/**
 * The three.js scene of the skeleton: the glass body, bones and joints, and one part per layer
 * of the registry, its three.js objects built once and updated in place every frame.
 * It never touches the DOM or a WebGL context, so the unit suite builds and inspects it.
 */

export const JOINT_R = 0.026;
export const BONE_R = 0.011;
/** Ghosts are this far apart (ms); trails reach back TRAIL_MS in TRAIL_N points. */
export const GHOST_MS = 80;
export const TRAIL_MS = 600;
export const TRAIL_N = 24;
/** A hit's flash and wave last this long (ms). */
export const HIT_MS = 450;
export const ARC_N = 17;
export const ARC_R = 0.09;
/** Joints of the feet the pose model gives besides the analysers' (heels, toes). */
export const FEET: ReadonlyArray<readonly [number, number]> = [
  [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
];
const ALL_BONES = [...BONES, ...FEET];

export const COLORS = {
  ink: new Color('#e5e7eb'),
  accent: new Color(HUD_COLORS.accent),
  cool: new Color(HUD_COLORS.cool),
  warn: new Color(HUD_COLORS.warn),
  glass: new Color('#7dd3fc'),
  good: new Color('#22c55e'),
};

/** The skeleton's accent is the theme's (src/theme/themes.ts): set now and on every switch. A
 *  colour drawn each frame follows at once; a material made before the switch keeps its own. */
export function retint(theme: Theme): void {
  COLORS.accent.set(theme.skeleton.accent);
}
if (typeof window !== 'undefined') {
  retint(currentTheme());
  window.addEventListener('boxer-theme', () => retint(currentTheme()));
}

/** A value 0..1 on the scale cool → accent → warn, into `out`. */
export function scaleColour(v: number, out: Color): Color {
  const k = Math.min(1, Math.max(0, v));
  return k < 0.5 ? out.copy(COLORS.cool).lerp(COLORS.accent, k * 2)
    : out.copy(COLORS.accent).lerp(COLORS.warn, (k - 0.5) * 2);
}

/** A segment's radius (m) from its mass and length: a cylinder of body density; a segment of
 *  no length (head, hand, foot) is a ball of its mass. */
export function segmentRadius(seg: Segment, length: number, massKg = DEFAULT_MASS_KG): number {
  const m = (seg.massPct / 100) * massKg;
  if (seg.from[0] === seg.to[0] && seg.from[1] === seg.to[1]) {
    return Math.cbrt((3 * m) / (4 * Math.PI * BODY_DENSITY));
  }
  return Math.sqrt(m / (BODY_DENSITY * Math.PI * Math.max(0.12, length)));
}

/** The glass: brighter at the rim than face on (Fresnel), additive, so overlaps stay clear. */
export function glassMaterial(colour: Color, opacity: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { colour: { value: colour.clone() }, opacity: { value: opacity } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          n = mat3(instanceMatrix) * n;
        #endif
        vec4 mv = modelViewMatrix * p;
        vN = normalize(normalMatrix * n);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 colour; uniform float opacity; varying vec3 vN; varying vec3 vV;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        gl_FragColor = vec4(colour, opacity * (0.18 + 0.82 * rim));
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

export interface StageFrame {
  track: Track;
  t: number;
  /** The interpolated pose at t. */
  pos: Float32Array;
  vis: Float32Array;
  /** The sample at or before t: its kernel output is the one drawn. */
  sample: Sample;
}

/** The values drawn at one joint or the centre of mass, a line each; the view places them on
 *  the screen. */
export interface Label {
  key: string;
  lines: string[];
  /** One of the values is a model's estimate, not read from the pose. */
  estimate: boolean;
  at: Vector3;
}

/** A layer's object. Whether the layer is on is the stage's word; `object.visible` only says
 *  that the object had something to draw at the last update. */
interface Part {
  layer: LayerKind;
  object: Object3D;
  update(f: StageFrame): void;
}

const UP = new Vector3(0, 1, 0);
const m4 = new Matrix4();
const q = new Quaternion();
const v1 = new Vector3();
const v2 = new Vector3();
const scl = new Vector3();
/** segmentEnds' own scratch: its callers pass v1 and v2 as the ends. */
const end = new Vector3();
const col = new Color();

/** Puts instance i of a unit cylinder (height 1 along y) between a and b with radius r. */
function placeCylinder(mesh: InstancedMesh, i: number, a: Vector3, b: Vector3, r: number): void {
  v2.subVectors(b, a);
  const len = v2.length();
  if (len < 1e-6 || r <= 0) {
    mesh.setMatrixAt(i, m4.makeScale(0, 0, 0));
    return;
  }
  q.setFromUnitVectors(UP, v2.divideScalar(len));
  m4.compose(v1.addVectors(a, b).multiplyScalar(0.5), q, scl.set(r, len, r));
  mesh.setMatrixAt(i, m4);
}

function placeBall(mesh: InstancedMesh, i: number, p: Vector3, r: number): void {
  mesh.setMatrixAt(i, m4.compose(p, q.identity(), scl.setScalar(Math.max(0, r))));
}

const point = (pos: ArrayLike<number>, j: number, out: Vector3) =>
  out.set(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
const seen = (vis: ArrayLike<number>, ...js: readonly number[]) => js.every((j) => vis[j] >= SEEN);

function segmentEnds(pos: ArrayLike<number>, s: Segment, a: Vector3, b: Vector3): void {
  a.set(0, 0, 0);
  b.set(0, 0, 0);
  for (const j of s.from) a.add(point(pos, j, end));
  for (const j of s.to) b.add(point(pos, j, end));
  a.multiplyScalar(1 / s.from.length);
  b.multiplyScalar(1 / s.to.length);
}

function lineOf(n: number, colour: Color, opacity = 1, loop = false): Line {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  g.setDrawRange(0, 0);
  const m = new LineBasicMaterial({ color: colour, transparent: opacity < 1, opacity });
  return loop ? new LineLoop(g, m) : new Line(g, m);
}

function setLine(line: Line, pts: ArrayLike<number>, n: number): void {
  const attr = line.geometry.getAttribute('position') as BufferAttribute;
  (attr.array as Float32Array).set((pts as Float32Array).subarray?.(0, n * 3) ?? pts);
  attr.needsUpdate = true;
  line.geometry.setDrawRange(0, n);
  line.geometry.computeBoundingSphere();
}

function arrow(colour: Color): ArrowHelper {
  const a = new ArrowHelper(new Vector3(0, 0, 1), new Vector3(), 0.2, colour.getHex(), 0.06, 0.035);
  a.visible = false;
  return a;
}

export interface StageOptions {
  layers: readonly string[];
  style?: StyleSpec;
  /** Sphere and cylinder detail: fewer on a slow device. */
  detail?: 'high' | 'low';
  massKg?: number;
}

export class Stage {
  readonly scene = new Scene();
  /** Everything of the athlete; mirrored by scale.x = -1. */
  readonly root = new Group();
  readonly parts: Part[] = [];
  readonly labels: Label[] = [];
  /** The floor's height and the balance at the last update (the readouts show them). */
  floorY = Number.NaN;
  balance = { inside: false, margin: Number.NaN };
  /** The outline (x, z) of what stands on the floor, at the last update. */
  hull: Array<[number, number]> = [];
  /** How many earlier poses the ghosts layer draws. */
  ghosts = GHOST_MAX;
  /** Mid-hip and its heading (degrees), for the camera that follows. */
  readonly hips = new Vector3();
  hipHeading = 0;
  private on = new Set<string>();
  private style: StyleSpec = {};
  private readonly massKg: number;
  private readonly segs: number;
  private readonly radii: number[];
  private radiiFor: Track | null = null;
  /** Segments not yet seen whole, so not yet measured. */
  private unmeasured: number[] = [];
  private readonly glass: ShaderMaterial;
  private readonly grid: GridHelper;
  private readonly colours = new Float32Array(LANDMARK_COUNT);
  private readonly scratch = new Float32Array(N3);
  private readonly scratchVis = new Float32Array(LANDMARK_COUNT);
  private readonly bufs = new Float32Array(Math.max(TRAIL_N, ARC_N, 64) * 3);

  constructor(opts: StageOptions) {
    this.massKg = opts.massKg ?? DEFAULT_MASS_KG;
    const low = opts.detail === 'low';
    this.segs = low ? 10 : 18;
    this.radii = SEGMENTS.map((s) => segmentRadius(s, 0.3, this.massKg));
    this.glass = glassMaterial(COLORS.glass, 0.55);
    this.scene.add(new HemisphereLight(0xffffff, 0x334155, 2.2));
    const sun = new DirectionalLight(0xffffff, 1.4);
    sun.position.set(1.5, 3, 2.5);
    this.scene.add(sun, this.root);
    this.grid = new GridHelper(4, 16, 0x52606d, 0x2a3440);
    this.root.add(this.grid);
    for (const l of LAYERS) this.parts.push(...this.build(l.id, layerMetrics(l)));
    for (const p of this.parts) this.root.add(p.object);
    this.setLayers(opts.layers);
    this.setStyle(opts.style ?? {});
  }

  setLayers(ids: readonly string[]): void {
    this.on = new Set(ids);
    for (const p of this.parts) p.object.visible = this.on.has(p.layer);
  }

  get layers(): string[] {
    return LAYERS.map((l) => l.id).filter((id) => this.on.has(id));
  }

  setStyle(style: StyleSpec): void {
    this.style = style;
    this.glass.uniforms.opacity.value = style.opacity ?? 0.55;
    const body = this.parts.find((p) => p.layer === 'body')!;
    body.object.userData.off = style.body === 'none';
  }

  setMirror(on: boolean): void {
    this.root.scale.x = on ? -1 : 1;
  }

  update(f: StageFrame): void {
    if (this.radiiFor !== f.track) {
      this.radiiFor = f.track;
      this.unmeasured = SEGMENTS.map((_, i) => i);
      for (const s of f.track.samples) if (this.unmeasured.length) this.measure(s);
    } else if (this.unmeasured.length) this.measure(f.sample);
    this.floorY = floorOf(f.pos, f.vis);
    if (Number.isFinite(this.floorY)) this.grid.position.y = this.floorY;
    this.grid.visible = Number.isFinite(this.floorY);
    midInto(f.pos, 23, 24, this.scratch);
    this.hips.set(this.scratch[0], this.scratch[1], this.scratch[2]);
    if (seen(f.vis, 23, 24)) this.hipHeading = heading(f.pos, 24, 23);
    this.hull = convexHull(contactPoints(f.pos, f.vis, this.floorY));
    const m = COM(f, com) ? margin([com.x, com.z], this.hull) : -Infinity;
    this.balance = { inside: m >= 0, margin: Number.isFinite(m) ? m : Number.NaN };
    this.labels.length = 0;
    colourValues(f.track, f.track.index(f.t), this.style.colorBy, this.colours);
    for (const p of this.parts) if (this.on.has(p.layer)) p.update(f);
  }

  /** The thickness of every segment this pose is the first to show whole, from its length. */
  private measure(s: Sample): void {
    this.unmeasured = this.unmeasured.filter((i) => {
      const seg = SEGMENTS[i];
      if (!seen(s.vis, ...seg.from, ...seg.to)) return true;
      segmentEnds(s.pos, seg, v1, v2);
      this.radii[i] = segmentRadius(seg, v1.distanceTo(v2), this.massKg);
      return false;
    });
  }

  /** Green over the support area, orange outside it, plain when the feet are not seen. */
  get balanceColour(): Color {
    return Number.isNaN(this.balance.margin) ? COLORS.ink
      : this.balance.inside ? COLORS.good : COLORS.warn;
  }

  /** The three.js objects of a layer, for the metrics the registry gives it. */
  private build(id: LayerKind, metrics: Metric[]): Part[] {
    return BUILDERS[id](this, metrics).map((p) => ({ ...p, layer: id }));
  }

  // ---- what the builders read ----

  /** Joint colour: highlighted chain, the colour scale, or ink. */
  jointColour(f: StageFrame, j: number, out: Color): Color {
    const v = this.colours[j];
    if (!Number.isNaN(v)) return scaleColour(v, out);
    return out.copy(f.track.highlight.includes(j) ? COLORS.accent : COLORS.ink);
  }

  get target(): boolean {
    return this.style.target ?? true;
  }

  get segmentRadii(): readonly number[] {
    return this.radii;
  }

  get glassMaterial(): ShaderMaterial {
    return this.glass;
  }

  get detail(): number {
    return this.segs;
  }

  /** A pose `ms` earlier than f, into the stage's scratch buffers. */
  earlier(f: StageFrame, ms: number): { pos: Float32Array; vis: Float32Array } | null {
    if (f.t - ms < f.track.start) return null;
    f.track.sample(f.t - ms, this.scratch, this.scratchVis);
    return { pos: this.scratch, vis: this.scratchVis };
  }

  get buffer(): Float32Array {
    return this.bufs;
  }

  value(f: StageFrame, m: Metric, side: number): number | null {
    return f.track.value(m, f.sample, side);
  }

  /** Writes a metric's value at `key` (a joint, the centre of mass); two layers that draw the
   *  same value write it once. */
  label(key: string, m: Metric, v: number | null, p: Vector3): void {
    let l = this.labels.find((x) => x.key === key);
    if (!l) this.labels.push(l = { key, lines: [], estimate: false, at: p.clone() });
    // The number alone: an estimate's label carries its note (estimateNote: a model of an
    // assumed mass says so, with the mass) on a line of its own.
    const line = `${m.label} ${numberText(m, v)}`;
    if (!l.lines.includes(line)) l.lines.push(line);
    l.estimate ||= m.estimate !== false;
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as Material | Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.dispose();
      (o as InstancedMesh).dispose?.();
    });
    this.scene.clear();
  }
}

type Builder = (s: Stage, metrics: Metric[]) => Array<Omit<Part, 'layer'>>;

/** The plank flag of a kernel output: which angles apply. */
const plankOf = (f: StageFrame) => f.sample.out[at(S.PLANK)] > 0;
const com = new Vector3();
const COM = (f: StageFrame, out: Vector3): boolean => {
  const o = f.sample.out;
  out.set(o[at(S.COM_X)], -o[at(S.COM_Y)], -o[at(S.COM_Z)]);
  return Number.isFinite(out.x) && out.lengthSq() > 0;
};

const BUILDERS: Record<LayerKind, Builder> = {
  body(s) {
    const solid = SEGMENTS.map((g, i) => ({ g, i })).filter(({ g }) =>
      g.from[0] !== g.to[0] || g.from[1] !== g.to[1]);
    const tubes = new InstancedMesh(new CylinderGeometry(1, 1, 1, s.detail, 1, true),
      s.glassMaterial, solid.length);
    const balls = new InstancedMesh(new SphereGeometry(1, s.detail, Math.round(s.detail * 0.7)),
      s.glassMaterial, SEGMENTS.length * 2);
    tubes.renderOrder = balls.renderOrder = 2;
    const g = new Group();
    g.add(tubes, balls);
    const a = new Vector3();
    const b = new Vector3();
    return [{
      object: g,
      update(f) {
        g.children.forEach((c) => (c.visible = !g.userData.off));
        solid.forEach(({ g: seg, i }, k) => {
          segmentEnds(f.pos, seg, a, b);
          const ok = seen(f.vis, ...seg.from, ...seg.to);
          placeCylinder(tubes, k, a, b, ok ? s.segmentRadii[i] : 0);
        });
        SEGMENTS.forEach((seg, i) => {
          segmentEnds(f.pos, seg, a, b);
          const ok = seen(f.vis, ...seg.from, ...seg.to);
          placeBall(balls, i * 2, a, ok ? s.segmentRadii[i] : 0);
          placeBall(balls, i * 2 + 1, b, ok ? s.segmentRadii[i] : 0);
        });
        tubes.instanceMatrix.needsUpdate = balls.instanceMatrix.needsUpdate = true;
      },
    }];
  },

  skeleton(s) {
    const mat = new MeshLambertMaterial({ color: 0xffffff });
    const joints = new InstancedMesh(new SphereGeometry(1, s.detail, Math.round(s.detail * 0.7)),
      mat, LANDMARK_COUNT);
    const bones = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8, 1), mat.clone(),
      ALL_BONES.length);
    joints.renderOrder = bones.renderOrder = 1;
    const g = new Group();
    g.add(bones, joints);
    const a = new Vector3();
    const b = new Vector3();
    return [{
      object: g,
      update(f) {
        for (let j = 0; j < LANDMARK_COUNT; j++) {
          const lit = f.track.highlight.includes(j);
          placeBall(joints, j, point(f.pos, j, a), f.vis[j] >= SEEN ? JOINT_R * (lit ? 1.5 : 1) : 0);
          joints.setColorAt(j, s.jointColour(f, j, col));
        }
        ALL_BONES.forEach(([i, j], k) => {
          const ok = seen(f.vis, i, j);
          placeCylinder(bones, k, point(f.pos, i, a), point(f.pos, j, b), ok ? BONE_R : 0);
          const lit = f.track.highlight.includes(i) && f.track.highlight.includes(j);
          bones.setColorAt(k, lit ? COLORS.accent : COLORS.ink);
        });
        joints.instanceMatrix.needsUpdate = bones.instanceMatrix.needsUpdate = true;
        joints.instanceColor!.needsUpdate = bones.instanceColor!.needsUpdate = true;
      },
    }];
  },

  ghosts(s) {
    return Array.from({ length: GHOST_MAX }, (_, k) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(BONES.length * 6), 3));
      const lines = new LineSegments(g, new LineBasicMaterial({ color: COLORS.cool,
        transparent: true, opacity: 0.45 - k * 0.09, depthWrite: false }));
      return {
        object: lines,
        update(f: StageFrame) {
          const e = k < s.ghosts ? s.earlier(f, GHOST_MS * (k + 1)) : null;
          lines.visible = !!e;
          if (!e) return;
          const arr = g.getAttribute('position') as BufferAttribute;
          let n = 0;
          for (const [i, j] of BONES) {
            if (!seen(e.vis, i, j)) continue;
            for (let c = 0; c < 3; c++) {
              arr.array[n * 6 + c] = e.pos[i * 3 + c];
              arr.array[n * 6 + 3 + c] = e.pos[j * 3 + c];
            }
            n++;
          }
          g.setDrawRange(0, n * 2);
          arr.needsUpdate = true;
          g.computeBoundingSphere();
        },
      };
    });
  },

  trails(s, metrics) {
    const joints = [...new Set(metrics.flatMap((m) => (m.sided ? m.joints.slice(0, 2)
      : m.joints)))];
    return joints.map((j) => {
      const line = lineOf(TRAIL_N, COLORS.accent, 0.8);
      return {
        object: line,
        update(f: StageFrame) {
          const buf = s.buffer;
          let n = 0;
          for (let k = TRAIL_N - 1; k >= 0; k--) {
            const e = s.earlier(f, (TRAIL_MS * k) / (TRAIL_N - 1));
            if (!e || e.vis[j] < SEEN) continue;
            for (let c = 0; c < 3; c++) buf[n * 3 + c] = e.pos[j * 3 + c];
            n++;
          }
          setLine(line, buf, n);
        },
      };
    });
  },

  hits(s) {
    const pool = Array.from({ length: 4 }, () => {
      const flash = new Mesh(new SphereGeometry(1, 16, 12), new MeshBasicMaterial({
        color: COLORS.warn, transparent: true, blending: AdditiveBlending, depthWrite: false }));
      const ring = new Mesh(new RingGeometry(0.8, 1, 32), new MeshBasicMaterial({
        color: COLORS.accent, transparent: true, side: DoubleSide, depthWrite: false }));
      const force = arrow(COLORS.warn);
      const g = new Group();
      g.add(flash, ring, force);
      return { g, flash, ring, force };
    });
    const pad = new Mesh(new CylinderGeometry(0.12, 0.12, 0.05, 32), new MeshLambertMaterial({
      color: 0xdc2626, transparent: true, opacity: 0.55 }));
    const g = new Group();
    g.add(pad, ...pool.map((p) => p.g));
    const dir = new Vector3();
    return [{
      object: g,
      update(f) {
        const first = f.track.events[0];
        pad.visible = !!first && s.target && first.kind === 'hit';
        if (pad.visible) {
          dir.fromArray(first.dir);
          pad.position.fromArray(first.point).addScaledVector(dir, 0.08);
          pad.quaternion.setFromUnitVectors(UP, dir);
        }
        const live = f.track.activeHits(f.t, HIT_MS);
        pool.forEach((p, k) => {
          const h = live[k];
          p.g.visible = !!h;
          if (!h) return;
          dir.fromArray(h.hit.dir);
          p.g.position.fromArray(h.hit.point);
          const fade = 1 - h.age;
          p.flash.scale.setScalar(0.03 + 0.07 * h.age);
          (p.flash.material as MeshBasicMaterial).opacity = fade;
          p.ring.scale.setScalar(0.05 + 0.25 * h.age);
          p.ring.quaternion.setFromUnitVectors(v1.set(0, 0, 1), dir);
          (p.ring.material as MeshBasicMaterial).opacity = fade;
          p.force.visible = h.hit.force > 0;
          p.force.setDirection(dir);
          // 1 m of arrow per 500 N, at most 0.6 m.
          p.force.setLength(Math.min(0.6, 0.05 + h.hit.force / 500), 0.06, 0.035);
        });
      },
    }];
  },

  angles(s, metrics) {
    return metrics.flatMap((m) => [0, 1].map((side) => {
      const [, a, v, c] = ANGLES[m.angle! + side];
      const line = lineOf(ARC_N, COLORS.accent);
      return {
        object: line,
        update(f: StageFrame) {
          const ok = applies(m, plankOf(f)) && seen(f.vis, a, v, c)
            && arcInto(f.pos, a, v, c, ARC_R, s.buffer, ARC_N);
          setLine(line, s.buffer, ok ? ARC_N : 0);
        },
      };
    }));
  },

  segments(_s, metrics) {
    return metrics.map((m) => {
      const seg = SEGMENTS[m.slot! - OUT.KE];
      const a = arrow(COLORS.cool);
      const p = new Vector3();
      const q2 = new Vector3();
      const vel = new Vector3();
      return {
        object: a,
        update(f: StageFrame) {
          const out = f.sample.out;
          const ok = seen(f.vis, ...seg.from, ...seg.to);
          vel.set(0, 0, 0);
          if (ok) {
            segmentEnds(f.pos, seg, p, q2);
            p.lerp(q2, seg.comPct / 100);
            for (const j of [...seg.from, ...seg.to]) vel.add(v1.fromArray(velocityOf(out, j)));
            vel.multiplyScalar(1 / (seg.from.length + seg.to.length));
          }
          const speed = vel.length();
          a.visible = ok && speed > 0.3;
          if (!a.visible) return;
          a.position.copy(p);
          a.setDirection(vel.normalize());
          a.setLength(Math.max(0.08, speed * 0.1), 0.04, 0.025);
        },
      };
    });
  },

  com(s, metrics) {
    const ball = new Mesh(new SphereGeometry(0.045, 20, 14), new MeshLambertMaterial({
      color: COLORS.warn }));
    const plumb = lineOf(2, COLORS.warn, 0.7);
    const foot = new Mesh(new RingGeometry(0.03, 0.05, 24), new MeshBasicMaterial({
      color: COLORS.warn, side: DoubleSide }));
    foot.rotation.x = -Math.PI / 2;
    const g = new Group();
    g.add(ball, plumb, foot);
    const c = new Vector3();
    return [{
      object: g,
      update(f) {
        const ok = COM(f, c);
        g.visible = ok;
        if (!ok) return;
        ball.position.copy(c);
        const y = Number.isFinite(s.floorY) ? s.floorY : c.y - 1;
        s.buffer.set([c.x, c.y, c.z, c.x, y, c.z]);
        setLine(plumb, s.buffer, 2);
        foot.position.set(c.x, y + 0.002, c.z);
        (foot.material as MeshBasicMaterial).color.copy(s.balanceColour);
        for (const m of metrics) {
          const v = s.value(f, m, 0);
          if (v !== null && applies(m, plankOf(f))) s.label('com', m, v, c);
        }
      },
    }];
  },

  balance(s, metrics) {
    const support = lineOf(64, COLORS.good, 0.9, true);
    const sway = new Mesh(new RingGeometry(0.96, 1, 48), new MeshBasicMaterial({
      color: COLORS.cool, side: DoubleSide, transparent: true, opacity: 0.8 }));
    sway.rotation.x = -Math.PI / 2;
    const g = new Group();
    g.add(support, sway);
    const c = new Vector3();
    return [{
      object: g,
      update(f) {
        const { hull } = s;
        const y = s.floorY + 0.004;
        hull.slice(0, 64).forEach(([x, z], k) => s.buffer.set([x, y, z], k * 3));
        setLine(support, s.buffer, Math.min(64, hull.length));
        const ok = COM(f, c) && hull.length >= 3;
        (support.material as LineBasicMaterial).color.copy(s.balanceColour);
        const sigma = metrics.map((m) => s.value(f, m, 0)).find((v) => v !== null && v! > 0);
        sway.visible = ok && sigma !== undefined;
        if (sway.visible) {
          sway.position.set(c.x, y, c.z);
          // Two standard deviations: where the centre of mass spends about 95 % of its time.
          sway.scale.setScalar(Math.max(0.01, 2 * sigma!));
        }
      },
    }];
  },

  force(s, metrics) {
    return metrics.flatMap((m) => [0, 1].map((side) => {
      const j = m.joints[side];
      const vector = m.unit === 'N';
      const glyph: Object3D = vector ? arrow(COLORS.warn) : new Mesh(new SphereGeometry(1, 16, 12),
        new MeshBasicMaterial({ color: COLORS.accent, transparent: true, opacity: 0.45,
          depthWrite: false }));
      const p = new Vector3();
      return {
        object: glyph,
        update(f: StageFrame) {
          const v = s.value(f, m, side);
          const top = v === null ? 0 : scaleOf(f.track, m);
          glyph.visible = v !== null && v > 0 && top > 0 && f.vis[j] >= SEEN;
          if (!glyph.visible) return;
          const k = v! / top;
          point(f.pos, j, p);
          glyph.position.copy(p);
          if (vector) {
            const a = glyph as ArrowHelper;
            a.setDirection(v1.fromArray(velocityOf(f.sample.out, j)).normalize());
            a.setLength(0.08 + 0.4 * k, 0.06, 0.035);
          } else glyph.scale.setScalar(0.02 + 0.06 * Math.sqrt(k));
          s.label(`${j}`, m, v, p);
        },
      };
    }));
  },

  chain(s, metrics) {
    return metrics.filter((m) => m.joints.length === 4).map((m) => {
      const [ls, rs, lh, rh] = m.joints;
      const shoulders = lineOf(2, COLORS.accent);
      const hips = lineOf(2, COLORS.cool);
      const arc = lineOf(ARC_N, COLORS.warn);
      const g = new Group();
      g.add(shoulders, hips, arc);
      const mid = new Vector3();
      return {
        object: g,
        update(f: StageFrame) {
          g.visible = seen(f.vis, ls, rs, lh, rh);
          if (!g.visible) return;
          midInto(f.pos, lh, rh, s.buffer);
          mid.fromArray(s.buffer);
          const hw = dist3(f.pos, lh, rh) / 2 + 0.1;
          const ah = (heading(f.pos, rh, lh) * Math.PI) / 180;
          const as = (heading(f.pos, rs, ls) * Math.PI) / 180;
          const ends = (a: number, r: number) => [mid.x - r * Math.cos(a), mid.y, mid.z - r * Math.sin(a),
            mid.x + r * Math.cos(a), mid.y, mid.z + r * Math.sin(a)];
          setLine(hips, ends(ah, hw), 2);
          setLine(shoulders, ends(as, hw + 0.05), 2);
          let d = as - ah;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          for (let k = 0; k < ARC_N; k++) {
            const a = ah + (d * k) / (ARC_N - 1);
            s.buffer.set([mid.x + hw * Math.cos(a), mid.y, mid.z + hw * Math.sin(a)], k * 3);
          }
          setLine(arc, s.buffer, ARC_N);
          const v = s.value(f, m, 0);
          if (v !== null) s.label('trunk', m, v, mid);
        },
      };
    });
  },

  labels(s, metrics) {
    const g = new Group();
    const p = new Vector3();
    return [{
      object: g,
      update(f) {
        for (const m of metrics) {
          if (m.anchor !== 'joint' || !applies(m, plankOf(f))) continue;
          for (let side = 0; side < (m.sided ? 2 : 1); side++) {
            const v = s.value(f, m, side);
            const j = m.joints[side];
            if (v === null || f.vis[j] < SEEN) continue;
            s.label(`${j}`, m, v, point(f.pos, j, p));
          }
        }
      },
    }];
  },
};
