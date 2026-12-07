import { PerspectiveCamera, Spherical, Vector3, type WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Ring } from '../biomech/telemetry';
import { BONES, LANDMARK_COUNT, type PoseFrame } from '../vision/types';
import { clipOf, techniqueById, Track, type Sample } from './clip';
import { N3, SEEN } from './geometry';
import { defaultLayers, knownLayers } from './registry';
import { QUALITY, shared, type Shared } from './renderer';
import {
  CAMERA_PRESETS, DIST_RANGE, PITCH_RANGE, PRESET_VIEWS, SPEED_RANGE, type CameraPreset,
  type CameraState, type SkeletonSpec, type StyleSpec,
} from './spec';
import { HIT_MS, Stage } from './stage';

/**
 * One 3D skeleton on the page: a 2D canvas the shared renderer draws into, the camera and its
 * orbit (mouse, touch, pinch, keyboard), the timeline of a clip or the live track of a source,
 * the labels, the controls. createSkeletonView is what <boxer-skeleton>, the embed page, the
 * gallery, the laboratory and the training panel all mount.
 */

/** The scene's background: an x-ray lightbox in both themes. */
export const BACKGROUND = '#0b1120';
/** How often the view's data attributes and listeners hear of time and state (ms). */
export const NOTIFY_MS = 250;
/** Keyboard steps: degrees of orbit, the zoom factor. */
export const KEY_YAW = 15;
export const KEY_PITCH = 10;
export const KEY_ZOOM = 1.15;

export type ViewState = 'loading' | 'playing' | 'paused' | 'live' | 'lost' | 'error';

export interface ViewInfo {
  state: ViewState;
  /** Clip time (ms) from the clip's start, and its length. */
  time: number;
  duration: number;
  speed: number;
  loop: boolean;
  camera: CameraState;
  preset: CameraPreset | null;
  layers: string[];
}

export interface SkeletonView {
  readonly root: HTMLElement;
  readonly track: Track;
  readonly stage: Stage | null;
  info(): ViewInfo;
  play(): void;
  pause(): void;
  /** Moves to a clip time (ms from the start); pauses. */
  seek(ms: number): void;
  setSpeed(x: number): void;
  setLayers(ids: readonly string[]): void;
  setStyle(style: StyleSpec): void;
  setCamera(c: CameraPreset | CameraState): void;
  setMirror(on: boolean): void;
  /** Live mode: a frame from a source (the camera, the demo athlete). */
  push(frame: PoseFrame | null, t?: number): void;
  /** Called with the view's state at most every NOTIFY_MS, and at once on a user's change. */
  onChange(cb: (i: ViewInfo) => void): void;
  dispose(): void;
}

export interface ViewOptions {
  /** A live view: no clip, frames come through push(). */
  live?: boolean;
  massKg?: number;
  fetchJson?: (url: string) => Promise<unknown>;
  /** The loop and renderer; the page's shared one unless a test gives its own. */
  shared?: Shared;
  /** prefers-reduced-motion, unless a test says. */
  reducedMotion?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const BTN = 'glove inline-flex items-center justify-center rounded-lg bg-gray-800/90 px-3 '
  + 'text-sm font-semibold text-white hover:bg-gray-700 focus:ring-4 focus:ring-primary-300 '
  + 'focus:outline-none';

/** What the view is of, in Czech, for its accessible name. */
export function describe(spec: SkeletonSpec, track: Track): string {
  if (spec.label) return spec.label;
  const ids = spec.sequence?.length ? spec.sequence : spec.technique ? [spec.technique] : [];
  const names = ids.map((id) => techniqueById(id)?.name ?? id);
  const what = names.length ? names.join(', ') : spec.trace ? 'záznam pohybu'
    : spec.frames ? 'pohyb z dat' : 'pohyb';
  const hits = track.events.filter((e) => e.kind === 'hit').length;
  return `3D kostra v průhledném těle: ${what}. `
    + (hits ? `Zásahy: ${hits}, nejsilnější odhadem ${Math.round(Math.max(
      ...track.events.map((e) => e.force)))} N. ` : '')
    + 'Šipky otáčejí pohledem, plus a minus přibližují, mezerník spouští a zastavuje.';
}

/** The moment a still picture shows: the spec's share, else the first hit, else the middle. */
export function stillTime(track: Track, at?: number): number {
  if (at !== undefined) return track.start + at * track.duration;
  return track.events[0]?.t ?? track.start + track.duration / 2;
}

/** A camera state from a position around a target. */
export function cameraOf(pos: Vector3, target: Vector3): CameraState {
  const s = new Spherical().setFromVector3(pos.clone().sub(target));
  return { yaw: ((s.theta * 180) / Math.PI + 360) % 360, pitch: 90 - (s.phi * 180) / Math.PI,
    dist: s.radius };
}

/** The position of a camera state around a target. */
export function positionOf(c: CameraState, target: Vector3, out = new Vector3()): Vector3 {
  const phi = ((90 - clamp(c.pitch, PITCH_RANGE[0], PITCH_RANGE[1])) * Math.PI) / 180;
  const theta = (c.yaw * Math.PI) / 180;
  return out.setFromSphericalCoords(clamp(c.dist, DIST_RANGE[0], DIST_RANGE[1]), phi, theta)
    .add(target);
}

/** The camera a key turns to: arrows orbit, plus and minus zoom; null for any other key. */
export function keyCamera(key: string, c: CameraState): CameraState | null {
  switch (key) {
    case 'ArrowLeft': return { ...c, yaw: c.yaw - KEY_YAW };
    case 'ArrowRight': return { ...c, yaw: c.yaw + KEY_YAW };
    case 'ArrowUp': return { ...c, pitch: c.pitch + KEY_PITCH };
    case 'ArrowDown': return { ...c, pitch: c.pitch - KEY_PITCH };
    case '+':
    case '=': return { ...c, dist: c.dist / KEY_ZOOM };
    case '-': return { ...c, dist: c.dist * KEY_ZOOM };
    default: return null;
  }
}

const fmt = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

export async function createSkeletonView(host: HTMLElement, spec: SkeletonSpec,
  opts: ViewOptions = {}): Promise<SkeletonView> {
  const loop = opts.shared ?? shared();
  const controlsKind = spec.controls ?? 'compact';
  const still = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.createElement('div');
  root.className = 'relative h-full w-full overflow-hidden rounded-lg';
  root.style.background = BACKGROUND;
  root.dataset.testid = 'skeleton';
  root.dataset.state = 'loading';
  const canvas = document.createElement('canvas');
  canvas.className = 'block h-full w-full touch-none select-none';
  canvas.setAttribute('role', 'img');
  canvas.dataset.testid = 'skeleton-canvas';
  const labels = document.createElement('div');
  labels.className = 'pointer-events-none absolute inset-0';
  labels.setAttribute('aria-hidden', 'true');
  const notice = document.createElement('p');
  notice.className = 'absolute inset-x-2 top-2 rounded-lg bg-gray-900/90 px-3 py-2 text-sm '
    + 'text-white';
  notice.dataset.testid = 'skeleton-notice';
  notice.hidden = true;
  root.append(canvas, labels, notice);
  host.append(root);
  const ctx = canvas.getContext('2d')!;

  let track: Track;
  try {
    track = opts.live ? new Track({ live: true, name: 'live', massKg: opts.massKg })
      : await clipOf(spec, { fetchJson: opts.fetchJson, massKg: opts.massKg });
  } catch (e) {
    root.dataset.state = 'error';
    notice.hidden = false;
    notice.textContent = `Data se nepodařilo načíst: ${e instanceof Error ? e.message : String(e)}`;
    track = new Track({ name: 'empty' });
  }
  const use2d = spec.renderer === '2d' || !loop.gl;
  const quality = loop.quality ?? QUALITY.high;
  const layers = knownLayers(spec.layers ?? defaultLayers(opts.live ? 'lab' : 'embed'));
  const stage = new Stage({ layers, style: spec.style, detail: quality.detail,
    massKg: opts.massKg });
  canvas.setAttribute('aria-label', describe(spec, track));
  root.dataset.renderer = use2d ? '2d' : 'webgl';
  root.dataset.tier = quality.tier;
  root.dataset.hits = String(track.events.length);
  root.dataset.frames = String(track.samples.length);

  const camera = new PerspectiveCamera(35, 4 / 3, 0.05, 50);
  const target = new Vector3(0, -0.1, 0);
  const orbit = new OrbitControls(camera, canvas);
  orbit.target.copy(target);
  orbit.minDistance = DIST_RANGE[0];
  orbit.maxDistance = DIST_RANGE[1];
  orbit.enablePan = false;
  orbit.enabled = controlsKind !== 'none';
  if (controlsKind === 'none') canvas.style.pointerEvents = 'none';

  let preset: CameraPreset | null = null;
  let followYaw = 0;
  const pos = new Float32Array(N3);
  const vis = new Float32Array(LANDMARK_COUNT);
  const timing = new Ring();
  const intervals = new Ring();
  let state: ViewState = root.dataset.state === 'error' ? 'error' : opts.live ? 'live' : 'paused';
  let speed = clamp(spec.playback?.speed ?? 1, SPEED_RANGE[0], SPEED_RANGE[1]);
  const loopOn = spec.playback?.loop ?? true;
  let t = still || spec.playback?.autoplay === false ? stillTime(track, spec.playback?.at)
    : track.start;
  let last = 0;
  let dirty = true;
  let mirror = false;
  let onScreen = true;
  let pageVisible = !document.hidden;
  let disposed = false;
  let notified = -Infinity;
  let lastFrame = -Infinity;
  /** Live: wall time minus source time, and the gap between frames, both smoothed. */
  let offset = Number.NaN;
  let gap = 33;
  const listeners: Array<(i: ViewInfo) => void> = [];
  const ghosts = spec.playback?.ghosts;
  if (ghosts !== undefined) {
    stage.setLayers(ghosts > 0 ? [...new Set([...stage.layers, 'ghosts'])]
      : stage.layers.filter((l) => l !== 'ghosts'));
  }

  function setCamera(c: CameraPreset | CameraState): void {
    preset = typeof c === 'string' ? c : null;
    const view = typeof c === 'string' ? PRESET_VIEWS[c === 'follow' ? 'three-quarter' : c] : c;
    followYaw = view.yaw;
    positionOf(view, orbit.target, camera.position);
    orbit.update();
    dirty = true;
  }
  setCamera(spec.camera ?? 'three-quarter');
  orbit.addEventListener('start', () => {
    // A hand on the camera ends following.
    preset = null;
  });
  orbit.addEventListener('change', () => {
    dirty = true;
  });
  orbit.addEventListener('end', () => notify(true));

  // ---- controls ----
  const bar = document.createElement('div');
  bar.className = 'absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-2 bg-gray-950/80 p-2';
  bar.hidden = controlsKind === 'none';
  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = BTN;
  playBtn.dataset.testid = 'skeleton-play';
  const scrub = document.createElement('input');
  scrub.type = 'range';
  scrub.min = '0';
  scrub.step = '1';
  scrub.className = 'min-h-11 min-w-24 flex-1 cursor-pointer accent-primary-400';
  scrub.dataset.testid = 'skeleton-scrub';
  scrub.setAttribute('aria-label', 'Čas v záznamu');
  const clock = document.createElement('span');
  clock.className = 'digits text-sm text-white';
  clock.dataset.testid = 'skeleton-time';
  bar.append(playBtn, scrub, clock);
  if (controlsKind === 'full') {
    const speedSel = document.createElement('select');
    speedSel.className = `${BTN} appearance-none`;
    speedSel.dataset.testid = 'skeleton-speed';
    speedSel.setAttribute('aria-label', 'Rychlost přehrávání');
    speedSel.innerHTML = [0.1, 0.25, 0.5, 1, 1.5, 2].map((x) => `<option value="${x}"
      ${x === speed ? 'selected' : ''}>${x}×</option>`).join('');
    speedSel.addEventListener('change', () => {
      api.setSpeed(Number(speedSel.value));
      notify(true);
    });
    const camSel = document.createElement('select');
    camSel.className = `${BTN} appearance-none`;
    camSel.dataset.testid = 'skeleton-camera';
    camSel.setAttribute('aria-label', 'Pohled kamery');
    camSel.innerHTML = CAMERA_PRESETS.map((p) => `<option value="${p}">${PRESET_NAMES[p]}</option>`)
      .join('');
    camSel.addEventListener('change', () => {
      setCamera(camSel.value as CameraPreset);
      notify(true);
    });
    bar.append(speedSel, camSel);
  }
  // Live views have no timeline.
  scrub.hidden = clock.hidden = playBtn.hidden = !!opts.live;
  root.append(bar);
  if (controlsKind !== 'none') {
    root.tabIndex = 0;
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', '3D kostra: šipky otáčejí, plus a minus přibližují, '
      + 'mezerník spouští a zastavuje, Home vrací na začátek');
    root.className += ' focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-300';
  }
  playBtn.addEventListener('click', () => {
    if (state === 'playing') api.pause();
    else api.play();
    notify(true);
  });
  scrub.addEventListener('input', () => {
    api.seek(Number(scrub.value));
    notify(true);
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.target !== root) return;
    const next = keyCamera(e.key, cameraOf(camera.position, orbit.target));
    if (next) setCamera(next);
    else if (e.key === ' ') {
      if (state === 'playing') api.pause();
      else api.play();
    } else if (e.key === 'Home') api.seek(0);
    else return;
    e.preventDefault();
    notify(true);
  };
  root.addEventListener('keydown', onKey);

  // ---- size and visibility ----
  const resize = () => {
    const r = root.getBoundingClientRect();
    const dpr = Math.min(quality.dprCap, window.devicePixelRatio || 1) * loop.scale;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    camera.aspect = canvas.width / canvas.height;
    camera.updateProjectionMatrix();
    root.dataset.dpr = dpr.toFixed(2);
    dirty = true;
  };
  let scale = loop.scale;
  const ro = new ResizeObserver(resize);
  ro.observe(root);
  const io = new IntersectionObserver((es) => {
    onScreen = es[es.length - 1].isIntersecting;
    if (onScreen) loop.wake();
  });
  io.observe(root);
  const onVisibility = () => {
    pageVisible = !document.hidden;
    if (pageVisible) loop.wake();
  };
  document.addEventListener('visibilitychange', onVisibility);
  resize();

  function info(): ViewInfo {
    return { state, time: t - track.start, duration: track.duration, speed, loop: loopOn,
      camera: cameraOf(camera.position, orbit.target), preset, layers: stage.layers };
  }

  function notify(now = false): void {
    const at = performance.now();
    if (!now && at - notified < NOTIFY_MS) return;
    notified = at;
    const d = root.dataset;
    d.state = state;
    d.t = String(Math.round(t - track.start));
    d.layers = stage.layers.join(' ');
    d.frameMs = timing.timing().p95.toFixed(2);
    const iv = intervals.timing().p50;
    d.fps = iv > 0 ? (1000 / iv).toFixed(0) : '0';
    d.frames = String(track.samples.length);
    d.lifted = String(track.lifted);
    d.balance = stage.balance.inside ? 'inside' : 'outside';
    playBtn.textContent = state === 'playing' ? 'Pauza' : 'Přehrát';
    playBtn.setAttribute('aria-pressed', String(state === 'playing'));
    scrub.max = String(Math.round(track.duration));
    scrub.value = String(Math.round(t - track.start));
    scrub.setAttribute('aria-valuetext', fmt(t - track.start));
    clock.textContent = `${fmt(t - track.start)} / ${fmt(track.duration)}`;
    const i = info();
    for (const cb of listeners) cb(i);
  }

  function advance(now: number): void {
    if (opts.live) {
      // Drawn one frame behind the newest, so there is always a pose on each side to blend.
      t = clamp(now - offset - gap, track.start, track.end);
      return;
    }
    if (state !== 'playing') return;
    t += (now - (last || now)) * speed;
    if (t > track.end) {
      if (loopOn && track.duration > 0) t = track.start + ((t - track.start) % track.duration);
      else {
        t = track.end;
        state = 'paused';
        notify(true);
      }
    }
  }

  function placeLabels(): void {
    const spans = labels.children;
    stage.root.updateMatrixWorld();
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    stage.labels.forEach((l, k) => {
      let el = spans[k] as HTMLElement | undefined;
      if (!el) {
        el = document.createElement('span');
        el.className = 'absolute rounded bg-gray-900/85 px-1.5 text-sm whitespace-nowrap text-white';
        labels.append(el);
      }
      const p = stage.root.localToWorld(l.at.clone()).project(camera);
      el.hidden = p.z > 1;
      el.textContent = l.text;
      el.style.transform = `translate(${Math.round(((p.x + 1) / 2) * w + 8)}px, `
        + `${Math.round(((1 - p.y) / 2) * h - 10)}px)`;
    });
    for (let k = stage.labels.length; k < spans.length; k++) (spans[k] as HTMLElement).hidden = true;
  }

  let sample: Sample | null = null;
  /** The state a lost context interrupted, resumed when it is restored. */
  let before: ViewState = state;
  const view = {
    get active() {
      return !disposed && onScreen && pageVisible;
    },
    tick(now: number): boolean {
      if (scale !== loop.scale) {
        scale = loop.scale;
        resize();
      }
      intervals.push(now - (last || now));
      advance(now);
      last = now;
      const moving = state === 'playing' || (opts.live && now - lastFrame < 500);
      if (preset === 'follow') {
        const h = mirror ? -stage.hipHeading : stage.hipHeading;
        const c = cameraOf(camera.position, orbit.target);
        orbit.target.lerp(stage.hips, 0.1);
        positionOf({ ...c, yaw: followYaw - h }, orbit.target, camera.position);
        camera.lookAt(orbit.target);
      }
      if (!moving && !dirty && preset !== 'follow') {
        notify();
        return false;
      }
      dirty = false;
      sample = track.sample(t, pos, vis);
      if (sample) stage.update({ track, t, pos, vis, sample });
      notify();
      return true;
    },
    draw(gl: WebGLRenderer | null): void {
      const t0 = performance.now();
      const W = canvas.width;
      const H = canvas.height;
      if (gl && !use2d) {
        const size = loop.fit(W, H);
        gl.setViewport(0, 0, W, H);
        gl.setScissor(0, 0, W, H);
        gl.setScissorTest(true);
        gl.setClearColor(BACKGROUND, 1);
        gl.render(stage.scene, camera);
        ctx.drawImage(gl.domElement, 0, size.height - H, W, H, 0, 0, W, H);
      } else draw2d(ctx, W, H);
      placeLabels();
      timing.push(performance.now() - t0);
    },
    lost(on: boolean): void {
      if (on && state !== 'lost') before = state;
      state = on ? 'lost' : before;
      notice.hidden = !on;
      notice.textContent = on ? 'Grafika se obnovuje: prohlížeč odebral stránce WebGL. Kostra se '
        + 'vrátí sama.' : '';
      dirty = true;
      notify(true);
    },
  };

  /** The skeleton without WebGL: bones and joints projected by the same camera. */
  function draw2d(c: CanvasRenderingContext2D, W: number, H: number): void {
    c.fillStyle = BACKGROUND;
    c.fillRect(0, 0, W, H);
    stage.root.updateMatrixWorld();
    camera.updateMatrixWorld();
    const pts = Array.from({ length: LANDMARK_COUNT }, (_, j) => stage.root.localToWorld(
      new Vector3(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2])).project(camera));
    const px = (v: Vector3): [number, number] => [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H];
    c.lineWidth = Math.max(2, W / 200);
    c.strokeStyle = '#e5e7eb';
    c.beginPath();
    for (const [i, j] of BONES) {
      if (vis[i] < SEEN || vis[j] < SEEN) continue;
      c.moveTo(...px(pts[i]));
      c.lineTo(...px(pts[j]));
    }
    c.stroke();
    for (let j = 0; j < LANDMARK_COUNT; j++) {
      if (vis[j] < SEEN) continue;
      c.fillStyle = track.highlight.includes(j) ? '#d9f63f' : '#e5e7eb';
      c.beginPath();
      c.arc(...px(pts[j]), c.lineWidth * 1.6, 0, Math.PI * 2);
      c.fill();
    }
    for (const { hit, age } of track.activeHits(t, HIT_MS)) {
      const p = px(stage.root.localToWorld(new Vector3(...hit.point)).project(camera));
      c.strokeStyle = `rgba(249, 115, 22, ${1 - age})`;
      c.beginPath();
      c.arc(p[0], p[1], 6 + 40 * age, 0, Math.PI * 2);
      c.stroke();
    }
  }

  const api: SkeletonView = {
    root,
    track,
    stage,
    info,
    play() {
      if (opts.live || state === 'error') return;
      if (t >= track.end) t = track.start;
      state = 'playing';
      last = 0;
      loop.wake();
    },
    pause() {
      if (state === 'playing') state = 'paused';
      dirty = true;
    },
    seek(ms) {
      api.pause();
      t = clamp(track.start + ms, track.start, track.end);
      dirty = true;
      loop.wake();
      notify(true);
    },
    setSpeed(x) {
      speed = clamp(x, SPEED_RANGE[0], SPEED_RANGE[1]);
      notify(true);
    },
    setLayers(ids) {
      stage.setLayers(knownLayers(ids));
      dirty = true;
      loop.wake();
      // A view scrolled away draws nothing, but its state is read at once.
      notify(true);
    },
    setStyle(style) {
      stage.setStyle(style);
      dirty = true;
      loop.wake();
      notify(true);
    },
    setCamera(c) {
      setCamera(c);
      loop.wake();
      notify(true);
    },
    setMirror(on) {
      mirror = on;
      stage.setMirror(on);
      dirty = true;
    },
    push(frame, at = frame?.t ?? performance.now()) {
      const now = performance.now();
      if (track.push(frame, at)) {
        const off = now - at;
        offset = Number.isNaN(offset) || Math.abs(off - offset) > 500 ? off
          : offset + (off - offset) * 0.1;
        if (lastFrame > -Infinity) gap = clamp(gap + (now - lastFrame - gap) * 0.1, 10, 120);
        lastFrame = now;
        loop.wake();
      }
    },
    onChange(cb) {
      listeners.push(cb);
    },
    dispose() {
      disposed = true;
      loop.remove(view);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      root.removeEventListener('keydown', onKey);
      orbit.dispose();
      stage.dispose();
      root.remove();
    },
  };
  if (state === 'paused' && !still && spec.playback?.autoplay !== false) api.play();
  loop.add(view);
  notify(true);
  return api;
}

export const PRESET_NAMES: Record<CameraPreset, string> = {
  'three-quarter': 'Ze tří čtvrtin',
  front: 'Zepředu',
  side: 'Z boku',
  top: 'Shora',
  follow: 'Sledovat boky',
};

