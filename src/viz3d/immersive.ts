// Only what the renderer and the stage already bring: a class used here alone would be bundled
// into the shared three.js chunk every page with a skeleton loads (the build's tree-shaking
// keeps a module whole for every chunk that uses it).
import {
  BufferAttribute, BufferGeometry, DoubleSide, Group, Line, LineBasicMaterial, Mesh,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Texture, Vector3, type Object3D,
  type WebGLRenderer,
} from 'three';
import { currentTheme } from '../theme/dom';
import { DEFAULT_THEME, themeById } from '../theme/themes';
import { t } from '../i18n/t';
import { BTN, esc } from '../ui/dom';
import { estimateNote } from './common';
import type { Stage } from './stage';
import type { SkeletonView, XrMode } from './view';

/**
 * The skeleton in VR (and, where the device offers it, AR): the page's one renderer switched into
 * a WebXR session, drawing the same stage the view draws, from the same clip. The person stands
 * next to the body at its true size, walks around it, and the controllers play, pause, scrub and
 * slow it down; the values of the joints float beside them. Loaded on the click that asks for it.
 */

/** Where the person starts: this far in front of the skeleton's hips (m), facing it. */
export const STAND_M = 1.3;
/** The height of a line of text beside a joint (m): readable at arm's length. */
export const LINE_M = 0.03;
/** How far beside its joint a value floats (m). */
export const LABEL_GAP_M = 0.06;
/** A thumbstick inside this does nothing. */
export const DEAD_ZONE = 0.2;
/** Scrubbing: clip milliseconds per second of real time, the stick fully over. */
export const SCRUB_MS_PER_S = 1000;
/** The speeds the grip steps through, slower each time, then back to real time. */
export const SPEEDS = [1, 0.5, 0.25] as const;
/** The floor below the hips (m) while no foot has been seen. */
export const FLOOR_GUESS_M = 0.95;
/** Canvas pixels of a line of floating text. */
const LINE_PX = 64;

/** What one controller asks for in a frame (the xr-standard gamepad mapping). */
export interface Pad {
  trigger: boolean;
  squeeze: boolean;
  /** B or Y. */
  exit: boolean;
  /** The thumbstick sideways, -1..1, 0 inside the dead zone. */
  stick: number;
}

export const IDLE: Pad = { trigger: false, squeeze: false, exit: false, stick: 0 };

/** A controller's gamepad as a Pad: buttons 0 trigger, 1 grip, 5 B/Y; axis 2 the stick (a
 *  gamepad with only two axes has its stick there). */
export function padOf(g: Pick<Gamepad, 'buttons' | 'axes'> | null | undefined): Pad {
  if (!g) return IDLE;
  const on = (i: number) => g.buttons[i]?.pressed === true;
  const x = g.axes.length >= 4 ? g.axes[2] : g.axes[0] ?? 0;
  return { trigger: on(0), squeeze: on(1), exit: on(5), stick: Math.abs(x) >= DEAD_ZONE ? x : 0 };
}

export type XrAction = { kind: 'toggle' } | { kind: 'slower' } | { kind: 'exit' }
  | { kind: 'scrub'; ms: number };

/** What a controller asks for between two frames `dtMs` apart: a press acts once, when it goes
 *  down; the stick moves time for as long as it is held over. */
export function actionsOf(was: Pad, now: Pad, dtMs: number): XrAction[] {
  const out: XrAction[] = [];
  if (now.trigger && !was.trigger) out.push({ kind: 'toggle' });
  if (now.squeeze && !was.squeeze) out.push({ kind: 'slower' });
  if (now.exit && !was.exit) out.push({ kind: 'exit' });
  if (now.stick) out.push({ kind: 'scrub', ms: (now.stick * SCRUB_MS_PER_S * dtMs) / 1000 });
  return out;
}

/** The fractions a speed is written with, by its denominator. */
const VULGAR: Record<number, string> = { 2: '½', 3: '⅓', 4: '¼', 5: '⅕', 8: '⅛' };

/** A speed as the person reads it: 1×, ½×, ¼× (a decimal comma where no fraction fits). */
export function speedText(s: number): string {
  if (Number.isInteger(s)) return `${s}×`;
  const d = Math.round(1 / s);
  if (Math.abs(d * s - 1) < 1e-9 && VULGAR[d]) return `${VULGAR[d]}×`;
  return `${String(s).replace('.', ',')}×`;
}

/** The speeds the grip steps through, as written: "1×, ½×, ¼×". */
export const speedsText = (): string => SPEEDS.map(speedText).join(', ');

/** A distance in metres, with the Czech decimal comma: "1,3 m". */
export const metres = (m: number): string => `${String(m).replace('.', ',')} m`;

/** The next slower speed, or real time again after the slowest. */
export const nextSpeed = (s: number): number => SPEEDS.find((x) => x < s - 1e-9) ?? SPEEDS[0];

type Playback = Pick<SkeletonView, 'info' | 'play' | 'pause' | 'seek' | 'setSpeed'>;

/** Does what a controller asked of the view; `exit` ends the session. */
export function apply(a: XrAction, view: Playback, exit: () => void): void {
  const i = view.info();
  if (a.kind === 'toggle' && i.state === 'playing') view.pause();
  else if (a.kind === 'toggle') view.play();
  else if (a.kind === 'slower') view.setSpeed(nextSpeed(i.speed));
  else if (a.kind === 'scrub') view.seek(Math.min(i.duration, Math.max(0, i.time + a.ms)));
  else exit();
}

/** One frame of the controllers, `dtMs` after the last: each source's new pad against the one
 *  it had (`pads`, by hand, updated), and what it asks applied to the view. */
export function drive(pads: Map<string, Pad>, sources: Iterable<{ handedness: string;
  gamepad?: Pick<Gamepad, 'buttons' | 'axes'> | null }>, dtMs: number, view: Playback,
  exit: () => void): void {
  for (const s of sources) {
    const p = padOf(s.gamepad);
    for (const a of actionsOf(pads.get(s.handedness) ?? IDLE, p, dtMs)) apply(a, view, exit);
    pads.set(s.handedness, p);
  }
}

/** The person's place: a group that holds the XR camera and the controllers, standing on the
 *  skeleton's floor STAND_M in front of its hips, so real floor and drawn floor are one. */
export function buildRig(stage: Stage, hands: readonly Object3D[]): { rig: Group;
  camera: PerspectiveCamera } {
  const rig = new Group();
  const camera = new PerspectiveCamera(70, 1, 0.05, 50);
  rig.add(camera, ...hands);
  const hips = stage.root.localToWorld(stage.hips.clone());
  const floor = Number.isFinite(stage.floorY) ? stage.floorY : hips.y - FLOOR_GUESS_M;
  rig.position.set(hips.x, floor, hips.z + STAND_M);
  return { rig, camera };
}

/** A ray along a controller, so the person sees where their hands are: in the theme's skeleton
 *  accent (the registry's, src/theme/themes.ts). */
export function ray(color: string = themeById(DEFAULT_THEME)!.skeleton.accent): Line {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 0, 0, -0.4]), 3));
  return new Line(g, new LineBasicMaterial({ color }));
}

type CanvasLike = { width: number; height: number; getContext(k: '2d'): CanvasRenderingContext2D
  | null };

interface Floating { plane: Mesh<PlaneGeometry, MeshBasicMaterial>; text: string;
  canvas: CanvasLike; texture: Texture }

/** Text that floats in the room, turned to whoever looks: one plane per label, redrawn only
 *  when its text changes. */
export class FloatingText {
  readonly group = new Group();
  private readonly items = new Map<string, Floating>();

  constructor(private readonly makeCanvas: () => CanvasLike = () =>
    document.createElement('canvas')) {}

  /** Shows `text` under `key` at `at`, its near edge `gap` metres to the right of the point as
   *  seen from `eye`. Returns its plane. */
  put(key: string, text: string, at: Vector3, eye: Vector3, gap = LABEL_GAP_M): Mesh {
    let f = this.items.get(key);
    if (!f) {
      const canvas = this.makeCanvas();
      const texture = new Texture(canvas as HTMLCanvasElement);
      const plane = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texture,
        depthTest: false, transparent: true, side: DoubleSide }));
      plane.renderOrder = 10;
      f = { plane, text: '', canvas, texture };
      this.items.set(key, f);
      this.group.add(plane);
    }
    if (f.text !== text) this.draw(f, text);
    f.plane.visible = true;
    // To the right of the joint as the person sees it, whichever side they walked to.
    const right = new Vector3().subVectors(eye, at).cross(new Vector3(0, 1, 0)).setY(0)
      .normalize().negate();
    f.plane.position.copy(at).addScaledVector(right, gap + f.plane.scale.x / 2);
    f.plane.lookAt(eye);
    return f.plane;
  }

  /** Hides every text whose key is not in `keep`; how many are shown. */
  keep(keep: ReadonlySet<string>): number {
    for (const [k, f] of this.items) f.plane.visible = keep.has(k);
    return keep.size;
  }

  private draw(f: Floating, text: string): void {
    f.text = text;
    const lines = text.split('\n');
    const width = Math.max(...lines.map((l) => l.length)) * LINE_PX * 0.55 + LINE_PX / 2;
    f.canvas.width = Math.ceil(width);
    f.canvas.height = lines.length * LINE_PX + LINE_PX / 4;
    const c = f.canvas.getContext('2d');
    if (c) {
      c.fillStyle = 'rgba(17, 24, 39, 0.88)';
      c.fillRect(0, 0, f.canvas.width, f.canvas.height);
      c.fillStyle = '#ffffff';
      c.font = `${LINE_PX * 0.7}px system-ui, sans-serif`;
      c.textBaseline = 'middle';
      lines.forEach((l, i) => c.fillText(l, LINE_PX / 4, LINE_PX * (i + 0.6)));
    }
    f.texture.needsUpdate = true;
    const h = (f.canvas.height / LINE_PX) * LINE_M;
    f.plane.scale.set((h * f.canvas.width) / f.canvas.height, h, 1);
  }

  dispose(): void {
    for (const f of this.items.values()) {
      f.texture.dispose();
      f.plane.material.dispose();
      f.plane.geometry.dispose();
    }
    this.items.clear();
    this.group.removeFromParent();
  }
}

/** The text that hangs beside the skeleton: how to use the controllers, and that its forces are
 *  a model's estimate. */
export function guideText(note: string): string {
  return t('xr.guide', { speeds: speedsText(), note });
}

/** The labels of the stage's joints, beside them in the room; how many are shown. */
export function placeLabels(text: FloatingText, stage: Stage, eye: Vector3, note: string): number {
  stage.root.updateMatrixWorld();
  const shown = new Set<string>();
  for (const l of stage.labels) {
    text.put(l.key, [...l.lines, ...(l.estimate ? [`≈ ${note}`] : [])].join('\n'),
      stage.root.localToWorld(l.at.clone()), eye);
    shown.add(l.key);
  }
  return text.keep(shown);
}

export interface XrHost {
  mode: XrMode;
  gl: WebGLRenderer;
  loop: { presenting: boolean; wake(): void };
  stage: Stage;
  root: HTMLElement;
  view: SkeletonView;
  background: string;
  /** Moves the view's time to `now` and updates the stage. */
  step(now: number): void;
  /** The session ended: the view draws on the page again. */
  ended(): void;
}

/** Starts a session and draws the skeleton in it until the person leaves. If anything after
 *  the session was granted fails, the session is ended, so the headset is not left on a blank
 *  session, and whatever had changed of the page is put back by the session's end. */
export async function startXr(h: XrHost): Promise<void> {
  const session = await navigator.xr!.requestSession(h.mode, { requiredFeatures: ['local-floor'] });
  const { gl, stage, root, view } = h;
  const layers = stage.layers;
  /** What the session changed, undone in reverse when it ends. */
  const undo: Array<() => void> = [];
  let over = false;
  session.addEventListener('end', () => {
    over = true;
    for (const u of undo.reverse()) u();
  }, { once: true });
  try {
    gl.xr.setReferenceSpaceType('local-floor');
    // Nothing of the page changes until the session is the renderer's: a refusal leaves it as it
    // was.
    await gl.xr.setSession(session);
    h.loop.presenting = true;
    gl.xr.enabled = true;
    undo.push(() => {
      gl.setAnimationLoop(null);
      gl.xr.enabled = false;
      h.loop.presenting = false;
      h.ended();
      h.loop.wake();
    });
    const hands = [gl.xr.getController(0), gl.xr.getController(1)];
    const accent = currentTheme().skeleton.accent;
    const rays = hands.map((hand) => hand.add(ray(accent)).children.at(-1)!);
    undo.push(() => rays.forEach((r) => r.removeFromParent()));
    // The page's views clip to their own boxes; a session draws the whole of each eye.
    gl.setScissorTest(false);
    gl.setClearColor(h.background, h.mode === 'immersive-ar' ? 0 : 1);
    // The values beside the joints are what the room is for.
    stage.setLayers([...new Set([...layers, 'labels'])]);
    undo.push(() => stage.setLayers(layers));
    h.step(performance.now());
    const { rig, camera } = buildRig(stage, hands);
    stage.scene.add(rig);
    const note = estimateNote(view.track);
    const text = new FloatingText();
    const guide = new FloatingText();
    stage.scene.add(text.group, guide.group);
    undo.push(() => {
      rig.removeFromParent();
      text.dispose();
      guide.dispose();
    });
    const eye = new Vector3();
    const pads = new Map<string, Pad>();
    const exit = () => void session.end();
    let last = 0;
    let frames = 0;
    root.dataset.xr = h.mode;
    undo.push(() => {
      for (const k of ['xr', 'xrFrames', 'xrLabels', 'xrSpeed', 'xrStick', 'xrDt']) {
        delete root.dataset[k];
      }
    });
    gl.setAnimationLoop(() => {
      // A frame the runtime had already asked for may come after the session's end.
      if (over) return;
      // The page's clock, not the frame's: a runtime may time its frames from its own origin or
      // in its own unit (the emulator in tests/e2e/viz3d.spec.ts does), and the view, the scrub
      // and the page all count in performance.now() milliseconds.
      const now = performance.now();
      const dt = last ? now - last : 0;
      last = now;
      drive(pads, session.inputSources, dt, view, exit);
      // B or Y ended the session within this frame (an emulator ends it at once): its end has
      // undone the page's marks, and this frame writes nothing back.
      if (over) return;
      // The stick as the session reads it, beside the speed: what a test (or a person's report)
      // can tell apart from the view's time.
      root.dataset.xrStick = String([...pads.values()].find((p) => p.stick)?.stick ?? 0);
      root.dataset.xrDt = String(Math.round(dt));
      h.step(now);
      gl.xr.getCamera().getWorldPosition(eye);
      guide.put('guide', guideText(note), new Vector3(rig.position.x, rig.position.y + 1.7,
        rig.position.z - STAND_M), eye, 0.5);
      root.dataset.xrLabels = String(placeLabels(text, stage, eye, note));
      root.dataset.xrSpeed = String(view.info().speed);
      gl.render(stage.scene, camera);
      root.dataset.xrFrames = String(++frames);
    });
  } catch (e) {
    if (!over) await session.end().catch(() => undefined);
    throw e;
  }
}

/** The sheet before a session: what the person will see and do, what of it is an estimate, and
 *  the buttons that start it (a session needs a click of its own). Focus returns to `from`. */
export function openSheet(view: SkeletonView, modes: readonly XrMode[], from: HTMLElement): void {
  const d = document.createElement('dialog');
  d.className = 'm-auto w-full max-w-lg rounded-lg bg-white p-0 shadow-sm backdrop:bg-gray-900/60 '
    + 'dark:bg-gray-800';
  d.dataset.testid = 'xr-sheet';
  d.setAttribute('aria-labelledby', 'xr-title');
  const ar = modes.includes('immersive-ar');
  d.innerHTML = `<div class="flex items-center justify-between rounded-t border-b
      border-gray-200 p-4 dark:border-gray-700">
      <h2 id="xr-title" class="text-xl font-semibold text-gray-900 dark:text-white"
        >${esc(t('xr.open'))}</h2></div>
    <div class="space-y-3 p-4 text-base text-gray-700 dark:text-gray-300">
      <p>${esc(t('xr.lead'))}</p>
      <ul class="list-disc space-y-1 ps-5" data-testid="xr-controls">
        <li>${esc(t('xr.trigger'))}</li><li>${esc(t('xr.grip', { speeds: speedsText() }))}</li>
        <li>${esc(t('xr.stick'))}</li><li>${esc(t('xr.exit'))}</li></ul>
      <p class="text-sm text-gray-600 dark:text-gray-400" data-testid="xr-note">${esc(
        t('xr.estimate', { note: estimateNote(view.track) }))}${ar ? ` ${esc(
        t('xr.arFloor', { distance: metres(STAND_M) }))}` : ''}</p>
      <p class="text-sm text-red-700 dark:text-red-400" role="alert" data-testid="xr-error"
        hidden></p></div>
    <div class="flex flex-wrap gap-2 border-t border-gray-200 p-4 dark:border-gray-700">
      <button type="button" class="${BTN.primary}" data-testid="xr-enter-vr"
        >${esc(t('xr.enterVr'))}</button>
      ${ar ? `<button type="button" class="${BTN.secondary}" data-testid="xr-enter-ar"
        >${esc(t('xr.enterAr'))}</button>` : ''}
      <button type="button" class="${BTN.secondary}" data-testid="xr-cancel"
        >${esc(t('xr.cancel'))}</button>
    </div>`;
  const q = (id: string) => d.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const close = () => d.close();
  d.addEventListener('close', () => {
    d.remove();
    from.focus();
  });
  q('xr-cancel')!.addEventListener('click', close);
  const enter = (mode: XrMode) => view.enterXr(mode).then(close, (e: unknown) => {
    const why = q('xr-error')!;
    why.hidden = false;
    why.textContent = t('xr.failed', { mode: mode === 'immersive-ar' ? 'AR' : 'VR',
      why: e instanceof Error ? e.message : String(e) });
  });
  q('xr-enter-vr')!.addEventListener('click', () => void enter('immersive-vr'));
  q('xr-enter-ar')?.addEventListener('click', () => void enter('immersive-ar'));
  document.body.append(d);
  d.showModal();
}
