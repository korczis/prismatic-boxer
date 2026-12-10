import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  check as claims, claimOf, files as claimFiles, main as claimsMain, scan as claimScan, units,
} from '../../scripts/gates/claims.mjs';
import { check as flowbite, full, main as flowbiteMain } from '../../scripts/gates/flowbite.mjs';
import {
  check as headCheck, checkFiles, checkHead, main as headMain, pngSize, RENDERED, STATIC,
} from '../../scripts/gates/head.mjs';
import { fillLanding } from '../../src/landing/html';
import { report, shell, walk } from '../../scripts/gates/lib.mjs';
import { check as localOnly, main as localMain } from '../../scripts/gates/local-only.mjs';
import { check as mobileFirst, main as mobileMain } from '../../scripts/gates/mobile-first.mjs';
import {
  check as nda, main as ndaMain, names, patches, range,
} from '../../scripts/gates/nda.mjs';
import { judge, main as publishedMain } from '../../scripts/gates/published.mjs';
import { main as runAll } from '../../scripts/gates/run.mjs';

const dirs: string[] = [];
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'boxer-gates-'));
  dirs.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  vi.restoreAllMocks();
});
const quiet = () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
};

const PKG = JSON.stringify({ devDependencies: { tailwindcss: '4.3.5', flowbite: '4.0.2' } });
const CSS = '@import "tailwindcss";\n@plugin "flowbite/plugin";\n'
  + '@source "../node_modules/flowbite";\n';

describe('flowbite gate', () => {
  it('holds for a Tailwind 4 tree with the plugin, its source and Flowbite JS', () => {
    const root = tree({
      'package.json': PKG,
      'src/styles.css': CSS,
      'app/index.html': '<button data-drawer-toggle="x">',
      'src/main.ts': "import 'flowbite';\n",
      'public/vendor.css': '@import "tailwindcss";',
    });
    expect(flowbite(root)).toEqual([]);
    quiet();
    expect(flowbiteMain(['--root', root])).toBe(0);
  });

  it('refuses each signal it must', () => {
    const root = tree({
      'package.json': JSON.stringify({
        devDependencies: { tailwindcss: '4.3.5', flowbite: '2.5.2' },
      }),
      'src/styles.css': '@import "tailwindcss";\n',
      'index.html': '<script src="https://cdn.tailwindcss.com"></script>\n'
        + '<div data-modal-target="m">',
      'src/main.ts': 'export {};\n',
    });
    const messages = flowbite(root).map((f) => f.message);
    expect(messages).toEqual([
      'S1: Tailwind 4.3.5 needs flowbite 4+, not 2.5.2',
      'S2: no @plugin "flowbite/plugin"',
      'S2: no @source for flowbite',
      'S2: Tailwind or Flowbite from a CDN',
      'S3: Flowbite data attributes without Flowbite JS',
    ]);
    quiet();
    expect(flowbiteMain(['--root', root])).toBe(1);
    expect(flowbite(tree({ 'package.json': '{}' }))[0].message)
      .toBe('S1: flowbite is not a dependency');
    expect(flowbite(tree({}))).toEqual([{ path: '.', message: 'no package.json' }]);
  });
});

describe('local-only gate', () => {
  it('holds when every request is explained and nothing loads from elsewhere', () => {
    const root = tree({
      'src/a.ts': "// network: the pose model, same origin\nconst m = fetch('models/x');\n",
      'src/b.ts': "const w = new WebSocket('x'); // network: a local dev socket\n",
      'dist/index.html': '<script type="module" src="/assets/index.js"></script>'
        + '<link rel="canonical" href="https://korczis.github.io/prismatic-boxer/">',
    });
    expect(localOnly(root)).toEqual([]);
    quiet();
    expect(localMain(['--root', root])).toBe(0);
  });

  it('refuses an unexplained request, a marker without reason and a foreign script', () => {
    const root = tree({
      'src/a.ts': "navigator.sendBeacon('/x');\nconst x = 1; // network:\n",
      'dist/index.html': '<link rel="stylesheet" href="https://cdn.example.com/x.css">',
    });
    expect(localOnly(root).map((f) => `${f.path}:${f.line} ${f.message}`)).toEqual([
      'src/a.ts:1 a network request from the app',
      'src/a.ts:2 network marker without a reason',
      'dist/index.html:1 loads from another origin',
    ]);
    quiet();
    expect(localMain(['--root', root])).toBe(1);
  });

  it('refuses every way out the page policy does not stop, unless the line says why', () => {
    for (const code of ['new RTCPeerConnection()', "new Worker('/w.js')",
      "new SharedWorker('/w.js')", "window.open('https://example.com')"]) {
      expect(localOnly(tree({ 'src/a.ts': `${code};\n` })), code).toEqual([
        { path: 'src/a.ts', line: 1, message: 'a way out the page policy does not stop' },
      ]);
      expect(localOnly(tree({ 'src/a.ts': `${code}; // network: a test says why\n` }))).toEqual([]);
    }
  });

  it('judges a service worker and the scripts a worker imports like a worker (#87)', () => {
    for (const code of ["navigator.serviceWorker.register('/sw.js')",
      'navigator.serviceWorker?.register(url)', "container.register(`${base}sw.js`)",
      "importScripts('/lib.js')"]) {
      expect(localOnly(tree({ 'src/a.ts': `${code};\n` })), code).toEqual([
        { path: 'src/a.ts', line: 1, message: 'a way out the page policy does not stop' },
      ]);
      expect(localOnly(tree({ 'src/a.ts': `${code}; // network: a test says why\n` }))).toEqual([]);
    }
    // A registry's register() that names no script is not a worker.
    expect(localOnly(tree({ 'src/a.ts': "registry.register('punch', analyse);\n" }))).toEqual([]);
  });

  it('refuses a worker script from another origin even when the line says why', () => {
    for (const code of ["navigator.serviceWorker.register('https://cdn.example.com/sw.js')",
      "importScripts('//cdn.example.com/lib.js')", "new Worker(`https://example.com/w.js`)"]) {
      expect(localOnly(tree({ 'src/a.ts': `${code}; // network: says why\n` })), code).toEqual([
        { path: 'src/a.ts', line: 1, message: 'a worker script from another origin' },
      ]);
    }
    quiet();
    const root = tree({ 'src/a.ts': "// network: why\nnavigator.serviceWorker.register("
      + "'https://evil.example/sw.js');\n" });
    expect(localMain(['--root', root])).toBe(1);
  });
});

describe('nda gate', () => {
  const git = (root: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root });

  it('finds names in files, the build and commit messages, and never prints them', () => {
    expect(names('# list\nAcme Corp\n\nab\n  Globex  \n')).toEqual(['Acme Corp', 'Globex']);
    const root = tree({ 'README.md': 'clean\nwork for acme corp\n', 'dist/x.html': 'Globex' });
    git(root, 'init', '-q');
    git(root, 'add', 'README.md');
    git(root, 'commit', '-qm', 'docs: mention Globex');
    const found = nda(root, ['Acme Corp', 'Globex']);
    expect(found.map((f) => `${f.path}${f.line ? `:${f.line}` : ''}`)).toEqual([
      'README.md:2', 'dist/x.html:1', expect.stringMatching(/^commit [0-9a-f]{12}$/),
    ]);
    expect(JSON.stringify(found)).not.toMatch(/acme|globex/i);
    expect(nda(root, ['Initech'])).toEqual([]);
  });

  it('walks the tree when git is unavailable', () => {
    const root = tree({ 'notes.md': 'Initech' });
    const noGit = () => ({ status: 128, stdout: '' });
    expect(nda(root, ['Initech'], noGit)).toEqual([
      { path: 'notes.md', line: 1, message: 'a protected name' },
    ]);
  });

  it('cannot tell without a list, unless optional; judges with a file or the env', () => {
    quiet();
    const root = tree({ 'a.md': 'Initech here' });
    const none = join(root, 'missing.txt');
    expect(ndaMain(['--root', root, '--list', none], {})).toBe(12);
    expect(ndaMain(['--root', root, '--list', none, '--optional'], {})).toBe(0);
    writeFileSync(join(root, 'list.txt'), 'Initech\n');
    expect(ndaMain(['--root', root, '--list', join(root, 'list.txt')], {})).toBe(1);
    expect(ndaMain(['--root', root, '--list', none], { NDA_DENYLIST: 'Hooli' })).toBe(0);
    // No origin/main in a fresh tree: the patches are skipped, and the run says so.
    expect(vi.mocked(console.error).mock.calls.flat().join('\n'))
      .toMatch(/patches not judged, no origin\/main/);
  });

  it('refuses a commit that adds a name a later commit removes, by count only (#97)', () => {
    quiet();
    const root = tree({ 'a.md': 'clean\n' });
    git(root, 'init', '-q');
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'docs: start');
    git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    const run = shell(root);
    expect(range(run)).toBe('origin/main..HEAD');
    writeFileSync(join(root, 'a.md'), 'clean\nwork for Initech\nand initech again\n');
    git(root, 'commit', '-qam', 'docs: a client');
    const added = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim();
    writeFileSync(join(root, 'a.md'), 'clean\n');
    git(root, 'commit', '-qam', 'docs: forget the client');
    // The tree and the messages are clean; only the patch of the first commit holds the name.
    expect(nda(root, ['Initech'])).toEqual([]);
    const found = nda(root, ['Initech'], run, 'origin/main..HEAD');
    expect(found).toEqual([{ path: `commit ${added.slice(0, 12)}`,
      message: 'a protected name on 2 added line(s) of its patch' }]);
    expect(patches(['Hooli'], 'origin/main..HEAD', run)).toEqual([]);
    writeFileSync(join(root, 'list.txt'), 'Initech\n');
    expect(ndaMain(['--root', root, '--list', join(root, 'list.txt')], {})).toBe(1);
    const printed = vi.mocked(console.error).mock.calls.flat().join('\n');
    expect(printed).toMatch(/commit [0-9a-f]{12}: a protected name on 2 added line/);
    expect(printed).not.toMatch(/initech/i);
    expect(ndaMain(['--root', root, '--list', join(root, 'list.txt'), '--range', 'HEAD~1..HEAD'],
      {})).toBe(0);
    expect(vi.mocked(console.log).mock.calls.flat().join('\n'))
      .toMatch(/nor in the patches of HEAD~1\.\.HEAD/);
    expect(patches(['Initech'], 'no-such-ref..HEAD', run)).toEqual([
      { path: 'range no-such-ref..HEAD', message: 'its patches could not be read' },
    ]);
  });
});

describe('published gate (at-finish)', () => {
  const HEAD = 'a'.repeat(40);
  const SERVED = 'b'.repeat(40);
  // Recorded answers keyed by the command line; unknown commands fail.
  const replay = (answers: Record<string, { status: number | null; stdout?: string }>) =>
    (argv: string[]) => {
      const key = Object.keys(answers).find((k) => argv.join(' ').startsWith(k));
      return key ? { stdout: '', ...answers[key] } : { status: 1, stdout: '' };
    };
  const happy = {
    'git fetch': { status: 0 },
    'git rev-parse': { status: 0, stdout: `${HEAD}\n` },
    [`git merge-base --is-ancestor ${HEAD} origin/main`]: { status: 0 },
    curl: { status: 0, stdout: `${SERVED}\n` },
    [`git merge-base --is-ancestor ${HEAD} ${SERVED}`]: { status: 0 },
    'gh api repos/korczis/prismatic-boxer/actions/workflows': { status: 0, stdout: '1\n2\n' },
    'gh api repos/korczis/prismatic-boxer/actions/runs/1/jobs': { status: 0, stdout: 'failure\n' },
    'gh api repos/korczis/prismatic-boxer/actions/runs/2/jobs': { status: 0, stdout: 'success\n' },
  };
  const verdict = (over: Record<string, { status: number | null; stdout?: string }>) =>
    judge(replay({ ...happy, ...over }), 'HEAD');

  it('is done when merged, served and verified', () => {
    expect(verdict({})).toMatchObject({ code: 0, line: expect.stringMatching(/^done: aaaaaaaa/) });
  });

  it('is not yet when any of the three facts is missing', () => {
    const notMerged = { [`git merge-base --is-ancestor ${HEAD} origin/main`]: { status: 1 } };
    expect(verdict(notMerged)).toMatchObject({ code: 10, line: expect.stringMatching(/not on/) });
    const notServed = { [`git merge-base --is-ancestor ${HEAD} ${SERVED}`]: { status: 1 } };
    expect(verdict(notServed).code).toBe(10);
    const unverified = { 'gh api repos/korczis/prismatic-boxer/actions/runs/2/jobs':
      { status: 0, stdout: 'in_progress\n' } };
    expect(verdict(unverified))
      .toMatchObject({ code: 10, line: expect.stringMatching(/failure, in_progress/) });
    const noRuns = {
      'gh api repos/korczis/prismatic-boxer/actions/workflows': { status: 0, stdout: '' },
    };
    expect(verdict(noRuns).line).toMatch(/is missing$/);
  });

  it('cannot tell when a fact cannot be read', () => {
    const cases: Array<Record<string, { status: number | null; stdout?: string }>> = [
      { 'git fetch': { status: 1 } },
      { 'git rev-parse': { status: 128 } },
      { [`git merge-base --is-ancestor ${HEAD} origin/main`]: { status: 128 } },
      { curl: { status: 22 } },
      { curl: { status: 0, stdout: '<html>' } },
      { [`git merge-base --is-ancestor ${HEAD} ${SERVED}`]: { status: null } },
      { 'gh api repos/korczis/prismatic-boxer/actions/workflows': { status: 1 } },
      { 'gh api repos/korczis/prismatic-boxer/actions/runs/1/jobs': { status: 1 } },
    ];
    for (const c of cases) expect(verdict(c).code).toBe(12);
  });

  it('prints its verdict and exits with its code', () => {
    quiet();
    expect(publishedMain(['--head', 'HEAD'], replay(happy))).toBe(0);
    expect(publishedMain([], replay({}))).toBe(12);
  });
});

/** A PNG header of the given size: the signature and an IHDR chunk, enough for pngSize. */
function png(width: number, height: number): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

describe('mobile-first gate (styles)', () => {
  it('refuses styling downwards from a desktop, and holds on this repository', () => {
    const bad = tree({
      'src/a.css': '@media (max-width: 600px) {}\n@media (width < 40rem) {}\n',
      'src/b.ts': "const c = 'flex max-md:hidden';\n",
      'app/index.html': '<p class="max-[500px]:hidden"></p>',
      'src/ok.css': '@media (min-width: 600px) { p { max-width: 3ch } }\n',
      'src/ok.ts': "const c = 'max-w-full max-h-screen min-[360px]:flex';\n",
      // The e2e suite's own report is generated, not the site's styles.
      'playwright-report/index.html': '<style>@media (max-width: 600px) {}</style>',
    });
    expect(mobileFirst(bad).map((f) => `${f.path}:${f.line}`)).toEqual([
      'app/index.html:1', 'src/a.css:1', 'src/a.css:2', 'src/b.ts:1',
    ]);
    quiet();
    expect(mobileMain(['--root', bad])).toBe(1);
    expect(mobileMain([])).toBe(0);
  });
});

describe('the full Flowbite Pro verifier', () => {
  const run = (status: number, stdout = '') => () => ({ status, stdout });

  it('is not judged where it is absent, and passes its findings on where it is', () => {
    expect(full('.', 'no/such/verify.mjs')).toBeNull();
    expect(full('.', 'package.json', run(0))).toEqual([]);
    expect(full('.', 'package.json', run(10, '  S0  a UI\n  S5  x.html: no aside\n')))
      .toEqual([{ path: 'package.json', message: 'S5  x.html: no aside' }]);
    expect(full('.', 'package.json', run(2))![0].message).toBe('verify.mjs exited 2');
  });
});

describe('head gate', () => {
  const site = (over: Record<string, string | Buffer> = {}) => {
    const root = tree({});
    const files: Record<string, string | Buffer> = {
      'index.html': readFileSync('index.html', 'utf8'),
      'public/og/og.png': png(1200, 630),
      'public/icons/apple-touch-icon.png': png(180, 180),
      'public/icons/icon-192.png': png(192, 192),
      'public/icons/icon.svg': '<svg/>',
      'public/robots.txt': 'User-agent: *\nSitemap: https://x.test/sitemap.xml\n',
      'public/sitemap.xml': '<urlset/>',
      'public/humans.txt': 'x',
      'public/site.webmanifest': JSON.stringify({
        name: 'n', short_name: 's', start_url: './', display: 'standalone',
        icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      }),
      ...over,
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    return root;
  };

  it('finds every tag in the head the landing renders', () => {
    const html = fillLanding(readFileSync('index.html', 'utf8'), '/');
    expect(checkHead(html, [...STATIC, ...RENDERED])).toEqual([]);
    expect(checkHead('<head></head>', RENDERED).map((f) => f.message))
      .toContain('the head has no og:image');
  });

  it('reads a PNG\'s size and refuses what is not one', () => {
    expect(pngSize(png(1200, 630))).toEqual({ width: 1200, height: 630 });
    expect(pngSize(Buffer.from('nope'))).toBeNull();
  });

  it('holds on a complete site and on this repository', () => {
    expect(checkFiles(site())).toEqual([]);
    expect(checkFiles(process.cwd())).toEqual([]);
  });

  it('refuses a wrong social card, a missing file, a broken manifest', () => {
    const msgs = (root: string) => checkFiles(root).map((f) => `${f.path}: ${f.message}`);
    expect(msgs(site({ 'public/og/og.png': png(800, 600) })))
      .toContain('public/og/og.png: must be a 1200x630 PNG');
    expect(msgs(site({ 'public/robots.txt': 'User-agent: *\n' })))
      .toContain('public/robots.txt: names no absolute Sitemap');
    expect(msgs(site({ 'public/site.webmanifest': '{' })))
      .toContain('public/site.webmanifest: is not JSON');
    const noIcon = JSON.stringify({ icons: [{ src: 'icons/gone.png' }] });
    const bad = msgs(site({ 'public/site.webmanifest': noIcon }));
    expect(bad).toContain('public/site.webmanifest: icon icons/gone.png is missing');
    expect(bad).toContain('public/site.webmanifest: has no name');
    const root = site();
    rmSync(join(root, 'public/site.webmanifest'));
    rmSync(join(root, 'public/humans.txt'));
    rmSync(join(root, 'public/og/og.png'));
    expect(msgs(root)).toEqual(expect.arrayContaining([
      'public/site.webmanifest: missing', 'public/humans.txt: missing', 'public/og/og.png: missing',
    ]));
  });

  it('judges the built head when there is a build', () => {
    const root = site({ 'dist/index.html': '<head><meta charset="utf-8"></head>' });
    const found = headCheck(root).map((f) => `${f.path}: ${f.message}`);
    expect(found).toContain('dist/index.html: the head has no og:title');
    quiet();
    expect(headMain(['--root', root])).toBe(1);
    expect(headMain(['--root', site()])).toBe(0);
  });
});

describe('gate command lines', () => {
  const cli = (script: string, args: string[], env: Record<string, string> = {}) => {
    try {
      execFileSync('node', [`scripts/gates/${script}`, ...args], {
        env: { ...process.env, ...env }, stdio: 'pipe',
      });
      return 0;
    } catch (e) {
      return (e as { status: number }).status;
    }
  };

  it('exit with the codes the at-finish contract names', () => {
    const good = tree({ 'package.json': PKG, 'src/styles.css': CSS });
    const bad = tree({ 'package.json': '{}', 'src/a.ts': "fetch('/x');\n" });
    expect(cli('flowbite.mjs', ['--root', good])).toBe(0);
    expect(cli('flowbite.mjs', ['--root', bad])).toBe(1);
    expect(cli('local-only.mjs', ['--root', good])).toBe(0);
    expect(cli('local-only.mjs', ['--root', bad])).toBe(1);
    const none = join(good, 'none.txt');
    expect(cli('nda.mjs', ['--root', good, '--list', none], { NDA_DENYLIST: '' })).toBe(12);
    // No repository to fetch from: the publication gate cannot tell, and says so.
    expect(cli('published.mjs', [], { GIT_DIR: join(good, 'no-git') })).toBe(12);
    expect(cli('claims.mjs', ['--root', good])).toBe(0);
    const boast = tree({ 'src/landing/story.ts': "const a = 'Přesnost 97 %';\n" });
    expect(cli('claims.mjs', ['--root', boast])).toBe(1);
    expect(cli('run.mjs', ['--ci'])).toBe(0);
  });
});

describe('claims gate (plan issue I014)', () => {
  it('holds for the landing as it is: no figure without its sample', () => {
    quiet();
    expect(claims(process.cwd())).toEqual([]);
    expect(claimsMain([])).toBe(0);
    expect(claimFiles(process.cwd())).toContain('src/landing/story.ts');
    expect(claimFiles(process.cwd())).not.toContain('src/landing/p5-modules.d.ts');
  });

  it('refuses an accuracy figure or a typed percentage without a sample size', () => {
    const root = tree({
      'src/landing/story.ts': [
        "const a = 'Přesnost rozpoznávání 97 %';",
        "const b = `recall ${r}`;",
        '', '', '', '', '',
        "const c = ('Kliky počítá ve 100 procentech ' + when(x));",
        "// A comment may say 99 % accuracy: it never reaches the page.", "f('x', 'y', 'z');", '', '',
        "const d = `zápěstí blíž než ${num(R * 100)} % délky paže`;",
        "const e = 'Přesnost 97 % (n = 300 označených opakování)';",
        "const f = `Záchyt ${p}`;", '', '', '',
        "const g = 'Shoda 90 %'", "const h = 'na 42 lidí'",
      ].join('\n'),
      'index.html': '<p>Accuracy 99%</p>',
      'dist/index.html': '<p>60 % délky paže</p><p>Spolehlivost 0,9</p>',
    });
    const found = claims(root);
    expect(found.map((f) => `${f.path}:${f.line}: ${f.message}`)).toEqual([
      'src/landing/story.ts:1: an accuracy figure without a stated sample size',
      'src/landing/story.ts:2: an accuracy figure without a stated sample size',
      'src/landing/story.ts:8: a percentage without a stated sample size',
      'index.html:1: an accuracy figure without a stated sample size',
      'dist/index.html:1: an accuracy figure without a stated sample size',
    ]);
    quiet();
    expect(claimsMain(['--root', root])).toBe(1);
  });

  it('refuses the ways around it the review of PR #27 found', () => {
    const why = (path: string, text: string) => claimScan(path, text).map((f) => f.message);
    const refused = ['an accuracy figure without a stated sample size'];
    // The figure on the next source line, joined or as the next property.
    expect(why('a.ts', "const a = 'Přesnost na lidech je '\n  + '97 ze sta';")).toEqual(refused);
    expect(why('a.ts', "const a = { label: 'Přesnost',\n  value: `${p}` };")).toEqual(refused);
    // A count of something else next to it is no sample.
    expect(why('a.ts', "const a = ['Přesnost 97 %', '6 kliků v sérii'];")).toEqual(refused);
    expect(why('dist/a.html', '<p>Přesnost 97 %</p><p>6 kliků v sérii</p>')).toEqual(refused);
    // A label and its value in two elements, in either order.
    expect(why('dist/a.html', '<dt>Přesnost</dt><dd>97 %</dd>')).toEqual(refused);
    expect(why('dist/a.html', '<dd>97 %</dd><dt>Přesnost</dt>')).toEqual(refused);
    // Text only a crawler or a screen reader gets.
    for (const a of ['content', 'alt', 'title', 'aria-label']) {
      expect(why('dist/a.html', `<meta ${a}="Přesnost 97 %">`), a).toEqual(refused);
    }
    expect(why('dist/a.html', "<img alt='Přesnost 97 %'><img alt=''>")).toEqual(refused);
    expect(why('dist/a.html', '<dt>Přesnost</dt><dd>291 z n = 300</dd>')).toEqual([]);
  });

  it('reads source by string expression and built pages by text node', () => {
    expect(units('a.ts', "import x from 'x';\n// y\nf(('a' + b) + `c${ok ? 'd' : ''}`);\n'w';"))
      .toEqual([{ text: 'a${…}c${…}', line: 3 }, { text: 'd', line: 3 }, { text: 'w', line: 4 }]);
    expect(units('a.html', '<p>a</p>\n<p>\nb</p>')).toEqual([
      { text: 'a', line: 1 }, { text: 'b', line: 2 },
    ]);
    expect(claimOf('m.accuracy ${x}')).toBeNull();
    expect(claimOf('accuracyBody: 1')).toBeNull();
    expect(claimOf('tests/unit/accuracy.test.ts · tests/unit/viz3d.test.ts')).toBeNull();
    expect(claimOf('přesnosti ${x}')).toBe('an accuracy figure');
    expect(claimOf('F1 0,8')).toBe('an accuracy figure');
    expect(claimOf('60 % délky', true)).toBeNull();
    expect(claimOf('přesnost na lidech neuvádíme')).toBeNull();
    expect(claimScan('a.ts', '[`recall ${r}`, `n = ${n}`]')).toEqual([]);
    expect(claimScan('a.ts', '[`recall ${r}`, `${n} lidí`]')).toHaveLength(1);
  });
});

describe('gate plumbing', () => {
  it('runs commands, walks trees and reports', () => {
    expect(shell(process.cwd())(['node', '-e', 'process.stdout.write("x")']))
      .toEqual({ status: 0, stdout: 'x' });
    // More than spawnSync's default buffer of 1 MiB: a long branch's `git log -p`.
    expect(shell(process.cwd())(['node', '-e', 'process.stdout.write("x".repeat(3 << 20))'])
      .stdout).toHaveLength(3 << 20);
    const root = tree({ 'a/b.ts': '', 'node_modules/x.ts': '', 'c.md': '' });
    expect(walk(root, '', (f: string) => f.endsWith('.ts'))).toEqual(['a/b.ts']);
    expect(walk(root, 'missing', () => true)).toEqual([]);
    quiet();
    expect(report('x', [], 'fine')).toBe(0);
    const two = [{ path: 'p', line: 3, message: 'm' }, { path: 'q', message: 'n' }];
    expect(report('x', two, 'fine')).toBe(1);
  });

  it('runs every offline gate and returns the first failure', () => {
    const ok = () => 0;
    const rest = { flowbite: ok, head: ok, mobileFirst: ok, claims: ok, i18n: ok, semver: ok,
      sections: ok, existence: ok };
    const seen: string[][] = [];
    const nd = (argv: string[]) => {
      seen.push(argv);
      return 12;
    };
    const record = (a: string[]) => (seen.push(a), 0);
    expect(runAll(['--ci'], { ...rest, localOnly: ok, nda: record })).toBe(0);
    expect(seen[0]).toEqual(['--optional']);
    expect(runAll([], { ...rest, localOnly: () => 1, nda: nd })).toBe(1);
    expect(seen[1]).toEqual([]);
  });
});
