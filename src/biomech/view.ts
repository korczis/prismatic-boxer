import type { Coach } from '../analysis/coach';
import type { Kernel } from '../kernel';
import { at, createTsBiomech, S, type Biomech } from '../kernel/biomech';
import { drawPose } from '../vision/draw';
import { coverFit } from '../vision/fit';
import type { PoseFrame } from '../vision/types';
import type { BiomechCharts } from './charts';
import { diagnose, Hint } from './diagnose';
import { Hud } from './hud';
import { devPanelHtml, helpHtml, updateDevPanel } from './panel';
import { isPanel, loadPrefs, massOf, PANELS, savePrefs, type PanelId } from './prefs';
import { Recorder } from './telemetry';

const TITLES: Record<PanelId, string> = {
  charts: 'Grafy', metrics: 'Veličiny', help: 'Nápověda',
};
/** The text panels and the page's data attributes refresh this often (ms). */
const REFRESH_MS = 250;
/** A tracking jump explains a missing count for this long (ms). */
const JUMP_MS = 1000;

export interface FrameInfo {
  t: number;
  /** performance.now() when the frame arrived. */
  began: number;
  /** The picture under the overlay; null for the demo athlete. */
  video: HTMLVideoElement | null;
  /** The pose model's time on this frame (ms); null for the demo athlete. */
  detectMs: number | null;
  coach: Coach | null;
  /** Whether a missing count needs explaining now (not during a rest). */
  explain: boolean;
}

export interface BiomechView {
  /** The kernel whose biomechanics the overlay reads, from now on. */
  use(kernel: Kernel): void;
  /** Runs the kernel's filter and times it. */
  smooth(kernel: Kernel, frame: PoseFrame): PoseFrame;
  frame(frame: PoseFrame | null, info: FrameInfo): void;
  /** A new source: forgets the motion seen so far. */
  reset(): void;
  dispose(): void;
}

export interface ViewOptions {
  canvas: HTMLCanvasElement;
  /** Where the switch, the hint and the panels go. */
  host: HTMLElement;
  accent: string;
  /** The panel and overlay named in the page's address win over the saved ones. */
  params: URLSearchParams;
  setParams(changes: Record<string, string | null>): void;
}

const TAB = 'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm '
  + 'font-medium focus:ring-4 focus:ring-primary-300 focus:outline-none '
  + 'dark:focus:ring-primary-800';
const TAB_ON = 'bg-primary-400 text-gray-900';
const TAB_OFF = 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 '
  + 'dark:hover:bg-gray-700 dark:hover:text-white';

function markup(hud: boolean): string {
  return `<div class="flex flex-wrap items-center gap-2">
      <label class="inline-flex min-h-11 cursor-pointer items-center pe-2">
        <input type="checkbox" role="switch" class="peer sr-only" data-testid="hud-toggle"
          ${hud ? 'checked' : ''} />
        <span class="relative h-6 w-11 rounded-full bg-gray-200 peer-checked:bg-primary-600
          peer-focus-visible:ring-4 peer-focus-visible:ring-primary-300 after:absolute
          after:start-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:border
          after:border-gray-300 after:bg-white after:content-[''] peer-checked:after:translate-x-5
          dark:bg-gray-700 dark:peer-focus-visible:ring-primary-800"></span>
        <span class="ms-3 text-sm font-medium text-gray-900 dark:text-white">HUD</span>
      </label>
      <div class="flex flex-wrap gap-1" role="group" aria-label="Biomechanika">
        ${PANELS.map((id) => `<button type="button" class="${TAB}" data-panel="${id}"
          data-testid="bio-tab-${id}" aria-expanded="false" aria-controls="bio-panel">${TITLES[id]}
          </button>`).join('')}
      </div>
    </div>
    <p class="mt-2 min-h-10 text-sm text-gray-600 dark:text-gray-400" role="status"
      data-testid="hud-hint" data-reason=""></p>
    <p class="sr-only" data-testid="hud-readout"></p>
    <div id="bio-panel" class="mt-2" data-testid="bio-panel" hidden></div>`;
}

/**
 * The biomechanics of a training view: the overlay on the camera (HUD or plain skeleton), the
 * hint why nothing is counted, and one panel at a time: live charts, every metric, the help.
 * The choice lives in the address (?hud=, ?panel=) and is remembered in this browser.
 */
export function mountBiomech(o: ViewOptions): BiomechView {
  const prefs = loadPrefs();
  const ctx = o.canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const hud = new Hud();
  const rec = new Recorder();
  const twin = createTsBiomech(massOf(prefs));
  const asked = o.params.get('panel');
  let on = o.params.has('hud') ? o.params.get('hud') !== '0' : prefs.hud;
  let panel: PanelId | null = null;
  let bio: Biomech | null = null;
  let charts: BiomechCharts | null = null;
  let hint = new Hint();
  let tel = rec.snapshot();
  let refreshed = -Infinity;
  let jumps = 0;
  let jumpAt = -Infinity;
  let disposed = false;

  o.host.innerHTML = markup(on);
  const el = <T extends HTMLElement>(id: string) =>
    o.host.querySelector<T>(`[data-testid="${id}"]`)!;
  const toggle = el<HTMLInputElement>('hud-toggle');
  const box = el('bio-panel');
  const hintEl = el('hud-hint');
  const readout = el('hud-readout');

  function show(id: PanelId | null): void {
    charts?.dispose();
    charts = null;
    panel = id;
    box.hidden = id === null;
    box.dataset.panel = id ?? '';
    for (const b of o.host.querySelectorAll<HTMLElement>('[data-panel][aria-controls]')) {
      const open = b.dataset.panel === id;
      b.setAttribute('aria-expanded', String(open));
      b.className = `${TAB} ${open ? TAB_ON : TAB_OFF}`;
    }
    box.innerHTML = id === 'metrics' ? devPanelHtml() : id === 'help' ? helpHtml() : '';
    if (id === 'metrics') {
      twin.reset();
      if (bio) updateDevPanel(box, bio.out, tel);
    }
    // ECharts is large: it loads when the charts are first opened, not with the training.
    if (id === 'charts') {
      void import('./charts').then(({ mountBiomechCharts }) => {
        if (!disposed && panel === 'charts' && !charts) charts = mountBiomechCharts(box);
      });
    }
  }

  const onToggle = () => {
    on = toggle.checked;
    savePrefs({ hud: on });
    o.setParams({ hud: on ? '1' : '0' });
    hud.reset();
    refreshed = -Infinity;
  };
  const onTab = (ev: Event) => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-panel][aria-controls]');
    if (!b) return;
    const id = b.dataset.panel === panel ? null : (b.dataset.panel as PanelId);
    show(id);
    savePrefs({ panel: id ?? 'none' });
    o.setParams({ panel: id ?? 'none' });
  };
  toggle.addEventListener('change', onToggle);
  o.host.addEventListener('click', onTab);
  // Mobile first: on a phone nothing opens by itself; a wide screen has room for the charts.
  const wide = matchMedia('(min-width: 1024px)').matches;
  const first = asked ?? prefs.panel ?? (wide ? 'charts' : 'none');
  show(isPanel(first) ? first : null);

  function refresh(now: number): void {
    if (now - refreshed < REFRESH_MS) return;
    refreshed = now;
    tel = rec.snapshot();
    const d = o.canvas.dataset;
    d.overlay = on && bio ? 'hud' : 'skeleton';
    d.layers = hud.drawn.join(' ');
    d.frameMs = tel.frame.p95.toFixed(3);
    d.drawMs = tel.draw.p95.toFixed(3);
    if (!bio) return;
    d.kernel = bio.kind;
    readout.textContent = hud.summary(bio.out, tel);
    if (panel === 'metrics') updateDevPanel(box, bio.out, tel);
  }

  function paint(frame: PoseFrame | null, info: FrameInfo): void {
    if (!ctx) return;
    const { width, height } = o.canvas;
    const v = info.video;
    const fit = coverFit(v?.videoWidth ?? 0, v?.videoHeight ?? 0, width, height);
    const mirror = v !== null;
    if (on && bio) {
      const dpr = width / Math.max(1, o.canvas.clientWidth);
      hud.draw(ctx, frame, bio.out, tel, {
        width, height, dpr, mirror, fit, reducedMotion: still.matches,
        massKg: bio.out[at(S.MASS)],
      }, info.t);
    } else {
      hud.drawn = [];
      drawPose(ctx, frame, { width, height, mirror, fit, accent: o.accent });
    }
  }

  return {
    use(kernel) {
      bio = kernel.biomech;
      bio.reset();
      bio.setMass(massOf(loadPrefs()));
    },
    smooth(kernel, frame) {
      const t0 = performance.now();
      const out = kernel.smooth(frame);
      rec.time('smooth', performance.now() - t0);
      return out;
    },
    frame(frame, info) {
      if (info.detectMs !== null) rec.time('detect', info.detectMs);
      rec.observe(frame, info.coach);
      if (bio && frame) {
        const t0 = performance.now();
        const out = bio.step(frame);
        rec.time('biomech', performance.now() - t0);
        // The TypeScript twin runs beside the kernel only while somebody reads the speed-up.
        if (panel === 'metrics' && bio.kind === 'wasm') {
          const t1 = performance.now();
          twin.step(frame);
          rec.time('twin', performance.now() - t1);
        }
        charts?.push(frame.t, out);
        if (out[at(S.JUMPS)] > jumps) jumpAt = info.t;
        jumps = out[at(S.JUMPS)];
      }
      const d0 = performance.now();
      paint(frame, info);
      rec.time('draw', performance.now() - d0);
      if (bio) {
        const why = info.explain ? diagnose({
          frame, out: bio.out, state: rec, detected: info.coach?.detectedExercise ?? null,
          jumpy: info.t - jumpAt < JUMP_MS,
        }) : null;
        if (hint.update(why, info.t)) {
          hintEl.textContent = why?.text ?? '';
          hintEl.dataset.reason = why?.id ?? '';
        }
      }
      rec.time('frame', performance.now() - info.began);
      refresh(info.t);
    },
    reset() {
      bio?.reset();
      hud.reset();
      rec.reset();
      twin.reset();
      charts?.clear();
      hint = new Hint();
      hintEl.textContent = '';
      hintEl.dataset.reason = '';
      refreshed = jumpAt = -Infinity;
      jumps = 0;
      // The last pose of the source that ended does not stay on the screen.
      ctx?.clearRect(0, 0, o.canvas.width, o.canvas.height);
    },
    dispose() {
      disposed = true;
      toggle.removeEventListener('change', onToggle);
      o.host.removeEventListener('click', onTab);
      charts?.dispose();
      charts = null;
    },
  };
}
