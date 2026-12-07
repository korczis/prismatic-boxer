// The laboratory's live half: the demo athlete, at the speed and with the camera noise the
// visitor chose, through the app's biomechanics into the app's own live charts. It runs only
// while it is on screen; under reduced motion it draws one window of the same data and stops.
import { mountBiomechCharts, type BiomechCharts } from '../biomech/charts';
import { WINDOW_S } from '../biomech/series';
import { programmeAt } from '../demo/synth';
import { createTsBiomech, type Biomech } from '../kernel/biomech';
import { createTsKernel } from '../kernel/index';
import { shake, type LabParams } from './lab';
import { programmeOf } from './motions';

const FRAME_MS = 1000 / 30;

export class LiveBio {
  private charts: BiomechCharts | null = null;
  private bio: Biomech = createTsBiomech();
  private kernel = createTsKernel();
  private params: LabParams | null = null;
  private dark: boolean | null = null;
  private t = 0;
  private seen = false;

  constructor(private host: HTMLElement, private still: boolean) {
    new IntersectionObserver((es) => {
      this.seen = es[es.length - 1].isIntersecting;
    }).observe(host);
    if (!still) setInterval(() => this.seen && !document.hidden && this.step(), FRAME_MS);
  }

  /** Starts over with `p`; a changed theme mounts the charts again in its colours. */
  run(p: LabParams, dark: boolean): void {
    if (dark !== this.dark) {
      this.charts?.dispose();
      this.charts = mountBiomechCharts(this.host);
      this.dark = dark;
    }
    this.charts!.clear();
    this.params = p;
    this.bio = createTsBiomech();
    // Arm circles are as fast as punches: only boxing is measured as boxing.
    this.bio.setBoxing(p.motion === 'shadowbox');
    this.kernel = createTsKernel();
    this.t = 0;
    if (this.still) while (this.t < WINDOW_S * 1000) this.step();
  }

  private step(): void {
    if (!this.params) return;
    const { motion, speed, noise } = this.params;
    const f = programmeAt(programmeOf(motion), this.t * speed)!;
    const frame = this.kernel.smooth(shake({ ...f, t: this.t }, this.t, noise));
    this.charts!.push(this.t, this.bio.step(frame));
    this.t += FRAME_MS;
  }
}
