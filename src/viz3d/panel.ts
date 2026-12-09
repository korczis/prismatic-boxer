import type { Technique } from '../analysis/techniques';
import { BTN, CARD, esc, icon } from '../ui/dom';
import {
  FIGURE_AT, FIGURE_PITCH, FIGURE_YAW, figureSlotClass, figureSvg, type FigureSpec,
} from '../ui/figure';
import { href, setParams } from '../ui/router';
import { MAX, maximisable } from '../ui/viz-frame';
import { failNote } from './common';
import type { SkeletonView } from './view';

/**
 * The moving figure of a page that explains a movement (a guide, an entity page, a glossary
 * entry): the generic 3D skeleton with one slider, one pause and one full-screen button, its
 * moment and size in the address. The page starts with the 2D figure, drawn at once; three.js
 * loads when the figure comes near the screen and the skeleton takes the figure's place. Without
 * WebGL, or without a connection, the 2D figure stays and the same buttons drive it. Importing
 * this module loads no three.js.
 */

/** The laboratory address of a technique. */
export const labHref = (t: Pick<Technique, 'id'>): string =>
  href('/laborator', { technique: t.id, speed: '0.5' });

/** How far from the screen a figure starts to load. */
const NEAR = '200px';
/** How far the skeleton is looked at from (m), as the presets. */
const DIST = 3.2;
/** A third of real speed: a jab takes 0.3 s, too fast to follow. */
const SPEED = 1 / 3;
/** A figure inside a card: a thin border, no card of its own. */
export const INSET = 'rounded-lg border border-gray-200 p-3 dark:border-gray-700';

export interface Panel {
  figure: FigureSpec;
  title: string;
  /** The row of TECHNIQUES the figure shows: it plays with its guard, hits and lit chain. */
  technique?: string;
  /** Address parameters: the moment, and the full screen with the value that names this figure. */
  at: string;
  max: readonly [param: string, value: string];
  /** The frame's test id, the slot's, and the slider's id (one per page). */
  id: string;
  slot?: string;
  slider: string;
  /** Attributes of the slot that say what it shows. */
  attrs?: string;
  /** A sentence under the figure, as HTML; `brief`: nothing but it, where the page explains
   *  another figure in full. */
  note?: string;
  brief?: boolean;
  /** The frame's look in the page; absent: a card. */
  frame?: string;
}

/** The figure's frame; a figure that fills the screen needs its own ground and no margin. */
const frameOf = (p: Panel, max: boolean): string => `${p.frame ?? CARD} [&.viz-max]:mt-0
  [&.viz-max]:bg-white dark:[&.viz-max]:bg-gray-900 ${max ? MAX : ''}`;
const playIcon = (on: boolean) => icon(on ? 'pause' : 'play', 'h-6 w-6');

/** The moment (0..1) an address names for a figure; the usual still moment without one. */
export const momentOf = (params: URLSearchParams, name: string): number =>
  Math.min(1, Math.max(0, Number(params.get(name) ?? FIGURE_AT) || 0));

/** The figure as HTML. Its box has its final size from the start, so the page does not jump. */
export function panelHtml(p: Panel, at: number, max: boolean): string {
  const { motion, hand, foot } = p.figure;
  const tip = foot ? 'kotníku' : hand ? 'zápěstí' : 'hlavy';
  return `<figure class="${frameOf(p, max)}" data-testid="${esc(p.id)}" data-max="${max}"
      data-frame="${esc(p.id)}" data-renderer="svg">
    <div data-testid="${esc(p.slot ?? 'figure')}" ${p.attrs ?? ''}
      class="${figureSlotClass(max)}" data-bind="figure" data-chart="figure">${
      figureSvg(p.figure, { at, title: p.title })}</div>
    <div class="mt-2 flex items-center gap-2">
      <button type="button" data-testid="figure-play" aria-pressed="false"
        aria-label="Přehrát pohyb" class="${BTN.secondary} px-3">${playIcon(false)}</button>
      <label for="${esc(p.slider)}" class="sr-only">Okamžik pohybu</label>
      <input id="${esc(p.slider)}" type="range" min="0" max="100" step="1" value="${
        Math.round(at * 100)}" data-testid="figure-at" class="h-11 w-full min-w-0 cursor-pointer
        accent-primary-400" />
      <button type="button" data-testid="figure-max" data-viz-max aria-pressed="${max}"
        aria-label="Na celou obrazovku (Esc vrátí)" class="${BTN.secondary} px-3">${
        icon('expand', 'h-6 w-6')}</button>
    </div>
    <figcaption class="mt-2 text-sm break-words text-gray-600 dark:text-gray-400">${p.note
      ?? ''}${p.brief ? '' : ` Syntetický sportovec, pohyb <code>${esc(motion)}</code>, třikrát zpomaleně. Pohyb
      počítá stejný model těla jako ukázka v tréninku. <span data-only="svg">Šedě celý pohyb,
      zeleně dráha ${tip}, plně okamžik z posuvníku.</span><span data-only="webgl" hidden>Tahem
      do strany kostru otočíš.</span>${p.technique ? ` <a href="${esc(labHref({
      id: p.technique }))}" data-testid="figure-lab" class="inline-flex min-h-11 items-center
      font-medium text-primary-800 underline dark:text-primary-400">Vrstvy, graf a hodnoty v 3D
      laboratoři</a>` : ''}`}</figcaption>
  </figure>`;
}

export interface PanelHandle {
  /** Brings a figure that fills the screen back. */
  close(): void;
  dispose(): void;
}

/** Drives the figure panelHtml wrote into `root`. It plays by itself unless the address names a
 *  moment or the system asks for less motion. */
export function mountPanel(root: HTMLElement, p: Panel, params: URLSearchParams): PanelHandle {
  const el = root.querySelector<HTMLElement>(`[data-testid="${p.id}"]`)!;
  const q = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="${id}"]`)!;
  const slot = el.querySelector<HTMLElement>('[data-bind="figure"]')!;
  const slider = q<HTMLInputElement>('figure-at');
  const play = q('figure-play');
  let at = momentOf(params, p.at);
  let playing = !params.has(p.at) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let view: SkeletonView | null = null;
  /** "Prohlédnout ve VR", shown in full screen where the browser has VR. */
  let xr: HTMLButtonElement | null = null;
  let disposed = false;
  let visible = false;
  let frame = 0;
  let last = 0;

  const showAt = () => {
    slider.value = String(Math.round(at * 100));
  };
  const showPlaying = () => {
    play.setAttribute('aria-pressed', String(playing));
    play.setAttribute('aria-label', playing ? 'Pozastavit pohyb' : 'Přehrát pohyb');
    play.innerHTML = playIcon(playing);
  };
  const draw = () => {
    slot.innerHTML = figureSvg(p.figure, { at, title: p.title });
    showAt();
  };

  // ---- the 2D figure: until the skeleton is there, or for good ----
  const tick = (now: number) => {
    at = (at + (now - (last || now)) * SPEED / (p.figure.to - p.figure.from)) % 1;
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  };
  /** Runs the 2D figure only while it plays, is seen, and no skeleton took its place. */
  const run = () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (playing && visible && !view && !disposed) frame = requestAnimationFrame(tick);
  };

  // ---- the skeleton ----
  const seek = () => {
    const { window: w, start } = view!.track;
    view!.seek(w!.from + at * (w!.to - w!.from) - start);
  };
  async function load(): Promise<void> {
    const [three, prefs] = await Promise.all([import('./view'), import('../biomech/prefs')]);
    // Without WebGL the 2D figure shows more than the skeleton's own 2D drawing.
    if (disposed || !three.shared().gl) return;
    const massKg = prefs.massOf(prefs.loadPrefs());
    const track = p.technique ? await three.clipOf({ technique: p.technique }, { massKg })
      : three.motionTrack(p.figure, massKg);
    const [yaw, pitch] = p.figure.view ?? [FIGURE_YAW, FIGURE_PITCH];
    const v = await three.createSkeletonView(slot, { label: `3D kostra: ${p.title}`,
      camera: { yaw, pitch, dist: DIST }, playback: { autoplay: false, speed: SPEED } },
    { track, massKg, bar: false });
    if (disposed) return v.dispose();
    for (const old of [...slot.children]) if (old !== v.root) old.remove();
    view = v;
    run();
    el.dataset.renderer = 'webgl';
    for (const s of el.querySelectorAll<HTMLElement>('[data-only]')) {
      s.hidden = s.dataset.only !== 'webgl';
    }
    seek();
    if (playing) v.play();
    v.onChange((i) => {
      const w = v.track.window!;
      at = Math.min(1, Math.max(0, (i.time + v.track.start - w.from) / (w.to - w.from)));
      showAt();
      // The space bar over the skeleton plays and stops it too.
      if (i.state === (playing ? 'paused' : 'playing')) {
        playing = !playing;
        showPlaying();
      }
    });
    // VR from the full screen, where the browser has it (src/viz3d/xr-button.ts).
    xr = await three.xrButton(() => view, `${BTN.secondary} shrink-0 px-3`);
    if (xr && !disposed) {
      xr.hidden = !el.classList.contains(MAX);
      q('figure-max').before(xr);
    }
  }

  // ---- buttons ----
  const setPlaying = (on: boolean) => {
    playing = on;
    showPlaying();
    if (!view) run();
    else if (on) view.play();
    else view.pause();
  };
  play.addEventListener('click', () => {
    setPlaying(!playing);
    setParams({ [p.at]: playing ? null : at.toFixed(2) });
  });
  slider.addEventListener('input', () => {
    // Stopping the skeleton moves the slider to where it stopped.
    const wanted = Number(slider.value) / 100;
    setPlaying(false);
    at = wanted;
    if (view) seek();
    else draw();
  });
  // The address once the slider is let go, not at every step of a drag (Safari limits them).
  slider.addEventListener('change', () => setParams({ [p.at]: at.toFixed(2) }));

  const unframe = maximisable(el, (on) => {
    if (xr) xr.hidden = !on;
    setParams({ [p.max[0]]: on ? p.max[1] : null });
    el.dataset.max = String(on);
    slot.className = figureSlotClass(on);
  });

  const near = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    near.disconnect();
    load().catch((e) => {
      if (!disposed) slot.after(failNote(e));
    });
  }, { rootMargin: NEAR });
  near.observe(el);
  const seen = new IntersectionObserver((s) => {
    visible = s[s.length - 1].isIntersecting;
    run();
  });
  seen.observe(slot);
  showPlaying();

  return {
    close() {
      if (el.classList.contains(MAX)) q('figure-max').click();
    },
    dispose() {
      disposed = true;
      run();
      near.disconnect();
      seen.disconnect();
      unframe();
      view?.dispose();
    },
  };
}
