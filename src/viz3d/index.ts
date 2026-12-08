import { parseSpec, type SkeletonSpec } from './spec';
import type { SkeletonView, ViewOptions } from './view';

/**
 * The 3D skeleton's public API, light: importing it loads no three.js. The renderer comes in
 * with the first mount, as a chunk of its own (docs/embedding.md).
 *
 *   import { mountSkeleton } from './viz3d';
 *   const view = await mountSkeleton(el, { technique: 'hook', camera: 'top' });
 *   view.seek(300); view.setLayers(['body', 'skeleton', 'angles']);
 */
export { BoxerSkeleton, defineBoxerSkeleton, TAG } from './element';
export { availableLayers, defaultLayers, LAYERS, layerMetrics } from './registry';
export {
  ATTRIBUTES, attributesOf, CAMERA_PRESETS, parseSpec, SPEC_SCHEMA, specFromAttributes,
} from './spec';
export type { CameraPreset, CameraState, EventInput, FrameInput, SkeletonSpec } from './spec';
export type { SkeletonView, ViewInfo, ViewOptions } from './view';

/** Mounts a skeleton into `el` from a spec (checked by parseSpec). */
export async function mountSkeleton(el: HTMLElement, spec: SkeletonSpec | unknown,
  opts?: ViewOptions): Promise<SkeletonView> {
  const { createSkeletonView } = await import('./view');
  return createSkeletonView(el, parseSpec(spec).spec, opts);
}
