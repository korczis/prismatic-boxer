/**
 * `t(key, params)`: a message of the catalogue (content/i18n/, ADR 0014) in the page's language.
 * Keys are typed (src/i18n/generated.ts), so a key the catalogue does not hold fails the type
 * check, and so does a message called without the parameters it names. Placeholders and plurals
 * follow src/i18n/message.mjs; numbers and plurals are the language's (Intl).
 */
import { type LocalizedText, type MessageKey, type MessageParams, NAMESPACES } from './generated';
import { intlTag, type Locale, pageLocale } from './locale';
import { type MessageNode, type ParamValue, parse, render } from './message.mjs';

type Entry = Record<Locale, string>;
type Messages = Record<string, { messages: Record<string, Entry> }>;

/** Every message by its full key, `<namespace>.<key>`. */
export const MESSAGES: ReadonlyMap<string, Entry> = new Map(Object.entries(
  NAMESPACES as unknown as Messages).flatMap(([ns, file]) =>
  Object.entries(file.messages).map(([k, e]) => [`${ns}.${k}`, e] as const)));

/** The arguments after a key: its parameters when it names any, then an optional language. */
export type Args<K extends MessageKey> = K extends keyof MessageParams
  ? [params: MessageParams[K], locale?: Locale] : [params?: undefined, locale?: Locale];

const parsed = new Map<string, MessageNode[]>();

/** A message in `locale` with `params`, for a key known only at run time; throws when unknown. */
export function translate(key: string, params?: Record<string, ParamValue>,
  locale: Locale = pageLocale()): string {
  const entry = MESSAGES.get(key);
  if (!entry) throw new Error(`i18n: no message ${key} in content/i18n/`);
  const src = entry[locale];
  let ast = parsed.get(src);
  if (!ast) parsed.set(src, ast = parse(src));
  return render(ast, params, intlTag(locale));
}

/** The message `key` in the page's language (or the one given last). */
export function t<K extends MessageKey>(key: K, ...[params, locale]: Args<K>): string {
  return translate(key, params as Record<string, ParamValue> | undefined, locale);
}

/** Escapes text for HTML. */
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The message `key` as HTML: its words escaped, each parameter inserted as the HTML given
 * (a `<code>` around an address, a link). The caller escapes what goes into a parameter.
 */
export function html<K extends MessageKey>(key: K, ...[params, locale]: Args<K>): string {
  const marks = new Map<string, string>();
  const stand: Record<string, ParamValue> = {};
  for (const [k, v] of Object.entries((params ?? {}) as Record<string, ParamValue>)) {
    const mark = `\u0000${marks.size}\u0000`;
    marks.set(mark, String(v));
    stand[k] = mark;
  }
  let out = esc(translate(key, stand, locale));
  for (const [mark, v] of marks) out = out.replace(mark, v);
  return out;
}

/**
 * A LocalizedText (content/schema/localized-text.schema.json) in `locale`: the one way to read the
 * words a definition carries itself (a programme's days, a route's own name), beside t().
 */
export const localized = (text: LocalizedText, locale: Locale = pageLocale()): string =>
  text[locale];

/** Both languages of a message, as a LocalizedText: for a definition built from the catalogue. */
export function textOf(key: MessageKey): LocalizedText {
  const e = MESSAGES.get(key)!;
  return { cs: e.cs, en: e.en };
}
