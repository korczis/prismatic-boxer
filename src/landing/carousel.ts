import { defineBoxerSkeleton, TAG, type BoxerSkeleton } from '../viz3d/element';
import type { SkeletonView } from '../viz3d/view';
import { clipSpec, type Clip } from './live-clip';

/**
 * The live cards of the carousel (#ukazky; markup: src/landing/render.ts `carousel`). The slide
 * on show mounts the shared 3D skeleton (src/viz3d) over its still while the carousel is on
 * screen, and drops it when another slide comes or the carousel leaves: one card draws at a time,
 * through the component's one WebGL context, and three.js loads only once a card is seen. Its
 * play button moves the athlete as well as the slides; under reduced motion or data saving
 * (`still`) a card keeps its still, and three.js stays unloaded, until the person presses play.
 */
export interface LiveCarousel {
  /** The slide now shown. */
  show(i: number): void;
  /** Whether the carousel plays (the slides and the athlete). */
  play(on: boolean): void;
}

export function mountCarousel(root: HTMLElement, still: boolean, playing: boolean,
  slide: number): LiveCarousel {
  defineBoxerSkeleton();
  const slides = [...root.querySelectorAll<HTMLElement>('[data-slide]')];
  const note = root.querySelector<HTMLElement>('[data-testid="carousel-failed"]')!;
  let current = slide;
  let plays = playing;
  let near = false;
  let el: BoxerSkeleton | null = null;
  let on: HTMLElement | null = null;

  const apply = (v: SkeletonView) => {
    if (plays !== (v.info().state === 'playing')) {
      if (plays) v.play();
      else v.pause();
    }
  };

  function sync(): void {
    const want = near && (plays || !still) ? slides[current] : null;
    if (on && on !== want) {
      el!.remove();
      on.dataset.state = 'still';
      el = null;
      on = null;
    }
    if (want && !el) {
      const stage = want.querySelector<HTMLElement>('[data-stage]')!;
      el = document.createElement(TAG) as BoxerSkeleton;
      el.className = 'absolute inset-0 h-full';
      el.style.aspectRatio = 'auto';
      el.spec = clipSpec(JSON.parse(stage.dataset.clip!) as Clip, plays,
        want.querySelector('a')!.textContent!.trim());
      want.dataset.state = 'loading';
      stage.append(el);
      on = want;
    } else if (el?.view) apply(el.view);
  }

  for (const s of slides) {
    s.addEventListener('skeleton-ready', (e) => {
      s.dataset.state = 'live';
      apply((e as CustomEvent<SkeletonView>).detail);
    });
    // The still stays; the carousel says once why nothing moves.
    s.addEventListener('skeleton-error', () => {
      s.querySelector<HTMLElement>(TAG)!.hidden = true;
      s.dataset.state = 'failed';
      note.hidden = false;
    });
  }
  new IntersectionObserver((seen) => {
    near = seen[seen.length - 1].isIntersecting;
    sync();
  }).observe(root);
  root.dataset.ready = 'true';
  return {
    show(i: number) {
      current = i;
      sync();
    },
    play(x: boolean) {
      plays = x;
      sync();
    },
  };
}
