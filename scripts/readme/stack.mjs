// The tech-stack table: names and versions come from package.json; what each package is for is
// authored here, once. A dependency without a purpose stops the build, so the README can never
// list a package it does not explain.
import { table } from './regions.mjs';

export const PURPOSES = {
  '@axe-core/playwright': ['Quality', 'Accessibility (axe) checks inside the end-to-end suite'],
  '@mediapipe/tasks-vision': ['Recognition', 'Pose Landmarker: 33 landmarks per frame, WASM + GPU'],
  '@playwright/test': ['Quality', 'End-to-end tests in Chromium, fake camera; README rasters'],
  '@tailwindcss/vite': ['UI', 'Tailwind CSS 4 compiled by Vite'],
  '@types/alpinejs': ['UI', 'Types for Alpine.js'],
  '@types/cytoscape': ['Docs', 'Types for Cytoscape'],
  '@types/d3': ['Docs', 'Types for D3'],
  '@types/three': ['Visuals', 'Types for three.js'],
  '@types/node': ['Quality', 'Types for the Node-side tests, gates and configs'],
  '@vitest/coverage-v8': ['Quality', 'V8 coverage of the unit suite, read by the new-code gate'],
  alpinejs: ['UI', 'Small reactive state in the pages (theme, toasts, pickers)'],
  'chart.js': ['Charts', 'The punch and session figure of this README, rendered in Chromium'],
  cytoscape: ['Docs', 'Lays out the module graph of this README, headless'],
  d3: ['Visuals', 'The body map of this README: scales and curves in Node'],
  echarts: ['Charts', 'History charts in the app; server-side SVG figures in this README'],
  flowbite: ['UI', 'Flowbite Pro components on Tailwind (owner licence)'],
  'flowbite-typography': ['UI', 'Long-form typography for the story and docs pages'],
  iwer: ['Quality', 'An emulated Quest headset (WebXR) for the VR and AR tests, never shipped'],
  'monocart-coverage-reports': ['Quality', 'Maps browser V8 coverage back to src/** by source map'],
  p5: ['Visuals', 'The landing hero athlete and the motion figures of this README'],
  tailwindcss: ['UI', 'Utility CSS, theme tokens'],
  three: ['Visuals', 'The 3D skeleton: <boxer-skeleton>, the 3D gallery and laboratory, '
    + 'lazy-loaded (ADR 0011)'],
  typescript: ['Build', 'Types across app, tests and scripts'],
  vite: ['Build', 'Dev server, production build, and the TS loader of this generator'],
  vitest: ['Quality', 'Unit tests of analysers, coach, runner and journal'],
};

const ORDER = ['Recognition', 'UI', 'Charts', 'Visuals', 'Build', 'Quality', 'Docs'];

/** Rows of the stack table, grouped by role; throws on a package without a purpose. */
export function stackRows(pkg, purposes = PURPOSES) {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const missing = Object.keys(deps).filter((n) => !purposes[n]);
  if (missing.length) {
    throw new Error(`no purpose for package(s): ${missing.join(', ')} (scripts/readme/stack.mjs)`);
  }
  return Object.entries(deps)
    .map(([name, version]) => ({ name, version, role: purposes[name][0], what: purposes[name][1] }))
    .sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.name.localeCompare(b.name));
}

export function stackTable(pkg, purposes = PURPOSES) {
  return table(
    ['Role', 'Package', 'Version', 'Used for'],
    stackRows(pkg, purposes).map((d) => [
      d.role,
      `[\`${d.name}\`](https://www.npmjs.com/package/${d.name})`,
      `\`${d.version}\``,
      d.what,
    ]),
  );
}
