/** 0:45, 12:03, 1:02:03. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** A countdown shows whole seconds remaining, rounding up: 0.2 s left reads 0:01. */
export function countdown(ms: number): string {
  return clock(Math.ceil(Math.max(0, ms) / 1000) * 1000);
}

/** "15 min", "4:45 min", "45 s". */
export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s % 60 === 0) return `${s / 60} min`;
  return `${clock(s * 1000)} min`;
}

/** Local calendar day, YYYY-MM-DD. */
export function dayOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Whether `x` is a real calendar day as YYYY-MM-DD (an address can carry anything). */
export function isDay(x: string | null): x is string {
  return !!x && /^\d{4}-\d{2}-\d{2}$/.test(x) && dayOf(parseDay(x)) === x;
}

const LONG = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
const SHORT = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric' });
const TIME = new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit' });

export const longDate = (d: Date): string => LONG.format(d);
export const shortDate = (d: Date): string => SHORT.format(d);
export const timeOf = (iso: string): string => TIME.format(new Date(iso));

/** Monday of the week containing d, at local midnight. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Czech plural: 1 trénink, 2 tréninky, 5 tréninků. */
export function plural(n: number, one: string, few: string, many: string): string {
  const w = n === 1 ? one : n >= 2 && n <= 4 ? few : many;
  return `${n} ${w}`;
}

/** A text without case and accents: "Dřepy" is "drepy". */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether a text contains every word of the query; case and accents are ignored. */
export function matches(q: string, text: string): boolean {
  const t = fold(text);
  return fold(q).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}
