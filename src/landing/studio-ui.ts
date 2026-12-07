// The scenario panel in the page: plays a run of src/landing/studio.ts on two stacked canvases
// (the true skeleton in grey, the observed one in the accent), keeps its parameters in the
// address, and imports and exports the scenario as JSON. It animates only while it is on screen
// and playing; under reduced motion it waits for the play button.
import { parseScenario, ScenarioError, type Scenario, type TruthAction } from '../athlete';
import { drawPose } from '../vision/draw';
import { STORY } from './story';
import {
  decodeScenario, OCCLUSIONS, PRESETS, readStudio, runStudio, STUDIO_DEFAULTS, STUDIO_SPEEDS,
  studioFrame, studioScenario, writeStudio, type StudioParams, type StudioRun,
} from './studio';
import { tokens } from './vitals';

const W = STORY.studio;
const word = (k: string) => W.actions[k] ?? k;

const describe = (a: TruthAction): string => word(a.action)
  + (a.role ? ` (${W.roles[a.role]}${a.hand ? `, ${a.hand === 'left' ? 'levá' : 'pravá'}` : ''})`
    : '');

/** What Alpine adds to a component's `this`. */
interface Host {
  $refs: Record<string, HTMLElement>;
  $root: HTMLElement;
}
const host = (x: unknown) => x as Host;

export function studioData(reduced: boolean) {
  // Not reactive on purpose: the run holds frozen engine data and thousands of frames.
  let run: StudioRun | null = null;
  let seen = false;
  let frame = 0;
  let last = 0;
  const replaceQuery = (query: string) =>
    history.replaceState(null, '', `${location.pathname}${query}${location.hash}`);

  return {
    p: readStudio(location.search) as StudioParams,
    custom: decodeScenario(new URLSearchParams(location.search).get('scenario')) as Scenario
      | null,
    t: 0,
    duration: 1,
    playing: false,
    json: '',
    errors: [] as string[],
    hash: '',
    truthText: '',
    observedText: '',
    recognisedText: '',
    score: '',
    PRESETS,
    OCCLUSIONS,
    OCCLUSION_LABEL: W.occlusions as Record<string, string>,
    SPEEDS: STUDIO_SPEEDS,

    init() {
      new IntersectionObserver((es) => {
        seen = es[es.length - 1].isIntersecting;
        if (seen && !reduced && !this.playing && this.t === 0) this.toggle();
      }).observe(host(this).$root);
      this.rebuild(false);
    },

    set(change: Partial<StudioParams>) {
      this.custom = null;
      this.p = { ...STUDIO_DEFAULTS, ...this.p, ...change };
      this.rebuild(true);
    },

    rebuild(write: boolean) {
      run = runStudio(this.custom ?? studioScenario(this.p));
      this.json = run.json;
      this.hash = run.compiled.hash;
      this.duration = run.compiled.duration;
      this.errors = [];
      this.t = 0;
      if (write) replaceQuery(writeStudio(location.search, this.p, this.custom));
      this.draw();
    },

    /** A seed from the number field: an integer of 32 bits, else the field shows the old one. */
    setSeed(input: HTMLInputElement) {
      const n = Number(input.value);
      if (input.value !== '' && Number.isInteger(n) && n >= 0 && n <= 0xffffffff) {
        this.set({ seed: n });
      } else input.value = String(this.p.seed);
    },

    reset() {
      this.playing = false;
      this.custom = null;
      this.p = { ...STUDIO_DEFAULTS };
      this.rebuild(true);
    },

    toggle() {
      this.playing = !this.playing;
      if (!this.playing) return;
      last = performance.now();
      const tick = (now: number) => {
        if (!this.playing) return;
        if (seen && !document.hidden) {
          this.t = (this.t + Math.min(100, now - last)) % this.duration;
          this.draw();
        }
        last = now;
        frame = requestAnimationFrame(tick);
      };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    },

    seek(t: number) {
      this.playing = false;
      this.t = Math.min(Math.max(0, t), this.duration);
      this.draw();
    },

    apply() {
      try {
        this.custom = parseScenario(JSON.parse(this.json));
        this.playing = false;
        this.rebuild(true);
      } catch (e) {
        this.errors = e instanceof ScenarioError
          ? e.diagnostics.map((d) => `${d.path || '/'}: ${d.message}`)
          : [(e as Error).message];
      }
    },

    download() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([this.json], { type: 'application/json' }));
      a.download = `${run!.compiled.scenario.id}.scenario.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    },

    draw() {
      const f = studioFrame(run!, this.t);
      const k = tokens({ dark: document.documentElement.classList.contains('dark') });
      for (const [ref, pose, accent] of [['truth', f.truth, k.muted],
        ['observed', f.observed, k.line]] as const) {
        const c = host(this).$refs[ref] as HTMLCanvasElement;
        const width = c.clientWidth || 320;
        const height = c.clientHeight || 240;
        c.width = width;
        c.height = height;
        drawPose(c.getContext('2d')!, pose, { width, height, mirror: false, accent });
      }
      this.truthText = f.truth ? f.doing.map(describe).join(', ') || W.rest : W.nobody;
      this.observedText = f.dropped ? W.dropped : !f.observed ? W.nobody
        : f.hidden ? `${W.hidden} ${f.hidden}` : W.seen;
      this.recognisedText = f.recognised.slice(-4).map((r) => word(r.label)).join(', ')
        || W.nothingYet;
      const extra = run!.comparison.extra.filter((x) => x.t <= this.t).length;
      this.score = `${W.matched} ${f.matched}/${run!.comparison.generated.length} · `
        + `${W.missed} ${f.missed} · ${W.extra} ${extra}`;
    },
  };
}
