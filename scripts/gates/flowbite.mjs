#!/usr/bin/env node
// The CI-side half of fleet.ui-uses-flowbite-pro (rule project.flowbite-gate): the signals a
// runner without the owner's ~/.claude can judge from the tree alone. The full check, with the
// Pro shell signal and the licence fingerprints, runs on the owner's machine:
//   node ~/.claude/skills/flowbite-pro/verify.mjs .
//   S1  package.json depends on flowbite, in the major that matches Tailwind (4 -> flowbite 4+)
//   S2  every stylesheet that imports Tailwind loads the Flowbite plugin and its @source; no Play
//       CDN and no CDN-hosted Flowbite in any HTML entry
//   S3  where markup uses data-(drawer|dropdown|modal|tabs|collapse|tooltip)-*, Flowbite's JS is
//       imported by the code
//
// usage: node scripts/gates/flowbite.mjs [--root <dir>]   exit 0 holds, 1 refused
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { read, report, ROOT, walk } from './lib.mjs';

const major = (range) => Number(/(\d+)/.exec(range ?? '')?.[1] ?? NaN);
const INTERACTIVE = /data-(drawer|dropdown|modal|tabs|collapse|tooltip)-[a-z]+/;
const CDN_HOST = /(?:unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)[^"']*flowbite/;
const CDN = new RegExp(`cdn\\.tailwindcss\\.com|${CDN_HOST.source}`);

export function check(root) {
  const findings = [];
  const add = (path, message, line) => findings.push({ path, line, message });
  if (!existsSync(join(root, 'package.json'))) return [{ path: '.', message: 'no package.json' }];
  const pkg = JSON.parse(read(root, 'package.json'));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (!deps.flowbite) add('package.json', 'S1: flowbite is not a dependency');
  else if (major(deps.tailwindcss) >= 4 && major(deps.flowbite) < 4) {
    add('package.json', `S1: Tailwind ${deps.tailwindcss} needs flowbite 4+, not ${deps.flowbite}`);
  }

  const css = walk(root, '', (f) => f.endsWith('.css') && !f.startsWith('public/'));
  for (const f of css) {
    const text = read(root, f);
    if (!/@import\s+["']tailwindcss["']/.test(text)) continue;
    if (!/@plugin\s+["']flowbite\/plugin["']/.test(text)) {
      add(f, 'S2: no @plugin "flowbite/plugin"');
    }
    if (!/@source\s+["'][^"']*flowbite[^"']*["']/.test(text)) add(f, 'S2: no @source for flowbite');
  }

  const html = walk(root, '', (f) => f.endsWith('.html') && !f.startsWith('public/'));
  const code = walk(root, 'src', (f) => /\.(ts|js|mjs)$/.test(f));
  let interactive = null;
  for (const f of [...html, ...code]) {
    read(root, f).split('\n').forEach((l, i) => {
      if (f.endsWith('.html') && CDN.test(l)) add(f, 'S2: Tailwind or Flowbite from a CDN', i + 1);
      if (!interactive && INTERACTIVE.test(l)) interactive = `${f}:${i + 1}`;
    });
  }
  const imported = code.some((f) => /from\s+['"]flowbite['"]|import\s+['"]flowbite['"]/
    .test(read(root, f)));
  if (interactive && !imported) {
    add(interactive.split(':')[0], 'S3: Flowbite data attributes without Flowbite JS',
      Number(interactive.split(':')[1]));
  }
  return findings;
}

export function main(argv) {
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  return report('flowbite', check(root), 'S1-S3 hold (full check: flowbite-pro verify.mjs)');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
