import { DEFAULT_MASS_KG, MAX_MASS_KG, MIN_MASS_KG } from '../kernel/biomech';
import { DEFAULT_GOAL, GOAL_DAYS } from '../store/journal';
import { EXERCISES } from '../vision/types';
import { DEFAULT_SETTINGS } from '../workout/types';
import type { PageExplanation } from './explain';
import { counted, EXERCISE_NAME } from './labels';
import { settingsLine } from './overview';
import { href } from './router';

/** The settings explained; `cues` is the number of sound signals the page plays. */
export function settingsExplanation(cues: number): PageExplanation {
  return {
    id: 'settings',
    intro: `Tady se nastavují cviky sestavy, jejich pořadí, týdenní cíl, hmotnost pro odhady, `
      + `${cues} zvukových signálů a vzhled. Všechno zůstává v tomto prohlížeči; uložíš tlačítkem `
      + 'Uložit nastavení dole.',
    howTo: [
      'Uprav série, délky a pauzy u každého cviku; u kliků napiš počty oddělené čárkou.',
      'V Sestavě vyber pořadí cviků; „— nic —“ cvik ze sestavy vynechá.',
      'Nastav týdenní cíl a případně hmotnost, pak Uložit nastavení.',
      'Zvukové signály si přehraj předem, ať je při tréninku poznáš.',
    ],
    elements: [
      ...EXERCISES.map((e) => ({ term: EXERCISE_NAME[e], meaning: `Výchozí: ${settingsLine(e,
        DEFAULT_SETTINGS)}.` })),
      { term: 'Pauza mezi sériemi', meaning: 'Odpočinek v sekundách; po poslední sérii cviku se '
        + 'nepočítá.' },
      { term: 'Sestava', meaning: 'Pořadí cviků při tréninku Sestava; mezi cviky může aplikace '
        + 'počkat, až potvrdíš, že jsi připraven (rukavice).' },
      { term: 'Týdenní cíl', meaning: `${GOAL_DAYS.min} až ${GOAL_DAYS.max} dní s tréninkem; `
        + `výchozí ${counted('day', DEFAULT_GOAL.daysPerWeek)}. Přehled ukazuje, kolik jich máš.` },
      { term: 'Hmotnost', meaning: `${MIN_MASS_KG} až ${MAX_MASS_KG} kg; prázdné pole počítá s `
        + `${DEFAULT_MASS_KG} kg. Mění jen odhady síly, práce a energie, ne počty.` },
    ],
    method: 'Formulář se před uložením zkontroluje celý: každé číslo musí být v povoleném '
      + 'rozsahu a každý cvik v sestavě nejvýš jednou; jinak se nic neuloží a chyba se ukáže '
      + 'česky. Uložené hodnoty použije další trénink, ne ten rozběhnutý.',
    limits: [
      'Nastavení je jen v tomto prohlížeči a nikam se neposílá.',
      'Plány mají své vlastní cíle; nastavení cviků platí pro Sestavu a samostatný cvik.',
      'Hmotnost nemění rozpoznávání, jen odhady (≈) v překryvu.',
    ],
    mistakes: [
      { mistake: 'Uložení hlásí chybu u kliků.', fix: 'Napiš celá čísla oddělená čárkou, třeba '
        + `${DEFAULT_SETTINGS.pushups.sets.join(', ')}.` },
      { mistake: 'Sestava hlásí, že je cvik dvakrát.', fix: 'Každý cvik vyber nejvýš jednou; '
        + 'zbytek nastav na „— nic —“.' },
      { mistake: 'Změna se v tréninku neprojevila.', fix: 'Platí až pro další trénink; '
        + 'rozběhnutý ukonči a začni znovu.' },
    ],
    links: [
      { label: 'Přehled', href: href('/', {}) },
      { label: 'Tréninkové plány', href: href('/plany', {}) },
      { label: 'Pojmy: série, kolo, pauza', href: href('/slovnik', { group: 'term' }) },
    ],
    example: {
      text: 'Spusť sestavu na ukázkovém sportovci: uvidíš série, pauzy a pořadí, jak jsou tady '
        + 'nastavené.',
      label: 'Ukázka sestavy',
      href: href('/trenink', { mode: 'routine', src: 'demo' }),
    },
  };
}
