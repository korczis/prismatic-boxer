// The measurement science on the pages (I007): the error budgets with their sources, each
// gauge's measured error at every pose rate against its budget, and the rate limits of the
// quality gate that follow from them. Everything here is read from content/budgets/,
// content/quality/ and content/sources.json; nothing is typed.
import { table } from './regions.mjs';

/** A number as the pages print it: at most four significant digits, no trailing zeros. */
const num = (x) => String(Number(x.toPrecision(4)));

/** A budget's value with its unit: a share as a percentage. */
export const budgetText = (b) => (b.mode === 'relative' ? `${num(100 * b.value)} %`
  : `${num(b.value)} ${b.unit}`);

/** An error in a budget's terms: a share as a percentage. */
const errorText = (b, x) => (b.mode === 'relative' ? `${num(100 * x)} %` : num(x));

/** A source id as a link to the source itself. */
const cite = (sources, id) => {
  const s = sources.find((x) => x.id === id);
  if (!s) return id;
  const url = /^https?:/.test(s.url) ? s.url : `../${s.url}`;
  return `[${id}](${url})`;
};

/** Every budget: its quantity and tier, its value, its sources and why. */
export function budgetsRegion({ budgets, sources }) {
  return table(['Budget', 'Quantity', 'Tier', 'Largest error', 'Sources', 'Why'],
    budgets.map((b) => [`\`${b.name}\``, b.quantity,
      b.quantity === 'repTime' || b.quantity === 'repDuration' ? `${b.tier} (tempo)` : b.tier,
      budgetText(b), b.sources.map((id) => cite(sources, id)).join(', '), b.doc]));
}

/** From which rate a gauge is shown, in words: measured, an estimate, or never. */
export function shownText(shown) {
  if (shown.fps === null) return 'never (no rate reads it)';
  return shown.measured ? `${shown.fps} fps` : `estimate from ${shown.fps} fps`;
}

/** Each gauge's largest error at every pose rate, marked where it is within its budget. */
export function accuracyRegion({ budgets, quality }, shownFrom) {
  const rates = [...new Set(quality.flatMap((q) => Object.keys(q.byFps).map(Number)))]
    .sort((a, b) => a - b);
  const budget = new Map(budgets.map((b) => [b.name, b]));
  return table(['Gauge', 'Budget', 'Shown from', ...rates.map((r) => `${r} fps`)],
    quality.map((q) => {
      const b = budget.get(q.budget);
      return [`\`${q.id}\``, `\`${q.budget}\` ${budgetText(b)}`, shownText(shownFrom(q)),
        ...rates.map((r) => {
          const max = q.byFps[r]?.max;
          if (max === undefined) return '';
          if (max === null) return 'lost';
          return max <= b.value ? `**${errorText(b, max)}**` : errorText(b, max);
        })];
    }));
}

/** At the camera's own 30 fps: each gauge's bias, 95 % limits of agreement, p95 and lag. */
export function agreementRegion({ budgets, quality }, fps = 30) {
  const budget = new Map(budgets.map((b) => [b.name, b]));
  return table(['Gauge', 'Bias', '95 % limits of agreement', 'p95 |error|', 'RMSE', 'Lag (ms)'],
    quality.map((q) => {
      const b = budget.get(q.budget);
      const c = q.byFps[fps];
      const e = (x) => errorText(b, x);
      return [`\`${q.id}\``, e(c.bias), `${e(c.loa95[0])} to ${e(c.loa95[1])}`, e(c.p95abs),
        e(c.rmse), num(c.lagMs)];
    }));
}

/** The quality gate's two limits per exercise, and what each follows from. */
export function limitsRegion({ COUNT_MIN_FPS, CUES_MIN_FPS, gaugesIn }, names, shownFrom,
  quality) {
  const byId = new Map(quality.map((q) => [q.id, q]));
  const list = (ids) => ids.map((id) => {
    const shown = shownFrom(byId.get(id));
    return `\`${id.split('.').slice(1).join('.')}\` ${shownText(shown)}`;
  }).join(', ');
  return table(['Exercise', 'Counted from', 'Corrected from', 'Count tier', 'Cue tier'],
    Object.keys(COUNT_MIN_FPS).map((ex) => [names[ex], `${COUNT_MIN_FPS[ex]} fps`,
      `${CUES_MIN_FPS[ex]} fps`, list(gaugesIn(ex, 'count')),
      gaugesIn(ex, 'cues').length ? list(gaugesIn(ex, 'cues'))
        : 'none measured: corrected from its count\'s rate']));
}
