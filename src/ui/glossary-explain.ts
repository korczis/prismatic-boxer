import { GLOSSARY, GROUP_NAME, type GlossaryGroup } from '../analysis/glossary';
import type { PageExplanation } from './explain';
import { href } from './router';

/** How many entries each group holds, in the glossary's own order. */
export function groupCounts(): Array<[GlossaryGroup, number]> {
  const order = [...new Set(GLOSSARY.map((e) => e.group))];
  return order.map((g) => [g, GLOSSARY.filter((e) => e.group === g).length]);
}

/** The glossary page explained; `constants` is the number of thresholds the page quotes. */
export function glossaryExplanation(constants: number): PageExplanation {
  const groups = groupCounts();
  const figures = GLOSSARY.filter((e) => e.figure).length;
  const withConstants = GLOSSARY.filter((e) => e.constants?.length).length;
  const example = GLOSSARY.find((e) => e.figure) ?? GLOSSARY[0];
  return {
    id: 'glossary',
    intro: `${GLOSSARY.length} hesel v ${groups.length} skupinách (${groups.map(([g, n]) =>
      `${GROUP_NAME[g]} ${n}`).join(', ')}). ${withConstants} z nich cituje prahy z kódu, z ${
      constants} čísel, se kterými rozpoznávání běží; ${figures} má pohyblivý obrázek.`,
    howTo: [
      'Hledej slovem, česky i anglicky: hák, hook, kryt, guard.',
      'Skupiny nahoře zúží seznam; číslo u skupiny je počet hesel v ní.',
      'Klepni na heslo: otevře se s vysvětlením, prahy, obrázkem a souvisejícími hesly.',
      'Obrázek se dá posouvat v čase, přehrát a zvětšit na celou obrazovku; Escape ho zavře.',
    ],
    elements: [
      { term: 'Skupina a její číslo', meaning: 'Techniky, chyby, měření, známky, hodnosti a '
        + 'pojmy; číslo je počet hesel ve skupině, spočítaný ze slovníku.' },
      { term: 'Práh (třeba 100°)', meaning: 'Hodnota, se kterou analyzátor právě běží, přečtená '
        + 'z jeho konstanty; odkaz vede na řádek kódu, kde je definovaná.' },
      { term: 'Signál', meaning: 'Co kamera u techniky měří: úhel, dosah, rychlost, výšku.' },
      { term: 'Spolehlivost a meze', meaning: 'Jak jisté rozpoznání je a kdy selhává.' },
      { term: 'Obrázek', meaning: 'Syntetický sportovec v pohybu, ze stejných dat jako ukázka.' },
      { term: 'Související', meaning: 'Hesla, která spolu souvisí: úder a jeho chyba, '
        + 'kombinace a její údery.' },
    ],
    method: 'Slovník se nepíše ručně: názvy, skupiny, prahy a obrázky se skládají z tabulek, '
      + 'podle kterých rozpoznávání běží. Když se práh v kódu změní, změní se i tady.',
    limits: [
      'Prahy jsou naladěné na syntetickém sportovci a modelu pózy; u skutečné kamery se mohou '
        + 'chovat jinak (proto má každá technika uvedenou spolehlivost).',
      'Obrázek je kreslený model, ne video: ukazuje pohyb, ne techniku konkrétního člověka.',
      'Hledání nedbá diakritiky ani velkých písmen, ale každé slovo dotazu musí být v názvu, '
        + 'anglickém názvu nebo textu hesla; překlep nenajde nic.',
    ],
    mistakes: [
      { mistake: 'Hledání nic nenajde.', fix: 'Zkus kratší slovo nebo anglický název a vrať '
        + 'skupinu na Vše.' },
      { mistake: 'Číslo ve slovníku nesedí s návodem.', fix: 'Obojí čte stejnou konstantu; '
        + 'obnov stránku, starou verzi drží mezipaměť.' },
      { mistake: 'Chybí slovo z tréninku (série, kolo, pauza).', fix: 'Je ve skupině Pojmy.' },
    ],
    links: [
      { label: 'Návody ke cvikům', href: href('/navody', {}) },
      { label: 'Knihovna', href: href('/knihovna', {}) },
      { label: 'Tréninkové plány', href: href('/plany', {}) },
      { label: 'Nápověda k překryvu', href: href('/trenink', { mode: 'auto', src: 'demo',
        panel: 'help' }) },
    ],
    example: {
      text: `Otevři heslo ${example.name} s obrázkem na celou obrazovku a posuň čas: uvidíš, `
        + 'co přesně analyzátor u techniky měří.',
      label: `Otevřít: ${example.name}`,
      href: href('/slovnik', { term: example.id, max: '1' }),
    },
  };
}
