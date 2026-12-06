#!/usr/bin/env node
// Rule project.mobile-first, the half that needs no browser: styles start at the smallest screen
// and grow. A max-width media query or a max-* Tailwind variant styles downwards from a desktop,
// so each is refused. The half that measures is tests/e2e/mobile-first.spec.ts.
//
// usage: node scripts/gates/mobile-first.mjs [--root <dir>]   exit 0 holds, 1 refused
import { pathToFileURL } from 'node:url';
import { read, report, ROOT, walk } from './lib.mjs';

const QUERY = /@media[^{]*(?:\(\s*max-width|\(\s*width\s*<)/;
const VARIANT = /(?:^|[\s"'`:])max-(?:sm|md|lg|xl|2xl|\[[^\]]+\]):[a-z-]/;
const STYLED = /^(?:src\/.*\.(?:css|ts)|(?:[\w-]+\/)?index\.html)$/;

export function check(root) {
  return walk(root, '', (p) => STYLED.test(p)).flatMap((path) => read(root, path).split('\n')
    .flatMap((l, i) => {
      const found = QUERY.exec(l) ? 'a max-width media query' : VARIANT.exec(l)
        ? 'a max-* variant' : null;
      return found ? [{ path, line: i + 1, message: `${found}: style the small screen first` }]
        : [];
    }));
}

export function main(argv) {
  const at = argv.indexOf('--root');
  return report('mobile-first', check(at >= 0 ? argv[at + 1] : ROOT),
    'styles grow from the smallest screen');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
