// The words of the landing's feature grid and engineering section, each a {cs, en} pair in
// src/landing/showcase.strings.json, the cards' words keyed by their .ai record
// (`feature.<id>.title`): the served web is bilingual while the records stay English, and these
// pairs move into the site's catalogue as they are. `tr` renders one key in a language, its
// `{name}` slots filled.
import strings from './showcase.strings.json' with { type: 'json' };

export const LANGS = ['cs', 'en'] as const;
export type Lang = (typeof LANGS)[number];
/** A text in both languages of the site. */
export type Pair = Record<Lang, string>;
export type Key = keyof typeof strings;

/** The language the landing is rendered in until the English pages exist. */
export const LANG: Lang = 'cs';

/** `text` with each `{name}` replaced from `vars`; a slot without a value is an error. */
export function fill(text: string, vars: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => {
    if (!(k in vars)) throw new Error(`no value for {${k}} in "${text}"`);
    return String(vars[k]);
  });
}

/** One key of the strings file, in `lang`. */
export const tr = (key: Key, vars: Record<string, string | number> = {}, lang: Lang = LANG):
  string => fill((strings as Record<Key, Pair>)[key][lang], vars);

/** Every key with its pair, the cards' copy included (src/landing/showcase.ts). */
export const STRINGS: Readonly<Record<string, Pair>> = strings;
