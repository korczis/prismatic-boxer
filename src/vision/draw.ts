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

/** Draws the skeleton over the video; clears the canvas when nobody is in view. */
export function drawPose(
  ctx: CanvasRenderingContext2D,
  frame: PoseFrame | null,
  opts: DrawOptions,
): void {
  const { width, height } = opts;
  ctx.clearRect(0, 0, width, height);
  if (!frame) return;
  const fit = opts.fit ?? FULL;
  const px = (i: number) => {
    const l = frame.image[i];
    const x = place(opts.mirror ? 1 - l.x : l.x, fit.x) * width;
    const confidence = l.visibility;
    return {
      x,
      y: place(l.y, fit.y) * height,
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
