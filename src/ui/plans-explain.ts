import { dayTotals, PLANS, planCamera, type Plan } from '../workout/plans';
import { EXERCISES } from '../vision/types';
import type { PageExplanation } from './explain';
import { counted, EXERCISE_NAME, LEVEL_TEXT } from './labels';
import { href } from './router';

/** Minutes of work of every training of the given plans: the shortest and the longest. */
export function workMinutes(plans: readonly Plan[]): { lo: number; hi: number } {
  const mins = plans.flatMap((p) => p.days.map((_, d) => Math.round(dayTotals(p, d).workS / 60)));
  return { lo: Math.min(...mins), hi: Math.max(...mins) };
}

const range = ({ lo, hi }: { lo: number; hi: number }) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

/** The exercises the plans use, in the app's order, by their Czech names. */
export function exercisesUsed(plans: readonly Plan[]): string[] {
  const used = new Set(plans.flatMap((p) => p.days.flatMap((d) => d.steps.map((s) => s.exercise))));
  return EXERCISES.filter((e) => used.has(e)).map((e) => EXERCISE_NAME[e]);
}

/** The plans page explained; with a plan, its own page. Every number comes from the catalogue. */
export function plansExplanation(plan?: Plan): PageExplanation {
  const plans = plan ? [plan] : PLANS;
  const days = plans.reduce((s, p) => s + p.days.length, 0);
  const desk = plans.filter((p) => planCamera(p) === 'desk').length;
  const levels = [...new Set(plans.map((p) => p.level))].map((l) => LEVEL_TEXT[l]).join(', ');
  const first = plan ?? PLANS[0];
  return {
    id: plan ? 'plan' : 'plans',
    intro: plan
      ? `${plan.name}: ${counted('training', plan.days.length)}, práce ${range(workMinutes(
        [plan]))} min na trénink. Každý trénink má svůj cíl dne a cíle pro každý cvik; splníš-li
        je, plán se posune na další.`.replace(/\s+/g, ' ')
      : `${counted('plan', plans.length)}, celkem ${counted('training', days)} (úrovně
        ${levels}). Plán je řada tréninků s cíli; spustíš ho jako sestavu, kamera počítá, deník
        zapisuje a postup se ukáže tady.`.replace(/\s+/g, ' '),
    howTo: [
      plan ? 'Projdi tréninky shora dolů; zelený je splněný, žlutý nedotažený, šedý čeká.'
        : 'Vyber plán podle úrovně a místa: štítek ukazuje, zda stačí stůl, nebo je potřeba '
          + 'místo na celé tělo.',
      'Tlačítko Trénink (nebo Začít) spustí trénink jako sestavu se všemi cviky za sebou.',
      'Postav se do záběru; aplikace pozná cvik sama a počítá opakování, kruhy a údery.',
      'Po tréninku se záznam uloží do deníku a tady se trénink označí jako splněný.',
    ],
    elements: [
      { term: 'Úroveň (Lehký, Střední, Náročný, Krátký)', meaning: 'Jak velký je objem: počet '
        + 'sérií, délka kol a pauz. Krátký je přestávka, ne trénink.' },
      { term: 'Stůl / Celé tělo', meaning: `Kam má kamera mířit. ${desk} z ${plans.length} `
        + 'vystačí s horní polovinou těla u stolu; ostatní potřebují v záběru celé tělo.' },
      { term: 'Práce … min na trénink', meaning: `Čistý čas cvičení bez pauz, spočítaný stejným `
        + `programem, který trénink spouští: ${range(workMinutes(plans))} min.` },
      { term: 'Pruh postupu', meaning: 'Kolik tréninků plánu je splněných podle deníku.' },
      { term: 'Dnes:', meaning: 'Jediná věc, na kterou se ten den soustředit.' },
      { term: 'Cvik a jeho cíl', meaning: `Série a opakování nebo kola a jejich délka. Plány `
        + `používají: ${exercisesUsed(plans).join(', ')}.` },
    ],
    method: 'Plán se nikam neukládá. Trénink z plánu nese v deníku značku plánu a dne; postup se '
      + 'pokaždé znovu přečte z deníku. Trénink je splněný, když jeho záznam dosáhl u každého '
      + 'cviku plánovaných sérií a u kliků a dřepů plánovaného počtu opakování. Z více pokusů platí '
      + 'splněný, jinak poslední.',
    limits: [
      'Postup vidí jen tento prohlížeč: deník je v něm a nikam se neposílá.',
      'Délka tréninku je čistá práce; pauzy, odpočty a nasazování rukavic se přičítají zvlášť.',
      'Plán nehodnotí techniku, jen splněný objem; techniku ukazují návody a překryv.',
    ],
    mistakes: [
      { mistake: 'Trénink zůstal nedotažený, i když jsi cvičil.', fix: 'Zkontroluj v deníku '
        + 'počty: u kliků a dřepů se počítají jen celá opakování; mělké se nezapočtou.' },
      { mistake: 'Plán se neposouvá.', fix: 'Spouštěj trénink tlačítkem z plánu; volný trénink '
        + 'značku plánu nenese.' },
      { mistake: 'Kamera nevidí nohy u stolu.', fix: 'Vyber plán se štítkem Stůl, nebo ustup '
        + 'dál, aby byly vidět kotníky.' },
    ],
    links: [
      { label: 'Návody ke cvikům', href: href('/navody', {}) },
      { label: 'Historie (deník)', href: href('/historie', {}) },
      { label: 'Pojmy', href: href('/slovnik', {}) },
      { label: 'Nastavení sestavy', href: href('/nastaveni', {}) },
    ],
    example: {
      text: `Spusť první trénink plánu ${first.name} na ukázkovém sportovci, bez kamery: uvidíš, `
        + 'jak sestava běží, jak se počítá a co se zapíše.',
      label: `Ukázka: ${first.name}, trénink 1`,
      href: href('/trenink', { mode: 'routine', plan: first.id, day: '1', src: 'demo' }),
    },
  };
}
