// New code is tested: every line a change adds or modifies in src/** must have run under the
// tests (the Vitest unit suite or the Playwright end-to-end suite), or say why it cannot.
//
// Inputs (Istanbul JSON, a line covered by either counts):
//   coverage/unit/coverage-final.json   Vitest, v8 provider (yarn test --coverage)
//   coverage/e2e/coverage-final.json    Playwright V8 coverage through source maps
//                                       (COVERAGE=1 yarn test:e2e, tests/e2e/fixtures.ts)
//
// CI runs the end-to-end suite in shards (.github/workflows/ci.yml), each with its own report:
// `--e2e <dir>` reads the coverage-final.json of every subdirectory of <dir>, one per shard, and
// a line any shard ran counts. A shard names itself in a `shard.txt` beside its report (`2/5`);
// when one does, every shard of 1..N must be there exactly once, or the gate fails (exit 2).
//
// The change is `git diff -U0 <base>` over src/: base = COVERAGE_BASE when it names a commit
// (CI: the push's `before`, or the pull request's base), else the merge base with origin/main,
// else HEAD^ (working-tree changes included); on a root commit every line of every src file.
// Untracked src files count whole. Only executable lines count: a line where a statement of
// either report starts. Comments, blank lines and type-only code never count.
//
// The two converters do not always agree where a statement starts: the unit one makes the body
// of an arrow written on the line after it a statement, and the e2e one, reading the minified
// bundle back through its source map, may put a declaration a line lower. A line that a suite
// which ran the file has no record of is judged by that suite's narrowest statement, function or
// branch range around it; every line credited that way is listed in every run.
//
// A line that cannot run under the tests says why, on itself or alone on the line above:
//   // untested: <reason>
// and a block between `// untested-begin: <reason>` and `// untested-end`. Every exemption is
// listed in every run; a marker without a reason fails the gate.
//
//   node scripts/coverage.mjs [--unit <file>] [--e2e <file|dir>]... [--no-e2e]
//   node scripts/coverage.mjs --self-test     proves the gate refuses an uncovered line
//
// Exit: 0 clean, 1 an uncovered changed line or a bad marker, 2 bad input (missing report).
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT = process.env.COVERAGE_ROOT || join(dirname(SELF), '..');
const JUDGED = /^src\/.+\.ts$/;
const SKIP = /\.d\.ts$/;

function git(args, quiet = true) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) {
    if (!quiet) process.stderr.write(r.stderr);
    return null;
  }
  return r.stdout;
}

const isCommit = (ref) => ref && git(['cat-file', '-e', `${ref}^{commit}`]) !== null;

/** The commit the change is measured from, or null when every line is new. */
function base() {
  const env = process.env.COVERAGE_BASE;
  if (env && !/^0+$/.test(env) && isCommit(env)) return env;
  const head = (git(['rev-parse', 'HEAD']) || '').trim();
  const mb = (git(['merge-base', 'origin/main', 'HEAD']) || '').trim();
  if (mb && mb !== head) return mb;
  return isCommit('HEAD^') ? 'HEAD^' : null;
}

const lineCount = (file) => readFileSync(join(ROOT, file), 'utf8').split('\n').length;

/** file -> Set of changed line numbers (1-based), src/**.ts only. */
function changedLines() {
  const from = base();
  const out = new Map();
  const add = (file, lines) => {
    if (!JUDGED.test(file) || SKIP.test(file) || !existsSync(join(ROOT, file))) return;
    const set = out.get(file) ?? new Set();
    for (const l of lines) set.add(l);
    out.set(file, set);
  };
  const all = (file) => add(file, Array.from({ length: lineCount(file) }, (_, i) => i + 1));
  if (from === null) {
    for (const f of (git(['ls-files', 'src']) || '').split('\n').filter(Boolean)) all(f);
  } else {
    const diff = git(['diff', '-U0', '--no-color', '--no-ext-diff', from, '--', 'src'], false);
    if (diff === null) fail(2, `git diff ${from} failed`);
    let file = null;
    for (const line of diff.split('\n')) {
      if (line.startsWith('+++ ')) {
        file = line === '+++ /dev/null' ? null : line.slice(6);
        continue;
      }
      const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (m && file) {
        const start = Number(m[1]);
        const n = m[2] === undefined ? 1 : Number(m[2]);
        add(file, Array.from({ length: n }, (_, i) => start + i));
      }
    }
  }
  const untracked = git(['ls-files', '--others', '--exclude-standard', 'src']) || '';
  for (const f of untracked.split('\n').filter(Boolean)) all(f);
  return { from, files: out };
}

/** Repository-relative path of a coverage key (absolute, ./-prefixed or source-map style). */
function normalise(key) {
  const k = key.replace(/\\/g, '/').replace(/^file:\/\//, '');
  if (isAbsolute(k)) return relative(ROOT, k).replace(/\\/g, '/');
  const i = k.indexOf('src/');
  return i >= 0 ? k.slice(i) : k.replace(/^\.\//, '');
}

/**
 * Merges the reports: file -> { exec: Set, hit: Set } of executable and executed lines. A report
 * with an lcov.info beside it is read line by line from its DA records (exact: V8 marks every
 * line a range it never ran covers); otherwise the Istanbul JSON's statement start lines count.
 * Statement starts alone misjudge V8 data mapped through source maps, whose statements are coarse
 * (a function spanning 60 lines is one statement), so the e2e and unit reports both write lcov.
 */
function loadCoverage(paths) {
  const perReport = paths.map((p) => readReport(p));
  // A suite that never loaded a file (every line 0) only says that it did not run it; which
  // lines are executable is then the word of the suites that did. A file no suite loaded keeps
  // every suite's lines, so all of them are refused.
  const lines = new Map();
  const files = new Set(perReport.flatMap((r) => [...r.keys()]));
  for (const file of files) {
    const seen = perReport.map((r) => r.get(file)).filter(Boolean);
    const ran = seen.filter((e) => e.hit.size > 0);
    const merged = { exec: new Set(), hit: new Set(), byRange: new Set() };
    for (const e of ran.length ? ran : seen) {
      for (const n of e.exec) merged.exec.add(n);
      for (const n of e.hit) merged.hit.add(n);
    }
    for (const n of merged.exec) {
      if (merged.hit.has(n)) continue;
      if (ran.some((e) => !e.exec.has(n) && narrowest(e.ranges, n)?.count > 0)) {
        merged.hit.add(n);
        merged.byRange.add(n);
      }
    }
    lines.set(file, merged);
  }
  return lines;
}

/** The narrowest of `ranges` that spans line `n` (of two as wide, the one that ran more). */
function narrowest(ranges, n) {
  const width = (r) => (r.to.line - r.from.line) * 1e6 + (r.to.column - r.from.column);
  let best;
  for (const r of ranges) {
    if (r.from.line > n || r.to.line < n) continue;
    const d = best ? width(r) - width(best) : -1;
    if (d < 0 || (d === 0 && r.count > best.count)) best = r;
  }
  return best;
}

/** The statement, function and branch ranges of an Istanbul file entry, with their counts. */
function rangesOf(cov) {
  const out = [];
  const add = (loc, count) => {
    if (!loc?.start?.line || !loc?.end?.line) return;
    out.push({
      from: { line: loc.start.line, column: loc.start.column ?? 0 },
      to: { line: loc.end.line, column: loc.end.column ?? Infinity },
      count: count ?? 0,
    });
  };
  for (const [id, loc] of Object.entries(cov.statementMap || {})) add(loc, cov.s?.[id]);
  for (const [id, fn] of Object.entries(cov.fnMap || {})) add(fn.loc, cov.f?.[id]);
  for (const [id, branch] of Object.entries(cov.branchMap || {})) {
    branch.locations?.forEach((loc, i) => add(loc, cov.b?.[id]?.[i]));
  }
  return out;
}

/** One report: file -> { exec, hit, ranges }: line sets from its lcov.info when present, else
 *  from its Istanbul JSON, and the JSON's ranges in either case. */
function readReport(p) {
  const lines = new Map();
  const entryOf = (file) => {
    const entry = lines.get(file) ?? { exec: new Set(), hit: new Set(), ranges: [] };
    lines.set(file, entry);
    return entry;
  };
  let data;
  try {
    data = JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    fail(2, `cannot read coverage report ${p}: ${e.message}`);
  }
  for (const [key, cov] of Object.entries(data)) {
    entryOf(normalise(cov.path || key)).ranges = rangesOf(cov);
  }
  const lcov = join(dirname(p), 'lcov.info');
  if (existsSync(lcov)) {
    // A function's declaration line runs when the function is called: FN names its line,
    // FNDA its calls. (Istanbul lists no DA for a declaration line; V8 does, so a function
    // that one suite ran and the other did not would otherwise look unrun.)
    let entry = null;
    let fnLine = new Map();
    for (const raw of readFileSync(lcov, 'utf8').split('\n')) {
      const line = raw.trim();
      if (line.startsWith('SF:')) {
        entry = entryOf(normalise(line.slice(3)));
        fnLine = new Map();
      } else if (!entry) continue;
      else if (line.startsWith('DA:')) {
        const [n, count] = line.slice(3).split(',').map(Number);
        entry.exec.add(n);
        if (count > 0) entry.hit.add(n);
      } else if (line.startsWith('FN:')) {
        const [n, name] = line.slice(3).split(/,(.*)/s);
        fnLine.set(name, Number(n));
      } else if (line.startsWith('FNDA:')) {
        const [count, name] = line.slice(5).split(/,(.*)/s);
        if (Number(count) > 0 && fnLine.has(name)) entry.hit.add(fnLine.get(name));
      }
    }
    return lines;
  }
  for (const [key, cov] of Object.entries(data)) {
    const entry = entryOf(normalise(cov.path || key));
    for (const [id, loc] of Object.entries(cov.statementMap || {})) {
      const line = loc.start.line;
      entry.exec.add(line);
      if ((cov.s?.[id] ?? 0) > 0) entry.hit.add(line);
    }
  }
  return lines;
}

/** Exempted lines with their reasons, and markers that give no reason. */
function exemptions(file) {
  const src = readFileSync(join(ROOT, file), 'utf8').split('\n');
  const exempt = new Map();
  const bad = [];
  let block = null;
  src.forEach((text, i) => {
    const n = i + 1;
    const begin = /\/\/\s*untested-begin\b:?\s*(.*)$/.exec(text);
    const end = /\/\/\s*untested-end\b/.test(text);
    const one = !begin && /\/\/\s*untested\b(?!-):?\s*(.*)$/.exec(text);
    if (begin) {
      if (!begin[1].trim()) bad.push(n);
      block = { reason: begin[1].trim() || '(no reason)', from: n };
      return;
    }
    if (end) {
      block = null;
      return;
    }
    if (block) exempt.set(n, block.reason);
    if (one) {
      const reason = one[1].trim();
      if (!reason) bad.push(n);
      const alone = text.trim().startsWith('//');
      exempt.set(alone ? n + 1 : n, reason || '(no reason)');
    }
  });
  if (block) bad.push(block.from);
  return { exempt, bad };
}

function fail(code, message) {
  process.stderr.write(`coverage: ${message}\n`);
  process.exit(code);
}

/**
 * The reports an `--e2e` path names: the file itself, or for a directory the coverage-final.json
 * of each subdirectory (one per shard), which must all be there when the shards name themselves.
 */
function e2eReports(path) {
  if (!existsSync(path) || !statSync(path).isDirectory()) return [path];
  const dirs = readdirSync(path, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => join(path, d.name))
    .sort();
  const reports = dirs.map((d) => join(d, 'coverage-final.json')).filter((f) => existsSync(f));
  if (!reports.length) fail(2, `no shard's coverage-final.json under ${path}`);
  if (reports.length !== dirs.length) {
    fail(2, `a shard under ${path} has no coverage-final.json`);
  }
  const named = dirs.map((d) => join(d, 'shard.txt')).filter((f) => existsSync(f));
  if (named.length) {
    const shards = named.map((f) => /^(\d+)\/(\d+)$/.exec(readFileSync(f, 'utf8').trim()));
    if (named.length !== dirs.length || shards.some((m) => !m)) {
      fail(2, `every shard under ${path} must name itself i/N in its shard.txt`);
    }
    const total = Number(shards[0][2]);
    const have = new Set(shards.map((m) => Number(m[1])));
    const complete = shards.every((m) => Number(m[2]) === total) && have.size === shards.length
      && shards.length === total && [...have].every((i) => i >= 1 && i <= total);
    if (!complete) {
      fail(2, `the shards under ${path} are not 1..${total} once each: `
        + shards.map((m) => m[0]).join(', '));
    }
  }
  return reports;
}

function run(argv) {
  const arg = (name, fallback) => {
    const i = argv.lastIndexOf(name);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  const unit = arg('--unit', join(ROOT, 'coverage/unit/coverage-final.json'));
  const e2eArgs = argv.flatMap((a, i) => (a === '--e2e' ? [argv[i + 1]] : []));
  const e2e = e2eArgs.length ? e2eArgs : [join(ROOT, 'coverage/e2e/coverage-final.json')];
  const reports = [unit, ...(argv.includes('--no-e2e') ? [] : e2e.flatMap(e2eReports))];
  for (const r of reports) if (!existsSync(r)) fail(2, `missing coverage report ${r}`);

  const cov = loadCoverage(reports);
  const { from, files } = changedLines();
  let uncovered = 0;
  let badMarkers = 0;
  const listed = [];
  const byRange = [];
  const report = [];
  for (const [file, changed] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    const c = cov.get(file);
    const { exempt, bad } = exemptions(file);
    for (const n of bad) report.push(`  ${file}:${n} untested marker without a reason`);
    badMarkers += bad.length;
    for (const [n, reason] of exempt) if (changed.has(n)) listed.push(`  ${file}:${n} ${reason}`);
    if (!c) {
      report.push(`  ${file}: in no coverage report (is it under coverage.include?)`);
      uncovered += changed.size;
      continue;
    }
    for (const n of changed) if (c.byRange?.has(n)) byRange.push(`  ${file}:${n}`);
    const missed = [...changed]
      .filter((n) => c.exec.has(n) && !c.hit.has(n) && !exempt.has(n))
      .sort((a, b) => a - b);
    if (missed.length) report.push(`  ${file}: lines ${ranges(missed)}`);
    uncovered += missed.length;
  }
  const judged = [...files.values()].reduce((s, x) => s + x.size, 0);
  console.log(
    `coverage: ${files.size} changed file(s), ${judged} changed line(s)`
      + ` since ${from ?? 'the root'}; reports: ${reports.map((r) => relative(ROOT, r) || r).join(', ')}`,
  );
  console.log(`coverage: ${listed.length} exemption(s)${listed.length ? ':' : ''}`);
  for (const l of listed) console.log(l);
  console.log(`coverage: ${byRange.length} line(s) judged by the narrowest range around them`
    + ` (a suite that ran the file has no record of the line)${byRange.length ? ':' : ''}`);
  for (const l of byRange) console.log(l);
  if (uncovered || badMarkers) {
    console.log(`coverage: REFUSED, ${uncovered} changed line(s) no test ran:`);
    for (const l of report) console.log(l);
    process.exit(1);
  }
  console.log('coverage: every changed executable line ran under the tests');
}

function ranges(ns) {
  const out = [];
  for (let i = 0; i < ns.length; i++) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
    out.push(i === j ? `${ns[i]}` : `${ns[i]}-${ns[j]}`);
    i = j;
  }
  return out.join(', ');
}

/** Proves the gate on a throwaway repository: it refuses, accepts an exemption, rejects a bare
 *  marker and a missing report. */
function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'boxer-coverage-'));
  const sh = (args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  try {
    sh(['init', '-q', '-b', 'main']);
    sh(['config', 'user.email', 'self-test@example.invalid']);
    sh(['config', 'user.name', 'self-test']);
    mkdirSync(join(dir, 'src'));
    const write = (code) => writeFileSync(join(dir, 'src/a.ts'), code);
    write('export const a = 1;\nexport const b = 2;\nexport const c = 3;\n');
    sh(['add', '-A']);
    sh(['commit', '-qm', 'root']);
    const cov = join(dir, 'unit.json');
    writeFileSync(cov, JSON.stringify({
      [join(dir, 'src/a.ts')]: {
        path: join(dir, 'src/a.ts'),
        statementMap: {
          0: { start: { line: 1, column: 0 }, end: { line: 1, column: 19 } },
          1: { start: { line: 2, column: 0 }, end: { line: 2, column: 19 } },
          2: { start: { line: 3, column: 0 }, end: { line: 3, column: 19 } },
        },
        s: { 0: 1, 1: 0, 2: 1 },
      },
    }));
    const gate = (extra = []) => spawnSync(
      process.execPath,
      [SELF, '--unit', cov, '--no-e2e', ...extra],
      { env: { ...process.env, COVERAGE_ROOT: dir, COVERAGE_BASE: '' }, encoding: 'utf8' },
    ).status;
    const checks = [];
    const expect = (name, got, want) => checks.push({ name, ok: got === want, got, want });
    expect('refuses an uncovered line', gate(), 1);
    write('export const a = 1;\nexport const b = 2; // untested: self-test\nexport const c = 3;\n');
    expect('accepts an exempted line', gate(), 0);
    write('export const a = 1;\n// untested:\nexport const b = 2;\nexport const c = 3;\n');
    expect('rejects a marker without a reason', gate(), 1);
    expect('fails on a missing report', gate(['--unit', join(dir, 'none.json')]), 2);

    // Line data (lcov): each suite's report in its own directory, as Vitest and the e2e write.
    write('export const a = 1;\nexport const b = 2;\nexport const c = 3;\n');
    const lcov = (name, body, json = {}) => {
      mkdirSync(join(dir, name), { recursive: true });
      writeFileSync(join(dir, name, 'coverage-final.json'), JSON.stringify(json));
      writeFileSync(join(dir, name, 'lcov.info'), `SF:src/a.ts\n${body}end_of_record\n`);
      return join(dir, name, 'coverage-final.json');
    };
    const both = (u, e) => spawnSync(process.execPath, [SELF, '--unit', u, '--e2e', e], {
      env: { ...process.env, COVERAGE_ROOT: dir, COVERAGE_BASE: '' }, encoding: 'utf8',
    }).status;
    const unused = lcov('u0', 'DA:1,0\nDA:2,0\nDA:3,0\n');
    expect('refuses a line the suite that ran the file did not run',
      both(unused, lcov('e1', 'DA:1,4\nDA:2,0\nDA:3,4\n')), 1);
    expect('judges a file by the suites that loaded it',
      both(unused, lcov('e2', 'DA:1,4\nDA:3,4\n')), 0);
    expect('refuses a file no suite loaded', both(unused, lcov('e3', 'DA:1,0\nDA:3,0\n')), 1);
    expect('counts a called function\'s declaration line as run',
      both(lcov('u4', 'FN:1,f\nFNDA:2,f\nDA:2,2\nDA:3,2\n'), lcov('e4', 'DA:1,0\n')), 0);
    // The unit suite calls line 2 a statement of its own; the e2e suite, which ran the file, has
    // no record of line 2, only a function spanning it inside a statement spanning lines 1 to 3.
    const loaded = lcov('u5', 'DA:1,1\nDA:2,0\nDA:3,1\n');
    const around = (fnCount) => ({
      'src/a.ts': {
        path: 'src/a.ts',
        statementMap: { 0: { start: { line: 1, column: 0 }, end: { line: 3, column: 19 } } },
        s: { 0: 4 },
        fnMap: {
          0: { name: 'f', loc: { start: { line: 2, column: 2 }, end: { line: 2, column: 18 } } },
        },
        f: { 0: fnCount },
        branchMap: {},
        b: {},
      },
    });
    expect('credits a line one suite has no record of by its narrowest range that ran',
      both(loaded, lcov('e5', 'DA:1,4\nDA:3,4\n', around(4))), 0);
    expect('refuses that line when the narrowest range around it did not run',
      both(loaded, lcov('e6', 'DA:1,4\nDA:3,4\n', around(0))), 1);

    // The sharded suite (CI): each shard's report in a subdirectory, named in its shard.txt.
    const shards = (name, bodies, named = bodies.map((_, i) => `${i + 1}/${bodies.length}`)) => {
      bodies.forEach((body, i) => {
        const s = lcov(`${name}/s${i + 1}`, body);
        if (named[i]) writeFileSync(join(dirname(s), 'shard.txt'), `${named[i]}\n`);
      });
      return join(dir, name);
    };
    expect('credits a line one shard ran and the others did not',
      both(unused, shards('sh1', ['DA:1,4\nDA:2,0\nDA:3,4\n', 'DA:1,1\nDA:2,3\nDA:3,0\n'])), 0);
    expect('refuses a line no shard ran',
      both(unused, shards('sh2', ['DA:1,4\nDA:2,0\nDA:3,4\n', 'DA:1,1\nDA:2,0\nDA:3,0\n'])), 1);
    expect('fails when a shard of 1..N is missing',
      both(unused, shards('sh3', ['DA:1,4\nDA:2,4\nDA:3,4\n', 'DA:1,1\n'], ['1/3', '2/3'])), 2);
    expect('fails when a shard is there twice',
      both(unused, shards('sh4', ['DA:1,4\nDA:2,4\nDA:3,4\n', 'DA:1,1\n'], ['1/2', '1/2'])), 2);
    expect('fails when one shard does not name itself',
      both(unused, shards('sh5', ['DA:1,4\nDA:2,4\nDA:3,4\n', 'DA:1,1\n'], ['1/2', ''])), 2);
    mkdirSync(join(dir, 'sh6/s2'), { recursive: true });
    expect('fails when a shard has no report', both(unused, shards('sh6', ['DA:1,4\n'])), 2);
    mkdirSync(join(dir, 'sh7'));
    expect('fails on a directory without any shard', both(unused, join(dir, 'sh7')), 2);
    const twice = spawnSync(process.execPath, [SELF, '--unit', unused,
      '--e2e', lcov('f1', 'DA:1,4\nDA:2,0\nDA:3,4\n'), '--e2e', lcov('f2', 'DA:2,1\n')], {
      env: { ...process.env, COVERAGE_ROOT: dir, COVERAGE_BASE: '' }, encoding: 'utf8',
    }).status;
    expect('reads every --e2e it is given', twice, 0);
    for (const c of checks) {
      console.log(`self-test: ${c.ok ? 'ok  ' : 'FAIL'} ${c.name} (exit ${c.got}, want ${c.want})`);
    }
    if (checks.some((c) => !c.ok)) process.exit(1);
    console.log('self-test: the gate refuses what it must');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv.includes('--self-test')) selfTest();
else run(process.argv.slice(2));
