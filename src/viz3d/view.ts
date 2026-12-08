import { PerspectiveCamera, Spherical, Vector3, type WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Ring } from '../biomech/telemetry';
import { BONES, LANDMARK_COUNT, type PoseFrame } from '../vision/types';
import { clipOf, techniqueById, Track, type Sample } from './clip';
import { estimateNote } from './common';
import { N3, SEEN } from './geometry';
import { placeBoxes } from './labels';
import { defaultLayers, knownLayers } from './registry';
import { QUALITY, shared, type Shared } from './renderer';
import {
  CAMERA_PRESETS, DIST_RANGE, PITCH_RANGE, PRESET_VIEWS, SPEED_RANGE, type CameraPreset,
  type CameraState, GHOST_MAX, type SkeletonSpec, type StyleSpec,
} from './spec';
import { COLORS, HIT_MS, Stage } from './stage';

/**
 * One 3D skeleton on the page: a 2D canvas the shared renderer draws into, the camera and its
 * orbit (mouse, touch, pinch, keyboard), the timeline of a clip or the live track of a source,
 * the labels, the controls. createSkeletonView is what <boxer-skeleton>, the embed page, the
 * gallery, the laboratory and the training panel all mount.
 */

/** What a page that brings its own clip needs, in the one chunk that holds three.js. */
export { clipOf, motionTrack } from './clip';
export { shared } from './renderer';
export { xrButton, xrModes } from './xr-button';

/** The scene's background: an x-ray lightbox in both themes. */
export const BACKGROUND = '#0b1120';
/** How often the view's data attributes and listeners hear of time and state (ms). */
export const NOTIFY_MS = 250;
/** Keyboard steps: degrees of orbit, the zoom factor. */
export const KEY_YAW = 15;
export const KEY_PITCH = 10;
export const KEY_ZOOM = 1.15;

/** The immersive sessions of WebXR the skeleton can be shown in. */
export type XrMode = 'immersive-vr' | 'immersive-ar';

export type ViewState = 'playing' | 'paused' | 'live' | 'lost' | 'error';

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
  readonly stage: Stage;
  /** Why there is nothing to see (the data did not load, the drawing broke), or null. */
  readonly error: string | null;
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
  /** Live mode: a frame from a source (the camera, the demo athlete), its time, and the pose
   *  before the source's filter when it has one. */
  push(frame: PoseFrame | null, t?: number, raw?: PoseFrame | null): void;
  /** Called with the view's state at most every NOTIFY_MS, and at once on a user's change. */
  onChange(cb: (i: ViewInfo) => void): void;
  /** Shows this skeleton in VR or AR through the page's one renderer; resolves when the session
   *  runs. Its code (src/viz3d/immersive.ts) loads now, not with the view. */
  enterXr(mode: XrMode): Promise<void>;
  /** Whether this view can be shown in VR or AR: it draws with WebGL and is still on the page. A
   *  2D view, or a page without WebGL, is never offered a session. */
  xrReady(): boolean;
  dispose(): void;
}

export interface ViewOptions {
  /** A live view: no clip, frames come through push(). */
  live?: boolean;
  massKg?: number;
  /** What plays, built by the page itself, in place of the spec's own data. */
  track?: Track;
  /** false: the page has its own buttons; turning and the keyboard stay. */
  bar?: boolean;
  /** A live source is the synthetic athlete, not a person. */
  synthetic?: boolean;
  fetchJson?: (url: string) => Promise<unknown>;
  /** The loop and renderer; the page's shared one unless a test gives its own. */
  shared?: Shared;
  /** prefers-reduced-motion, unless a test says. */
  reducedMotion?: boolean;
}

/** Why a view is not shown in VR: it draws in 2D, or the page has no WebGL. */
export const XR_REFUSED = 'tato kostra se kreslí bez WebGL, proto ji nejde ukázat ve VR';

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
      ...track.events.map((e) => e.force)))} N (${estimateNote(track)}). ` : '')
    + 'Šipky otáčejí pohledem, plus a minus přibližují, mezerník spouští a zastavuje.';
}

/** What the picture is not, in Czech, shown under it: guessed depth, a cut recording, no WebGL. */
export function notesOf(track: Pick<Track, 'lifted' | 'dropped' | 'samples'>,
  flat: boolean): string {
  return [
    track.lifted ? 'Zdroj nedává prostorové souřadnice: hloubka je jen odhad z obrazu.' : '',
    track.dropped ? `Záznam je delší: ukazuje se prvních ${track.samples.length} snímků, dalších ${
      track.dropped} chybí.` : '',
    flat ? 'Kreslí se bez WebGL, jen kosti, klouby a zásahy; ostatní vrstvy se neukážou.' : '',
  ].filter(Boolean).join(' ');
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

const LOST = 'Grafika se obnovuje: prohlížeč odebral stránce WebGL. Kostra se vrátí sama.';
/** Text in a line that is hidden when empty; untouched when the same, so it is announced once. */
function say(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
  el.hidden = !text;
}
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
const fmt = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

export async function createSkeletonView(host: HTMLElement, spec: SkeletonSpec,
  opts: ViewOptions = {}): Promise<SkeletonView> {
  const loop = opts.shared ?? shared();
  const controlsKind = spec.controls ?? 'compact';
  const still = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.createElement('div');
  root.className = 'flex h-full w-full flex-col overflow-hidden rounded-lg';
  root.style.background = BACKGROUND;
  root.dataset.testid = 'skeleton';
  // The picture, and under it what it is not and the controls: nothing covers the feet.
  const box = document.createElement('div');
  box.className = 'relative min-h-0 flex-1';
  const canvas = document.createElement('canvas');
  canvas.className = 'absolute inset-0 block h-full w-full select-none';
  canvas.setAttribute('role', 'img');
  canvas.dataset.testid = 'skeleton-canvas';
  const labels = document.createElement('div');
  labels.className = 'pointer-events-none absolute inset-0';
  labels.setAttribute('aria-hidden', 'true');
  const notice = document.createElement('p');
  notice.className = 'absolute inset-x-2 top-2 rounded-lg bg-gray-900/90 px-3 py-2 text-sm '
    + 'text-white';
  notice.dataset.testid = 'skeleton-notice';
  notice.setAttribute('role', 'status');
  const note = document.createElement('p');
  note.className = 'px-2 py-1 text-sm text-gray-300';
  note.dataset.testid = 'skeleton-note';
  box.append(canvas, labels, notice);
  root.append(box, note);
  const ctx = canvas.getContext('2d')!;

  let track: Track;
  let failure: string | null = null;
  // A page of cards mounts them all at once: one task each, so a tap or a scroll gets in between.
  await new Promise((next) => setTimeout(next));
  try {
    track = opts.live ? new Track({ live: true, name: 'live', massKg: opts.massKg,
      synthetic: opts.synthetic })
      : opts.track ?? await clipOf(spec, { fetchJson: opts.fetchJson, massKg: opts.massKg });
  } catch (e) {
    failure = `Data se nepodařilo načíst: ${messageOf(e)}`;
    track = new Track({ name: 'empty' });
  }
  // Only now on the page: a view that still loads never stands next to the one it replaces.
  host.append(root);
  const use2d = spec.renderer === '2d' || !loop.gl;
  const quality = loop.quality ?? QUALITY.high;
  const stage = new Stage({
    layers: knownLayers(spec.layers ?? defaultLayers(opts.live ? 'lab' : 'embed')),
    style: spec.style, detail: quality.detail, massKg: opts.massKg });
  canvas.setAttribute('aria-label', describe(spec, track));
  root.dataset.renderer = use2d ? '2d' : 'webgl';
  root.dataset.tier = quality.tier;

  const camera = new PerspectiveCamera(35, 4 / 3, 0.05, 50);
  const target = new Vector3(0, -0.1, 0);
  const orbit = new OrbitControls(camera, canvas);
  orbit.target.copy(target);
  orbit.minDistance = DIST_RANGE[0];
  orbit.maxDistance = DIST_RANGE[1];
  orbit.enablePan = false;
  // A finger moving up or down scrolls the page; sideways (or two fingers) it turns the body.
  canvas.style.touchAction = 'pan-y';
  // The wheel scrolls the page too, until Ctrl is held or the skeleton was clicked or focused.
  box.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && document.activeElement !== root) e.stopPropagation();
  }, { capture: true, passive: true });
  orbit.enabled = controlsKind !== 'none';
  if (controlsKind === 'none') canvas.style.pointerEvents = 'none';

  let preset: CameraPreset | null = null;
  let followYaw = 0;
  const pos = new Float32Array(N3);
  const vis = new Float32Array(LANDMARK_COUNT);
  const timing = new Ring();
  const intervals = new Ring();
  let state: ViewState = opts.live ? 'live' : 'paused';
  /** The shared context is lost: the state goes on underneath, drawn in 2D. */
  let lost = !use2d && loop.isLost;
  let broken = false;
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
    stage.ghosts = ghosts || GHOST_MAX;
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
  let held = false;
  orbit.addEventListener('start', () => {
    held = true;
  });
  orbit.addEventListener('change', () => {
    dirty = true;
    // A hand that turned the camera ends following; one that only scrolled past does not.
    if (held) preset = null;
  });
  orbit.addEventListener('end', () => {
    held = false;
    notify(true);
  });

  // ---- controls ----
  const bar = document.createElement('div');
  bar.className = 'flex flex-wrap items-center gap-2 bg-gray-950 p-2';
  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = BTN;
  playBtn.dataset.testid = 'skeleton-play';
  const scrub = document.createElement('input');
  scrub.type = 'range';
  scrub.min = '0';
  scrub.step = '1';
  scrub.className = 'min-h-11 min-w-16 flex-1 cursor-pointer accent-primary-400';
  scrub.dataset.testid = 'skeleton-scrub';
  scrub.setAttribute('aria-label', 'Čas v záznamu');
  const clock = document.createElement('span');
  // A narrow frame has no room for the clock; the slider says the time to a screen reader.
  clock.className = 'digits hidden text-sm text-white sm:inline';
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
  // A picture without controls has none in the page either: it may stand inside a link.
  if (controlsKind !== 'none' && opts.bar !== false) root.append(bar);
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
  });
  scrub.addEventListener('input', () => api.seek(Number(scrub.value)));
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
    const r = box.getBoundingClientRect();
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
  ro.observe(box);
  const io = new IntersectionObserver((es) => {
    onScreen = es[es.length - 1].isIntersecting;
    // Time out of sight is not playback.
    last = 0;
    if (onScreen) loop.wake();
  });
  io.observe(box);
  const onVisibility = () => {
    pageVisible = !document.hidden;
    last = 0;
    if (pageVisible) loop.wake();
  };
  document.addEventListener('visibilitychange', onVisibility);
  // A theme switch retints the accent (src/viz3d/stage.ts, whose listener runs first): draw it
  // again, and say the new accent.
  const onTheme = () => {
    dirty = true;
    loop.wake();
    notify(true);
  };
  window.addEventListener('boxer-theme', onTheme);
  resize();

  const shown = (): ViewState => (failure !== null ? 'error' : lost ? 'lost' : state);

  function info(): ViewInfo {
    return { state: shown(), time: t - track.start, duration: track.duration, speed, loop: loopOn,
      camera: cameraOf(camera.position, orbit.target), preset, layers: stage.layers };
  }

  function notify(now = false): void {
    const at = performance.now();
    if (!now && at - notified < NOTIFY_MS) return;
    notified = at;
    const d = root.dataset;
    d.state = shown();
    d.t = String(Math.round(t - track.start));
    d.layers = stage.layers.join(' ');
    d.frameMs = timing.timing().p95.toFixed(2);
    const iv = intervals.timing().p50;
    d.fps = iv > 0 ? (1000 / iv).toFixed(0) : '0';
    d.frames = String(track.samples.length);
    d.hits = String(track.events.length);
    d.lifted = String(track.lifted);
    d.balance = stage.balance.inside ? 'inside' : 'outside';
    d.accent = `#${COLORS.accent.getHexString()}`;
    playBtn.textContent = state === 'playing' ? 'Pauza' : 'Přehrát';
    say(notice, failure ?? (lost ? LOST : ''));
    say(note, controlsKind === 'none' ? '' : notesOf(track, use2d));
    scrub.max = String(Math.round(track.duration));
    scrub.value = String(Math.round(t - track.start));
    scrub.setAttribute('aria-valuetext', fmt(t - track.start));
    clock.textContent = `${fmt(t - track.start)} / ${fmt(track.duration)}`;
    const i = info();
    for (const cb of listeners) {
      try {
        cb(i);
      } catch (e) {
        // A listener's fault is the page's to hear of, not the picture's to stop for.
        reportError(e);
      }
    }
  }

  function advance(now: number): void {
    if (opts.live) {
      if (!track.samples.length) return;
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

  /** The side each label stood on in the last frame. */
  const sides = new Map<string, 1 | -1>();

  function placeLabels(): void {
    if (!stage.labels.length && !labels.childElementCount) return;
    stage.root.updateMatrixWorld();
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const shown = stage.labels.map((l) => ({ l,
      p: stage.root.localToWorld(l.at.clone()).project(camera) }))
      .filter(({ p }) => p.z <= 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1);
    while (labels.childElementCount < shown.length) {
      const el = document.createElement('span');
      el.className = 'absolute top-0 left-0 rounded bg-gray-900/85 px-1.5 py-0.5 text-sm '
        + 'leading-tight whitespace-pre text-white';
      el.dataset.testid = 'skeleton-label';
      labels.append(el);
    }
    const spans = [...labels.children] as HTMLElement[];
    spans.forEach((el, k) => {
      el.hidden = k >= shown.length;
      if (el.hidden) return;
      const { lines, estimate } = shown[k].l;
      el.textContent = [...lines, ...(estimate ? [estimateNote(track)] : [])].join('\n');
    });
    const places = placeBoxes(shown.map(({ p }, k) => ({ x: ((p.x + 1) / 2) * w,
      y: ((1 - p.y) / 2) * h, w: spans[k].offsetWidth, h: spans[k].offsetHeight })), w, h,
    shown.map(({ l }) => sides.get(l.key)));
    // A line ties a box to its joint: the next free place may be a little away.
    ctx.save();
    ctx.scale(canvas.width / w, canvas.height / h);
    ctx.strokeStyle = 'rgba(229, 231, 235, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    places.forEach((at, k) => {
      const el = spans[k];
      el.hidden = !at;
      if (!at) return;
      sides.set(shown[k].l.key, at.side);
      el.style.transform = `translate(${at.left}px, ${at.top}px)`;
      const { p } = shown[k];
      ctx.moveTo(((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h);
      ctx.lineTo(at.side > 0 ? at.left : at.left + el.clientWidth, at.top + el.clientHeight / 2);
    });
    ctx.stroke();
    ctx.restore();
  }

  let sample: Sample | null = null;
  const view = {
    get active() {
      return !disposed && !broken && onScreen && pageVisible;
    },
    tick(now: number): boolean {
      if (scale !== loop.scale) {
        scale = loop.scale;
        resize();
      }
      if (last) intervals.push(now - last);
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
      lost = on && !use2d;
      dirty = true;
      notify(true);
    },
    failed(e: unknown): void {
      broken = true;
      failure = `Kreslení selhalo: ${messageOf(e)}`;
      notify(true);
    },
  };

  /** The skeleton without WebGL: bones and joints projected by the same camera. */
  function draw2d(c: CanvasRenderingContext2D, W: number, H: number): void {
    c.fillStyle = BACKGROUND;
    c.fillRect(0, 0, W, H);
    const on = stage.layers;
    stage.root.updateMatrixWorld();
    camera.updateMatrixWorld();
    const pts = Array.from({ length: LANDMARK_COUNT }, (_, j) => stage.root.localToWorld(
      new Vector3(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2])).project(camera));
    const px = (v: Vector3): [number, number] => [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H];
    c.lineWidth = Math.max(2, W / 200);
    c.strokeStyle = '#e5e7eb';
    c.beginPath();
    for (const [i, j] of on.includes('skeleton') ? BONES : []) {
      if (vis[i] < SEEN || vis[j] < SEEN) continue;
      c.moveTo(...px(pts[i]));
      c.lineTo(...px(pts[j]));
    }
    c.stroke();
    for (let j = 0; j < LANDMARK_COUNT; j++) {
      if (vis[j] < SEEN || !on.includes('skeleton')) continue;
      c.fillStyle = track.highlight.includes(j) ? `#${COLORS.accent.getHexString()}` : '#e5e7eb';
      c.beginPath();
      c.arc(...px(pts[j]), c.lineWidth * 1.6, 0, Math.PI * 2);
      c.fill();
    }
    for (const { hit, age } of on.includes('hits') ? track.activeHits(t, HIT_MS) : []) {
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
    get error() {
      return failure;
    },
    info,
    play() {
      if (opts.live || failure !== null) return;
      if (t >= track.end) t = track.start;
      state = 'playing';
      last = 0;
      loop.wake();
      notify(true);
    },
    pause() {
      if (state === 'playing') state = 'paused';
      dirty = true;
      notify(true);
    },
    seek(ms) {
      if (state === 'playing') state = 'paused';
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
    push(frame, at = frame?.t ?? performance.now(), raw = frame) {
      const now = performance.now();
      const guessed = track.lifted;
      if (track.push(frame, at, raw)) {
        const off = now - at;
        offset = Number.isNaN(offset) || Math.abs(off - offset) > 500 ? off
          : offset + (off - offset) * 0.1;
        if (lastFrame > -Infinity) gap = clamp(gap + (now - lastFrame - gap) * 0.1, 10, 120);
        lastFrame = now;
        loop.wake();
        // Scrolled away it is not drawn, but its values and what it says of itself go on.
        if (opts.live) advance(now);
        notify(track.lifted !== guessed);
      }
    },
    onChange(cb) {
      listeners.push(cb);
    },
    xrReady: () => !use2d && !!loop.gl && !disposed,
    async enterXr(mode) {
      if (!api.xrReady()) throw new Error(XR_REFUSED);
      const { startXr } = await import('./immersive');
      // Time goes on from the session's first frame, not from the page's last.
      last = 0;
      await startXr({ mode, gl: loop.gl!, loop, stage, root, view: api, background: BACKGROUND,
        step(now) {
          advance(now);
          last = now;
          sample = track.sample(t, pos, vis);
          if (sample) stage.update({ track, t, pos, vis, sample });
          notify();
        },
        ended() {
          last = 0;
          dirty = true;
          notify(true);
        } });
    },
    dispose() {
      disposed = true;
      loop.remove(view);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('boxer-theme', onTheme);
      root.removeEventListener('keydown', onKey);
      orbit.dispose();
      stage.dispose();
      root.remove();
    },
  };
  loop.add(view);
  if (!still && spec.playback?.autoplay !== false) api.play();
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

