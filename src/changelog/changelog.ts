// The changelog as data: CHANGELOG.md, which scripts/release/changelog.mjs generates from the
// conventional commits of each release, with the release this build is going to be on top
// (pending()), read at build time and parsed by ./parse.ts. Nothing about a
// release is typed twice: the page #/zmeny, the version badge and the tests all read this.

import RAW from '../../CHANGELOG.md?raw';
import { parseChangelog, type Release } from './parse';

export * from './parse';

/** CHANGELOG.md with the coming release on top, from vite.config.ts; the file where none is. */
declare const __CHANGELOG__: string | undefined;
const SOURCE = typeof __CHANGELOG__ === 'string' ? __CHANGELOG__ : RAW;
/** The versions tagged, from vite.config.ts; without it, those CHANGELOG.md holds. */
declare const __TAGGED__: string[] | undefined;

/** The releases of this build's CHANGELOG.md. */
export const RELEASES: Release[] = parseChangelog(SOURCE);
/** The versions already tagged and released. The rest of RELEASES is coming. */
export const RELEASED: ReadonlySet<string> = new Set(typeof __TAGGED__ === 'object'
  ? __TAGGED__ : parseChangelog(RAW).map((r) => r.version));
