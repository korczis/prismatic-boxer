import { present } from '../analysis/body';
import { project, type Detection, type DrawOptions } from '../vision/draw';
import { LM, type PoseFrame } from '../vision/types';
import { FLASH_MS, TRAIL_MS, type ArSession } from './judge';
import { handOf, LEVELS, PADS } from './pads';

type View = Pick<DrawOptions, 'width' | 'height' | 'mirror' | 'fit'>;

/** The pads' palette: a mitt's red, the brand lime for a hit, white for the numbers. */
export const PAD_COLORS = { pad: '#ef4444', hit: '#d9f63f', miss: '#9ca3af', ink: '#ffffff' };

/** What the detection layer should show for this frame of a drill (src/vision/draw.ts). */
export function detectionOf(s: ArSession, f: PoseFrame | null, t: number): Detection {
  const min = LEVELS[s.config.level].speed;
  const fast = (p: { forward: number; speed: number }) => Math.max(p.forward, p.speed) >= min;
  const trail = (hand: 'left' | 'right') => s.trails[hand].filter((p) => t - p.t <= TRAIL_MS)
    .map((p) => ({ x: p.x, y: p.y, hot: fast(p) }));
  const seen = present(f);
  const cones = seen ? s.pads.filter((p) => p.state === 'live').map((p) => {
    const hand = handOf(p.kind, s.stance);
    const last = s.trails[hand].at(-1);
    const at = s.where(p)!;
    return { hand, from: f.image[hand === 'left' ? LM.lShoulder : LM.rShoulder],
      to: at, r: at.r, hot: !!last && t - last.t <= TRAIL_MS && fast(last) };
  }) : [];
  const chin = seen && s.guardUp !== null ? {
    x: f.image[LM.nose].x,
    y: f.image[LM.nose].y + 0.35 * ((f.image[LM.lShoulder].y + f.image[LM.rShoulder].y) / 2
      - f.image[LM.nose].y),
  } : null;
  return {
    trails: { left: trail('left'), right: trail('right') },
    cones,
    guard: chin && { at: chin, up: s.guardUp === true },
  };
}

/**
 * Draws the pads up at t: a mitt with its punch number and a ring that runs out with its time;
 * a hit flashes lime and grows, a miss greys out and is struck through. The ellipse is the very
 * region the judge reads, in the picture's own coordinates.
 */
export function drawPads(ctx: CanvasRenderingContext2D, s: ArSession, t: number, v: View): void {
  const scale = Math.max(1, Math.min(v.width, v.height) / 360);
  for (const p of s.visible(t)) {
    const at = s.where(p);
    if (!at) continue;
    const c = project(at, v);
    const flash = p.resolvedAt === null ? 0 : Math.min(1, (t - p.resolvedAt) / FLASH_MS);
    const grow = p.state === 'hit' ? 1 + 0.4 * flash : 1;
    const rx = at.r * v.width * (v.fit?.x ?? 1) * grow;
    const ry = at.r * v.height * (v.fit?.y ?? 1) * grow;
    const color = p.state === 'hit' ? PAD_COLORS.hit : p.state === 'miss' ? PAD_COLORS.miss
      : PAD_COLORS.pad;
    ctx.globalAlpha = p.state === 'live' ? 0.55 : 0.6 * (1 - flash);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.globalAlpha = p.state === 'live' ? 1 : 1 - flash;
    ctx.strokeStyle = PAD_COLORS.ink;
    ctx.lineWidth = 3 * scale;
    if (p.state === 'live') {
      // The time left, as a ring that empties clockwise from the top.
      const left = Math.max(0, (p.expires - t) / (p.expires - p.spawn));
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * left);
      ctx.stroke();
    } else if (p.state === 'miss') {
      ctx.beginPath();
      ctx.moveTo(c.x - rx * 0.6, c.y - ry * 0.6);
      ctx.lineTo(c.x + rx * 0.6, c.y + ry * 0.6);
      ctx.stroke();
    }
    ctx.fillStyle = PAD_COLORS.ink;
    ctx.font = `700 ${Math.round(Math.max(14 * scale, ry * 0.9))}px ui-sans-serif, system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(PADS[p.kind].number), c.x, c.y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
}
