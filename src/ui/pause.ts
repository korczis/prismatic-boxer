import { COUNT_MIN_FPS, CUES_MIN_FPS, extraCues, type Pause } from '../analysis/gate';
import { intlTag, type Locale, pageLocale } from '../i18n/locale';
import { t, translate } from '../i18n/t';
import { esc, icon } from './dom';
import { FAULT_TEXT } from './labels';

/** The note's colours: yellow when counting stands, blue when it goes on. */
const TONE = {
  stopped: ['bg-yellow-50', 'text-yellow-800', 'dark:text-yellow-300'],
  counting: ['bg-blue-50', 'text-blue-800', 'dark:text-blue-300'],
};

/** A fault's name without its advice: "Propadlá záda — zpevni střed", "Sagging back: brace your
 *  core". The page's own words (FAULT_TEXT) on its page, the catalogue's in another language. */
function faultName(f: ReturnType<typeof extraCues>[number], locale: Locale): string {
  const text = locale === pageLocale() ? FAULT_TEXT[f]
    : translate(`labels.fault.${f}`, undefined, locale);
  return text.split(/ — |: /)[0];
}

/**
 * Why counting stands, and what to do about it (content/i18n/gate.json): shown live, and said
 * as the prompt. In the page's language unless another is given.
 */
export function pauseText(p: Pause, locale: Locale = pageLocale()): string {
  const { fps } = p;
  if (p.why === 'fewer') {
    return t('gate.pause.fewer', { fps, need: CUES_MIN_FPS[p.exercise] }, locale);
  }
  if (p.why === 'slow') {
    return t('gate.pause.slow', { fps, need: COUNT_MIN_FPS[p.exercise] }, locale);
  }
  const joints = p.groups.map((g) => translate(`labels.joint.${g}`, undefined, locale)
    .toLowerCase()).join(', ');
  if (p.why === 'unsteady') return t('gate.pause.unsteady', { joints }, locale);
  if (p.why === 'unjudged') {
    const faults = new Intl.ListFormat(intlTag(locale), { type: 'conjunction' }).format(
      extraCues(p.exercise).map((f) => t('gate.pause.fault', { fault: faultName(f, locale) },
        locale)));
    return t('gate.pause.unjudged', { joints, faults }, locale);
  }
  if (p.why === 'jumpy') return t('gate.pause.jumpy', { joints }, locale);
  return p.groups.includes('shoulders') ? t('gate.pause.unseenYou', undefined, locale)
    : t('gate.pause.unseen', { joints }, locale);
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
