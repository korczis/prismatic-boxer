// The hero simulator: the synthetic athlete as a glowing skeleton over the portrait, judged live
// by the app's own coach. p5 draws; LiveDiagnosis decides what the page says.
import type P5 from 'p5';
import { scriptsReady, watchScripts } from '../kernel/scripts';
import { BONES, type Landmark } from '../vision/types';
import {
  boneAlpha, framing, jointAlpha, LiveDiagnosis, place, STAGE, type Diagnosis, type Framing,
} from './live';
import { programmeOf, type MotionId } from './motions';
import p5 from './p5';

export interface HeroOptions {
  motion: MotionId;
  reduced: boolean;
  onDiagnosis: (d: Diagnosis) => void;
}

const LIME = '#d9f63f';
const RED = '#f87171';
/** Programme time a still (reduced-motion) frame shows: mid-way into the exercise. */
const STILL_AT = 3000;

export class Hero {
  private p: P5 | null = null;
  private live: LiveDiagnosis;
  private frame: Framing;
  private clock = 0;
  private paused = false;
  private visible = true;
  private faultAt = -Infinity;
  private lastFault: string | undefined;
  private said = '';
  private motion: MotionId;

  constructor(private readonly host: HTMLElement, private readonly opts: HeroOptions) {
    this.motion = opts.motion;
    this.live = new LiveDiagnosis(programmeOf(opts.motion));
    this.frame = framing(programmeOf(opts.motion));
    if (opts.reduced) this.clock = STILL_AT;
    this.p = new p5((p: P5) => {
      p.setup = () => {
        const c = p.createCanvas(this.host.clientWidth, this.host.clientHeight);
        c.elt.setAttribute('aria-hidden', 'true');
        p.pixelDensity(Math.min(2, window.devicePixelRatio || 1));
        if (opts.reduced) p.noLoop();
      };
      p.draw = () => this.draw(p);
    }, host);
    const io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this.sync();
    });
    io.observe(host);
    const ro = new ResizeObserver(() => {
      this.p?.resizeCanvas(this.host.clientWidth, this.host.clientHeight);
      this.p?.redraw();
    });
    ro.observe(host);
    // The exercise scripts load behind the page (ADR 0012): a still athlete drawn before them is
    // judged again, and a failure is reported though the diagnosis has not changed.
    void scriptsReady.then(() => {
      if (opts.reduced) this.live = new LiveDiagnosis(programmeOf(this.motion));
      this.p?.redraw();
    });
    watchScripts(() => {
      this.said = '';
    });
  }

  setMotion(motion: MotionId): void {
    this.motion = motion;
    this.live = new LiveDiagnosis(programmeOf(motion));
    this.frame = framing(programmeOf(motion));
    this.clock = this.opts.reduced ? STILL_AT : 0;
    this.said = '';
    this.p?.redraw();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.sync();
  }

  private sync(): void {
    const p = this.p;
    if (!p || this.opts.reduced) return;
    const run = this.visible && !this.paused;
    if (run && !p.isLooping()) p.loop();
    if (!run && p.isLooping()) p.noLoop();
  }

  private draw(p: P5): void {
    if (!this.opts.reduced) this.clock += Math.min(p.deltaTime || 0, 100);
    const { frame, diagnosis } = this.live.step(this.clock);
    // A new diagnosis flashes the skeleton red for half a second.
    const newest = diagnosis.faults[0];
    if (newest && newest !== this.lastFault) this.faultAt = this.clock;
    this.lastFault = newest;
    this.report(diagnosis);
    p.clear();
    if (!frame) return;
    const alarm = this.clock - this.faultAt < 500;
    drawSkeleton(p, frame.image, this.frame, alarm ? RED : LIME);
  }

  private report(d: Diagnosis): void {
    const key = `${d.detected}|${d.count}|${d.faults.join(',')}`;
    if (key === this.said) return;
    this.said = key;
    this.opts.onDiagnosis(d);
  }
}

function drawSkeleton(p: P5, image: Landmark[], f: Framing, colour: string): void {
  const ctx = p.drawingContext as CanvasRenderingContext2D;
  // A dark pool under the athlete, so the glow reads against the portrait's gloves.
  const cx = p.width * STAGE.cx;
  const cy = p.height * STAGE.cy;
  const r = Math.max(p.width * STAGE.w, p.height * STAGE.h) * 0.75;
  const pool = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  pool.addColorStop(0, 'rgba(0, 0, 0, 0.6)');
  pool.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, p.width, p.height);
  ctx.shadowColor = colour;
  ctx.shadowBlur = 18;
  p.strokeCap(p.ROUND);
  for (const [a, b] of BONES) {
    const pa = place(image[a], f, p.width, p.height);
    const pb = place(image[b], f, p.width, p.height);
    const c = p.color(colour);
    c.setAlpha(255 * boneAlpha(image[a], image[b]));
    p.stroke(c);
    p.strokeWeight(5);
    p.line(pa.x, pa.y, pb.x, pb.y);
  }
  ctx.shadowBlur = 8;
  p.noStroke();
  for (const i of new Set(BONES.flat())) {
    const q = place(image[i], f, p.width, p.height);
    const c = p.color('#ffffff');
    c.setAlpha(255 * jointAlpha(image[i]));
    p.fill(c);
    p.circle(q.x, q.y, 9);
  }
  ctx.shadowBlur = 0;
}
