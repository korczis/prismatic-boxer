import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ask, builtPages, check, collect, externalLinks, main, ownLink, REPO_URL, repoUrl, TRIES,
} from '../../scripts/links.mjs';
import { REPO_URL as STORY_REPO } from '../../src/landing/story';

// The external link check (scripts/links.mjs, audit item #19): every link of the build to
// another site leads somewhere; links into this repository are judged offline.

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});
function site(pages: Record<string, string>, files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'boxer-links-'));
  dirs.push(root);
  for (const [path, text] of Object.entries({ ...pages, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
const answers = (by: Record<string, number | Error | Array<number | Error>>) => {
  const seen: string[] = [];
  const fetcher = async (url: string, init: { method: string }) => {
    seen.push(`${init.method} ${url}`);
    const a = by[url];
    const next = Array.isArray(a) ? a.shift()! : a;
    if (next instanceof Error) throw next;
    return { status: next ?? 200 };
  };
  return { fetcher, seen };
};
const sleep = async () => {};

describe('external links', () => {
  it('reads the repository address the landing names', () => {
    expect(REPO_URL).toBe(STORY_REPO);
    expect(repoUrl()).toBe(STORY_REPO);
  });

  it('reads the links of a page to other sites, fragments dropped, its own left out', () => {
    const html = '<a href="https://a.example/x#y" class="c">a</a><link href="https://b.example/">'
      + '<a data-x href="https://korczis.github.io/prismatic-boxer/app/">own</a>'
      + '<a href="/app/#/plany">in</a><a href="https://c.example/?a=1&amp;b=2">c</a>';
    expect(externalLinks(html)).toEqual(['https://a.example/x', 'https://c.example/?a=1&b=2']);
  });

  it('judges a link into the repository offline', () => {
    const root = site({}, { 'src/a.ts': '' });
    const git = (args: string[]) => (args[2].startsWith('abcdef1') ? 0 : 128);
    expect(ownLink(`${REPO_URL}/blob/main/src/a.ts`, root, git)).toBe('live');
    expect(ownLink(`${REPO_URL}/tree/main/src/`, root, git)).toBe('live');
    expect(ownLink(`${REPO_URL}/blob/main/src/gone.ts`, root, git))
      .toBe('no src/gone.ts in the repository');
    expect(ownLink(`${REPO_URL}/commit/abcdef1`, root, git)).toBe('live');
    expect(ownLink(`${REPO_URL}/commit/0000000`, root, git))
      .toBe('no commit 0000000 in the repository');
    expect(ownLink(`${REPO_URL}/actions/`, root, git)).toBeNull();
    expect(ownLink('https://example.org/', root, git)).toBeNull();
    expect(ownLink(`${REPO_URL}/x`, root, git, null)).toBeNull();
    // The default asks git of the checkout itself.
    expect(ownLink(`${REPO_URL}/commit/0000000`, process.cwd()))
      .toBe('no commit 0000000 in the repository');
  });

  it('asks HEAD, then GET when HEAD is refused, and retries what may pass', async () => {
    const u = 'https://x.example/';
    expect(await ask(u, { ...answers({ [u]: 200 }), sleep })).toBe('live');
    const refused = answers({ [u]: [405, 200] });
    expect(await ask(u, { ...refused, sleep })).toBe('live');
    expect(refused.seen).toEqual([`HEAD ${u}`, `GET ${u}`]);
    expect(await ask(u, { ...answers({ [u]: 404 }), sleep })).toBe('dead: 404');
    expect(await ask(u, { ...answers({ [u]: [403, 401] }), sleep })).toBe('dead: 401');
    const busy = answers({ [u]: [429, 503, 200] });
    expect(await ask(u, { ...busy, sleep })).toBe('live');
    expect(busy.seen).toHaveLength(3);
    expect(await ask(u, { ...answers({ [u]: [500, 502, 503] }), sleep }))
      .toBe(`dead: 503 after ${TRIES} tries`);
    expect(await ask(u, { ...answers({ [u]: [429, 429, 429] }), sleep }))
      .toBe(`unknown: 429 after ${TRIES} tries`);
    const down = Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    expect(await ask(u, { ...answers({ [u]: [down, down, down] }), sleep }))
      .toBe(`unknown: no answer (ENOTFOUND) after ${TRIES} tries`);
    // The default wait backs off for real, briefly.
    expect(await ask(u, { ...answers({ [u]: [429, 200] }), tries: 2 })).toBe('live');
  });

  it('checks every link of the build and exits 0, 1, 12 or 2', async () => {
    const page = (links: string[]) => links.map((l) => `<a href="${l}">x</a>`).join('');
    const live = 'https://live.example/';
    const dead = 'https://dead.example/';
    const root = site({
      'dist/index.html': page([live, `${REPO_URL}/blob/main/src/a.ts`, dead]),
      'dist/en/index.html': page([live, `${REPO_URL}/blob/main/src/gone.ts`]),
    }, { 'src/a.ts': '', 'src/landing/story.ts': '' });
    expect(builtPages(root)).toEqual(['dist/index.html', 'dist/en/index.html']);
    expect([...collect(root).keys()]).toHaveLength(4);
    const log = vi.fn();
    const err = vi.fn();
    const r = await check(root, { ...answers({ [dead]: 404 }), sleep });
    expect(r).toEqual({ live: 2, asked: 2, unknown: [], dead: [
      `${REPO_URL}/blob/main/src/gone.ts (dist/en/index.html): no src/gone.ts in the repository`,
      `${dead} (dist/index.html): dead: 404`,
    ] });
    expect(await main(['--check', '--root', root], { ...answers({ [dead]: 404 }), sleep, log,
      err })).toBe(1);
    const fine = site({ 'dist/index.html': page([live, dead]) });
    expect(await main(['--check', '--root', fine], { ...answers({}), sleep, log, err })).toBe(0);
    expect(log).toHaveBeenLastCalledWith('links: 2 live, 0 unknown');
    const offline = answers({ [live]: [new Error('x'), new Error('x'), new Error('x')],
      [dead]: [new Error('x'), new Error('x'), new Error('x')] });
    expect(await main(['--check', '--root', fine], { ...offline, sleep, log, err })).toBe(12);
    const partly = answers({ [dead]: [429, 429, 429] });
    expect(await main(['--check', '--root', fine], { ...partly, sleep, log, err })).toBe(0);
    expect(log).toHaveBeenCalledWith(`unknown: ${dead} (dist/index.html): unknown: 429 after 3 tries`);
    expect(await main(['--root', fine], { log, err })).toBe(0);
    expect(log).toHaveBeenCalledWith(`${live}\tdist/index.html`);
    const none = site({});
    expect(await main(['--check', '--root', none], { log, err })).toBe(2);
  });
});
