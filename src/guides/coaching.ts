/**
 * The coaching of every technique: what a trainer says about it, in Czech, one record per row of
 * TECHNIQUES (src/analysis/techniques.ts). Everything the table already knows (names, numbers,
 * hands, the signal, the reliability, the thresholds, the combinations a technique opens) is
 * derived by src/guides/techniques.ts and never repeated here; a number is a {CONSTANT}
 * placeholder filled from the analyser's own value.
 *
 * Sources: England Boxing Coaching Handbook Part 1 (v8, 2022), pp. 66-87, for stance, guard,
 * footwork, the straight punches to head and body, the bent-arm punches and the foot defences;
 * common coaching practice for pivots, the shuffle, the pendulum step and the switch.
 */

/** The parts of a movement a guide walks through, in this order. */
export type StepPart = 'stance' | 'feet' | 'hips' | 'shoulders' | 'arm' | 'head' | 'back';

export const STEP_PART_NAME: Record<StepPart, string> = {
  stance: 'Výchozí postoj',
  feet: 'Nohy',
  hips: 'Boky',
  shoulders: 'Ramena',
  arm: 'Paže',
  head: 'Hlava',
  back: 'Návrat',
};

export interface Coaching {
  /** What it is for and when to use it. */
  intro: string;
  /** Step by step, by part of the body; a combination derives its steps from its numbers. */
  steps?: Partial<Record<StepPart, string>>;
  /** Where the force comes from and how it travels. */
  chain: string;
  faults: ReadonlyArray<{ fault: string; fix: string }>;
  drills: ReadonlyArray<{ name: string; how: string }>;
  /** Variants; `see` names the technique row a variant is, when it is one. */
  variants?: ReadonlyArray<{ name: string; text: string; see?: string }>;
  /** What it answers: the situation or the opponent's move it is the reply to. */
  answers?: string;
}

const GUARD_BACK = 'Ruka se vrací stejnou cestou zpátky k bradě, dřív než soupeř stihne '
  + 'odpovědět; úder končí až v gardě.';

export const COACHING: Record<string, Coaching> = {
  jab: {
    intro: 'Nejdůležitější úder boxu: měří vzdálenost, ruší soupeřův rytmus, otevírá každou '
      + 'kombinaci a drží soupeře od tebe. Hází se často, rychle a bez velkého nápřahu.',
    steps: {
      stance: 'Z gardy: přední noha a ruka vpředu, pěsti u brady, lokty u těla.',
      feet: 'Krátký odraz zadní nohou, přední noha může jít malý krok vpřed (direkt v kroku).',
      hips: 'Boky se otočí jen o čtvrtinu, aby úder dostal váhu, ne sílu celého těla.',
      shoulders: 'Přední rameno jde dopředu a kryje bradu z boku.',
      arm: 'Pěst letí přímou čarou z brady na cíl, loket dolů, na konci se paže propne a pěst '
        + 'se otočí dlaní dolů.',
      head: 'Brada dolů za ramenem, oči na soupeři přes obočí.',
      back: GUARD_BACK,
    },
    chain: 'Odraz zadní nohy → čtvrtotáčka boků → přední rameno → propnutá paže. Rychlost dává '
      + 'uvolněná paže, váhu krátký odraz.',
    faults: [
      { fault: 'Nápřah: pěst se před úderem stáhne dozadu nebo dolů.',
        fix: 'Házej z místa, kde pěst je; před zrcadlem hlídej, aby se pěst nehnula dřív než '
          + 'vystřelí.' },
      { fault: 'Loket do strany, úder jde obloukem.',
        fix: 'Loket míří k zemi; představ si, že pěst jede po kolejnici z brady na cíl.' },
      { fault: 'Ruka zůstane venku nebo se vrací dolů.',
        fix: 'Počítej „ven, zpátky“: návrat je polovina úderu.' },
      { fault: 'Zadní ruka spadne od brady.',
        fix: 'Zadní pěst se při direktu dotýká brady; trenér ji může na lapě kontrolovat.' },
    ],
    drills: [
      { name: 'Direkt na místě', how: 'Tři kola po minutě: direkt, návrat, pauza na nádech. '
        + 'Aplikace hlídá propnutí a návrat.' },
      { name: 'Direkt v kroku', how: 'Krok vpřed s direktem, krok zpět bez úderu; deset '
        + 'opakování, pak vyměnit za direkt v ústupu.' },
      { name: 'Dvojitý direkt', how: 'Dva direkty za sebou, druhý delší; ruka se mezi nimi '
        + 'vrátí aspoň napůl.' },
    ],
    variants: [
      { name: 'Dvojitý direkt', text: 'První měří, druhý trefí; viz kombinace 1-1-2.',
        see: '1-1-2' },
      { name: 'Silový direkt', text: 'S plným krokem a větší rotací boků, za cenu rychlosti.' },
      { name: 'Direkt v ústupu', text: 'Úder do soupeře, který jde dopředu, při kroku vzad.',
        see: '1-back' },
      { name: 'Direkt na tělo', text: 'Pokrčená kolena, rameno v úrovni žaludku.',
        see: 'bodyJab' },
    ],
    answers: 'Soupeř, který jde dopředu bez úderu; soupeř s nízkou gardou.',
  },
  cross: {
    intro: 'Přímý úder zadní rukou, nejtvrdší přímý úder: přichází z větší vzdálenosti, s '
      + 'rotací celého těla. Nejčastěji za direktem (1-2) nebo jako kontra.',
    steps: {
      stance: 'Z gardy, váha na obou nohou, zadní pata mírně nad zemí.',
      feet: 'Zadní noha se otočí na špičce, pata ven, jako když típneš cigaretu.',
      hips: 'Boky se otočí dopředu, zadní bok jde k cíli.',
      shoulders: 'Zadní rameno přijde dopředu až pod bradu, přední rameno se stáhne zpátky.',
      arm: 'Pěst jde přímo z brady na cíl a paže se na konci propne.',
      head: 'Hlava zůstane nad přední nohou, ne před ní; brada za ramenem.',
      back: GUARD_BACK + ' Boky se vrátí do postoje.',
    },
    chain: 'Zadní noha tlačí do země → boky se otáčejí → ramena dotáčejí → paže je poslední '
      + 'článek. Každý článek začne, když předchozí zrychluje.',
    faults: [
      { fault: 'Úder jen paží, boky stojí.',
        fix: 'Pohlídej zadní patu: když se neotočí ven, boky nejdou s úderem.' },
      { fault: 'Hlava se nakloní přes přední koleno.',
        fix: 'Krátký úder s hlavou na místě; přepadávání trestá soupeřův hák.' },
      { fault: 'Přední ruka spadne, když zadní úder letí.',
        fix: 'Přední pěst zůstává u brady a kryje; zkus úder s tenisákem pod bradou.' },
      { fault: 'Paže se nepropne.',
        fix: 'Dopni úder až do konce; aplikace ho počítá jako nedopnutý.' },
    ],
    drills: [
      { name: '1-2 na místě', how: 'Direkt a direkt zadní rukou, tři kola po minutě; hlídej '
        + 'otáčení zadní paty.' },
      { name: 'Zadní direkt z kontry', how: 'Partner hodí direkt, ty ho odrazíš a hned odpovíš '
        + 'zadní rukou.' },
      { name: 'Zadní direkt na tělo a hlavu', how: 'Střídej výšku: tělo, hlava, tělo; mezi '
        + 'nimi se vrať do gardy.' },
    ],
    variants: [
      { name: 'Zadní direkt na tělo', text: 'S pokrčenými koleny.', see: 'bodyCross' },
      { name: 'Zadní direkt s otočkou', text: 'Po úderu otočka na přední noze mimo linii.',
        see: '1-2-pivot' },
      { name: 'Overhand', text: 'Zadní ruka obloukem shora přes soupeřův direkt.',
        see: 'overhand' },
    ],
    answers: 'Soupeřův direkt (po úklonu nebo odrazu); soupeř, který po úderu nechá ruku venku.',
  },
  hook: {
    intro: 'Úder pokrčenou paží zboku na bradu nebo spánek, z krátké vzdálenosti. Přední hák (3) '
      + 'je nejnebezpečnější úder zblízka; zadní hák (4) má víc síly a delší dráhu.',
    steps: {
      stance: 'Zblízka, z gardy; váha mírně na přední noze.',
      feet: 'Přední noha se otočí na špičce dovnitř, pata ven.',
      hips: 'Boky prudce otočí k zadní straně, úder jde z boků.',
      shoulders: 'Rameno jde s úderem, paže je jen prodloužení ramen.',
      arm: 'Loket pokrčený zhruba do pravého úhlu, předloktí vodorovně, pěst dlaní dolů nebo k '
        + 'sobě.',
      head: 'Brada dolů, druhá ruka u brady.',
      back: 'Pěst se vrací stejným obloukem k bradě, loket zpátky k tělu.',
    },
    chain: 'Přední noha a boky se otáčejí → ramena → zamčený loket přenese otočku do pěsti. '
      + 'Paže sama nekývá.',
    faults: [
      { fault: 'Široký nápřah, loket jde ven dřív než úder.',
        fix: 'Hák začíná z gardy; loket se zvedne až s otočkou boků.' },
      { fault: 'Paže se otevírá, úder je facka.',
        fix: 'Zamkni úhel v lokti; trenér drží lapu blízko, aby nešlo otevřít.' },
      { fault: 'Druhá ruka padá.',
        fix: 'Zadní pěst u brady, přední loket u těla.' },
    ],
    drills: [
      { name: 'Hák z gardy', how: 'Pomalu: otoč nohu, boky, pak teprve ruku; potom rychleji.' },
      { name: 'Direkt a hák', how: 'Direkt, návrat, přední hák (1-3); hák přichází, když '
        + 'soupeř kryje direkt.' },
      { name: 'Hák s otočkou', how: 'Přední hák a hned otočka na přední noze.',
      },
    ],
    variants: [
      { name: 'Krátký hák', text: 'Zblízka, malý oblouk, loket blízko těla.' },
      { name: 'Dlouhý hák', text: 'Z větší vzdálenosti, širší oblouk, víc rotace.' },
      { name: 'Hák s otočkou (check hook)', text: 'Hák a otočka mimo soupeřovu linii.',
        see: 'checkHook' },
      { name: 'Hák na tělo', text: 'Níž, na žebra nebo játra.', see: 'bodyHook' },
    ],
    answers: 'Soupeř, který jde dopředu; soupeř, který kryje přímé údery vysoko.',
  },
  uppercut: {
    intro: 'Úder pokrčenou paží zdola nahoru na bradu, zblízka. Projde mezi soupeřovými '
      + 'rukama; přední zvedák je 5, zadní 6.',
    steps: {
      stance: 'Zblízka; krátce pokrč kolena, aby úder dostal odraz.',
      feet: 'Odraz z nohou nahoru, zadní pata se otočí u zadního zvedáku.',
      hips: 'Boky se zvednou a otočí s úderem.',
      shoulders: 'Rameno úderu klesne a vystřelí nahoru.',
      arm: 'Loket pokrčený, pěst dlaní k sobě; úder končí nad gardou ve výšce brady.',
      head: 'Hlava zůstává za úderem, druhá ruka u brady.',
      back: 'Pěst rovnou zpátky k bradě, ne dolů k pasu.',
    },
    chain: 'Pokrčení kolen → odraz nahoru → boky → rameno → pěst. Síla jde z nohou, ne z paže.',
    faults: [
      { fault: 'Ruka nejdřív spadne k pasu (vidět dopředu).',
        fix: 'Klesni koleny, ne rukou; pěst začne z gardy.' },
      { fault: 'Úder skončí nízko, na úrovni ramen.',
        fix: 'Mír na bradu: pěst končí nad gardou.' },
      { fault: 'Zaklonění trupu.',
        fix: 'Trup zůstane nad nohama; zvedák je odraz, ne záklon.' },
    ],
    drills: [
      { name: 'Zvedák z kolen', how: 'Pokrč kolena, odraz, zvedák, návrat; deset na každou '
        + 'ruku.' },
      { name: '1-6-3-2', how: 'Direkt, zadní zvedák, přední hák, zadní direkt.' },
      { name: 'Zvedák po úklonu', how: 'Úklon pod direkt a hned zvedák stejnou stranou.' },
    ],
    variants: [
      { name: 'Zvedák na tělo', text: 'Do žaludku nebo solaru, víc dopředu než nahoru.',
        see: 'bodyUppercut' },
      { name: 'Zadní zvedák v kombinaci', text: 'Zdvihne soupeřovu gardu pro hák.',
        see: '1-6-3-2' },
    ],
    answers: 'Soupeř skloněný dopředu nebo v krytu se sevřenými lokty.',
  },
  bodyHook: {
    intro: 'Hák na žebra nebo játra: bere soupeři dech a stahuje mu ruce dolů, takže se otevře '
      + 'hlava. Přední hák na játra (u ortodoxního soupeře) patří k nejúčinnějším úderům.',
    steps: {
      stance: 'Zblízka, pokrč kolena, aby rameno bylo v úrovni cíle.',
      feet: 'Přední noha se otočí na špičce, váha klesne.',
      hips: 'Boky otočí s úderem, úder jde z nohou.',
      shoulders: 'Rameno nad cílem, ne pod ním.',
      arm: 'Loket pokrčený, pěst vede zboku na žebra.',
      head: 'Hlava mimo středovou linii, brada za ramenem.',
      back: 'Zpátky do gardy a nahoru do výšky: soupeř odpovídá na hlavu.',
    },
    chain: 'Koleno klesne → boky se otočí → rameno → zamčený loket. Ohýbá se v kolenou, ne v '
      + 'pase.',
    faults: [
      { fault: 'Předklon v pase místo pokrčení kolen.',
        fix: 'Klesni celým tělem; hlava zůstane nad nohama.' },
      { fault: 'Druhá ruka padá k tělu.',
        fix: 'Druhá pěst zůstává u brady.' },
    ],
    drills: [
      { name: 'Tělo, hlava', how: 'Hák na tělo a hned hák na hlavu stejnou rukou.' },
      { name: 'Hák na tělo z úklonu', how: 'Úklon pod direkt a hák na tělo.' },
    ],
    variants: [
      { name: 'Hák na játra', text: 'Přední ruka na pravý bok soupeře.' },
      { name: 'Hák na žebra', text: 'Zadní ruka na soupeřovu přední stranu.' },
    ],
    answers: 'Soupeř s vysokým krytem; soupeř, který zvedá lokty.',
  },
  bodyUppercut: {
    intro: 'Zvedák do žaludku nebo solaru, zblízka. Projde pod lokty, když soupeř kryje hlavu.',
    steps: {
      stance: 'Zblízka, kolena pokrčená.',
      feet: 'Odraz z nohou dopředu a nahoru.',
      hips: 'Boky jdou s úderem dopředu.',
      shoulders: 'Rameno úderu mírně klesne.',
      arm: 'Pěst dlaní k sobě, úder míří dopředu a nahoru, končí ve výšce žaludku.',
      head: 'Hlava na soupeřově rameni nebo mimo linii.',
      back: 'Zpátky do gardy, hned nahoru ke bradě.',
    },
    chain: 'Pokrčená kolena → odraz → boky dopředu → pěst. Míří se skrz cíl, ne k němu.',
    faults: [
      { fault: 'Úder jde jen nahoru, bez pohybu dopředu.',
        fix: 'Mír skrz soupeře; aplikace potřebuje pohyb dopředu.' },
      { fault: 'Ruka spadne před úderem.',
        fix: 'Klesni koleny, pěst zůstane u těla.' },
    ],
    drills: [
      { name: 'Zvedák na tělo a hák na hlavu', how: 'Tělo, hlava; střídej ruce.' },
      { name: 'Ve klinči', how: 'Krátké zvedáky na tělo z hlavou na partnerově rameni.' },
    ],
    answers: 'Soupeř v krytu s lokty u sebe; soupeř skloněný dopředu.',
  },
  overhand: {
    intro: 'Zadní ruka obloukem přes vrchol, shora na hlavu: přeletí soupeřův direkt nebo '
      + 'nízko drženou přední ruku. Riskantní, ale silný úder.',
    steps: {
      stance: 'Z gardy, často s úklonem pod soupeřův direkt.',
      feet: 'Zadní noha tlačí a otáčí se jako u zadního direktu.',
      hips: 'Plná rotace boků.',
      shoulders: 'Zadní rameno přejde nahoru a přes.',
      arm: 'Pěst stoupne nad rameno, pak padá obloukem shora na cíl, paže se na konci natáhne.',
      head: 'Hlava mimo linii soupeřova direktu.',
      back: 'Zpátky do gardy rychle: po overhandu je tvoje strana otevřená.',
    },
    chain: 'Úklon → zadní noha → boky → rameno přes vrchol → pěst shora.',
    faults: [
      { fault: 'Nápřah dozadu je vidět.',
        fix: 'Oblouk jde nahoru a dopředu, ne dozadu.' },
      { fault: 'Přepadnutí za úderem.',
        fix: 'Hlava zůstane nad přední nohou.' },
    ],
    drills: [
      { name: 'Úklon a overhand', how: 'Partner hodí direkt, úklon dovnitř a overhand přes něj.' },
      { name: 'Direkt a overhand', how: 'Direkt, pak overhand přes soupeřovu zvednutou ruku.' },
    ],
    answers: 'Soupeřův direkt s nízkou zadní rukou.',
  },
  slip: {
    intro: 'Úhyb hlavou do strany mimo linii přímého úderu. Ruce zůstávají volné pro kontru, '
      + 'nohy na místě.',
    steps: {
      stance: 'Z gardy, kolena pokrčená.',
      feet: 'Nohy na místě; váha se přenese na stranu úklonu.',
      hips: 'Boky se natočí jen mírně s rameny.',
      shoulders: 'Rameno na straně úklonu klesne.',
      head: 'Hlava jde jen kousek do strany, právě mimo pěst, a hned zpět.',
      back: 'Zpátky do středu, nebo rovnou do kontry.',
    },
    chain: 'Kolena a boky nesou hlavu; krk se neohýbá.',
    faults: [
      { fault: 'Úklon jen krkem nebo předklonem.',
        fix: 'Hýbe se trup z kolen, hlava zůstává nad nohama.' },
      { fault: 'Ruce padají.',
        fix: 'Obě pěsti u brady, aplikace jinak úklon nepočítá.' },
      { fault: 'Úklon příliš velký.',
        fix: 'Stačí pěst; velký úklon tě dostane z rovnováhy.' },
      { fault: 'Krok místo úklonu.',
        fix: 'Nohy stojí; když jdou s hlavou, je to úkrok, ne úklon.' },
    ],
    drills: [
      { name: 'Úklon na provázku', how: 'Natáhni provázek ve výšce brady a choď pod ním s '
        + 'úklony.' },
      { name: 'Úklon a kontra', how: 'Partner hodí direkt, úklon a hned zadní direkt.' },
    ],
    answers: 'Soupeřův direkt nebo zadní direkt.',
  },
  roll: {
    intro: 'Podsednutí pod hák obloukem ve tvaru U: dolů, do strany, nahoru na druhé straně. '
      + 'Vyjdeš ze strany, odkud můžeš odpovědět.',
    steps: {
      stance: 'Z gardy.',
      feet: 'Nohy na místě, kolena se pokrčí.',
      hips: 'Boky klesnou a přesunou váhu na druhou nohu.',
      head: 'Hlava opíše U pod úderem a vyjde na druhé straně.',
      back: 'Nahoru do gardy, rovnou s úderem.',
    },
    chain: 'Kolena nesou celý pohyb; záda zůstávají rovná.',
    faults: [
      { fault: 'Předklon v pase.', fix: 'Klesni koleny, hlava nad nohama.' },
      { fault: 'Oči dolů.', fix: 'Oči stále na soupeři.' },
    ],
    drills: [
      { name: 'Rolování pod provázkem', how: 'Pod napnutým provázkem tam a zpět.' },
      { name: 'Rolování a hák', how: 'Pod hák a vyjdi s hákem na druhé straně.' },
    ],
    answers: 'Soupeřův hák.',
  },
  duck: {
    intro: 'Podsed: pokrčení v kolenou rovně dolů pod úder, který jde vodorovně nebo shora '
      + '(široký hák, overhand), a hned zpátky nahoru. Ruce zůstávají u brady a z nízké '
      + 'polohy se nabízí zvedák nebo úder na tělo.',
    steps: {
      stance: 'Z gardy, váha rovnoměrně na obou nohou.',
      feet: 'Nohy zůstávají na místě, chodidla celou plochou na zemi.',
      hips: 'Boky klesnou rovně dolů, jako když si sedáš na nízkou židli.',
      head: 'Hlava klesne právě pod úder, oči stále na soupeři.',
      back: 'Rovnou nahoru do gardy, nebo z kolen do zvedáku či úderu na tělo.',
    },
    chain: 'Celý pohyb dělají kolena a kyčle: záda zůstávají rovná, hlava nad nohama, takže z '
      + 'podsedu jde hned odraz do úderu.',
    faults: [
      { fault: 'Předklon v pase místo dřepu.',
        fix: 'Záda rovně, klesá se koleny; předklon tě pošle hlavou do soupeřova zvedáku.' },
      { fault: 'Ruce jdou dolů s tělem.', fix: 'Pěsti zůstávají u brady po celou dobu.' },
      { fault: 'Příliš hluboko a dlouho dole.',
        fix: 'Jen pod úder a hned nahoru; dlouhý podsed je cíl pro soupeřův zvedák.' },
    ],
    drills: [
      { name: 'Podsed pod rukou', how: 'Partner vede ruku vodorovně ve výšce hlavy, podsedni a '
        + 'vrať se; deset opakování.' },
      { name: 'Podsed a zvedák', how: 'Podsed a z kolen rovnou zvedák stejnou stranou.' },
      { name: 'Podsed na signál', how: 'Partner tleskne, ty podsedneš; reakce, ne předvídání.' },
    ],
    answers: 'Široký hák nebo overhand.',
  },
  block: {
    intro: 'Kryt předloktími: zachytí úder na hlavu, když není čas uhnout ani odrazit. Je to '
      + 'okamžik, ne postoj: hned po zásahu do krytu přichází odpověď, dokud má soupeř ruku '
      + 'venku.',
    steps: {
      stance: 'Z gardy, kolena pokrčená, váha uprostřed.',
      arm: 'Předloktí nahoru před čelo, lokty k sobě, pěsti na čele nebo u spánků.',
      head: 'Brada dolů, oči mezi předloktími.',
      back: 'Hned zpátky do gardy nebo do kontry stejnou rukou, která kryla.',
    },
    chain: 'Pevná ramena a lokty u sebe: úder se rozloží přes předloktí a ramena do nohou, '
      + 'kolena ho ztlumí jako pružina.',
    faults: [
      { fault: 'Zavřené oči při zásahu.', fix: 'Dívej se mezi předloktími; nevidíš další úder.' },
      { fault: 'Stání v krytu.', fix: 'Kryt je okamžik, ne postoj; po zásahu odpověz.' },
      { fault: 'Lokty od sebe.',
        fix: 'Lokty k sobě, jinak úder na tělo nebo zvedák projde středem.' },
    ],
    drills: [
      { name: 'Kryt a kontra', how: 'Partner hodí hák do krytu, ty odpovíš hákem stejnou '
        + 'stranou.' },
      { name: 'Kryt v rohu', how: 'Partner hází lehké série, ty kryješ a po každé třetí '
        + 'odpovíš.' },
    ],
    answers: 'Hák na hlavu, overhand.',
  },
  parry: {
    intro: 'Odraz: krátké plácnutí dlaní, které odkloní přímý úder stranou. Soupeřova ruka '
      + 'zůstane venku a ty máš volnou cestu pro kontru, často zadní direkt.',
    steps: {
      stance: 'Z gardy, oči na soupeřově rameni (prozradí úder dřív než ruka).',
      arm: 'Dlaň plácne soupeřovu pěst v zápěstí stranou, malým pohybem, jen pár centimetrů.',
      head: 'Hlava se může mírně odklonit na opačnou stranu, pro jistotu.',
      back: 'Ruka hned zpátky k bradě, nebo rovnou do kontry.',
    },
    chain: 'Pohyb jen z předloktí a zápěstí; loket zůstává u těla a rameno se nehne, takže '
      + 'kryt zůstane zavřený.',
    faults: [
      { fault: 'Příliš velký pohyb ruky.', fix: 'Stačí pár centimetrů; velký pohyb otevře kryt.' },
      { fault: 'Loket jde ven.', fix: 'Loket u těla, pohyb jde z předloktí.' },
      { fault: 'Odraz proti úderu dopředu.',
        fix: 'Odrážej až u sebe, ne naproti; jinak saháš do prázdna.' },
    ],
    drills: [
      { name: 'Odraz a kontra', how: 'Partner hodí direkt, odraz a hned zadní direkt.' },
      { name: 'Odraz na lapě', how: 'Trenér pomalu vede lapu na bradu, ty ji odrazíš do strany.' },
    ],
    answers: 'Soupeřův direkt a zadní direkt.',
  },
  '1-2': {
    intro: 'Direkt a hned za ním zadní direkt: základní kombinace boxu. Direkt zakryje soupeři '
      + 'výhled a změří vzdálenost, zadní direkt dorazí, než se vzpamatuje.',
    chain: 'Direkt připraví boky: když se vrací, zadní noha už tlačí do zadního direktu. Boky '
      + 'se otočí jen jednou, tam a zpět.',
    faults: [
      { fault: 'Pauza mezi údery.', fix: 'Zadní direkt vyráží, když se direkt vrací.' },
      { fault: 'Direkt jen naznačený.', fix: 'Oba údery jsou skutečné, oba se propnou.' },
      { fault: 'Po kombinaci hlava zůstane na místě.',
        fix: 'Po zadním direktu ustup, úklon nebo otočka; viz 1-2 s otočkou.' },
    ],
    drills: [
      { name: '1-2 na místě', how: 'Tři kola po minutě, tempo podle dechu.' },
      { name: '1-2 a krok vzad', how: 'Po kombinaci ustup z dosahu.' },
      { name: '1-2 na signál', how: 'Partner ukáže lapu, ty odpovíš kombinací do {COMBO_GAP}.' },
    ],
    variants: [
      { name: '1-2 s otočkou', text: 'Po zadním direktu otočka na přední noze.',
        see: '1-2-pivot' },
      { name: '1-2-3', text: 'Přidej přední hák, který vrátí boky.', see: '1-2-3' },
      { name: '1-2 na tělo', text: 'Direkt na hlavu, zadní direkt na tělo.', see: 'bodyCross' },
    ],
  },
  '1-2-3': {
    intro: 'Direkt, zadní direkt a přední hák: zadní direkt otočí boky, které se hákem vrátí, '
      + 'takže hák má sílu bez nápřahu. Nejčastější trojice v ringu.',
    chain: 'Zadní direkt natočí boky dopředu; hák je otočí zpátky. Kombinace se vlní a každý '
      + 'úder nabíjí ten další.',
    faults: [
      { fault: 'Hák se širokým nápřahem.', fix: 'Hák začne z gardy, kde skončil zadní direkt.' },
      { fault: 'Hák z daleka.', fix: 'Zadní direkt tě přiblíží; hák patří zblízka.' },
      { fault: 'Zadní ruka po háku dole.', fix: 'Zadní pěst se po direktu vrací k bradě.' },
    ],
    drills: [
      { name: '1-2-3 pomalu, pak rychle', how: 'Nejdřív po krocích, pak v jednom pohybu.' },
      { name: '1-2-3 a ven', how: 'Kombinace a úkrok nebo otočka ven z linie.' },
    ],
    variants: [
      { name: '1-2-3-2', text: 'Ještě jeden zadní direkt po háku.', see: '1-2-3-2' },
      { name: '1-2-3 s hákem na tělo', text: 'Hák na játra místo na bradu.', see: 'bodyHook' },
    ],
  },
  '1-1-2': {
    intro: 'Dvojitý direkt a zadní direkt: první direkt měří, druhý otevírá kryt nebo tlačí '
      + 'soupeře, zadní direkt dorazí. Dobrý proti soupeři, který po prvním direktu kontruje.',
    chain: 'Oba direkty jsou krátké a rychlé, často s krokem vpřed; síla přijde až zadním '
      + 'direktem z odrazu zadní nohy.',
    faults: [
      { fault: 'Ruka se mezi direkty nevrátí.', fix: 'Vrať ji aspoň napůl, jinak se počítá '
        + 'jeden.' },
      { fault: 'Druhý direkt slabší.', fix: 'Druhý je delší a tvrdší, často s krokem.' },
    ],
    drills: [
      { name: 'Dvojitý direkt v kroku', how: 'Dva direkty v kroku vpřed, zadní direkt na místě.' },
      { name: 'Dvojitý direkt na lapy', how: 'Trenér posune lapu mezi direkty o kus dozadu.' },
    ],
  },
  '1-2-3-2': {
    intro: 'Direkt, zadní direkt, přední hák a znovu zadní direkt: hák otočí boky zpátky a '
      + 'nabije další zadní direkt. Čtyři údery v jednom rytmu bez pauzy.',
    chain: 'Boky se vlní tam a zpět: každý úder připraví ten další, takže žádný nepotřebuje '
      + 'nápřah.',
    faults: [
      { fault: 'Poslední direkt bez rotace.', fix: 'Po háku znovu otoč zadní patu.' },
      { fault: 'Ztráta rovnováhy po čtvrtém úderu.', fix: 'Hlava zůstane nad nohama, ne '
        + 'před nimi.' },
    ],
    drills: [
      { name: 'Čtyři údery v rytmu', how: 'Počítej nahlas, pak bez počítání.' },
      { name: 'Čtyři a ven', how: 'Kombinace a krok vzad nebo otočka.' },
    ],
  },
  '1-6-3-2': {
    intro: 'Direkt, zadní zvedák, přední hák a zadní direkt: zvedák zespodu zvedne soupeřovu '
      + 'gardu a otevře hák. Kombinace zblízka proti soupeři v krytu.',
    chain: 'Zvedák jde z kolen, hák z otočky boků, zadní direkt z odrazu zadní nohy; výška se '
      + 'střídá dole, nahoře, uprostřed.',
    faults: [
      { fault: 'Zvedák s pádem ruky.', fix: 'Klesni koleny, ne rukou.' },
      { fault: 'Hák zezdálky po zvedáku.', fix: 'Zůstaň blízko; zvedák a hák jsou na krátko.' },
    ],
    drills: [
      { name: 'Zblízka u pytle', how: 'Krátká vzdálenost, čtyři údery, krok ven.' },
      { name: 'Pomalé stínování', how: 'Pomalu, s důrazem na kolena u zvedáku.' },
    ],
  },
  '1-2-pivot': {
    intro: 'Kombinace 1-2 a hned otočka na přední noze mimo soupeřovu linii: soupeř, který '
      + 'odpovídá, trefí místo, kde jsi stál, a ty stojíš z boku.',
    chain: 'Po zadním direktu je váha vpředu; otočka ji použije a zadní noha opíše oblouk.',
    faults: [
      { fault: 'Otočka bez gardy.', fix: 'Obě pěsti u brady, než se otočíš.' },
      { fault: 'Otočka na patě.', fix: 'Otáčej se na bříšku přední nohy.' },
      { fault: 'Pauza před otočkou.',
        fix: 'Otočka začne do {COMBO_GAP} po zadním direktu; jinak je to nový pohyb.' },
    ],
    drills: [
      { name: '1-2 a otočka kolem kužele', how: 'Kužel na místě soupeře; po kombinaci otočka '
        + 'o čtvrt kruhu.' },
      { name: 'S partnerem', how: 'Partner po tvém 1-2 odpoví direktem; ty už stojíš z boku.' },
    ],
  },
  '1-back': {
    intro: 'Direkt a hned krok vzad z dosahu: zasáhneš a soupeřova odpověď trefí vzduch. '
      + 'Základ boxu na dálku.',
    chain: 'Direkt a krok vzad začínají spolu: zadní noha jde, když se ruka vrací.',
    faults: [
      { fault: 'Krok vzad přední nohou.', fix: 'Zadní noha jde první, přední ji následuje.' },
      { fault: 'Chodidla k sobě.', fix: 'Šířka postoje zůstane stejná.' },
    ],
    drills: [
      { name: 'Direkt a ústup v řadě', how: 'Pět direktů s ústupem napříč místností.' },
      { name: 'Proti partnerovi', how: 'Partner jde dopředu, ty ho zastavíš direktem a ustoupíš.' },
    ],
  },
  orthodox: {
    intro: 'Levá noha a levá ruka vpředu, pravá ruka u brady: postoj praváků. Silnější ruka je '
      + 'vzadu, kde má delší dráhu a víc rotace. Postoj nese všechno ostatní: rovnováhu, '
      + 'krytí i sílu.',
    steps: {
      feet: 'Chodidla o něco šíř než ramena, zadní noha posunutá dozadu a do strany, obě '
        + 'špičky asi 45° dovnitř, zadní pata nad zemí.',
      hips: 'Boky natočené, ne čelem k soupeři.',
      shoulders: 'Levé rameno vpředu kryje bradu.',
      arm: 'Přední pěst ve výšce ramene, zadní u brady, lokty u těla.',
      head: 'Brada dolů, oči přes obočí.',
    },
    chain: 'Postoj je základ: síla úderů jde ze země přes nohy a boky; když postoj stojí '
      + 'špatně, celý řetězec ztrácí sílu.',
    faults: [
      { fault: 'Chodidla v jedné čáře.', fix: 'Posuň zadní nohu do strany, jinak přijdeš o '
        + 'rovnováhu.' },
      { fault: 'Postoj čelem.', fix: 'Natoč se, nabízíš menší cíl.' },
      { fault: 'Strnulá kolena.', fix: 'Kolena lehce pokrčená, pružíš.' },
    ],
    drills: [
      { name: 'Postoj před zrcadlem', how: 'Zaujmi postoj, zavři oči, otevři a zkontroluj.' },
      { name: 'Postoj v pohybu', how: 'Krok vpřed, vzad a do stran; po každém kroku stejný '
        + 'postoj.' },
    ],
  },
  southpaw: {
    intro: 'Pravá noha a pravá ruka vpředu: zrcadlový postoj, typicky leváků. Proti ortodoxnímu '
      + 'soupeři se přední nohy potkávají; vyhrává, kdo má přední nohu vně a zadní ruku volnou.',
    steps: {
      feet: 'Jako ortodoxní postoj, zrcadlově: pravá noha vpředu.',
      shoulders: 'Pravé rameno vpředu.',
      arm: 'Pravá pěst vpředu, levá u brady.',
      head: 'Brada dolů.',
    },
    chain: 'Stejně jako ortodoxní postoj, zrcadlově: síla jde z levé, zadní nohy přes boky.',
    faults: [
      { fault: 'Přední noha uvnitř soupeřovy.', fix: 'Drž přední nohu vně soupeřovy přední '
        + 'nohy.' },
      { fault: 'Zadní direkt bez úhlu.', fix: 'Proti ortodoxnímu soupeři jde zadní direkt '
        + 'kolem jeho přední ruky.' },
    ],
    drills: [
      { name: 'Postoj a změna', how: 'Střídej postoje, abys poznal oba.' },
      { name: 'Souboj nohou', how: 'Proti ortodoxnímu partnerovi drž přední nohu vně.' },
    ],
  },
  bodyJab: {
    intro: 'Direkt přední rukou na tělo: často opomíjený úder, který dobře boduje a mění cíl '
      + 'útoku z hlavy na tělo a zpět. Soupeř, který kryje hlavu, nechává tělo otevřené.',
    steps: {
      stance: 'Z gardy pokrč kolena, aby rameno bylo v úrovni cíle; záda rovná.',
      feet: 'Krátký odraz zadní nohou, přední noha může jít vpřed.',
      hips: 'Čtvrtotáčka boků jako u direktu.',
      shoulders: 'Přední rameno kryje bradu.',
      arm: 'Paže se propne celá, pěst míří na solar.',
      head: 'Hlava mimo středovou linii, brada za ramenem.',
      back: 'Zpátky do gardy a nahoru: soupeř odpovídá na hlavu.',
    },
    chain: 'Pokrčená kolena → odraz zadní nohy → čtvrtotáčka boků → propnutá paže; výšku dávají '
      + 'kolena, ne předklon.',
    faults: [
      { fault: 'Předklon v pase místo pokrčení kolen.',
        fix: 'Klesni koleny; předklon tě přivede do soupeřova dosahu a aplikace pak může úder '
          + 'číst na hlavu.' },
      { fault: 'Úder dolů z výšky, brada nahoře.', fix: 'Rameno v úrovni cíle, pak úder.' },
    ],
    drills: [
      { name: 'Hlava, tělo', how: 'Direkt na hlavu, direkt na tělo, střídavě.' },
      { name: 'Direkt na tělo v kroku', how: 'Krok vpřed s pokrčením kolen.' },
    ],
    answers: 'Soupeř s vysokým krytem.',
  },
  bodyCross: {
    intro: 'Zadní direkt na tělo s rotací boků: tvrdý úder na solar, často po direktu na hlavu, '
      + 'který zvedne soupeřovy ruce.',
    steps: {
      stance: 'Z gardy pokrč kolena.',
      feet: 'Zadní noha se otočí na špičce.',
      hips: 'Plná rotace boků.',
      shoulders: 'Zadní rameno dopředu.',
      arm: 'Propnutá paže na solar.',
      head: 'Hlava mimo linii.',
      back: GUARD_BACK,
    },
    chain: 'Zadní noha → boky → rameno → paže, s pokrčenými koleny; rotace je stejná jako u '
      + 'zadního direktu na hlavu.',
    faults: [
      { fault: 'Předklon v pase.', fix: 'Klesni koleny.' },
      { fault: 'Přední ruka padá.', fix: 'Přední pěst u brady.' },
    ],
    drills: [
      { name: 'Direkt na hlavu, zadní na tělo', how: 'Změna cíle v jedné kombinaci.' },
      { name: 'Tělo a ven', how: 'Zadní na tělo a hned krok vzad nebo otočka.' },
    ],
    answers: 'Soupeř, který zvedá ruce k hlavě.',
  },
  stepForward: {
    intro: 'Základní krok vpřed: dostane tě na vzdálenost úderu bez ztráty postoje. Přední '
      + 'noha jde první, zadní ji následuje o stejný kus.',
    steps: {
      stance: 'Z postoje, váha na bříškách chodidel.',
      feet: 'Odraz zadní nohou, přední noha klouže vpřed, zadní ji hned dotáhne.',
      hips: 'Boky jdou s nohama, nepředbíhají je.',
      head: 'Hlava zůstává nad středem postoje.',
      back: 'Postoj po kroku stejně široký a dlouhý jako před ním.',
    },
    chain: 'Tlak zadní nohy do země posune tělo; přední noha jen vede a dopadne jako první.',
    faults: [
      { fault: 'Velký krok, postoj se natáhne.', fix: 'Malé klouzavé kroky.' },
      { fault: 'Zadní noha zůstane stát.', fix: 'Zadní noha následuje hned.' },
      { fault: 'Naklánění dopředu místo kroku.', fix: 'Jdi nohama, ne trupem.' },
    ],
    drills: [
      { name: 'Krok vpřed a vzad po čáře', how: 'Dvě minuty po čáře na zemi, šířka postoje '
        + 'stejná.' },
      { name: 'Direkt v kroku', how: 'Krok vpřed s direktem.' },
    ],
  },
  stepBack: {
    intro: 'Krok vzad (odraz, push away): dostane tě z dosahu bez ztráty postoje. Zadní noha jde '
      + 'první, přední ji následuje; z postoje pak hned můžeš do protiútoku.',
    steps: {
      stance: 'Z postoje.',
      feet: 'Odraz přední nohou, zadní noha jde vzad, přední ji dotáhne.',
      head: 'Hlava nad středem, brada dolů.',
      back: 'Z postoje rovnou zpět do útoku.',
    },
    chain: 'Tlak přední nohy do země posune tělo dozadu; zadní noha vede a dopadne první.',
    faults: [
      { fault: 'Přední noha jde k zadní a postoj se zúží.', fix: 'Zadní noha jde první.' },
      { fault: 'Zvednutá brada při ústupu.', fix: 'Brada dolů i při kroku.' },
    ],
    drills: [
      { name: 'Ústup s direktem', how: 'Direkt a krok vzad.' },
      { name: 'Ústup na signál', how: 'Partner jde vpřed, ty ustoupíš o krok a zastavíš ho '
        + 'direktem.' },
    ],
  },
  stepLeft: {
    intro: 'Úkrok vlevo mění úhel útoku a dostane tě z linie soupeřova úderu. Noha bližší '
      + 'směru jde první, druhá ji dotáhne; nohy se nikdy nepřekříží.',
    steps: {
      feet: 'Odraz pravou nohou, levá jde vlevo, pravá ji následuje.',
      head: 'Hlava zůstává nad středem.',
      back: 'Nohy se nepřekříží ani nesejdou.',
    },
    chain: 'Tlak protější (pravé) nohy do země posune tělo vlevo; boky se nekývají.',
    faults: [
      { fault: 'Překřížení nohou.', fix: 'Noha bližší směru jde vždy první.' },
      { fault: 'Příliš velký úkrok.', fix: 'Kratší úkroky, častěji.' },
    ],
    drills: [
      { name: 'Úkroky v boxu', how: 'Čtverec na zemi, úkroky po stranách.' },
      { name: 'Úkrok a direkt', how: 'Úkrok vlevo a direkt z nového úhlu.' },
    ],
  },
  stepRight: {
    intro: 'Úkrok vpravo, opak úkroku vlevo. U ortodoxního boxera jde vpravo zadní noha první; '
      + 'nohy se nesmí sejít.',
    steps: {
      feet: 'Odraz levou nohou, pravá jde vpravo, levá ji následuje.',
      head: 'Hlava nad středem.',
      back: 'Postoj zůstane stejně široký.',
    },
    chain: 'Tlak protější (levé) nohy do země posune tělo vpravo; boky se nekývají.',
    faults: [
      { fault: 'Nohy se sejdou.', fix: 'Pravá noha první, levá jen dotáhne.' },
      { fault: 'Hlava jde dřív než nohy.', fix: 'Nejdřív nohy, hlava jede s nimi.' },
    ],
    drills: [
      { name: 'Úkroky vlevo a vpravo', how: 'Střídej směr podle tlesknutí partnera.' },
      { name: 'Úkrok a zadní direkt', how: 'Úkrok vpravo a zadní direkt.' },
    ],
  },
  shuffle: {
    intro: 'Rychlý posun oběma chodidly skoro naráz, po špičkách: krátká změna vzdálenosti '
      + 'vpřed nebo vzad, rychlejší než krok. Hodí se k direktu i k ústupu.',
    steps: {
      feet: 'Obě chodidla se posunou současně, kousek, po špičkách.',
      head: 'Hlava v klidu, žádné skákání nahoru.',
    },
    chain: 'Pružné kotníky a lýtka dají rychlý malý odraz; kolena drží výšku.',
    faults: [
      { fault: 'Vysoké poskakování.', fix: 'Klouzej nízko nad zemí.' },
      { fault: 'Chodidla jdou po sobě.', fix: 'Obě naráz, jinak je to krok.' },
    ],
    drills: [
      { name: 'Poskoky vpřed a vzad', how: 'Třicet sekund, pak pauza.' },
      { name: 'Poskok s direktem', how: 'Poskok vpřed a direkt, poskok vzad.' },
    ],
  },
  pendulum: {
    intro: 'Kyvadlový krok vpřed a hned zpět: měří vzdálenost a láká soupeře do úderu, aby se '
      + 'odkryl. Rytmus těla, kterým se boxer drží připravený.',
    steps: {
      feet: 'Obě chodidla poskočí vpřed a hned zpět.',
      head: 'Hlava v klidu.',
    },
    chain: 'Pružné kotníky a kolena: odraz tam, odraz zpět, bez pauzy.',
    faults: [
      { fault: 'Pohyb trupem místo nohou.', fix: 'Pohyb jde z nohou.' },
      { fault: 'Pravidelný rytmus.', fix: 'Měň tempo, jinak tě soupeř přečte.' },
    ],
    drills: [
      { name: 'Kyvadlo s direktem', how: 'Kyvadlo, a když jdeš vpřed, direkt.' },
      { name: 'Kyvadlo proti partnerovi', how: 'Partner odpoví, když vkročíš; ty už jdeš zpět.' },
    ],
  },
  switchStance: {
    intro: 'Změna postoje: z ortodoxního do southpaw a zpět. Mate soupeře, mění úhly a otevírá '
      + 'údery, které z původního postoje nejdou.',
    steps: {
      feet: 'Přední noha jde dozadu, zadní dopředu, krátce a rychle.',
      shoulders: 'Ramena se přetočí na druhou stranu.',
      arm: 'Ruce si vymění místo: nová přední ruka vpředu.',
      back: 'Garda hned v novém postoji.',
    },
    chain: 'Nohy a boky se přetočí spolu, ramena je následují; ruce jdou s rameny.',
    faults: [
      { fault: 'Ruce zůstanou v původním postoji.', fix: 'Vyměň ruce s nohama.' },
      { fault: 'Změna na dosah soupeře.', fix: 'Měň postoj z dálky, nebo s úderem.' },
    ],
    drills: [
      { name: 'Změna postoje a direkt', how: 'Změna, direkt novou přední rukou.' },
      { name: 'Stínování ve dvou postojích', how: 'Kolo stínování, změna každých deset '
        + 'sekund.' },
    ],
  },
  angleStep: {
    intro: 'Krok šikmo vpřed do strany: dostaneš se mimo soupeřovu linii a on tě musí hledat, '
      + 'zatímco ty máš úhel na úder.',
    steps: {
      feet: 'Přední noha šikmo vpřed do strany, zadní ji následuje.',
      hips: 'Boky natočené na soupeře.',
      head: 'Hlava mimo středovou linii.',
    },
    chain: 'Tlak zadní nohy posune tělo šikmo vpřed; boky se natočí zpět na soupeře.',
    faults: [
      { fault: 'Krok jen do strany.', fix: 'Šikmo vpřed: úhel je i blíž.' },
      { fault: 'Ztráta směru na soupeře.', fix: 'Po kroku boky na soupeře.' },
    ],
    drills: [
      { name: 'Úhel a 1-2', how: 'Krok do úhlu a kombinace.' },
      { name: 'Úhel kolem kužele', how: 'Krok do úhlu, direkt, krok zpět.' },
    ],
  },
  circling: {
    intro: 'Obcházení soupeře úkroky s natočením těla: držíš ho před sebou a mimo jeho silnou '
      + 'ruku, a přitom hledáš úhel.',
    steps: {
      feet: 'Úkroky do strany, noha bližší směru první.',
      hips: 'Boky se natáčejí na soupeře.',
      head: 'Hlava mimo linii.',
    },
    chain: 'Úkrok a otočka boků spolu: tělo opíše kus kruhu a zůstane čelem k soupeři.',
    faults: [
      { fault: 'Chůze v přímce.', fix: 'Natoč se, soupeř je střed kruhu.' },
      { fault: 'Obcházení k soupeřově silné ruce.', fix: 'Krouž od jeho zadní ruky.' },
    ],
    drills: [
      { name: 'Kruh kolem kužele', how: 'Obcházej kužel, direkt při každém třetím kroku.' },
      { name: 'Obcházení s partnerem', how: 'Partner stojí uprostřed a otáčí se, ty kroužíš.' },
    ],
  },
  leadPivot: {
    intro: 'Otočka na přední noze: přední noha zůstane na místě a zadní opíše oblouk. Dostaneš '
      + 'se mimo soupeřovu linii bez ustoupení a jeho další úder jde do prázdna.',
    steps: {
      feet: 'Přední noha na bříšku chodidla, zadní noha opíše oblouk.',
      hips: 'Boky se otočí s tělem.',
      shoulders: 'Ramena s boky.',
      head: 'Hlava mimo linii.',
      back: 'Garda nahoře po celou dobu.',
    },
    chain: 'Zadní noha tlačí do oblouku, přední je osa; boky a ramena se otočí jako jeden celek.',
    faults: [
      { fault: 'Otočka na patě.', fix: 'Na bříšku chodidla.' },
      { fault: 'Obě nohy jdou.', fix: 'Přední noha zůstává.' },
    ],
    drills: [
      { name: 'Otočky kolem kužele', how: 'Čtvrt otočky, pauza, další.' },
      { name: 'Hák a otočka', how: 'Přední hák a otočka; viz otočka s hákem.' },
    ],
    variants: [
      { name: 'Otočka s hákem', text: 'Hák a hned otočka.', see: 'checkHook' },
      { name: 'Po kombinaci', text: '1-2 a otočka.', see: '1-2-pivot' },
    ],
  },
  rearPivot: {
    intro: 'Otočka na zadní noze: zadní noha zůstane a přední opíše oblouk; změní úhel, odvede '
      + 'soupeře z jeho linie a ty zůstaneš na dálku.',
    steps: {
      feet: 'Zadní noha na bříšku chodidla, přední opíše oblouk.',
      hips: 'Boky s tělem.',
      head: 'Hlava mimo linii.',
    },
    chain: 'Přední noha tlačí do oblouku, zadní je osa; boky a ramena jdou spolu.',
    faults: [
      { fault: 'Ztráta postoje.', fix: 'Šířka postoje zůstane stejná.' },
      { fault: 'Otočka moc velká.', fix: 'Stačí čtvrt kruhu.' },
    ],
    drills: [
      { name: 'Otočky střídavě', how: 'Otočka na přední, pak na zadní noze.' },
      { name: 'Otočka od lan', how: 'Záda ke zdi, otočka na zadní noze ven.' },
    ],
  },
  checkHook: {
    intro: 'Přední hák a hned otočka na přední noze: soupeř, který se na tebe řítí, proletí '
      + 'kolem a ty stojíš z boku, připravený na další úder.',
    steps: {
      feet: 'Hák, a ještě během něj otočka na přední noze.',
      hips: 'Boky jdou s hákem a pokračují do otočky.',
      head: 'Hlava mimo linii.',
      back: 'Garda v novém úhlu.',
    },
    chain: 'Otočka boků z háku pokračuje do otočky celého těla; zadní noha opíše oblouk.',
    faults: [
      { fault: 'Otočka bez háku nebo hák bez otočky.', fix: 'Jeden plynulý pohyb.' },
      { fault: 'Otočka pozdě.',
        fix: 'Otočka začne do {CHECK_HOOK_GAP} po háku, jinak je to hák a samostatná otočka.' },
    ],
    drills: [
      { name: 'Hák s otočkou proti partnerovi', how: 'Partner jde vpřed, hák a otočka.' },
      { name: 'Hák s otočkou kolem kužele', how: 'Kužel na místě soupeře, hák a čtvrt kruhu.' },
    ],
    answers: 'Soupeř, který se řítí dopředu.',
  },
};
