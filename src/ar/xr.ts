import { STANCE_DEFAULT, type Stance } from '../analysis/techniques';
import { PADS, type PadKind } from './pads';

/**
 * The pads in a WebXR session: where the browser offers 'immersive-ar' (a phone that lays the
 * pads over the room) or 'immersive-vr' (a headset), the drill's pads hang in front of the
 * person at arm's reach, the same pads at the same moments. It is a preview driven by the demo
 * athlete: a phone held up or a headset worn has no camera facing the person, so nothing judges
 * their own punches there. Plain WebGL, no library; nothing leaves the device.
 */
export type XrMode = 'immersive-ar' | 'immersive-vr';

/** The parts of the WebXR API this module touches; TypeScript's DOM library has none of it. */
export interface XrView {
  projectionMatrix: Float32Array;
  transform: { inverse: { matrix: Float32Array } };
}
export interface XrLayer {
  framebuffer: WebGLFramebuffer | null;
  getViewport(view: XrView): { x: number; y: number; width: number; height: number };
}
export interface XrFrame {
  getViewerPose(space: unknown): { views: readonly XrView[] } | null;
}
export interface XrSession extends EventTarget {
  renderState: { baseLayer?: XrLayer };
  updateRenderState(state: { baseLayer: XrLayer }): void;
  requestReferenceSpace(type: string): Promise<unknown>;
  requestAnimationFrame(cb: (time: number, frame: XrFrame) => void): number;
  end(): Promise<void>;
}
export interface XrSystem {
  isSessionSupported(mode: XrMode): Promise<boolean>;
  requestSession(mode: XrMode, init?: { optionalFeatures?: string[] }): Promise<XrSession>;
}
type LayerClass = new (session: XrSession, gl: WebGLRenderingContext) => XrLayer;

/** The browser's WebXR, if it has one. */
export const browserXr = (): XrSystem | undefined =>
  (globalThis.navigator as Navigator & { xr?: XrSystem } | undefined)?.xr;

/** The immersive mode this browser offers, AR before VR; null hides the XR button. */
export async function xrMode(xr: XrSystem | undefined = browserXr()): Promise<XrMode | null> {
  if (!xr) return null;
  for (const mode of ['immersive-ar', 'immersive-vr'] as const) {
    if (await xr.isSessionSupported(mode).catch(() => false)) return mode;
  }
  return null;
}

/** A shoulder width, the reach of a punch, and the chest's height under the eyes (m). */
export const BODY_M = { shoulders: 0.4, reach: 0.55, chest: 0.35 } as const;

/** Where a pad hangs in the session's 'local' space (the eyes at the origin, -z ahead), m.
 *  The person looks from behind their own eyes: an orthodox lead side is their left, a southpaw's
 *  their right. */
export function padPosition(
  kind: PadKind, stance: Stance | null = null,
): [number, number, number] {
  const p = PADS[kind];
  const lead = (stance ?? STANCE_DEFAULT) === 'orthodox' ? -1 : 1;
  return [lead * p.x * BODY_M.shoulders, -BODY_M.chest - p.y * BODY_M.shoulders, -BODY_M.reach];
}

/** A pad as the session draws it: which, and the share of its time left (0..1). */
export interface XrPad {
  kind: PadKind;
  left: number;
  stance: Stance | null;
}

const VERTEX = `attribute vec2 corner;
uniform mat4 proj; uniform mat4 view; uniform vec3 centre; uniform float size;
varying vec2 uv;
void main() {
  uv = corner;
  gl_Position = proj * view * vec4(centre + vec3(corner * size, 0.0), 1.0);
}`;
const FRAGMENT = `precision mediump float;
varying vec2 uv; uniform vec4 colour; uniform float left;
void main() {
  float d = length(uv);
  if (d > 1.0) discard;
  float turn = fract(atan(uv.x, uv.y) / 6.2831853 + 1.0);
  bool ring = d > 0.82 && turn <= left;
  gl_FragColor = ring ? vec4(1.0) : colour;
}`;

/** Compiles the one program that draws every pad: a disc with a ring of the time left. */
export function padRenderer(gl: WebGLRenderingContext) {
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const u = (name: string) => gl.getUniformLocation(prog, name);
  return (proj: Float32Array, view: Float32Array, pads: readonly XrPad[]) => {
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const at = gl.getAttribLocation(prog, 'corner');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(u('proj'), false, proj);
    gl.uniformMatrix4fv(u('view'), false, view);
    gl.uniform1f(u('size'), 0.09);
    for (const p of pads) {
      gl.uniform3fv(u('centre'), padPosition(p.kind, p.stance));
      gl.uniform4fv(u('colour'), PADS[p.kind].role === 'lead' ? [0.94, 0.27, 0.27, 0.9]
        : [0.13, 0.83, 0.93, 0.9]);
      gl.uniform1f(u('left'), p.left);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };
}

export interface XrHandle {
  mode: XrMode;
  /** Frames drawn so far (tests and the developer read it). */
  readonly frames: number;
  end(): Promise<void>;
}

/**
 * Opens an immersive session and draws `pads()` every frame until the session ends (the
 * person, the browser, or `end()`); `onEnd` is told once. Must be called from a tap: a browser
 * opens an immersive session only on a user's gesture.
 */
export async function startXr(
  xr: XrSystem, mode: XrMode, pads: () => readonly XrPad[], onEnd: () => void,
): Promise<XrHandle> {
  const session = await xr.requestSession(mode, { optionalFeatures: ['local-floor'] });
  try {
    return await run(session, mode, pads, onEnd);
  } catch (e) {
    // A session that opened but cannot draw is closed, not left covering the person's view.
    await session.end().catch(() => undefined);
    throw e;
  }
}

async function run(
  session: XrSession, mode: XrMode, pads: () => readonly XrPad[], onEnd: () => void,
): Promise<XrHandle> {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true }) as
    WebGLRenderingContext | null;
  if (!gl) throw new Error('no WebGL for the XR session');
  const Layer = (globalThis as unknown as { XRWebGLLayer: LayerClass }).XRWebGLLayer;
  session.updateRenderState({ baseLayer: new Layer(session, gl) });
  const space = await session.requestReferenceSpace('local');
  const draw = padRenderer(gl);
  let frames = 0;
  const onFrame = (_time: number, frame: XrFrame) => {
    session.requestAnimationFrame(onFrame);
    const pose = frame.getViewerPose(space);
    const layer = session.renderState.baseLayer;
    if (!pose || !layer) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    // In AR the room shows through; in VR the pads hang in the dark.
    gl.clearColor(0, 0, 0, mode === 'immersive-ar' ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const view of pose.views) {
      const vp = layer.getViewport(view);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      draw(view.projectionMatrix, view.transform.inverse.matrix, pads());
    }
    frames++;
  };
  session.requestAnimationFrame(onFrame);
  session.addEventListener('end', () => onEnd(), { once: true });
  return {
    mode,
    get frames() {
      return frames;
    },
    end: () => session.end().catch(() => undefined),
  };
}
