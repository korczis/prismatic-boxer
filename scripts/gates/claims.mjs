#!/usr/bin/env node
// Plan issue I014 (roadmap R14): the landing page claims nothing its evidence does not carry. An
// accuracy figure or a percentage on the page states its sample size next to it, and no accuracy
// figure appears at all until the pilot's stage B data exists (src/landing/evidence.ts).
//
// What counts as a claim, read per unit of text (a source line that is not a comment, since a
// comment never reaches the page; a text node of built HTML):
//   - in source, a percentage typed as a literal ("97 %", "97%", "97 procent"): hand-typed
//     numbers in prose are claims; one computed from an exported constant (`${…} %`) is a
//     threshold. Built HTML no longer tells the two apart, so there only the next rule applies;
//   - an accuracy word (přesnost, úspěšnost, spolehlivost, správnost, accuracy, precision,
//     recall, F1) with a figure (a digit or a `${…}` expression) in the same unit.
// A claim holds when the unit or one of its two neighbours on each side states a sample size:
// "n = 42" or "n = ${…}", or a count of what was measured ("42 opakování", "${n} lidí").
//
// Scanned: src/landing/**/*.ts (not .d.ts), index.html, and the built dist/index.html and
// dist/projekt/index.html when a build exists.
//
// usage: node scripts/gates/claims.mjs [--root <dir>]   exit 0 holds, 1 refused
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { read, report, ROOT, walk } from './lib.mjs';

const PERCENT = /(?<![\w$}])\d+(?:[.,]\d+)?\s?(?:%|procent|percent)/i;
// A word of prose, not an identifier: `m.accuracy`, `accuracyBody`, `sample-accuracy` are code.
const ACCURACY = new RegExp('(?<![\\p{L}\\d_.$-])(?:přesnost\\p{L}*|úspěšnost\\p{L}*'
  + '|spolehlivost\\p{L}*|správnost\\p{L}*|accuracy|precision|recall|F1)(?![\\p{L}\\d_-])', 'iu');
const FIGURE = /\d|\$\{/;
const UNIT = 'opakování|označen\\p{L}*|lid[íi]|osob\\p{L}*|záznam\\p{L}*|událost\\p{L}*'
  + '|kliků|kruhů|úderů|people|persons|reps|labelled|samples?|traces?|events?';
const SAMPLE = new RegExp('\\bn\\s*=\\s*(?:\\d|\\$\\{)|(?:\\d+|\\$\\{[^}]+\\})\\s*'
  + `(?:${UNIT})(?![\\p{L}\\d])`, 'iu');
const COMMENT = /^\s*(?:\/\/|\/\*|\*)/;
/** How many units on each side may carry the sample size. */
export const REACH = 2;

/** The units of a file: lines of source, text nodes of HTML (built HTML may be one line). */
export function units(path, text) {
  if (!path.endsWith('.html')) {
    return text.split('\n').map((t, i) => ({ text: t, line: i + 1 }))
      .filter((u) => !COMMENT.test(u.text));
  }
  const out = [];
  let line = 1;
  for (const part of text.split(/(<[^>]*>)/)) {
    if (!part.startsWith('<') && part.trim()) out.push({ text: part.trim(), line });
    line += part.split('\n').length - 1;
  }
  return out;
}

/** Why a unit is a claim, or null; `built` text is judged on accuracy figures only. */
export function claimOf(text, built = false) {
  if (!built && PERCENT.test(text)) return 'a percentage';
  if (ACCURACY.test(text) && FIGURE.test(text)) return 'an accuracy figure';
  return null;
}

/** Findings of one file's text. */
export function scan(path, text) {
  const us = units(path, text);
  const built = path.startsWith('dist/');
  return us.flatMap((u, i) => {
    const what = claimOf(u.text, built);
    if (!what) return [];
    const near = us.slice(Math.max(0, i - REACH), i + REACH + 1);
    if (near.some((n) => SAMPLE.test(n.text))) return [];
    return [{ path, line: u.line, message: `${what} without a stated sample size` }];
  });
}

export function files(root) {
  const src = walk(root, 'src/landing', (p) => p.endsWith('.ts') && !p.endsWith('.d.ts'));
  const html = ['index.html', 'dist/index.html', 'dist/projekt/index.html']
    .filter((p) => existsSync(join(root, p)));
  return [...src, ...html];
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
