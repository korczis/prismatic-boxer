// The words of the landing's feature grid and engineering section: the catalogue's showcase
// namespace (content/i18n/showcase.json, ADR 0014), the cards' words keyed by their .ai record
// (`feature.<id>.title`) while the records stay English. `tr` renders one key in a language,
// its `{name}` slots filled.
import type { Locale } from '../i18n/scheme.mjs';
import { MESSAGES, translate } from '../i18n/t';
import { pageLocale } from '../i18n/locale';

export const LANGS = ['cs', 'en'] as const;
export type Lang = Locale;
/** A text in both languages of the site. */
export type Pair = Record<Lang, string>;
export type Key = string;

/** The language the landing is rendered in: the page's (Czech in Node). */
export const LANG: Lang = pageLocale();

/** One key of the showcase namespace, in `lang`, its `{name}` slots filled from `vars`. */
export const tr = (key: Key, vars: Record<string, string | number> = {}, lang: Lang = LANG):
  string => translate(`showcase.${key}`, vars, lang);

/** Every key with both its languages, the cards' copy included (src/landing/showcase.ts). */
export const STRINGS: Readonly<Record<string, Pair>> = Object.fromEntries([...MESSAGES]
  .filter(([k]) => k.startsWith('showcase.'))
  .map(([k, e]) => [k.slice('showcase.'.length), { cs: e.cs, en: e.en }]));
