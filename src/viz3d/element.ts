import { failNote } from './common';
import { ATTRIBUTES, mergeSpec, parseSpec, specFromAttributes, type SkeletonSpec } from './spec';
import type { SkeletonView } from './view';

/**
 * <boxer-skeleton>: the 3D skeleton as an HTML element. Its attributes are the flat form of the
 * spec (src/viz3d/spec.ts: technique, layers, camera, speed, loop, autoplay, ...); a child
 * <script type="application/json"> or the `spec` property carries a whole spec (frames, events);
 * attributes win over both. three.js loads with the first element that connects, never before.
 *
 *   <boxer-skeleton technique="cross" layers="body,skeleton,hits" camera="side" speed="0.5">
 *   </boxer-skeleton>
 *
 * Events, both bubbling: `skeleton-ready` (detail: the view), or `skeleton-error` (detail: the
 * message) when the data or the renderer could not be loaded.
 */
export const TAG = 'boxer-skeleton';

export class BoxerSkeleton extends HTMLElement {
  static observedAttributes = [...ATTRIBUTES];
  /** The mounted view, once three.js has loaded. */
  view: SkeletonView | null = null;
  /** Problems the spec had (unknown fields, bad values): also in data-errors. */
  errors: string[] = [];
  private base: SkeletonSpec = {};
  /** What the JSON child or the `spec` property got wrong; attribute errors join it. */
  private baseErrors: string[] = [];
  private gen = 0;
  private queued = false;
  private note: HTMLElement | null = null;

  /** A whole spec (frames, events); attributes still win. */
  get spec(): SkeletonSpec {
    return this.compose();
  }

  set spec(s: SkeletonSpec) {
    this.setBase(s);
    this.schedule();
  }

  connectedCallback(): void {
    if (!this.style.display) this.style.display = 'block';
    if (!this.style.height && !this.style.aspectRatio) this.style.aspectRatio = '4 / 3';
    const json = this.querySelector('script[type="application/json"]');
    if (json?.textContent) {
      try {
        this.setBase(JSON.parse(json.textContent));
      } catch (e) {
        this.baseErrors = [`spec JSON: ${(e as Error).message}`];
      }
    }
    this.schedule();
  }

  disconnectedCallback(): void {
    this.gen++;
    this.view?.dispose();
    this.view = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.schedule();
  }

  private setBase(input: unknown): void {
    const { spec, errors } = parseSpec(input);
    this.base = spec;
    this.baseErrors = errors;
  }

  private compose(): SkeletonSpec {
    const { spec, errors } = specFromAttributes((n) => this.getAttribute(n));
    this.errors = [...this.baseErrors, ...errors];
    return mergeSpec(this.base, spec);
  }

  /** Every change in one task mounts once. */
  private schedule(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      void this.mount();
    });
  }

  private async mount(): Promise<void> {
    if (!this.isConnected) return;
    const gen = ++this.gen;
    const spec = this.compose();
    if (this.errors.length) this.dataset.errors = this.errors.join('; ');
    else delete this.dataset.errors;
    let view: SkeletonView;
    try {
      const { createSkeletonView } = await import('./view');
      view = await createSkeletonView(this, spec);
    } catch (e) {
      if (gen !== this.gen) return;
      this.note?.remove();
      this.note = failNote(e);
      this.append(this.note);
      this.say('skeleton-error', String(e));
      return;
    }
    // A newer change (or a removal) came while this one loaded: it wins.
    if (gen !== this.gen) {
      view.dispose();
      return;
    }
    this.note?.remove();
    this.view?.dispose();
    this.view = view;
    if (view.error === null) this.say('skeleton-ready', view);
    else this.say('skeleton-error', view.error);
  }

  private say(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
  }
}

/** Registers <boxer-skeleton> once; safe to call from every module that uses it. */
export function defineBoxerSkeleton(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(TAG)) registry.define(TAG, BoxerSkeleton);
}
