import { METRICS, type Metric } from '../biomech/metrics';
import { OUT } from '../kernel/biomech';

/**
 * The layers of the 3D skeleton, one registry. A layer either draws the pose and the data's
 * events (the glass body, the bones, ghosts, hits), or draws metrics of the one metric table
 * (ADR 0009): those name no metric. Each declares a predicate over what a metric says of itself
 * (its anchor, chart, unit, slot, joints) and draws every metric the predicate selects, so a row
 * added to src/biomech/metrics.ts appears in its layer with no edit here.
 */
export type LayerKind = 'body' | 'skeleton' | 'ghosts' | 'trails' | 'hits' | 'angles'
  | 'segments' | 'com' | 'balance' | 'force' | 'chain' | 'labels';

export interface LayerSpec {
  id: LayerKind;
  /** Czech name of the switch. */
  label: string;
  /** Czech: what the layer shows and how it is computed (the lab and the gallery explain it). */
  explain: string;
  /** The metrics the layer draws; absent for a layer of the pose and the events. */
  select?: (m: Metric) => boolean;
  /** On in the laboratory unless the address says otherwise. */
  lab: boolean;
  /** On in an embedded picture (a gallery card, a guide) unless its spec says otherwise. */
  embed: boolean;
}

/** The kernel's per-segment block of kinetic energies: a metric there is one body segment. */
export const isSegmentMetric = (m: Metric): boolean =>
  m.slot !== undefined && m.slot >= OUT.KE && m.slot < OUT.SCALARS && m.source === 'kernel';

export const LAYERS: readonly LayerSpec[] = [
  {
    id: 'body', label: 'Průhledné tělo', lab: true, embed: true,
    explain: 'Skleněný obal každého segmentu těla. Tloušťka plyne z hmotnosti segmentu podle de '
      + 'Levy a hustoty těla, takže trup je mohutný a předloktí štíhlé; okraje svítí víc než '
      + 'střed (Fresnelův lem), takže kosti uvnitř zůstanou vidět.',
  },
  {
    id: 'skeleton', label: 'Kosti a klouby', lab: true, embed: true,
    select: (m) => m.group === 'detection' && m.source === 'kernel' && m.joints.length > 0,
    explain: 'Kosti mezi klouby, které model vrací. Kloub s jistotou pod polovinou je skrytý. '
      + 'Rozsvícené klouby jsou aktivní řetězec pohybu (bok, rameno, loket, zápěstí úderu); barva '
      + 'podle veličiny ukazuje její hodnotu na stupnici od tyrkysové přes limetkovou po oranžovou.',
  },
  {
    id: 'ghosts', label: 'Stíny pohybu', lab: false, embed: false,
    explain: 'Slabé obrysy kostry o 80, 160, 240 a 320 ms dříve: dráha celého těla najednou.',
  },
  {
    id: 'trails', label: 'Stopy rukou', lab: true, embed: true,
    select: (m) => m.chart === 'speed',
    explain: 'Dráha kloubů, jejichž rychlost se v tabulce veličin kreslí do grafu rychlosti '
      + '(zápěstí), za posledních 600 ms.',
  },
  {
    id: 'hits', label: 'Zásahy', lab: true, embed: true,
    explain: 'Kde úder dopadl: záblesk, rázová vlna a šipka síly ve směru pěsti. Zásah buď přijde '
      + 'v datech, nebo je to úder, který napočítalo biomechanické jádro, na místě nejdelšího '
      + 'dosahu pěsti; délka šipky je jeho odhad průměrné síly paže (2·E/s).',
  },
  {
    id: 'angles', label: 'Úhly kloubů', lab: true, embed: false,
    select: (m) => m.angle !== undefined,
    explain: 'Oblouk v každém kloubu, jehož úhel jádro měří (loket, rameno, kyčel, koleno, linie '
      + 'těla), ve 3D, ne v obraze. Ukazují se úhly, které platí pro to, co jádro vidí: ve stoji '
      + 'paže, v planku kyčle a kolena.',
  },
  {
    id: 'segments', label: 'Rychlost segmentů', lab: false, embed: false,
    select: isSegmentMetric,
    explain: 'Šipka z těžiště každého segmentu ve směru jeho rychlosti, délka odpovídá dráze za '
      + '100 ms. Segmenty jsou řádky de Levovy tabulky, z nichž jádro počítá kinetickou energii.',
  },
  {
    id: 'com', label: 'Těžiště', lab: true, embed: false,
    select: (m) => m.anchor === 'com',
    explain: 'Těžiště celého těla (součet hmotností segmentů krát jejich těžiště) a jeho svislý '
      + 'průmět na podlahu: kroužek je zelený nad opěrnou plochou, oranžový mimo ni a šedý, když '
      + 'chodidla nejsou vidět.',
  },
  {
    id: 'balance', label: 'Rovnováha', lab: true, embed: false,
    select: (m) => m.group === 'body' && m.anchor === 'panel' && m.joints.length > 0,
    explain: 'Opěrná plocha (konvexní obal chodidel a dlaní, které se dotýkají podlahy) a kruh '
      + 'kolébání těžiště. Obrys je zelený, když těžiště leží nad plochou, a oranžový, když ne.',
  },
  {
    id: 'force', label: 'Síla a energie úderu', lab: true, embed: false,
    select: (m) => m.group === 'punch' && m.sided && m.estimate === 'estimate',
    explain: 'Odhad síly (šipka ve směru pohybu zápěstí) a energie (koule) posledního úderu z '
      + 'jádra, každá veličina vztažená ke svému maximu v záznamu.',
  },
  {
    id: 'chain', label: 'Kinetický řetězec', lab: false, embed: false,
    // The trunk's rotation (a joint metric of four joints read in the panel) and the leads of
    // the chain (one-sided punch timings).
    select: (m) => (m.group === 'joint' && m.anchor === 'panel' && m.unit === '°'
      && m.joints.length === 4) || (m.group === 'punch' && !m.sided && m.unit === 'ms'),
    explain: 'Linie ramen a linie boků promítnuté do podlahy a úhel mezi nimi: o kolik ramena '
      + 'předbíhají boky v rotaci (separace), a o kolik ms před zápěstím se otáčejí.',
  },
  {
    id: 'labels', label: 'Popisky hodnot', lab: true, embed: false,
    select: (m) => m.hud !== false && (m.anchor === 'joint' || m.anchor === 'com'),
    explain: 'Hodnoty veličin, které se kreslí u kloubu nebo těžiště, přímo u nich ve scéně.',
  },
];

export const layer = (id: string): LayerSpec | undefined => LAYERS.find((l) => l.id === id);

/** The metrics a layer draws, in table order; [] for a layer of the pose. */
export const layerMetrics = (l: LayerSpec, table: readonly Metric[] = METRICS): Metric[] =>
  (l.select ? table.filter(l.select) : []);

/** The layers that have something to draw from this table: every pose layer, and each metric
 *  layer whose predicate selects at least one metric. */
export const availableLayers = (table: readonly Metric[] = METRICS): LayerSpec[] =>
  LAYERS.filter((l) => !l.select || layerMetrics(l, table).length > 0);

/** The layer ids on by default where `where` is shown. */
export const defaultLayers = (where: 'lab' | 'embed'): LayerKind[] =>
  availableLayers().filter((l) => l[where]).map((l) => l.id);

/** Known layer ids of a list, in the registry's order; unknown ones are dropped. */
export const knownLayers = (ids: readonly string[]): LayerKind[] =>
  LAYERS.filter((l) => ids.includes(l.id)).map((l) => l.id);

/** The metrics the readout table lists for these layers: each once, in table order. */
export function readoutMetrics(ids: readonly string[], table: readonly Metric[] = METRICS):
  Metric[] {
  const on = LAYERS.filter((l) => ids.includes(l.id));
  return table.filter((m) => on.some((l) => l.select?.(m)));
}
