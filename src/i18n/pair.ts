/**
 * A text in both languages of the site, cs and en (the owner's decision of 2026-12-08: the served
 * web is bilingual, English under /en/). The shape is content/schema's LocalizedText; until the
 * site-wide catalogue lands, new texts are written as these pairs in their own data files.
 */
export interface LocalizedText {
  cs: string;
  en: string;
}
export type Lang = keyof LocalizedText;

/** The page's language: English where <html lang> says so, Czech otherwise (and in Node). */
export const pageLang = (): Lang => (typeof document !== 'undefined'
  && document.documentElement.lang.startsWith('en') ? 'en' : 'cs');

/** A text in the page's language, or in `lang`. */
export const tr = (t: LocalizedText, lang: Lang = pageLang()): string => t[lang];
