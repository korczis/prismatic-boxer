import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pose } from '../../src/demo/synth';
import { PRESETS, VIEW_DEFAULTS } from '../../src/landing/controls';
import { Viewfinder } from '../../src/landing/viewfinder';
import { framingOverlay } from '../../src/ui/framing';

// The virtual camera's loop, frame by frame on a clock the test turns: it runs only on screen and
// unpaused, holds still otherwise, and its overlay keeps one status node. The real page, in a real
// browser, is tests/e2e/landing-honest.spec.ts.

/** An element as far as the view uses one: each selector finds one lasting child. */
class El {
  hidden = false;
  className = '';
  dataset: Record<string, string> = {};
  children = new Map<string, El>();
  attributes = new Map<string, string>();
  /** How many times the markup was written. */
  writes = 0;
  private html = '';

  get innerHTML() {
    return this.html;
  }

  set innerHTML(html: string) {
    this.html = html;
    this.writes += 1;
  }

  get lastElementChild() {
    return this.querySelector(':last-child');
  }

  querySelector(selector: string): El {
    if (!this.children.has(selector)) this.children.set(selector, new El());
    return this.children.get(selector)!;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
}
const dom = (e: El) => e as unknown as HTMLElement;

let now = 0;
let next: ((t: number) => void) | null = null;
let onScreen: (visible: boolean) => void;
let resized: () => void;

/** Runs the pending animation frame `ms` later; false when the loop asked for none. */
function frame(ms = 20): boolean {
  const run = next;
  next = null;
  now += ms;
  run?.(now);
  return !!run;
}

beforeEach(() => {
  now = 1000;
  next = null;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => {
    next = f;
    return 1;
  });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(then: (entries: Array<{ isIntersecting: boolean }>) => void) {
      onScreen = (isIntersecting) => then([{ isIntersecting }]);
    }

    observe() {}
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(then: () => void) {
      resized = then;
    }

    observe() {}
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the virtual camera\'s loop', () => {
  const open = (paused = false) => {
    const host = new El();
    const details = new El();
    const view = new Viewfinder(dom(host), dom(details), { ...VIEW_DEFAULTS }, paused);
    return { details, host, view, bones: host.querySelector('[data-vf-bones]'),
      status: host.querySelector('[data-vf-overlay]').querySelector('[role="status"]') };
  };

  it('moves only on screen and unpaused', () => {
    const { bones, view } = open();
    const first = bones.innerHTML;
    expect(first).toContain('<line ');
    expect(frame()).toBe(false);
    onScreen(true);
    frame();
    const moved = bones.innerHTML;
    expect(moved).not.toBe(first);
    // Paused: the frame under way is the last one, and playing starts the loop again.
    view.setPaused(true);
    frame();
    expect(frame()).toBe(false);
    view.setPaused(false);
    expect(frame()).toBe(true);
    // Off screen it stops the same way.
    onScreen(false);
    frame();
    expect(frame()).toBe(false);
  });

  it('holds its first frame when opened paused (reduced motion)', () => {
    const { bones } = open(true);
    const still = bones.innerHTML;
    onScreen(true);
    expect(frame()).toBe(false);
    expect(bones.innerHTML).toBe(still);
  });

  it('after a long gap goes on by at most a tenth of a second', () => {
    const a = open();
    onScreen(true);
    frame(60_000);
    const b = open();
    onScreen(true);
    frame(100);
    expect(a.bones.innerHTML).toBe(b.bones.innerHTML);
  });

  it('judges a new camera at once, and starts a new motion from its own beginning', () => {
    const { bones, details, host, status, view } = open();
    expect(status.dataset.advice).toBe('ok');
    expect(details.innerHTML).toContain('všechny cviky');
    expect(details.innerHTML).not.toContain('framing-unseen');
    const close = PRESETS.find((p) => p.id === 'close')!;
    view.set({ motion: 'circles', ...close.params });
    expect(status.dataset.advice).toBe(close.expect);
    expect(host.dataset.params).toBe('circles,1.6,0');
    expect(details.innerHTML).toContain('data-testid="framing-joints"');
    onScreen(true);
    for (let i = 0; i < 5; i++) frame();
    view.set({ ...VIEW_DEFAULTS, motion: 'pushups' });
    const started = bones.innerHTML;
    for (let i = 0; i < 5; i++) frame();
    view.set({ ...VIEW_DEFAULTS });
    view.set({ ...VIEW_DEFAULTS, motion: 'pushups' });
    expect(bones.innerHTML).toBe(started);
  });

  it('writes the status only when the advice changes', () => {
    const { status } = open();
    onScreen(true);
    for (let i = 0; i < 50; i++) frame();
    expect(status.writes).toBe(1);
  });
});

describe('the framing overlay', () => {
  it('measures its advice again only when the advice or the picture changes', () => {
    const host = new El();
    const measure = vi.fn(() => ({ left: 0, top: 0, right: 90, bottom: 30 }));
    const status = host.querySelector('[role="status"]');
    Object.assign(host, { getBoundingClientRect: measure });
    Object.assign(status, { getBoundingClientRect: measure });
    const overlay = framingOverlay(dom(host));
    const paint = () => {
      overlay.repaint();
      overlay.update(null, 4 / 3, true);
      return overlay.badge;
    };
    expect(overlay.badge).toBeNull();
    expect(paint()).toEqual({ right: 90, bottom: 30 });
    paint();
    expect(measure).toHaveBeenCalledTimes(2);
    resized();
    paint();
    expect(measure).toHaveBeenCalledTimes(4);
  });

  it('tells a phone which joints are missing, not which have only one side in view', () => {
    const over = new El();
    const overlay = framingOverlay(dom(over));
    overlay.update(null, 4 / 3, true);
    expect(over.lastElementChild.innerHTML).toMatch(/Nevidím: [^<]*ramena/);
    // From the side the far joints are hidden: one of each pair is enough for the push-ups.
    const side = structuredClone(pose('pushups', 0)!);
    side.image.forEach((l, i) => {
      if (i > 10 && i % 2 === 0) l.visibility = 0;
    });
    overlay.repaint();
    overlay.update(side, 4 / 3, true);
    expect(over.lastElementChild.innerHTML).toMatch(/data-joint="shoulders"\s+data-seen="1"/);
    expect(over.lastElementChild.innerHTML).not.toContain('framing-unseen');
  });

  it('lists the joints over the picture unless given a place below, and clears both', () => {
    const over = new El();
    const overlay = framingOverlay(dom(over));
    overlay.update(null, 4 / 3, true);
    expect(over.lastElementChild.innerHTML).toContain('data-testid="framing-joints"');
    overlay.clear();
    expect(over.innerHTML).toBe('');
    const below = new El();
    const split = framingOverlay(dom(new El()), undefined, dom(below));
    split.update(null, 4 / 3, true);
    expect(below.innerHTML).toContain('data-testid="framing-joints"');
    // A phone's short form is for the small picture only: below it everything is readable.
    expect(over.lastElementChild.writes).toBe(1);
    expect(over.lastElementChild.innerHTML).toContain('truncate');
    expect(below.innerHTML).not.toContain('truncate');
    split.clear();
    expect(below.innerHTML).toBe('');
  });
});
