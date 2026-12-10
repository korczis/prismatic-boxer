#!/usr/bin/env node
// Plan issue I014 (roadmap R14): the landing page claims nothing its evidence does not carry. An
// accuracy figure or a percentage on the page states its sample size next to it, and no accuracy
// figure appears at all until the pilot's stage B data exists (src/landing/evidence.ts).
//
// What is read, as units of text:
//   - in source, each whole string expression: literals and templates joined by `+` are one unit
//     however many lines they take (`${…}` stands for a computed value), comments are none;
//   - in HTML, each text node, and each content, alt, title and aria-label attribute.
// What counts as a claim:
//   - in source, a percentage typed as a literal ("97 %", "97%", "97 procent"): hand-typed
//     numbers in prose are claims; one computed from an exported constant (`${…} %`) is a
//     threshold. Built HTML no longer tells the two apart, so there only the next rule applies.
//     It holds when the unit or one of its two neighbours on each side states a sample: "n = 42",
//     or a count of what was measured ("42 opakování", "${n} lidí");
//   - an accuracy word (přesnost, úspěšnost, spolehlivost, správnost, accuracy, precision,
//     recall, F1) with a figure in the same unit or the next one (a label and its value), or
//     with the unit before it being a figure alone (a big number over its label). It holds only
//     when one of those units says "n = …": "6 kliků" next to it may be about anything.
//
// Scanned: src/landing/**/*.ts (not .d.ts), index.html, and the built dist/index.html and
// dist/projekt/index.html when a build exists, with every share page and preview card of the
// build (dist/s/**, dist/en/s/**: index.html and og.svg, read as HTML).
//
// usage: node scripts/gates/claims.mjs [--root <dir>]   exit 0 holds, 1 refused
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { read, report, ROOT, walk } from './lib.mjs';

const PERCENT = /(?<![\w$}])\d+(?:[.,]\d+)?\s?(?:%|procent|percent)/i;
// A word of prose, not an identifier: `m.accuracy`, `accuracyBody`, `sample-accuracy` are code,
// and so is a path (`tests/unit/accuracy.test.ts`, named in the existence matrix's cells).
const ACCURACY = new RegExp('(?<![\\p{L}\\d_.$/-])(?:přesnost\\p{L}*|úspěšnost\\p{L}*'
  + '|spolehlivost\\p{L}*|správnost\\p{L}*|accuracy|precision|recall|F1)(?![\\p{L}\\d_-])', 'iu');
const FIGURE = /\d|\$\{/;
/** A unit that is nothing but a figure: "97 %", "0,97", "${p} %", "97 / 100". */
const ALONE = /^[\s≈~><=]*(?:\d+[.,]\d+|\d{2,}|\d+\s*(?:%|\/|z)|\$\{…\})[\s\d.,%/z]*$/;
const N = /\bn\s*=\s*(?:\d|\$\{)/;
const UNIT = 'opakování|označen\\p{L}*|lid[íi]|osob\\p{L}*|záznam\\p{L}*|událost\\p{L}*'
  + '|kliků|kruhů|úderů|people|persons|reps|labelled|samples?|traces?|events?';
const SAMPLE = new RegExp(`${N.source}|(?:\\d+|\\$\\{[^}]+\\})\\s*(?:${UNIT})(?![\\p{L}\\d])`, 'iu');
const ATTRIBUTE = /\s(?:content|alt|title|aria-label)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
/** How many units on each side may carry a percentage's sample. */
export const REACH = 2;

/** The text of a string expression, or null when the node is not one. */
function textOf(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((s) => `\${…}${s.literal.text}`).join('');
  }
  if (ts.isParenthesizedExpression(node)) return textOf(node.expression);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const [a, b] = [textOf(node.left), textOf(node.right)];
    return a === null && b === null ? null : (a ?? '${…}') + (b ?? '${…}');
  }
  return null;
}

/** The strings inside a string expression's computed parts: `${ok ? 'a' : 'b'}`. */
function inner(node, visit) {
  if (ts.isTemplateExpression(node)) node.templateSpans.forEach((s) => visit(s.expression));
  else if (ts.isParenthesizedExpression(node)) inner(node.expression, visit);
  else if (ts.isBinaryExpression(node)) {
    for (const side of [node.left, node.right]) {
      if (textOf(side) === null) visit(side);
      else inner(side, visit);
    }
  }
}

function sourceUnits(path, text) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const out = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) return;
    const t = textOf(node);
    if (t === null) {
      ts.forEachChild(node, visit);
      return;
    }
    if (t.trim()) {
      out.push({ text: t,
        line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1 });
    }
    inner(node, visit);
  };
  visit(file);
  return out;
}

/** The units of a file: string expressions of source, text nodes and spoken attributes of HTML. */
export function units(path, text) {
  if (!/\.(html|svg)$/.test(path)) return sourceUnits(path, text);
  const out = [];
  let line = 1;
  for (const part of text.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      for (const m of part.matchAll(ATTRIBUTE)) {
        const t = (m[1] ?? m[2]).trim();
        if (t) out.push({ text: t, line, attribute: true });
      }
    } else if (part.trim()) out.push({ text: part.trim(), line });
    line += part.split('\n').length - 1;
  }
  return out;
}

/** Why a unit is a claim, or null; `built` text is judged on accuracy figures only. `before` and
 *  `after` are the neighbouring units' texts. */
export function claimOf(text, built = false, before = '', after = '') {
  if (ACCURACY.test(text) && (FIGURE.test(text) || FIGURE.test(after) || ALONE.test(before))) {
    return 'an accuracy figure';
  }
  if (!built && PERCENT.test(text)) return 'a percentage';
  return null;
}

/** Findings of one file's text. */
export function scan(path, text) {
  const all = units(path, text);
  const built = path.startsWith('dist/');
  // An attribute's neighbours are attributes, a text's neighbours are texts.
  return [all.filter((u) => !u.attribute), all.filter((u) => u.attribute)]
    .flatMap((us) => us.flatMap((u, i) => {
      const what = claimOf(u.text, built, us[i - 1]?.text, us[i + 1]?.text);
      if (!what) return [];
      const [reach, sample] = what === 'a percentage' ? [REACH, SAMPLE] : [1, N];
      const near = us.slice(Math.max(0, i - reach), i + reach + 1);
      if (near.some((n) => sample.test(n.text))) return [];
      return [{ path, line: u.line, message: `${what} without a stated sample size` }];
    }));
}

export function files(root) {
  const src = walk(root, 'src/landing', (p) => p.endsWith('.ts') && !p.endsWith('.d.ts'));
  const html = ['index.html', 'dist/index.html', 'dist/projekt/index.html']
    .filter((p) => existsSync(join(root, p)));
  const share = existsSync(join(root, 'dist'))
    ? walk(root, 'dist', (p) => /^dist\/(?:en\/)?s\/(?:.*\/)?(?:index\.html|og\.svg)$/.test(p))
    : [];
  return [...src, ...html, ...share];
}

export function check(root) {
  return files(root).flatMap((p) => scan(p, read(root, p)));
}

export function main(argv) {
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  return report('claims', check(root),
    `${files(root).length} file(s), every percentage and accuracy figure states its sample`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
