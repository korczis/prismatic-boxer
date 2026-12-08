import type { Stance } from '../analysis/techniques';
import { EXERCISE_FILES } from '../content';
import type { Motion } from '../demo/synth';
import { scriptFailure, scriptsLoading, watchScripts } from '../kernel/scripts';
import { weeklyLoad } from '../store/analyses';
import { Journal } from '../store/journal';
import { addDays, dayOf } from '../ui/format';
import { KERNEL_FAILED } from '../ui/labels';
import type { Exercise } from '../vision/types';
import { defineBoxerSkeleton, TAG, type BoxerSkeleton } from '../viz3d/element';
import type { SkeletonSpec } from '../viz3d/spec';
import type { SkeletonView } from '../viz3d/view';
import { cameraFor, panelHtml } from './card-panel';
import {
  exerciseFrames, litJoints, LOOPS, readCards, readGauge, writeCards, writeGauge,
  type CardSettings, type CardsState, type CardView,
} from './card-state';
import { GAUGE_STILL_MS, gaugeHtml, gaugeReplay, loadHtml } from './insight';
import { KERNEL_FAILED_HTML } from './live';

/**
 * The live cards of #cviky (markup: src/landing/render.ts `techniques`). A card on screen mounts
 * the shared 3D skeleton (src/viz3d) over its still and drops it again when it leaves, so
 * three.js loads with the first card seen, the page has the component's one WebGL context, and a
 * phone draws the card or two it shows. Reduced motion keeps the stills: three.js loads only for
 * a card the person opens, or after they press play.
 */

interface Card {
  id: string;
  root: HTMLElement;
  stage: HTMLElement;
  toggle: HTMLElement;
  panel: HTMLElement;
  base: CardSettings;
  settings: CardSettings;
  /** Its own play or pause, when the person chose one; else the section's. */
  play: boolean | null;
  near: boolean;
  el: BoxerSkeleton | null;
}

export function mountCards(root: HTMLElement, reduced: boolean,
  replace: (query: string) => void): void {
  defineBoxerSkeleton();
  const $ = <T extends HTMLElement>(s: string, in_: HTMLElement = root) => in_.querySelector<T>(s)!;
  const cards = [...root.querySelectorAll<HTMLElement>('[data-tile]')].map((el): Card => {
    const d = el.dataset;
    const base: CardSettings = { speed: Number(d.speed), view: 'own', side: 'left',
      stance: (d.stance || null) as Stance | null };
    return { id: d.tile!, root: el, stage: $('[data-stage]', el), toggle: $('[data-toggle]', el),
      panel: $('[data-panel]', el), base, settings: { ...base }, play: null, near: false, el: null };
  });
  const byId = (id: string | null) => cards.find((c) => c.id === id) ?? null;
  const links = [...root.querySelectorAll<HTMLAnchorElement>('[data-group-link]')];
  const first = links[0].dataset.groupLink!;
  const start = readCards(location.search);
  let open = byId(start.card);
  let group = open?.root.dataset.group
    ?? links.find((a) => a.dataset.groupLink === start.group)?.dataset.groupLink ?? first;
  let playing = !reduced && !start.paused;
  let maximised = start.maximised && open !== null;
  if (open) {
    // A card without a stance takes none from the address.
    open.settings = { ...open.base, ...start.settings,
      stance: open.base.stance && (start.settings.stance ?? open.base.stance) };
  }
  const motion = $('[data-testid="cards-motion"]');
  const note = $('[data-testid="cards-note"]');
  const plays = (c: Card) => c.play ?? playing;

  function specOf(c: Card): SkeletonSpec {
    const d = c.root.dataset;
    const ex = c.id as Exercise;
    const what: SkeletonSpec = d.kind === 'technique' ? { technique: c.id }
      : { frames: exerciseFrames(ex, d.motion as Motion), style: { highlight: litJoints(ex) } };
    return { ...what, controls: 'none', playback: { autoplay: plays(c), loop: true,
      ...(d.kind === 'exercise' ? { at: LOOPS[ex].still } : {}) } };
  }

  function apply(c: Card, v: SkeletonView): void {
    v.setSpeed(c.settings.speed);
    v.setCamera(cameraFor(c.settings, c.root.dataset.view!.split(',').map(Number)));
    v.setMirror(c.settings.stance !== c.base.stance);
    if (plays(c) !== (v.info().state === 'playing')) {
      if (plays(c)) v.play();
      else v.pause();
    }
  }

  /** Mounts the cards on screen, drops the others, and gives each its settings. */
  function sync(): void {
    for (const c of cards) {
      // The open card stays mounted while its controls are used; off screen it draws nothing.
      const want = c === open || (c.near && !maximised && (!reduced || playing));
      if (want && !c.el) {
        c.el = document.createElement(TAG) as BoxerSkeleton;
        c.el.className = 'absolute inset-0 h-full';
        c.el.style.aspectRatio = 'auto';
        c.el.spec = specOf(c);
        c.root.dataset.state = 'loading';
        c.stage.append(c.el);
      } else if (!want && c.el) {
        c.el.remove();
        c.el = null;
        c.root.dataset.state = 'still';
      } else if (c.el?.view) apply(c, c.el.view);
    }
  }

  /** Writes the state into the page: the group, the open card and its panel, the buttons. */
  function paint(): void {
    for (const c of cards) {
      const on = c === open;
      c.root.hidden = c.root.dataset.group !== group;
      c.root.classList.toggle('sim-max', on && maximised);
      c.toggle.setAttribute('aria-expanded', String(on));
      c.panel.hidden = !on;
      c.panel.innerHTML = on ? panelHtml(c.settings, plays(c), maximised, $('template', c.root).innerHTML) : '';
    }
    for (const a of links) {
      if (a.dataset.groupLink === group) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
    motion.textContent = playing ? 'Pozastavit pohyb' : 'Přehrát pohyb';
    sync();
  }

  function update(): void {
    const state: CardsState = { card: open?.id ?? null, group: group === first || open ? null : group,
      paused: !playing && !reduced, maximised, settings: open?.settings ?? {} };
    replace(writeCards(location.search, state, open?.base ?? null));
    // The panel is drawn again: the control that had the focus gets it back.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.testid;
    paint();
    if (focused && open) open.panel.querySelector<HTMLElement>(`[data-testid="${focused}"]`)?.focus();
  }

  function setMaximised(on: boolean): void {
    maximised = on;
    document.body.style.overflow = on ? 'hidden' : '';
    update();
    $('[data-act="max"]', open!.panel).focus();
  }

  for (const c of cards) {
    c.toggle.addEventListener('click', (e) => {
      e.preventDefault();
      if (maximised) setMaximised(false);
      open = open === c ? null : c;
      update();
    });
    c.panel.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      if (el.dataset.set === 'speed') c.settings.speed = Number(el.value);
      else c.settings.view = el.value as CardView;
      update();
    });
    c.panel.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).dataset.act;
      if (!act) return;
      if (act === 'max') {
        setMaximised(!maximised);
        return;
      }
      if (act === 'side') c.settings.side = c.settings.side === 'left' ? 'right' : 'left';
      if (act === 'stance') {
        c.settings.stance = c.settings.stance === 'orthodox' ? 'southpaw' : 'orthodox';
      }
      if (act === 'play') c.play = !plays(c);
      update();
    });
    c.root.addEventListener('skeleton-ready', (e) => {
      c.root.dataset.state = 'live';
      apply(c, (e as CustomEvent<SkeletonView>).detail);
    });
    // The still stays; the section says once why nothing moves.
    c.root.addEventListener('skeleton-error', () => {
      c.el!.hidden = true;
      c.root.dataset.state = 'failed';
      note.hidden = false;
    });
  }
  for (const a of links) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      group = a.dataset.groupLink!;
      open = null;
      update();
    });
  }
  motion.addEventListener('click', () => {
    playing = !playing;
    for (const c of cards) c.play = null;
    update();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && maximised) setMaximised(false);
  });

  const io = new IntersectionObserver((seen) => {
    for (const s of seen) cards.find((c) => c.stage === s.target)!.near = s.isIntersecting;
    sync();
  });
  for (const c of cards) io.observe(c.stage);
  paint();
  // Only for its own card: the simulator or the laboratory may be the maximised one.
  if (maximised) document.body.style.overflow = 'hidden';
  root.dataset.ready = 'true';
  if (open) open.root.scrollIntoView({ block: 'center', behavior: 'instant' });
  else if (group !== first) root.scrollIntoView({ behavior: 'instant' });

  mountGauge(root, () => playing, replace);
  ownLoad($('[data-testid="landing-analyses"]'));
}

/**
 * The threshold gauge: a replay on screen while the section plays, one still reading otherwise.
 * An exercise counted by a script (ADR 0012) waits for the kernel, and says so when it failed.
 */
function mountGauge(root: HTMLElement, playing: () => boolean,
  replace: (query: string) => void): void {
  const card = root.querySelector<HTMLAnchorElement>('[data-testid="landing-gauge"]')!;
  const box = card.querySelector<HTMLElement>('[data-gauge]')!;
  const name = card.querySelector<HTMLElement>('[data-gauge-name]')!;
  const picks = [...root.querySelectorAll<HTMLButtonElement>('[data-gauge-pick]')];
  let chosen: HTMLButtonElement;
  let at: ReturnType<typeof gaugeReplay> | null = null;
  let t = 0;
  let last = 0;
  let visible = false;
  let raf = 0;
  const draw = () => {
    const gauge = at?.(t);
    // A script that failed on this very frame took the replay away and said so.
    if (!gauge || !at) return;
    box.innerHTML = gaugeHtml(gauge);
    box.dataset.t = String(Math.round(t));
  };
  const start = () => {
    const ex = chosen.dataset.gaugePick as Exercise;
    at = null;
    t = GAUGE_STILL_MS;
    if (ex in EXERCISE_FILES && (scriptsLoading() || scriptFailure())) {
      delete box.dataset.t;
      box.innerHTML = scriptFailure() ? KERNEL_FAILED_HTML : '<span class="block p-4 text-sm '
        + `text-gray-600 dark:text-gray-300" data-testid="gauge-loading">${
          KERNEL_FAILED.loading}</span>`;
      return;
    }
    at = gaugeReplay(ex, chosen.dataset.motion as Motion);
    draw();
  };
  const pick = (b: HTMLButtonElement) => {
    chosen = b;
    for (const x of picks) x.setAttribute('aria-pressed', String(x === b));
    card.href = b.dataset.href!;
    name.textContent = b.textContent;
    box.dataset.exercise = b.dataset.gaugePick;
    start();
  };
  const loop = (now: number) => {
    raf = visible ? requestAnimationFrame(loop) : 0;
    // A tab that slept does not catch up: at most a tenth of a second per frame.
    if (playing()) {
      t += Math.min(100, now - last);
      draw();
    }
    last = now;
  };
  for (const b of picks) {
    b.addEventListener('click', () => {
      pick(b);
      replace(writeGauge(location.search, b.dataset.gaugePick as Exercise));
    });
  }
  pick(picks.find((b) => b.dataset.gaugePick === readGauge(location.search)) ?? picks[0]);
  watchScripts(() => {
    if (chosen.dataset.gaugePick! in EXERCISE_FILES) start();
  });
  new IntersectionObserver((seen) => {
    visible = seen[seen.length - 1].isIntersecting;
    last = performance.now();
    if (visible && !raf) raf = requestAnimationFrame(loop);
  }).observe(card);
}

/** A visitor who already trains here sees their own weeks; nothing is written or sent. */
function ownLoad(card: HTMLAnchorElement): void {
  const journal = new Journal();
  const sessions = journal.list();
  if (!sessions.length) return;
  const today = new Date();
  const goal = journal.goal.daysPerWeek;
  const from = addDays(today, -7 * (Number(card.dataset.weeks) - 1));
  card.querySelector('[data-load]')!.innerHTML = loadHtml(weeklyLoad(sessions, goal, dayOf(from),
    dayOf(today), dayOf(today)), goal, true);
  card.dataset.source = 'own';
  card.href = card.href.replace('?demo=1', '');
}
