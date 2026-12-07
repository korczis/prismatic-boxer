import { FULL, place, type Fit } from './fit';
import { BONES, type PoseFrame } from './types';

export interface DrawOptions {
  width: number;
  height: number;
  /** Mirror horizontally, as a selfie camera preview is shown. */
  mirror: boolean;
  /** How the picture under the overlay is cropped; omitted: not at all. */
  fit?: Fit;
  /** Colour of bones and joints (the brand accent). */
  accent: string;
  /** Landmark indices to draw larger, in white: the joints a correction is about. */
  highlight?: number[];
}

/** A point of the picture (normalised, not mirrored) on the canvas, as the overlay draws it. */
export function project(
  p: { x: number; y: number }, opts: Pick<DrawOptions, 'width' | 'height' | 'mirror' | 'fit'>,
): { x: number; y: number } {
  const fit = opts.fit ?? FULL;
  return {
    x: place(opts.mirror ? 1 - p.x : p.x, fit.x) * opts.width,
    y: place(p.y, fit.y) * opts.height,
  };
}

/** Draws the skeleton over the video; clears the canvas when nobody is in view. */
export function drawPose(
  ctx: CanvasRenderingContext2D,
  frame: PoseFrame | null,
  opts: DrawOptions,
): void {
  const { width, height } = opts;
  ctx.clearRect(0, 0, width, height);
  if (!frame) return;
  const px = (i: number) => {
    const l = frame.image[i];
    const confidence = l.visibility;
    return {
      ...project(l, opts),
      a: typeof confidence === 'number' && Number.isFinite(confidence)
        ? Math.max(0, Math.min(1, confidence))
        : 0,
    };
  };
  const scale = Math.max(1, Math.min(width, height) / 360);
  ctx.lineCap = 'round';
  ctx.strokeStyle = opts.accent;
  ctx.lineWidth = 4 * scale;
  for (const [a, b] of BONES) {
    const p = px(a);
    const q = px(b);
    ctx.globalAlpha = Math.min(p.a, q.a);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }
  const joints = new Set(BONES.flat());
  const highlight = new Set(opts.highlight ?? []);
  for (const i of joints) {
    const p = px(i);
    const hot = highlight.has(i);
    ctx.globalAlpha = p.a;
    ctx.fillStyle = hot ? '#ffffff' : opts.accent;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (hot ? 9 : 5) * scale, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** The detection layer's palette: the left hand lime, the right cyan, the guard green or amber. */
export const DETECTION_COLORS = {
  left: '#d9f63f',
  right: '#22d3ee',
  up: '#22c55e',
  down: '#f97316',
} as const;

/** What the detection layer shows: where each wrist went, where a punch must go, the guard. */
export interface Detection {
  /** Each wrist's recent path, oldest first; a hot point moved faster than the hit speed. */
  trails: Record<'left' | 'right', ReadonlyArray<{ x: number; y: number; hot: boolean;
    /** The wrist was unseen before this point: no line leads to it. */
    cut?: boolean }>>;
  /** A cone from a shoulder through a target to its far edge (the target's radius in heights
   *  of the picture). */
  cones: ReadonlyArray<{ hand: 'left' | 'right'; from: { x: number; y: number };
    to: { x: number; y: number }; r: number; hot: boolean }>;
  /** Both hands up in guard or not, drawn at the chin; null when nobody is seen. */
  guard: { at: { x: number; y: number }; up: boolean } | null;
}

/**
 * Draws what the recognition sees on top of the skeleton: wrist trails (brighter where the fist
 * was fast), each target's hit cone from its shoulder, and the guard indicator at the chin.
 * `still` (prefers-reduced-motion) leaves out what moves or flashes: the trails and the cones'
 * brightening.
 */
export function drawDetection(
  ctx: CanvasRenderingContext2D, d: Detection,
  opts: Pick<DrawOptions, 'width' | 'height' | 'mirror' | 'fit'> & { still?: boolean },
): void {
  const s = Math.max(1, Math.min(opts.width, opts.height) / 360);
  ctx.lineCap = 'round';
  for (const c of d.cones) {
    const a = project(c.from, opts);
    const b = project(c.to, opts);
    const r = c.r * opts.height * (opts.fit?.y ?? 1);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    // A pad right in front of its shoulder still has a direction; one on it has none.
    if (len < 1) continue;
    const dir = Math.atan2(b.y - a.y, b.x - a.x);
    const half = Math.atan2(r, len);
    const reach = len + r;
    ctx.globalAlpha = c.hot && !opts.still ? 0.38 : 0.16;
    ctx.fillStyle = DETECTION_COLORS[c.hand];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(a.x + reach * Math.cos(dir - half), a.y + reach * Math.sin(dir - half));
    ctx.lineTo(a.x + reach * Math.cos(dir + half), a.y + reach * Math.sin(dir + half));
    ctx.closePath();
    ctx.fill();
  }
  for (const hand of ['left', 'right'] as const) {
    const pts = opts.still ? [] : d.trails[hand].map((p) => ({ ...p, ...project(p, opts) }));
    ctx.strokeStyle = DETECTION_COLORS[hand];
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].cut) continue;
      ctx.globalAlpha = 0.15 + (0.75 * i) / pts.length;
      ctx.lineWidth = (pts[i].hot ? 7 : 3) * s;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
  }
  if (d.guard) {
    const g = project(d.guard.at, opts);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = d.guard.up ? DETECTION_COLORS.up : DETECTION_COLORS.down;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    // An arc under the chin: closed when the guard is up, open at the bottom when it is down.
    ctx.arc(g.x, g.y, 16 * s, d.guard.up ? 0 : 0.25 * Math.PI, d.guard.up ? 2 * Math.PI
      : 0.75 * Math.PI, true);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
