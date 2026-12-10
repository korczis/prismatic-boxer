#!/usr/bin/env node
// The offline gates of this repository in one run (gate `gates`, .ai/repo/ci/gates.yaml): the
// Flowbite signals, the local-only rule, the head and social card, mobile-first styles, honest
// claims on the landing page, the bilingual web (ADR 0014), the NDA scan, semantic versioning,
// the section registry (every region of the build named by a Playwright spec; it judges
// dist/ when a build exists) and the existence matrix (every feature tested, documented,
// deployed, explained, on the landing, served and verified, ratcheted by its baseline). Each still runs on its own. The coverage gate, the README drift check and the
// at-finish publication gate run separately: they need reports, a build or the network.
//
// usage: node scripts/gates/run.mjs [--ci]   exit 0 when every gate holds, else the first failure
//        --ci: the NDA scan runs --optional: NDA_DENYLIST is not yet a secret of this
//        repository, so a missing list is reported in the run, not refused
import { pathToFileURL } from 'node:url';
import { main as claims } from './claims.mjs';
import { main as existence } from './existence.mjs';
import { main as flowbite } from './flowbite.mjs';
import { main as head } from './head.mjs';
import { main as i18n } from './i18n.mjs';
import { main as localOnly } from './local-only.mjs';
import { main as mobileFirst } from './mobile-first.mjs';
import { main as nda } from './nda.mjs';
import { main as sections } from './sections.mjs';
import { main as semver } from './semver.mjs';

const ALL = {
  flowbite, localOnly, head, mobileFirst, claims, i18n, nda, semver, sections, existence,
};

export function main(argv, gates = ALL) {
  const codes = [
    gates.flowbite([]),
    gates.localOnly([]),
    gates.head([]),
    gates.mobileFirst([]),
    gates.claims([]),
    gates.i18n([]),
    gates.nda(argv.includes('--ci') ? ['--optional'] : []),
    gates.semver([]),
    gates.sections([]),
    gates.existence([]),
  ];
  return codes.find((c) => c !== 0) ?? 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
