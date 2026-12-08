import { COUNT_MIN_FPS, CUES_MIN_FPS, extraCues, type Pause } from '../analysis/gate';
import { esc, icon } from './dom';
import { FAULT_TEXT, JOINT_TEXT } from './labels';

const decimal = (n: number) => n.toLocaleString('cs-CZ');

/** The note's colours: yellow when counting stands, blue when it goes on. */
const TONE = {
  stopped: ['bg-yellow-50', 'text-yellow-800', 'dark:text-yellow-300'],
  counting: ['bg-blue-50', 'text-blue-800', 'dark:text-blue-300'],
};

/** Why counting stands, and what to do about it, in Czech: shown live, and said as the prompt. */
export function pauseText(p: Pause): string {
  const fps = `${decimal(p.fps)} snímků za sekundu`;
  if (p.why === 'fewer') {
    return `Počítám dál, ale na opravy techniky je kamera pomalá (${fps}, potřeba je aspoň `
      + `${decimal(CUES_MIN_FPS[p.exercise])}). Chyby v technice teď neopravuju.`;
  }
  if (p.why === 'slow') {
    return `Počítání stojí: kamera stíhá ${fps}, potřeba je aspoň `
      + `${decimal(COUNT_MIN_FPS[p.exercise])}. Zavři ostatní karty a aplikace.`;
  }
  const joints = p.groups.map((g) => JOINT_TEXT[g].toLowerCase()).join(', ');
  if (p.why === 'unsteady') {
    return `Počítám dál, ale body těla přeskakují (${joints}). Některá opakování můžou chybět `
      + 'a chyby v technice teď neopravuju. Pomůže víc světla.';
  }
  if (p.why === 'unjudged') {
    // "Propadlá záda — zpevni střed": the fault before the dash, without the advice after it.
    const faults = extraCues(p.exercise).map((f) => `„${FAULT_TEXT[f].split(' — ')[0]}“`);
    return `Počítám dál. Nevidím ale dost dobře ${joints}, takže neohlídám ${faults.join(' a ')}.`;
  }
  if (p.why === 'jumpy') {
    return `Počítání stojí: body těla přeskakují (${joints}). Přidej světlo a najdi klidné pozadí.`;
  }
  return p.groups.includes('shoulders')
    ? 'Počítání stojí: nevidím tě dost dobře. Postav se do záběru.'
    : `Počítání stojí: nevidím dost dobře ${joints}. Ustup dál nebo otoč kameru.`;
}

/** The live note in the training view; it changes only when its text does. */
export function pauseNote(host: HTMLElement): (p: Pause | null) => void {
  let shown = '';
  return (p) => {
    const key = p ? `${p.exercise} ${p.why} ${p.groups.join()}` : '';
    if (key === shown) return;
    shown = key;
    host.hidden = !p;
    host.classList.remove(...TONE.stopped, ...TONE.counting);
    host.classList.add(...TONE[p?.counting ? 'counting' : 'stopped']);
    host.dataset.why = p?.why ?? '';
    host.dataset.joints = p?.groups.join(' ') ?? '';
    host.innerHTML = p
      ? `${icon('alert', 'h-5 w-5 shrink-0')}<span>${esc(pauseText(p))}</span>` : '';
  };
}
