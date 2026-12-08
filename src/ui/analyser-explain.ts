import { LAB_FPS, LAB_PROGRAMMES } from '../analyser/run';
import { EXPERIMENTS, formatKnob, TUNABLES } from '../analyser/tunables';
import { TUNING, type Fault } from '../analysis/coach';
import { FAULTS } from '../analysis/glossary';
import { faultsOf } from '../guides/catalogue';
import type { Exercise } from '../vision/types';
import type { PageExplanation } from './explain';
import { counted, EXERCISE_NAME } from './labels';
import { href } from './router';

const names = (faults: readonly Fault[]): string =>
  faults.map((f) => FAULTS.find((x) => x.id === f)!.name.toLowerCase()).join(', ');

/** The laboratory explained for one exercise, from its own programme and thresholds. */
export function analyserExplanation(ex: Exercise): PageExplanation {
  const name = EXERCISE_NAME[ex];
  const programme = LAB_PROGRAMMES[ex];
  const seconds = Math.round(programme.reduce((s, p) => s + p.ms, 0) / 1000);
  const shown = programme.flatMap((p) => p.fault ?? []);
  const hidden = faultsOf(ex).filter((f) => !shown.includes(f));
  const knobs = TUNABLES[ex];
  const trial = EXPERIMENTS[ex];
  const knob = knobs.find((k) => k.name === trial.name)!;
  const value = formatKnob(trial.name, trial.value);
  return {
    id: 'analyser',
    intro: `${name}: záznam má ${seconds} s a předvede ${counted('fault', shown.length)} (${
      names(shown)}). Prahů, které rozhodují, je ${knobs.length}: každý si tu můžeš `
      + 'posunout a hned vidět, co by analyzátor napočítal.',
    howTo: [
      'Nahoře vyber cvik a dej Přehrát, nebo posuň čas; rychlost změníš vedle hodin.',
      'Klepni na událost nebo do grafu: záznam skočí na ten okamžik a uvidíš, co překryv ukázal.',
      'Posuň práh: celý záznam se přepočítá a Výsledek ho porovná s prahy z kódu.',
      'Zkopíruj adresu stránky: drží cvik, okamžik i posunuté prahy.',
      'Tlačítko Výchozí vrátí prahy, se kterými počítá trénink.',
    ],
    elements: [
      ...knobs.map((k) => ({ term: k.label, meaning: `V kódu ${formatKnob(k.name,
        TUNING[k.name])}; tady od ${formatKnob(k.name, k.min)} do ${formatKnob(k.name,
        k.max)}.` })),
      { term: 'Velké číslo', meaning: 'Co analyzátor napočítal za celý záznam s prahy, jak jsou '
        + 'teď; pod ním totéž s prahy z kódu a rozdíl.' },
      { term: 'Chyba a dvě čísla (3 / 2)', meaning: 'Kolikrát ji analyzátor ohlásil teď a '
        + 'kolikrát s prahy z kódu.' },
      { term: 'Graf', meaning: 'Hodnota, podle které se počítá, v čase; čárkované čáry jsou '
        + 'prahy, zbarvené úseky části záznamu s chybou.' },
    ],
    method: `Ukázkový sportovec se spočítá ${LAB_FPS}× za sekundu a každý snímek dostane stejný `
      + 'analyzátor, jaký běží při tréninku. Posun prahu pustí celý záznam znovu od začátku.',
    limits: [
      'Sportovec je syntetický: nemá šum kamery ani model pózy, takže práh, který sedí tady, '
        + 'nemusí sedět před kamerou.',
      'Posunuté prahy platí jen na této stránce; trénink vždy počítá s prahy z kódu.',
      ...(hidden.length ? [`Analyzátor hlídá i chyby, které záznam nepředvádí: ${
        names(hidden)}.`] : []),
    ],
    mistakes: [
      { mistake: 'Posunul jsem práh a výsledek je stejný.', fix: 'Pohyb v záznamu mezi starou a '
        + 'novou hodnotou neprochází; posuň práh dál a sleduj křivku v grafu.' },
      { mistake: 'Stránka hlásí, že prahy ztratily pořadí.', fix: 'Analyzátor pak některé fáze '
        + 'nerozliší; vrať poslední posun, nebo dej Výchozí.' },
      { mistake: 'Trénink po úpravě počítá stejně.', fix: 'Tak to má být: laboratoř trénink '
        + 'nemění.' },
    ],
    links: [
      { label: `Návod: ${name}`, href: href('/navody', { ex }) },
      { label: 'Slovník chyb', href: href('/slovnik', { group: 'fault' }) },
      { label: 'Knihovna', href: href('/knihovna', {}) },
    ],
    example: {
      text: `Nastav „${knob.label}“ z ${formatKnob(trial.name, TUNING[trial.name])} na ${value} `
        + 'a podívej se, jak se výsledek změní.',
      label: `Zkusit ${value}`,
      href: href('/analyzator', { ex, [trial.name]: String(trial.value) }),
    },
  };
}
