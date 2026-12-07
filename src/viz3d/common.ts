/**
 * What the 3D pages say before (or without) three.js: this module imports nothing heavy, so the
 * gallery and the laboratory show their text while the renderer loads.
 */

/** Body density (kg/m³) that turns a segment's share of the mass into its thickness. */
export const BODY_DENSITY = 1050;

/** Czech names of the technique groups; a group without one shows its id. */
export const GROUP_NAMES: Record<string, string> = {
  punch: 'Údery', defence: 'Kryty a úhyby', combo: 'Kombinace', stance: 'Postoje',
};

/** The message where a skeleton would stand when its code or its drawing failed. */
export function failNote(why: unknown): HTMLElement {
  const p = document.createElement('p');
  p.className = 'rounded-lg bg-gray-900 p-4 text-sm text-white';
  p.setAttribute('role', 'alert');
  p.dataset.testid = 'skeleton-failed';
  p.textContent = `3D kostru se nepodařilo načíst. Zkontroluj připojení a obnov stránku. (${
    why instanceof Error ? why.message : String(why)})`;
  return p;
}
