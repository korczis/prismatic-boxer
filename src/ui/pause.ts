import { REP_MIN_FPS, type Pause } from '../analysis/gate';
import { esc, icon } from './dom';
import { JOINT_TEXT } from './labels';

const decimal = (n: number) => n.toLocaleString('cs-CZ');

/** Why counting stands, and what to do about it, in Czech: shown live, and said as the prompt. */
export function pauseText(p: Pause): string {
  const fps = `${decimal(p.fps)} snímků za sekundu`;
  if (p.why === 'fewer') {
    return `Kamera je pomalá (${fps}). Některá opakování nebo údery můžou chybět a chyby `
      + 'v technice teď neopravuju.';
  }
  if (p.why === 'slow') {
    return `Počítání stojí: kamera stíhá ${fps}, potřeba je aspoň `
      + `${decimal(REP_MIN_FPS[p.exercise])}. Zavři ostatní karty a aplikace.`;
  }
  const joints = p.groups.map((g) => JOINT_TEXT[g].toLowerCase()).join(', ');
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
    host.dataset.why = p?.why ?? '';
    host.dataset.joints = p?.groups.join(' ') ?? '';
    host.innerHTML = p
      ? `${icon('alert', 'h-5 w-5 shrink-0')}<span>${esc(pauseText(p))}</span>` : '';
  };
}
