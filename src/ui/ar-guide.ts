import { HOME_SPEED, PUNCH_WINDOW } from '../analysis/shadowbox';
import { AWAY, FLASH_MS, MIN_REACTION, STRIKE_WINDOW, TRAIL_MS } from '../ar/judge';
import { PAD_COLORS } from '../ar/overlay';
import {
  GUARD_HOLD, LEAD_IN, LEVELS, LIMITS, PADS, padName, REST_BEATS, type Level, type PadKind,
} from '../ar/pads';
import { REACTIONS } from '../ar/sparring';
import { HYPOTHETICAL_DEPTH } from '../biomech/evidence';
import { DETECTION_COLORS } from '../vision/draw';
import { esc, PANEL } from './dom';
import { href } from './router';

/**
 * The AR page's own manual, in Czech: what the mode is, how to set the phone up, what every mark
 * on the picture means, how a hit is judged and where that judgement ends, the usual mistakes,
 * and where to read on. Summaries first, the details folded (progressive disclosure); every
 * number comes from the constants the judge uses.
 */

const LEVEL_NAME: Record<Level, string> = { easy: 'Lehká', normal: 'Střední', hard: 'Těžká' };

const num = (n: number, digits = 2) => n.toLocaleString('cs-CZ', { maximumFractionDigits: digits });
const s = (ms: number) => `${num(ms / 1000)} s`;

const LINK = 'font-medium text-primary-800 underline hover:no-underline dark:text-primary-400';
const H = 'text-base font-semibold text-gray-900 dark:text-white';
const P = 'mt-2 text-sm leading-relaxed text-gray-700 dark:text-gray-300';
const LIST = 'mt-2 list-disc space-y-1 ps-5 text-sm leading-relaxed text-gray-700 '
  + 'dark:text-gray-300';

function fold(id: string, title: string, body: string, open = false): string {
  return `<details class="group border-b border-gray-200 py-1 dark:border-gray-700"
    data-testid="ar-guide-${id}" ${open ? 'open' : ''}>
    <summary class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2
      ${H}">${title}<span aria-hidden="true" class="text-gray-500 transition-transform
      group-open:rotate-90 dark:text-gray-400">›</span></summary>
    <div class="pb-3">${body}</div></details>`;
}

const swatch = (colour: string) => `<span aria-hidden="true" class="me-2 inline-block h-3 w-3
  rounded-full align-middle" style="background:${colour}"></span>`;

/** The whole guide under the stage. */
export function arGuide(): string {
  const levels = (Object.keys(LEVELS) as Level[]).map((l) => `<tr class="border-b
    border-gray-200 dark:border-gray-700"><th scope="row" class="py-2 pe-2 text-left font-medium
    text-gray-900 dark:text-white">${LEVEL_NAME[l]}</th>
    <td class="digits px-2 py-2 text-right">${num(LEVELS[l].radius)}</td>
    <td class="digits px-2 py-2 text-right">${s(LEVELS[l].ttl)}</td>
    <td class="digits py-2 ps-2 text-right">${num(LEVELS[l].speed)} m/s</td></tr>`).join('');
  const pads = (Object.keys(PADS) as PadKind[]).map((k) => `<li><strong>${PADS[k].number}</strong>
    · <a class="${LINK}" href="${esc(href('/slovnik', { term: PADS[k].technique }))}"
    >${esc(padName(k))}</a>
    (${PADS[k].role === 'lead' ? 'přední' : 'zadní'} ruka):
    ${PADS[k].speed === 'forward' ? 'počítá se rychlost pěsti směrem ke kameře'
      : 'počítá se celá rychlost pěsti, oblouk jde do strany nebo nahoru'}.</li>`).join('');
  return `<section class="${PANEL} mt-4" data-testid="ar-guide" aria-labelledby="ar-guide-h">
    <h2 id="ar-guide-h" class="text-xl font-semibold text-gray-900 dark:text-white">Jak AR lapy
      fungují</h2>
    <p class="${P}">Trenér s lapami ti je nastaví tam, kam má úder dopadnout, a zavolá číslo.
      AR lapy dělají totéž nad obrazem z kamery: virtuální lapy se objevují u tvého těla, podle
      šířky tvých ramen, a ty je trefuješ údery. Rozpoznání úderů je stejné jako při
      <a class="${LINK}" href="${esc(href('/trenink', { mode: 'auto' }))}">tréninku s
      kamerou</a>, takže zásah se počítá jen za úder, který BoxER opravdu pozná. Je to pro
      každého, kdo chce trénovat reakci, přesnost a kombinace bez parťáka; obraz ani body
      postavy nikam neodcházejí.</p>
    <p class="${P}">Chceš to nejdřív vidět? Pusť si <a class="${LINK}" data-testid="ar-guide-demo"
      href="${esc(href('/ar', { src: 'demo' }))}">ukázkového boxera</a>: lapy sám trefuje, jednu
      schválně nestihne a výsledek se zapíše do deníku jako trénink z ukázky.</p>
    <div class="mt-3">
    ${fold('steps', 'Krok za krokem', `<ol class="mt-2 list-decimal space-y-1 ps-5 text-sm
      leading-relaxed text-gray-700 dark:text-gray-300">
      <li>Opři telefon nebo notebook do výšky hrudníku, na výšku i na šířku to funguje. Stoupni
        si zhruba 2 m od kamery, čelem k ní, ať je vidět hlava, ramena a obě ruce i v natažení.
        Rada nad obrazem řekne, jestli ustoupit, přijít blíž nebo se posunout.</li>
      <li>Rozsviť před sebou, ne za sebou: protisvětlo z okna rozpoznání zhorší nejvíc.</li>
      <li>Vyber obtížnost, tempo, délku kombinace, počet kombinací a postoj. Všechno se uloží do adresy
        stránky, takže odkaz na stejný dril můžeš poslat nebo uložit.</li>
      <li>Klepni na <strong>Zapnout kameru</strong>. Dril na tebe
        počká: až záběr sedí, vydrž ${s(GUARD_HOLD)} v gardě, pak se ${s(LEAD_IN)} odpípá odpočet
        a přijde první lapa.</li>
      <li>Trefuj lapy podle čísel. Mezi kombinacemi jsou ${REST_BEATS} doby klidu. Po poslední
        lapě (nebo po <strong>Ukončit a uložit</strong>) se výsledek zapíše do deníku; dril bez
        jediného úderu se nezapisuje. Lapa pípne, když se objeví, zásah a minutá lapa mají každý
        svůj zvuk.</li>
      <li>Když odejdeš ze záběru na víc než ${s(AWAY)} nebo schováš okno, dril stojí. Po návratu
        stačí zase vydržet v gardě.</li>
      <li>Ikonou rámečku vpravo nahoře roztáhneš obraz na celou obrazovku, klávesa Esc ho vrátí.
        Na telefonu klepnutí zapne celou obrazovku, pokud ji prohlížeč dovolí.</li></ol>`, true)}
    ${fold('legend', 'Co znamená, co vidíš', `<ul class="${LIST}">
      <li>${swatch(PAD_COLORS.pad)}<strong>Červená lapa s číslem</strong>: tam má dopadnout úder;
        číslo je boxerské číslo úderu (níže). Bílý kroužek kolem lapy ubývá, jak běží čas, po
        který ji „trenér“ drží.</li>
      <li>${swatch(PAD_COLORS.hit)}<strong>Lapa zezelená a zvětší se</strong>: zásah. Zůstane vidět
        ${s(FLASH_MS)}.</li>
      <li>${swatch(PAD_COLORS.miss)}<strong>Šedá přeškrtnutá lapa</strong>: nestihl jsi ji.</li>
      <li>${swatch(DETECTION_COLORS.left)}${swatch(DETECTION_COLORS.right)}<strong>Stopy
        zápěstí</strong>: kudy vedla levá (limetková) a pravá (azurová) ruka za posledních
        ${s(TRAIL_MS)}. Tlustá čára znamená, že pěst byla dost rychlá na zásah.</li>
      <li><strong>Kužel zásahu</strong>: průsvitný klín od ramene k lapě ukazuje, kudy má pěst
        jet. Rozsvítí se, když se ruka pohybuje dost rychle.</li>
      <li>${swatch(DETECTION_COLORS.up)}${swatch(DETECTION_COLORS.down)}<strong>Oblouk pod
        bradou</strong>: zelený uzavřený kruh je garda nahoře (obě pěsti u brady), oranžový
        otevřený znamená spadlou gardu.</li>
      <li><strong>Kostra</strong> a přepínač <strong>HUD</strong> pod obrazem jsou tytéž jako
        v tréninku s kamerou: HUD přidá úhly kloubů, rychlosti a grafy, vysvětlené v
        <a class="${LINK}" href="${esc(href('/slovnik'))}">Slovníku</a>.</li>
      <li><strong>Zásahy, Minuté, Přesnost, Reakce</strong>: zásahy a minuté lapy; přesnost je
        podíl úderů, které dopadly na lapu, ze všech rozpoznaných úderů během drilu; reakce je průměrná doba od
        objevení lapy do dopadu pěsti. Zásah dřív než za ${MIN_REACTION} ms platí, ale do průměru
        se nepočítá: tak rychle nikdo nereaguje, úder už letěl.</li></ul>
      <p class="${P}">Čísla lap:</p><ul class="${LIST}">${pads}</ul>`)}
    ${fold('method', 'Jak se pozná zásah', `<p class="${P}">Každý snímek projde analyzátorem
      stínového boxu. Lapa je trefená, když platí všechno najednou:</p><ul class="${LIST}">
      <li>analyzátor rozpoznal úder (direkt, hák nebo zvedák) a lapa ho přijímá;</li>
      <li>úder šel rukou, kterou lapa chce: přední ruka podle rozpoznaného postoje, bez postoje
        levá jako u praváka;</li>
      <li>pěst dopadla na lapu: u direktu tam, kde byla paže během posledních ${STRIKE_WINDOW} ms
        nejnataženější, u háku a zvedáku tam, kde oblouk skončil. Pěst, která jen odpočívá
        v gardě před lapou, nic netrefí;</li>
      <li>cestou z gardy jela aspoň tak rychle, jak obtížnost chce (u direktů rychlost ke kameře,
        u háku a zvedáku celá rychlost). Když direkt míří přímo do objektivu, model ztratí
        hloubku a rychlost nejde změřit; pak stačí rozpoznaný úder a místo dopadu.</li></ul>
      <div class="mt-3 overflow-x-auto"><table class="w-full text-sm text-gray-600
        dark:text-gray-300" data-testid="ar-levels"><thead class="text-sm text-gray-500
        dark:text-gray-400"><tr><th scope="col" class="py-2 pe-2 text-left">Obtížnost</th>
        <th scope="col" class="px-2 py-2 text-right">Poloměr lapy (šířky ramen)</th>
        <th scope="col" class="px-2 py-2 text-right">Lapa drží</th>
        <th scope="col" class="py-2 ps-2 text-right">Práh rychlosti pěsti
          (${esc(HYPOTHETICAL_DEPTH.cs)})</th></tr></thead>
        <tbody>${levels}</tbody></table></div>
      <p class="${P}">Pro srovnání: ruku, která je pomalejší než ${num(HOME_SPEED)} m/s,
        analyzátor bere jako ruku doma v gardě. Úder samotný musí analyzátor stihnout poznat do
        ${PUNCH_WINDOW} ms. Tempo jde nastavit od ${LIMITS.tempo[0]} do ${LIMITS.tempo[1]} lap
        za minutu, kombinace od ${LIMITS.combo[0]} do ${LIMITS.combo[1]} úderů, dril od
        ${LIMITS.rounds[0]} do ${LIMITS.rounds[1]} kombinací.</p>`)}
    ${fold('limits', 'Co to neumí', `<ul class="${LIST}">
      <li>Kamera vidí ruku, ne náraz: zásah je místo dopadu a rychlost, ne síla.</li>
      <li>Hloubku (jak daleko je pěst od kamery) model odhaduje nejhůř. Z hloubky se
        čte i postoj: boxuješ-li s pravou vpředu čelem ke kameře, nastav <strong>Postoj</strong>
        na obrácený.</li>
      <li>Objektiv ukazuje pěst blíž u kamery dál od středu obrazu; lapy s tím počítají pro běžný
        úhel záběru. Kamera hodně zdola nebo shora dopad posune.</li>
      <li>Pomalé zařízení vidí méně úderů: při 10 snímcích za sekundu a direktech přímo do
        objektivu rozpoznání většinu úderů ztratí. Pomůže víc světla a natočit se trochu bokem.
      </li>
      <li>Lapy jsou nastavené podle ukázkového boxera; jak sedí na lidi různé postavy a při
        různém úhlu kamery, zatím není změřené.</li>
      <li><strong>XR náhled</strong> (tlačítko se ukáže jen tam, kde ho prohlížeč nabízí) ukáže
        v brýlích nebo v pokoji lapy ukázkového drilu. Tvoje údery neposuzuje: telefon v ruce ani
        brýle na hlavě tě nevidí.</li></ul>`)}
    ${fold('mistakes', 'Časté chyby a co s nimi', `<ul class="${LIST}">
      <li><strong>Dril nezačíná</strong>: text v obraze říká, na co čeká. Buď záběr nesedí,
        nebo kamera nevidí obě pěsti u brady.</li>
      <li><strong>Úder se nepočítá</strong>: buď dopadl vedle, nebo šel druhou rukou, nebo byl
        pomalý, nebo ho analyzátor nepoznal jako úder (paže se nenatáhla). Zkus lehčí
        obtížnost a plný úder s návratem do gardy.</li>
      <li><strong>Lapy jsou na špatné straně</strong>: postoj se pozná až po chvíli v gardě;
        do té doby se bere levá ruka jako přední. Jistota je nastavit postoj ručně.</li>
      <li><strong>Ukázka mine jednu lapu</strong>: schválně. Ukázkový boxer má reakce
        ${REACTIONS.map((r) => `${r}`).join(', ')} ms a ta pomalá se do střední obtížnosti
        nevejde.</li></ul>`)}
    ${fold('more', 'Kam dál', `<ul class="${LIST}">
      <li><a class="${LINK}" href="${esc(href('/navody', { ex: 'shadowbox' }))}">Návod ke stínovému
        boxu</a>: kam s kamerou a jak vypadá dobrý úder.</li>
      <li><a class="${LINK}" href="${esc(href('/slovnik', { term: 'jab' }))}">Slovník
        úderů</a>: co analyzátor čte a co nerozezná.</li>
      <li><a class="${LINK}" href="${esc(href('/knihovna'))}">Knihovna</a>: cviky, plány a
        techniky na jednom místě.</li>
      <li><a class="${LINK}" href="${esc(href('/historie'))}">Historie</a>: každý dril je
        jeden zápis s počtem zásahů, minutých lap, přesností a reakcí.</li>
      <li><a class="${LINK}" href="https://github.com/korczis/prismatic-boxer/blob/main/docs/ar.md"
        >Dokumentace AR lap</a> (anglicky): prahy, vzorce a testy.</li></ul>`)}
    </div></section>`;
}
