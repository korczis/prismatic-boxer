import { massOf, loadPrefs } from '../biomech/prefs';
import { MAX, maxButton } from '../ui/viz-frame';
import type { PoseFrame } from '../vision/types';
import { estimateNote, failNote } from './common';
import type { SkeletonView } from './view';

/**
 * The 3D panel of the training view (`?3d=1`): the body the camera sees, turnable, beside the
 * picture. Off by default, because drawing it competes with the pose model for the processor;
 * three.js loads the first time it is switched on.
 */
export interface LivePanel {
  /** A new source: its own skeleton, mirrored like the camera's picture. */
  start(synthetic: boolean): void;
  push(frame: PoseFrame | null, t: number, raw: PoseFrame | null): void;
  /** Switches the panel; whether it is now on. */
  toggle(): boolean;
  dispose(): void;
}

export function livePanel(host: HTMLElement, on: boolean): LivePanel {
  let view: SkeletonView | null = null;
  /** The source that runs, as start() named it; null before the first. */
  let source: boolean | null = null;
  /** Bumped by every change: a mount that finds it changed gives up. */
  let gen = 0;

  function clear(): void {
    gen++;
    view?.dispose();
    view = null;
    host.replaceChildren();
    host.hidden = !on;
  }

  async function mount(synthetic: boolean): Promise<void> {
    clear();
    if (!on) return;
    const mine = gen;
    const box = document.createElement('div');
    box.className = 'h-72 w-full sm:h-96';
    // It grows with the panel when the panel fills the screen (src/ui/viz-frame.ts).
    box.dataset.chart = 'live-3d';
    const foot = document.createElement('div');
    foot.className = 'mt-2 flex items-center justify-between gap-2';
    const note = document.createElement('p');
    note.className = 'text-sm text-gray-600 dark:text-gray-400';
    foot.append(note);
    foot.insertAdjacentHTML('beforeend', maxButton('live-3d', '', host.classList.contains(MAX),
      'živou 3D kostru'));
    host.append(box, foot);
    try {
      const { createSkeletonView } = await import('./view');
      const v = await createSkeletonView(box, { label: 'Živá 3D kostra', controls: 'none',
        layers: ['body', 'skeleton', 'trails', 'hits'] },
      { live: true, synthetic, massKg: massOf(loadPrefs()) });
      if (mine !== gen) return v.dispose();
      v.setMirror(!synthetic);
      view = v;
      note.textContent = `Tahem do strany kostru otočíš. Hloubka z jedné kamery a síla zásahu `
        + `jsou odhad, ne měření: ${estimateNote(v.track)}.`;
    } catch (e) {
      if (mine === gen) box.replaceWith(failNote(e));
    }
  }

  clear();
  return {
    start(synthetic) {
      source = synthetic;
      void mount(synthetic);
    },
    push: (frame, t, raw) => void view?.push(frame, t, raw),
    toggle() {
      on = !on;
      if (source === null) clear();
      else void mount(source);
      return on;
    },
    dispose() {
      on = false;
      clear();
    },
  };
}
