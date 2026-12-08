// The message catalogue (ADR 0014): content/i18n/<namespace>.json, every message in Czech and
// English side by side. scripts/content.mjs runs this module in its flow: it loads and checks the
// catalogue with the rest of content/, and writes (--write) or refuses stale (--check) the file
// derived from it, src/i18n/generated.ts: the namespaces imported into the app, the LocalizedText
// type (from content/schema/localized-text.schema.json), the union of every key (an unknown key
// fails tsc) and the parameters each message takes. public/sitemap.xml, every page in every
// language with its alternates, is written by scripts/readme.mjs from the same scheme
// (scripts/readme/site.mjs).
//
// A message is refused when a language is missing or empty, when the languages name different
// placeholders, when a plural lacks a category whole numbers reach in its language, when Czech
// and English are the same text without `same: true` (or differ with it), or when it does not
// parse (src/i18n/message.mjs).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, placeholders, plurals, wholeCategories } from '../src/i18n/message.mjs';
import { INTL_TAG, LOCALES } from '../src/i18n/scheme.mjs';

export const I18N_DIR = 'content/i18n';
export const I18N_OUT = 'src/i18n/generated.ts';

const KEY = /^[a-z][A-Za-z0-9-]*(?:\.[a-z][A-Za-z0-9-]*)*$/;
const NAMESPACE = /^[a-z][a-z0-9]*$/;
const ENVELOPE = new Set(['$schema', 'namespace', 'description', 'messages']);
const EXTRA = new Set(['same', 'note']);

/** The languages a LocalizedText holds: the required keys of its schema. */
export function schemaLocales(root) {
  const p = join(root, 'content/schema/localized-text.schema.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).required ?? [] : [];
}

/** Problems of one message, each as a sentence. */
export function messageProblems(entry, locales = LOCALES) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ['is not an object'];
  const out = [];
  for (const k of Object.keys(entry)) {
    if (!locales.includes(k) && !EXTRA.has(k)) out.push(`unknown key ${k}`);
  }
  if ('same' in entry && entry.same !== true) out.push('same must be true or absent');
  if ('note' in entry && typeof entry.note !== 'string') out.push('note must be a string');
  const shapes = {};
  for (const l of locales) {
    const text = entry[l];
    if (typeof text !== 'string' || !text.trim()) {
      out.push(`${l} is missing or empty`);
      continue;
    }
    try {
      parse(text);
      shapes[l] = { args: placeholders(text), plurals: plurals(text) };
    } catch (e) {
      out.push(`${l}: ${e.message}`);
    }
  }
  const [first, ...rest] = locales.filter((l) => shapes[l]);
  for (const l of rest) {
    const a = shapes[first].args.join(', ');
    const b = shapes[l].args.join(', ');
    if (a !== b) out.push(`placeholders differ: ${first} {${a}}, ${l} {${b}}`);
  }
  for (const [l, s] of Object.entries(shapes)) {
    const need = wholeCategories(INTL_TAG[l] ?? l);
    for (const p of s.plurals) {
      const lack = need.filter((c) => !p.forms.includes(c));
      if (lack.length) out.push(`${l}: the plural of ${p.arg} lacks ${lack.join(', ')}`);
    }
  }
  const texts = locales.map((l) => entry[l]).filter((t) => typeof t === 'string');
  const equal = texts.length === locales.length && texts.every((t) => t === texts[0]);
  if (equal && entry.same !== true) {
    out.push('Czech and English are the same text: translate it, or mark it same: true');
  }
  if (!equal && entry.same === true && texts.length === locales.length) {
    out.push('marked same: true, but the languages differ');
  }
  return out;
}

/**
 * Reads and checks content/i18n under `root`. Returns the namespaces (name, path, messages) and
 * every problem found, each as "path: message".
 */
export function loadCatalogue(root) {
  const dir = join(root, I18N_DIR);
  const namespaces = [];
  const errors = [];
  if (!existsSync(dir)) return { namespaces, errors: [`${I18N_DIR} is missing`] };
  const locales = schemaLocales(root);
  if (locales.join() !== LOCALES.join()) {
    errors.push(`content/schema/localized-text.schema.json: requires ${locales.join(', ')}, `
      + `the site speaks ${LOCALES.join(', ')} (src/i18n/scheme.mjs)`);
  }
  for (const file of readdirSync(dir).sort()) {
    const path = `${I18N_DIR}/${file}`;
    if (!file.endsWith('.json')) {
      errors.push(`${path}: not a namespace (content/i18n/<namespace>.json)`);
      continue;
    }
    let data;
    try {
      data = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    } catch (e) {
      errors.push(`${path}: ${e.message}`);
      continue;
    }
    const name = file.slice(0, -5);
    const own = [];
    if (data?.namespace !== name) own.push('/namespace: must equal the file name');
    if (!NAMESPACE.test(name)) own.push(`: ${name} is not a lowercase namespace`);
    for (const k of Object.keys(data ?? {})) if (!ENVELOPE.has(k)) own.push(`: unknown key ${k}`);
    if (data?.$schema !== undefined && data.$schema !== '../schema/i18n.schema.json') {
      own.push('/$schema: must be ../schema/i18n.schema.json');
    }
    const messages = data?.messages;
    if (!messages || typeof messages !== 'object' || Array.isArray(messages)) {
      own.push('/messages: must be an object');
    } else {
      for (const [key, entry] of Object.entries(messages)) {
        if (!KEY.test(key)) own.push(`/messages/${key}: not a key (lowerCamelCase.dotted)`);
        for (const p of messageProblems(entry, LOCALES)) own.push(`/messages/${key}: ${p}`);
      }
    }
    errors.push(...own.map((p) => `${path}${p}`));
    if (!own.length) namespaces.push({ name, path, messages });
  }
  errors.push(...localizedDefinitionProblems(root));
  return { namespaces, errors };
}

/** The definitions under content/ that carry their words as LocalizedText (not the catalogue). */
export const LOCALIZED_DIRS = ['content/postpartum'];

/**
 * Problems of a definition's LocalizedText values: every object that names a language must be
 * exactly a LocalizedText, both languages written. Each as "path: message".
 */
export function localizedProblems(data, path, locales = LOCALES) {
  const out = [];
  const visit = (x, at) => {
    if (Array.isArray(x)) return x.forEach((v, i) => visit(v, `${at}/${i}`));
    if (!x || typeof x !== 'object') return undefined;
    if (locales.some((l) => l in x)) {
      const keys = Object.keys(x).sort().join();
      if (keys !== [...locales].sort().join()) {
        out.push(`${path}${at}: not a LocalizedText (${keys})`);
      }
      for (const l of locales) {
        if (typeof x[l] !== 'string' || !x[l].trim()) {
          out.push(`${path}${at}: ${l} is missing or empty`);
        }
      }
      return undefined;
    }
    return Object.entries(x).forEach(([k, v]) => visit(v, `${at}/${k}`));
  };
  visit(data, '');
  return out;
}

/** Problems of every definition file under LOCALIZED_DIRS. */
export function localizedDefinitionProblems(root) {
  return LOCALIZED_DIRS.flatMap((dir) => {
    const abs = join(root, dir);
    if (!existsSync(abs)) return [];
    return readdirSync(abs).sort().flatMap((f) => {
      const path = `${dir}/${f}`;
      if (!f.endsWith('.json')) return [`${path}: not a JSON definition`];
      try {
        return localizedProblems(JSON.parse(readFileSync(join(abs, f), 'utf8')), path);
      } catch (e) {
        return [`${path}: ${e.message}`];
      }
    });
  });
}

/** Every key of the catalogue, `<namespace>.<key>`, in file and key order. */
export const keysOf = (namespaces) =>
  namespaces.flatMap((n) => Object.keys(n.messages).map((k) => `${n.name}.${k}`));

const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const HEADER = ['Generated by scripts/i18n.mjs from content/i18n/ (ADR 0014); do not edit.',
  '`node scripts/content.mjs --write` rewrites it; `--check` refuses a hand edit.'];

/** src/i18n/generated.ts: the namespaces, the LocalizedText type, the keys and their params. */
export function i18nSource(namespaces, locales = LOCALES) {
  const params = namespaces.flatMap((n) => Object.entries(n.messages).map(([k, e]) =>
    [`${n.name}.${k}`, placeholders(e[locales[0]])])).filter(([, p]) => p.length);
  return [
    ...HEADER.map((l) => `// ${l}`),
    ...namespaces.map((n) => `import ${n.name} from '../../${n.path}' with { type: 'json' };`),
    '',
    '/** A text in every language the site speaks: content/schema/localized-text.schema.json. */',
    'export interface LocalizedText {',
    ...locales.map((l) => `  ${l}: string;`),
    '}',
    '',
    '/** Every namespace of the catalogue, by name. */',
    `export const NAMESPACES = { ${namespaces.map((n) => n.name).join(', ')} };`,
    '',
    '/** Every message key: a key the catalogue does not hold fails the type check. */',
    'export type MessageKey =',
    ...keysOf(namespaces).map((k, i, all) => `  | ${quote(k)}${i === all.length - 1 ? ';' : ''}`),
    '',
    '/** The parameters of each message that takes any. */',
    'export interface MessageParams {',
    ...params.map(([k, p]) => `  ${quote(k)}: { ${p.map((a) => `${a}: string | number;`)
      .join(' ')} };`),
    '}',
    '',
  ].join('\n');
}

/** The files derived from the catalogue and the URL scheme, by path. */
export const i18nDerived = (catalogue) => ({
  [I18N_OUT]: i18nSource(catalogue.namespaces),
});
