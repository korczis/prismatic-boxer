/**
 * Dispatched on the document when the first 3D skeleton comes on screen (detail true) and when
 * the last one leaves it (false). src/viz3d/renderer.ts, the one loop of every skeleton, says it,
 * so whoever must make way for a 3D view needs no list of the pages that have one. No three.js
 * here.
 */
export const RUNNING_EVENT = 'skeletonrunning';
