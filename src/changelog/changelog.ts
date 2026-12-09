// The changelog as data: CHANGELOG.md, which scripts/release/changelog.mjs generates from the
// conventional commits of each release, with the release this build is going to be on top
// (pending()), read at build time and parsed here. Nothing about a
// release is typed twice: the page #/zmeny, the version badge and the tests all read this.

import RAW from '../../CHANGELOG.md?raw';

/** CHANGELOG.md with the coming release on top, from vite.config.ts; the file where none is. */
declare const __CHANGELOG__: string | undefined;
const SOURCE = typeof __CHANGELOG__ === 'string' ? __CHANGELOG__ : RAW;
/** The versions tagged, from vite.config.ts; without it, those CHANGELOG.md holds. */
declare const __TAGGED__: string[] | undefined;

/** The kind of a change, from its section heading: the conventional commit types it groups. */
export const KINDS = {
  // A change marked `!` or `BREAKING CHANGE:` is listed here first, and again under its type.
  'Breaking changes': 'breaking',
  Features: 'feat',
  Fixes: 'fix',
  Performance: 'perf',
  Documentation: 'docs',
  Tests: 'test',
  'CI and deployment': 'ci',
  Build: 'build',
  Maintenance: 'chore',
} as const;
export type Kind = (typeof KINDS)[keyof typeof KINDS];
export const KIND_ORDER = Object.values(KINDS) as Kind[];

export interface Change {
  kind: Kind;
  /** The commit's scope, `kernel` in `feat(kernel): …`; empty when it had none. */
  scope: string;
  text: string;
  /** The plan issues (I042) and pull requests (#92) the change names, in order. */
  refs: string[];
}

export interface Release {
  version: string;
  /** YYYY-MM-DD, the release's day. */
  date: string;
  changes: Change[];
}

const RELEASE = /^## v(\d+\.\d+\.\d+) — (\d{4}-\d{2}-\d{2})\s*$/;
const SECTION = /^### (.+?)\s*$/;
const ITEM = /^- (?:\*\*([^*]+)\*\* )?(.+)$/;
const REF = /\bI\d{3}\b|#\d+\b/g;

/** Every release of a changelog in its markdown, newest first, as the file lists them. */
export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  let release: Release | null = null;
  let kind: Kind | null = null;
  for (const line of md.split('\n')) {
    const r = RELEASE.exec(line);
    if (r) {
      release = { version: r[1], date: r[2], changes: [] };
      out.push(release);
      kind = null;
      continue;
    }
    const s = SECTION.exec(line);
    if (s) {
      kind = (KINDS as Record<string, Kind>)[s[1]] ?? null;
      if (!kind) throw new Error(`CHANGELOG.md: unknown section "${s[1]}"`);
      continue;
    }
    const i = release && kind ? ITEM.exec(line) : null;
    if (i) {
      const text = i[2].trim();
      release!.changes.push({ kind: kind!, scope: i[1] ?? '', text, refs: text.match(REF) ?? [] });
    }
  }
  return out;
}

/** The releases of this build's CHANGELOG.md. */
export const RELEASES: Release[] = parseChangelog(SOURCE);
/** The versions already tagged and released. The rest of RELEASES is coming. */
export const RELEASED: ReadonlySet<string> = new Set(typeof __TAGGED__ === 'object'
  ? __TAGGED__ : parseChangelog(RAW).map((r) => r.version));

export interface ChangeFilter {
  kind?: Kind | null;
  scope?: string | null;
  version?: string | null;
  /** Matched by the caller's own text matcher (accents and case folded). */
  match?: ((text: string) => boolean) | null;
}

/** The releases with only the changes the filter keeps; a release left empty is dropped. */
export function filterReleases(releases: Release[], f: ChangeFilter): Release[] {
  return releases
    .filter((r) => !f.version || r.version === f.version)
    .map((r) => ({ ...r, changes: r.changes.filter((c) => (!f.kind || c.kind === f.kind)
      && (!f.scope || c.scope === f.scope)
      && (!f.match || f.match(`${c.scope} ${c.text}`))) }))
    .filter((r) => r.changes.length > 0);
}

/** Every scope the changelog names, with how many changes carry it, most used first. */
export function scopes(releases: Release[]): Array<[string, number]> {
  const n = new Map<string, number>();
  for (const r of releases) for (const c of r.changes) if (c.scope) {
    n.set(c.scope, (n.get(c.scope) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
