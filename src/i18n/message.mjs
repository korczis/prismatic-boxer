// The message syntax of the catalogue (content/i18n/*.json, ADR 0014): a small, ICU-like subset
// that the app's t(), the generator and the gate all read through this one module.
//
//   Hello {name}                      a placeholder: the parameter, a number formatted for the
//                                     language (Intl.NumberFormat)
//   {n, plural, one {# set} other {# sets}}
//                                     a plural: the branch Intl.PluralRules picks for n, `#` the
//                                     number; `=0 {...}` matches a value exactly first
//
// Branches may hold placeholders and plurals. There is no escape for a brace: a message needs
// none. A malformed message throws, and the gate refuses it before any build does.

/** Plural categories a branch may name (CLDR), beside exact `=n` matches. */
export const CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];

/** Parses a message into text and argument nodes; throws on a malformed one. */
export function parse(src) {
  let i = 0;
  const fail = (why) => {
    throw new Error(`message ${JSON.stringify(src)}: ${why} at ${i}`);
  };
  const space = () => {
    while (/\s/.test(src[i] ?? '')) i++;
  };
  function nodes(inner) {
    const out = [];
    let text = '';
    while (i < src.length && src[i] !== '}') {
      if (src[i] === '{') {
        if (text) out.push(text);
        text = '';
        i++;
        out.push(arg());
      } else {
        text += src[i++];
      }
    }
    if (inner && src[i] !== '}') fail('a branch is not closed');
    if (!inner && i < src.length) fail('a } closes nothing');
    if (text) out.push(text);
    return out;
  }
  function arg() {
    const m = /^\s*([A-Za-z_]\w*)\s*(?:,\s*(\w+)\s*,)?/.exec(src.slice(i));
    if (!m) fail('a placeholder has no name');
    i += m[0].length;
    if (!m[2]) {
      space();
      if (src[i] !== '}') fail(`{${m[1]} is not closed`);
      i++;
      return { arg: m[1] };
    }
    if (m[2] !== 'plural') fail(`${m[2]} is not a supported argument type`);
    const forms = {};
    for (;;) {
      space();
      if (src[i] === '}') {
        i++;
        break;
      }
      const k = /^(=\d+|[a-z]+)\s*\{/.exec(src.slice(i));
      if (!k) fail('a plural branch has no {');
      if (!k[1].startsWith('=') && !CATEGORIES.includes(k[1])) {
        fail(`${k[1]} is no plural category`);
      }
      if (k[1] in forms) fail(`${k[1]} repeats`);
      i += k[0].length;
      forms[k[1]] = nodes(true);
      i++;
    }
    if (!forms.other) fail(`the plural of ${m[1]} has no other`);
    return { arg: m[1], plural: forms };
  }
  return nodes(false);
}

/** Every node of a parsed message, depth first. */
function* walk(ast) {
  for (const n of ast) {
    if (typeof n === 'string') continue;
    yield n;
    if (n.plural) for (const b of Object.values(n.plural)) yield* walk(b);
  }
}

/** The parameter names a message reads, sorted, each once. */
export const placeholders = (src) =>
  [...new Set([...walk(parse(src))].map((n) => n.arg))].sort();

/** The plurals of a message: each one's parameter and the branches it names. */
export const plurals = (src) => [...walk(parse(src))].filter((n) => n.plural)
  .map((n) => ({ arg: n.arg, forms: Object.keys(n.plural) }));

/**
 * The plural categories whole numbers reach in a language (Czech: one, few, other; English:
 * one, other). Czech `many` is for fractions only: a branch may name it, and without it a
 * fraction takes `other`.
 */
export function wholeCategories(tag) {
  const rules = new Intl.PluralRules(tag);
  const seen = new Set();
  for (let n = 0; n <= 200; n++) seen.add(rules.select(n));
  return CATEGORIES.filter((c) => seen.has(c));
}

const numbers = new Map();
/** A number as the language writes it: grouped from 10 000 on, at most two decimals. */
export function formatNumber(n, tag) {
  if (!numbers.has(tag)) {
    numbers.set(tag, new Intl.NumberFormat(tag, { maximumFractionDigits: 2, useGrouping: 'min2' }));
  }
  return numbers.get(tag).format(n);
}

const rules = new Map();
/** The plural rules of a language, made once: a counted word is rendered every frame. */
const pluralRules = (tag) => {
  if (!rules.has(tag)) rules.set(tag, new Intl.PluralRules(tag));
  return rules.get(tag);
};

/** Renders a parsed message with `params` in the language `tag` (an Intl tag). */
export function render(ast, params, tag, hash) {
  return ast.map((n) => {
    if (typeof n === 'string') return hash === undefined ? n : n.replaceAll('#', hash);
    const v = params?.[n.arg];
    if (v === undefined) throw new Error(`message: no value for {${n.arg}}`);
    if (!n.plural) return typeof v === 'number' ? formatNumber(v, tag) : String(v);
    const x = Number(v);
    const branch = n.plural[`=${x}`] ?? n.plural[pluralRules(tag).select(x)]
      ?? n.plural.other;
    return render(branch, params, tag, formatNumber(x, tag));
  }).join('');
}

/** Parses and renders in one step. */
export const format = (src, params, tag) => render(parse(src), params, tag);
