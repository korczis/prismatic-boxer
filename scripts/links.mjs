#!/usr/bin/env node
// Every link the built site sends a visitor away with leads somewhere (audit item #19; owner
// order 2026-12-09: "co neni live ... neexistuje"). The links are read from the built pages
// (src/i18n/scheme.mjs PAGES in every language, the pages the section gate reads), never listed
// by hand: every `<a href>` to another site, its fragment dropped.
//
//   this repository  a link into its own tree (`<REPO_URL>/blob|tree/main/<path>`) is judged
//                    offline: the path exists in this checkout, which is what main will hold
//                    once the change lands; a commit link names a commit git knows
//   any other site   asked with HEAD, then GET when HEAD is refused (403, 405, 501, ...), each
//                    redirect followed; 2xx and 3xx are live, 404 and 410 are dead, 429, 5xx and
//                    a failed connection are asked again (three tries, backing off), then 5xx
//                    is dead and the rest unknown
//
// usage: node scripts/links.mjs [--root <dir>]           list the links, judge nothing
//        node scripts/links.mjs --check [--root <dir>]   exit 0 every link holds (unknown ones
//          listed), 1 a link is dead, 12 no other site could be asked at all (no network: says
//          nothing about the links)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LOCALES, PAGES, prefixOf, SITE_URL } from '../src/i18n/scheme.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The repository's address, as the landing names it (src/landing/story.ts). */
export const repoUrl = (root = ROOT) => /export const REPO_URL = '([^']+)'/
  .exec(readFileSync(join(root, 'src/landing/story.ts'), 'utf8'))?.[1] ?? null;
export const REPO_URL = repoUrl();
export const TRIES = 3;

/** The built pages that exist under `root`. */
export const builtPages = (root) => LOCALES.flatMap((l) => PAGES.map((p) =>
  `dist/${prefixOf(l)}${p}index.html`)).filter((p) => existsSync(join(root, p)));

/** The links of a page to other sites, fragments dropped, the site's own addresses left out. */
export function externalLinks(html) {
  return [...html.matchAll(/<a\b[^>]*?\shref="(https?:\/\/[^"]+)"/g)]
    .map((m) => m[1].replace(/&amp;/g, '&').replace(/#.*$/, ''))
    .filter((u) => !u.startsWith(SITE_URL));
}

/** Every external link of the build, each with the first page that has it. */
export function collect(root) {
  const out = new Map();
  for (const page of builtPages(root)) {
    for (const url of externalLinks(readFileSync(join(root, page), 'utf8'))) {
      if (!out.has(url)) out.set(url, page);
    }
  }
  return out;
}

/** A link into this repository judged offline, or null when it is not one. */
export function ownLink(url, root, git = (args) => spawnSync('git', args, { cwd: root }).status,
  repo = REPO_URL) {
  if (!repo || !url.startsWith(`${repo}/`)) return null;
  const rest = url.slice(repo.length + 1);
  const tree = /^(?:blob|tree)\/main\/(.+)$/.exec(rest);
  if (tree) {
    const path = decodeURIComponent(tree[1]).replace(/\/$/, '');
    return existsSync(join(root, path)) ? 'live' : `no ${path} in the repository`;
  }
  const commit = /^commit\/([0-9a-f]{7,40})$/.exec(rest);
  if (commit) {
    return git(['cat-file', '-e', `${commit[1]}^{commit}`]) === 0 ? 'live'
      : `no commit ${commit[1]} in the repository`;
  }
  return null;
}

const REFUSED_HEAD = new Set([400, 403, 405, 501]);

/** One address asked: 'live', 'dead: <why>' or 'unknown: <why>'. */
export async function ask(url, { fetcher = globalThis.fetch, sleep, tries = TRIES } = {}) {
  const wait = sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  let last = '';
  for (let i = 0; i < tries; i++) {
    if (i) await wait(1000 * 2 ** (i - 1));
    try {
      const opts = { redirect: 'follow', signal: AbortSignal.timeout(15_000),
        headers: { 'user-agent': 'prismatic-boxer-link-check' } };
      let res = await fetcher(url, { ...opts, method: 'HEAD' });
      if (REFUSED_HEAD.has(res.status)) res = await fetcher(url, { ...opts, method: 'GET' });
      if (res.status < 400) return 'live';
      if (res.status === 404 || res.status === 410) return `dead: ${res.status}`;
      last = String(res.status);
      if (res.status !== 429 && res.status < 500) return `dead: ${res.status}`;
    } catch (e) {
      last = `no answer (${e?.cause?.code ?? e?.name ?? e})`;
    }
  }
  return /^5\d\d$/.test(last) ? `dead: ${last} after ${tries} tries`
    : `unknown: ${last} after ${tries} tries`;
}

/** The verdict of every link: { dead, unknown, live, asked } with `url (page): why` lines. */
export async function check(root, opts = {}) {
  const links = collect(root);
  const out = { dead: [], unknown: [], live: 0, asked: 0 };
  const remote = [];
  for (const [url, page] of links) {
    const own = ownLink(url, root, opts.git);
    if (own === 'live') out.live++;
    else if (own) out.dead.push(`${url} (${page}): ${own}`);
    else remote.push([url, page]);
  }
  out.asked = remote.length;
  // A few at a time: fast, and no site is asked by many at once.
  for (let i = 0; i < remote.length; i += 6) {
    const batch = remote.slice(i, i + 6);
    const verdicts = await Promise.all(batch.map(([url]) => ask(url, opts)));
    for (const [j, v] of verdicts.entries()) {
      const [url, page] = batch[j];
      if (v === 'live') out.live++;
      else (v.startsWith('dead') ? out.dead : out.unknown).push(`${url} (${page}): ${v}`);
    }
  }
  return out;
}

export async function main(argv, opts = {}) {
  const i = argv.indexOf('--root');
  const root = i >= 0 ? argv[i + 1] : ROOT;
  const log = opts.log ?? console.log;
  const err = opts.err ?? console.error;
  if (!builtPages(root).length) {
    err('links: no build (dist/); run `yarn build` first');
    return 2;
  }
  if (!argv.includes('--check')) {
    for (const [url, page] of collect(root)) log(`${url}\t${page}`);
    return 0;
  }
  const r = await check(root, opts);
  for (const d of r.dead) err(`dead: ${d}`);
  for (const u of r.unknown) log(`unknown: ${u}`);
  if (r.dead.length) {
    err(`links: REFUSED, ${r.dead.length} dead link(s)`);
    return 1;
  }
  if (r.asked && r.unknown.length === r.asked) {
    err(`links: no other site answered (${r.asked} asked); nothing is known of them`);
    return 12;
  }
  log(`links: ${r.live} live, ${r.unknown.length} unknown`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main(process.argv.slice(2)));
}
