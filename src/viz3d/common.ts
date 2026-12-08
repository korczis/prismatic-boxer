import { TECHNIQUES, type Technique } from '../analysis/techniques';
import { hypotheticalText } from '../biomech/evidence';
import { GROUP_ORDER } from '../ui/labels';

/**
 * What the 3D pages say before (or without) three.js: this module imports nothing heavy, so the
 * gallery and the laboratory show their text while the renderer loads.
 */

/** Body density (kg/m³) that turns a segment's share of the mass into its thickness. */
export const BODY_DENSITY = 1050;

/** Where the estimated values (≈) of a picture come from, short enough to stand next to them:
 *  a force in newtons is never a measurement. */
export const estimateNote = (t: { massKg: number; synthetic: boolean }): string =>
  estimateLines(t).join(' ');

/** The same note in short lines, for a label beside a number on the stage. */
export function estimateLines(t: { massKg: number; synthetic: boolean }): string[] {
  const [label, mass] = hypotheticalText(t.massKg).cs.split(/(?<=,) /);
  return t.synthetic ? [label, `${mass},`, 'syntetický pohyb'] : [label, mass];
}

/** The technique groups the table holds, in the order the guides list them. */
export const groupsOf = (list: readonly Technique[] = TECHNIQUES): Array<Technique['group']> =>
  GROUP_ORDER.filter((g) => list.some((t) => t.group === g));

/** The message where a skeleton would stand when its code or its drawing failed. */
export function failNote(why: unknown): HTMLElement {
  const p = document.createElement('p');
  p.className = 'rounded-lg bg-gray-900 p-4 text-sm text-white';
  p.setAttribute('role', 'alert');
  p.dataset.testid = 'skeleton-failed';
  p.textContent = navigator.onLine ? `3D kostru se nepodařilo načíst. Zkontroluj připojení a obnov `
    + `stránku. (${why instanceof Error ? why.message : String(why)})`
    : 'Jsi bez připojení a 3D kostra v tomto zařízení není uložená: je velká, a tak se nestahuje '
      + 'předem. Uloží se, když ji s připojením otevřeš nebo si aplikaci nainstaluješ.';
  return p;
}
