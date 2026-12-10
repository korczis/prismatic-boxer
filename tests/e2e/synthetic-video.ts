import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { cameraArgs } from './chromium';
import { expect } from './fixtures';
import { pose, type Motion } from '../../src/demo/synth';
import { record, serialise } from '../../src/replay/trace';
import { LM, type Landmark, type PoseFrame } from '../../src/vision/types';

/**
 * A camera picture of the synthetic athlete, written as a Y4M file Chromium's fake camera plays
 * (--use-file-for-fake-video-capture). Nothing here comes from a real person: the body is the
 * kinematic athlete of src/demo/synth.ts, drawn as shaded limbs, a torso and a face, so the real
 * MediaPipe model in the real camera path has a figure to find.
 */
export interface VideoSpec {
  motion: Motion;
  seconds: number;
  width?: number;
  height?: number;
  fps?: number;
  /** Picture scale: 1 shows the athlete as the demo frames it, more is a camera closer up. */
  zoom?: number;
  /** Image point (demo frame coordinates) placed at the picture's centre. */
  centre?: { x: number; y: number };
  /**
   * How fast the athlete moves: 1 as the demo, 0.5 half as fast. A CI runner draws a pose only
   * every 370 to 600 ms; arms circling once a second are then half a turn on at every pose,
   * which has no direction (#18, tests/unit/low-frame-rate.test.ts).
   */
  pace?: number;
  /**
   * How many times slowed the film plays: each frame still holds 1/fps s of movement, and the
   * fake camera shows it for `slow` times as long (a Y4M frame rate of fps/slow). The app is told
   * with ?speed=1/slow and times the frames in the movement's own time, so a runner whose pose
   * model manages two poses a second samples the movement `slow` times as finely.
   */
  slow?: number;
}

type Rgb = readonly [number, number, number];
const WALL: Rgb = [214, 208, 196];
const SKIN: Rgb = [224, 172, 140];
const SHIRT: Rgb = [46, 72, 120];
const TROUSERS: Rgb = [40, 40, 46];
const DARK: Rgb = [30, 24, 22];
const LIPS: Rgb = [170, 90, 90];

interface Capsule { a: [number, number]; b: [number, number]; r: number; c: Rgb }
interface Disc { x: number; y: number; r: number; c: Rgb }

/** The shapes of one frame, in pixels, back to front. */
function shapes(image: Landmark[], px: (l: Landmark) => [number, number], unit: number) {
  const P = (i: number) => px(image[i]);
  const caps: Capsule[] = [];
  const discs: Disc[] = [];
  const limb = (a: number, b: number, r: number, c: Rgb) =>
    caps.push({ a: P(a), b: P(b), r: r * unit, c });
  // Torso: a thick band from the shoulders to the hips, then the legs and arms over it.
  const [ls, rs, lh, rh] = [P(LM.lShoulder), P(LM.rShoulder), P(LM.lHip), P(LM.rHip)];
  const ms: [number, number] = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2];
  const mh: [number, number] = [(lh[0] + rh[0]) / 2, (lh[1] + rh[1]) / 2];
  const width = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]);
  caps.push({ a: ms, b: mh, r: Math.max(width * 0.55, 0.12 * unit), c: SHIRT });
  limb(LM.lShoulder, LM.rShoulder, 0.07, SHIRT);
  limb(LM.lHip, LM.lKnee, 0.07, TROUSERS);
  limb(LM.lKnee, LM.lAnkle, 0.055, TROUSERS);
  limb(LM.rHip, LM.rKnee, 0.07, TROUSERS);
  limb(LM.rKnee, LM.rAnkle, 0.055, TROUSERS);
  limb(LM.lShoulder, LM.lElbow, 0.055, SHIRT);
  limb(LM.rShoulder, LM.rElbow, 0.055, SHIRT);
  limb(LM.lElbow, LM.lWrist, 0.045, SKIN);
  limb(LM.rElbow, LM.rWrist, 0.045, SKIN);
  discs.push({ x: P(LM.lWrist)[0], y: P(LM.lWrist)[1], r: 0.055 * unit, c: SKIN });
  discs.push({ x: P(LM.rWrist)[0], y: P(LM.rWrist)[1], r: 0.055 * unit, c: SKIN });
  // Neck and head above the shoulders' midpoint, the face towards the camera.
  const nose = P(LM.nose);
  const head = { x: nose[0], y: nose[1] - 0.02 * unit, r: 0.11 * unit, c: SKIN };
  caps.push({ a: ms, b: [head.x, head.y], r: 0.05 * unit, c: SKIN });
  discs.push({ x: head.x, y: head.y - 0.06 * unit, r: 0.1 * unit, c: DARK });
  discs.push(head);
  const eye = 0.035 * unit;
  discs.push({ x: head.x - eye, y: head.y - 0.02 * unit, r: 0.014 * unit, c: DARK });
  discs.push({ x: head.x + eye, y: head.y - 0.02 * unit, r: 0.014 * unit, c: DARK });
  discs.push({ x: head.x, y: head.y + 0.05 * unit, r: 0.018 * unit, c: LIPS });
  return { caps, discs };
}

function distToSegment(x: number, y: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const k = len ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len)) : 0;
  return Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy);
}

/** One RGB frame of the athlete at time t (ms). */
export function renderFrame(spec: VideoSpec, t: number): Uint8Array {
  const W = spec.width ?? 640;
  const H = spec.height ?? 480;
  const zoom = spec.zoom ?? 1;
  const centre = spec.centre ?? { x: 0.5, y: 0.5 };
  const rgb = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) rgb.set(WALL, i * 3);
  const local = t * (spec.pace ?? 1);
  const f = pose(spec.motion, local, local);
  if (!f) return rgb;
  // Demo image coordinates are 0.45 per metre; a metre is this many pixels in the picture.
  const unit = 0.45 * zoom * H;
  const px = (l: Landmark): [number, number] =>
    [W / 2 + (l.x - centre.x) * zoom * H, H / 2 + (l.y - centre.y) * zoom * H];
  const { caps, discs } = shapes(f.image, px, unit);
  const paint = (inside: (x: number, y: number) => number, c: Rgb, box: number[]) => {
    const [x0, y0, x1, y1] = box.map((v) => Math.round(v));
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
        const d = inside(x, y);
        if (d > 0) continue;
        // Soft shading towards the edge, so the shapes read as round limbs, not flat cut-outs.
        const shade = Math.max(0.72, Math.min(1, 1 + d / 40));
        rgb[(y * W + x) * 3] = c[0] * shade;
        rgb[(y * W + x) * 3 + 1] = c[1] * shade;
        rgb[(y * W + x) * 3 + 2] = c[2] * shade;
      }
    }
  };
  for (const c of caps) {
    const box = [Math.min(c.a[0], c.b[0]) - c.r, Math.min(c.a[1], c.b[1]) - c.r,
      Math.max(c.a[0], c.b[0]) + c.r + 1, Math.max(c.a[1], c.b[1]) + c.r + 1];
    paint((x, y) => distToSegment(x, y, c.a, c.b) - c.r, c.c, box);
  }
  for (const d of discs) {
    const box = [d.x - d.r, d.y - d.r, d.x + d.r + 1, d.y + d.r + 1];
    paint((x, y) => Math.hypot(x - d.x, y - d.y) - d.r, d.c, box);
  }
  return rgb;
}

/** Writes the athlete's motion as a 4:2:0 Y4M file; returns the number of frames. */
export function writeY4m(path: string, spec: VideoSpec): number {
  const W = spec.width ?? 640;
  const H = spec.height ?? 480;
  const fps = spec.fps ?? 30;
  const n = Math.round(spec.seconds * fps);
  const slow = spec.slow ?? 1;
  const parts: Uint8Array[] = [
    Buffer.from(`YUV4MPEG2 W${W} H${H} F${fps}:${slow} Ip A1:1 C420jpeg\n`)];
  for (let k = 0; k < n; k++) {
    const rgb = renderFrame(spec, (k * 1000) / fps);
    const y = new Uint8Array(W * H);
    const u = new Uint8Array((W / 2) * (H / 2));
    const v = new Uint8Array((W / 2) * (H / 2));
    for (let i = 0; i < W * H; i++) {
      const [r, g, b] = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
      y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
    for (let j = 0; j < H / 2; j++) {
      for (let i = 0; i < W / 2; i++) {
        const p = ((j * 2) * W + i * 2) * 3;
        const [r, g, b] = [rgb[p], rgb[p + 1], rgb[p + 2]];
        u[j * (W / 2) + i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        v[j * (W / 2) + i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      }
    }
    parts.push(Buffer.from('FRAME\n'), y, u, v);
  }
  writeFileSync(path, Buffer.concat(parts));
  return n;
}

/** A Y4M file of the athlete in the system's temp folder, named by what drew it. */
export function video(name: string, spec: VideoSpec): string {
  // A changed athlete or renderer draws a new file.
  const key = createHash('sha256').update(JSON.stringify(spec))
    .update(readFileSync(new URL('./synthetic-video.ts', import.meta.url)))
    .update(readFileSync(new URL('../../src/demo/synth.ts', import.meta.url)))
    .digest('hex').slice(0, 12);
  const path = join(tmpdir(), `boxer-${name}-${key}.y4m`);
  if (!existsSync(path)) {
    const part = `${path}.${process.pid}.part`;
    writeY4m(part, spec);
    renameSync(part, path);
  }
  return path;
}

export const camera = (file: string) => ({ launchOptions: { args: cameraArgs(file) } });

/**
 * Keeps what the page's analysers were fed under `?record=1` as a replay trace
 * (src/replay/trace.ts) in the test's output folder, which CI uploads as evidence: a run that
 * fails on a slow runner can be replayed offline, frame times included. Returns the frame times.
 */
export async function keepTrace(page: Page, info: TestInfo, name: string): Promise<number[]> {
  const frames = await page.evaluate(() =>
    (globalThis as unknown as { boxerFrames?: PoseFrame[] }).boxerFrames ?? []);
  const t0 = frames[0]?.t ?? 0;
  const span = (frames.at(-1)?.t ?? t0) - t0;
  const fps = span > 0 ? Math.round(((frames.length - 1) * 10000) / span) / 10 : 0;
  const trace = record({ source: 'synthetic', name, fps, labels: [] },
    frames.map((f) => ({ t: f.t - t0, frame: f })));
  writeFileSync(info.outputPath(`${name}.trace.json`), serialise(trace));
  return frames.map((f) => f.t - t0);
}

/**
 * Poses a second the page received under `?record=1`, from the median gap between them (the
 * first, the model's warm-up, weighs nothing), once at least `min` poses are in.
 */
export async function poseRate(page: Page, min = 8): Promise<number> {
  const times = async () => page.evaluate(() =>
    ((globalThis as unknown as { boxerFrames?: PoseFrame[] }).boxerFrames ?? []).map((f) => f.t));
  await expect.poll(async () => (await times()).length, { timeout: 30_000 })
    .toBeGreaterThanOrEqual(min);
  const t = await times();
  const gaps = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b);
  return Math.round(10000 / gaps[gaps.length >> 1]) / 10;
}

/** Opens the training stage on the fake camera and waits for the pose model. */
export async function startCamera(page: Page, extra = ''): Promise<void> {
  await page.goto(`app/#/trenink?mode=auto&src=camera&go=1${extra}`);
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
}
