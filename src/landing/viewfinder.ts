// The framing check on a virtual camera: the synthetic athlete seen through a camera the visitor
// moves (closer, further, sideways), judged frame by frame by the app's own framing check
// (src/vision/framing.ts) and drawn with the app's own overlay (src/ui/framing.ts). The same
// check then runs on the visitor's real camera in the app (APP_ROUTES.framing). The camera
// scales the picture about the athlete, as tests/e2e/synthetic-video.ts does when it films the
// athlete for the real model. State lives in the address (?vf=, ?vz=, ?vx=).
import { programmeAt, type Segment } from '../demo/synth';
import { framingOverlay } from '../ui/framing';
import { BONES, type Landmark, type PoseFrame } from '../vision/types';
import { framing as boxOf, seen, type Framing } from './live';
import { programmeOf } from './motions';
import { type ViewMotion, type ViewParams } from './controls';

/** The camera's picture shape: a phone or laptop camera in landscape. */
export const ASPECT = 4 / 3;

/** The programme a view's motion plays (the hero's own). */
export const viewProgramme = (m: ViewMotion): Segment[] => programmeOf(m);

/**
 * The frame the virtual camera sees: the demo's image coordinates scaled about the athlete's
 * box (its centre at the picture's centre at zoom 1) and panned sideways. Joints leaving the
 * picture stay where they are; the framing check finds them outside, as it would a real one.
 */
export function virtualFrame(f: PoseFrame, box: Framing, p: ViewParams): PoseFrame {
  const k = p.zoom / ASPECT;
  const move = (l: Landmark): Landmark => ({
    ...l,
    x: 0.5 + p.shift + (l.x - box.cx) * k,
    y: 0.5 + (l.y - box.cy) * p.zoom,
  });
  return { ...f, image: f.image.map(move) };
}

/**
 * The skeleton as SVG lines in a 100 × 75 picture, mirrored as a selfie preview is. A bone is
 * drawn only when both its joints are seen; a missing or NaN confidence is not seen.
 */
export function skeletonSvg(f: PoseFrame | null): string {
  if (!f) return '';
  const pt = (l: Landmark) => [((1 - l.x) * 100).toFixed(1), (l.y * 75).toFixed(1)];
  return BONES.filter(([a, b]) => seen(f.image[a]) && seen(f.image[b])).map(([a, b]) => {
    const [x1, y1] = pt(f.image[a]);
    const [x2, y2] = pt(f.image[b]);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
}

/** Programme time a still (reduced-motion) view shows: arms up, mid-movement. */
export const STILL_AT = 2250;

/**
 * The live view: steps the athlete while on screen, redraws the skeleton every frame and the
 * framing overlay at its own pace. `set` changes the camera at once (the overlay repaints now).
 */
export class Viewfinder {
  private clock = STILL_AT;
  private box: Framing;
  private programme: Segment[];
  private visible = false;
  private raf = 0;
  private last = 0;
  private readonly overlay;
  private readonly bones: SVGGElement;

  constructor(private readonly host: HTMLElement, private params: ViewParams,
    private readonly reduced: boolean) {
    this.programme = viewProgramme(params.motion);
    this.box = boxOf(this.programme);
    this.bones = host.querySelector<SVGGElement>('[data-vf-bones]')!;
    this.overlay = framingOverlay(host.querySelector<HTMLElement>('[data-vf-overlay]')!);
    this.draw();
    new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this.sync();
    }).observe(host);
  }

  set(p: ViewParams): void {
    if (p.motion !== this.params.motion) {
      this.programme = viewProgramme(p.motion);
      this.box = boxOf(this.programme);
      this.clock = STILL_AT;
    }
    this.params = p;
    this.overlay.clear();
    this.draw();
  }

  private sync(): void {
    if (this.reduced || !this.visible || this.raf) return;
    this.last = performance.now();
    const tick = (now: number) => {
      this.clock += Math.min(now - this.last, 100);
      this.last = now;
      this.draw();
      this.raf = this.visible ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }

  private frame(): PoseFrame | null {
    const f = programmeAt(this.programme, this.clock);
    return f && virtualFrame(f, this.box, this.params);
  }

  private draw(): void {
    const f = this.frame();
    this.bones.innerHTML = skeletonSvg(f);
    this.overlay.update(f, ASPECT, true);
    this.host.dataset.params = `${this.params.motion},${this.params.zoom},${this.params.shift}`;
  }
}
