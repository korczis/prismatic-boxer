import { RANKS } from '../analysis/grading';
import { EXERCISES } from '../vision/types';
import { PLANS } from '../workout/plans';
import type { PageExplanation } from './explain';
import { counted } from './labels';
import { href } from './router';

/** The home page explained; `goal` is the weekly goal in days, read from the journal. */
export function overviewExplanation(goal: number): PageExplanation {
  const first = RANKS[0];
  return {
    id: 'overview',
    intro: `Domovská stránka: čím dnes začít, jak ti jde týden a kam dál. Cíl je ${counted(
      'day', goal)} s tréninkem v týdnu, ${counted('plan', PLANS.length)} čeká v Plánech a návod `
      + `má všech `
      + `${EXERCISES.length} cviků.`,
    howTo: [
      'Kamera spustí trénink, který cvik pozná sám; Sestava projde cviky podle Nastavení.',
      'Ukázka pustí syntetického sportovce bez kamery: uvidíš, co aplikace počítá.',
      'Další trénink plánu ukazuje, na co se dnes soustředit, a jedním klepnutím ho spustí.',
      'Dny v týdnu a čísla pod nimi ukazují, kolik už máš za sebou.',
    ],
    elements: [
      { term: 'Cíl týdne', meaning: `Kolik dní tohoto týdne (pondělí až neděle) má zápis, z `
        + `cíle ${goal}. Cíl se mění v Nastavení.` },
      { term: 'Tréninky', meaning: 'Počet zápisů v deníku za tento týden.' },
      { term: 'Čas práce', meaning: 'Čistý čas cvičení bez pauz a odpočtů.' },
      { term: 'Kliky', meaning: 'Počítaná opakování kliků; mělké kliky se nepočítají.' },
      { term: 'Údery', meaning: 'Údery, které rozpoznala kamera nebo ukázka; ruční zápis '
        + 'údery nemá.' },
      { term: 'Hodnost', meaning: `Roste s hodnocenými údery a body techniky: první, ${first
        .name}, chce ${first.punches} hodnocených úderů. Hodností je ${RANKS.length}.` },
      { term: 'Poslední zápisy', meaning: 'Nejnovější tréninky z deníku; klepnutím otevřeš '
        + 'jejich den v historii.' },
    ],
    method: 'Všechno na stránce se počítá z deníku v tomto prohlížeči při každém otevření: '
      + 'týden začíná v pondělí, čas práce je součet měřené práce, údery a hodnost se berou z '
      + 'detailu, který zapsala kamera.',
    limits: [
      'Deník je jen v tomto prohlížeči; jiný prohlížeč nebo zařízení ukáže prázdný týden.',
      'Hodnost hodnotí jen údery, které kamera viděla celé; kliky a kruhy ji neposouvají.',
      'Čas práce u kliků se neměří (počítají se opakování), proto je u nich nižší.',
    ],
    mistakes: [
      { mistake: 'Týden ukazuje nulu, i když jsi trénoval.', fix: 'Trénink se uloží až po '
        + 'Ukončit a uložit, nebo po chvíli klidu v automatickém režimu.' },
      { mistake: 'Hodnost neroste.', fix: 'Shadowboxuj s kamerou, celý v záběru: hodnocené '
        + 'údery se počítají jen tehdy.' },
      { mistake: 'Rozdělaný trénink zmizel.', fix: 'Karta Pokračovat nahoře ho vrátí; uloží se '
        + 'průběžně.' },
    ],
    links: [
      { label: 'Tréninkové plány', href: href('/plany', {}) },
      { label: 'Historie (deník)', href: href('/historie', {}) },
      { label: 'Hodnosti ve slovníku', href: href('/slovnik', { group: 'rank' }) },
      { label: 'Nastavení cíle a sestavy', href: href('/nastaveni', {}) },
    ],
    example: {
      text: 'Pusť ukázku: syntetický sportovec odcvičí kliky, kruhy a shadowboxing, aplikace je '
        + 'pozná, spočítá a uloží do deníku; pak se vrať sem a uvidíš týden s čísly.',
      label: 'Spustit ukázku',
      href: href('/trenink', { mode: 'auto', src: 'demo' }),
    },
  };
}
