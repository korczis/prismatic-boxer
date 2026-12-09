import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain ESM script, no type declarations
import * as gate from '../../scripts/content.mjs';
// @ts-expect-error -- see above
import { contentRegions, REPORTS, scriptsRegion } from '../../scripts/readme/content.mjs';
import {
  EXERCISE_FILES, exercise, THRESHOLD_FILES, threshold, thresholds,
} from '../../src/content';

// The gate of the content tree (ADR 0012, rule project.content-per-file): what it accepts, and
// every way a definition could leave its file that it must refuse.

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A copy of the tree and its derived files, changed by `edits` ({path: text, null deletes}). */
function tree(edits: Record<string, string | null> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'boxer-content-'));
  dirs.push(root);
  for (const p of ['content', ...Object.keys(gate.derived(gate.loadContent()))]) {
    cpSync(p, join(root, p), { recursive: true });
  }
  for (const [p, text] of Object.entries(edits)) {
    if (text === null) rmSync(join(root, p), { recursive: true });
    else {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), text);
    }
  }
  return root;
}

function run(root: string, ...argv: string[]): { code: number; said: string } {
  const lines: string[] = [];
  const say = (l: string) => lines.push(l);
  return { code: gate.main(argv, root, { log: say, error: say }), said: lines.join('\n') };
}

const JSON_PATH = 'content/exercises/pushups.json';
const RHAI = 'content/exercises/pushups.rhai';
const script = readFileSync(RHAI, 'utf8');
const face = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
const faceWith = (o: object) => JSON.stringify({ ...face, ...o });
const UP = 'content/thresholds/PUSHUP_UP.json';
const up = JSON.parse(readFileSync(UP, 'utf8'));

describe('the content gate', () => {
  it('accepts the tree as committed, and lists it', () => {
    expect(run(process.cwd(), '--check')).toMatchObject({ code: 0 });
    const { code, said } = run(tree());
    expect(code).toBe(0);
    expect(said).toContain('PUSHUP_UP = 150 deg  content/thresholds/PUSHUP_UP.json:4');
    expect(said).toContain('pushups  content/exercises/pushups.rhai');
  });

  it.each<[string, Record<string, string | null>, string]>([
    ['a missing tree', { content: null }, 'content/ is missing'],
    ['a file outside a kind', { 'content/extra.json': '{}' }, 'content/extra.json: not a kind'],
    ['a missing schema', { 'content/schema/threshold.schema.json': null },
      'schema.json is missing'],
    ['a file that is no definition', { 'content/thresholds/a.txt': '' }, 'not a definition'],
    ['broken JSON', { [UP]: '{' }, UP],
    ['an unknown key', { [UP]: JSON.stringify({ ...up, note: 1 }) }, 'unknown key note'],
    ['a name that is not the file', { [UP]: JSON.stringify({ ...up, name: 'OTHER' }) },
      'must equal the file name'],
    ['a value of the wrong type', { [UP]: JSON.stringify({ ...up, value: '150' }) },
      'string, expected number'],
    ['a missing threshold file', { [UP]: null }, 'no content/thresholds/PUSHUP_UP.json'],
    ['an interface without its script', { [RHAI]: null }, `no script ${RHAI}`],
    ['a script without its interface', { [JSON_PATH]: null }, 'no interface pushups.json'],
    ['a number in a script', { [RHAI]: script.replace('>= PUSHUP_UP', '>= 151.5') },
      'the number 151.5 belongs in a threshold file'],
    ['a constant not declared', { [RHAI]: `${script}\nema = OTHER;` }, 'OTHER is not in constants'],
    ['a variable not declared', { [RHAI]: `${script}\nother = t;` }, 'other is not declared'],
    ['a local variable', { [RHAI]: `${script}\nlet ema = t;` }, 'let is not allowed'],
    ['an unknown call', { [RHAI]: `${script}\nprint(t);` }, 'print() is no host function'],
    ['an unknown name', { [RHAI]: `${script}\nname_fault("tired");` }, '"tired" is not declared'],
    ['an unused signal', { [JSON_PATH]: faceWith({ signals: [...face.signals, 'knee'] }) },
      'knee is declared and never used'],
    ['an unused fault', { [JSON_PATH]: faceWith({ faults: [...face.faults, 'tired'] }) },
      '"tired" is declared and never used'],
    ['state of a bad name', { [JSON_PATH]: faceWith({ state: { ...face.state, Bad: 0 } }) },
      'Bad is not a camelCase name'],
    ['state that is a signal', { [JSON_PATH]: faceWith({ state: { ...face.state, tilt: 0 } }) },
      'tilt is also a signal'],
    ['state of no phase', { [JSON_PATH]: faceWith({ state: { ...face.state, phase: 'lying' } }) },
      'lying is not a phase'],
    ['a hand edit of the Rust table', { [gate.RUST_OUT]: '// mine' }, `${gate.RUST_OUT}: stale`],
    ['a missing app table', { [gate.TS_OUT]: null }, `${gate.TS_OUT}: stale`],
    ['a changed number not derived', { [UP]: JSON.stringify({ ...up, value: 151 }) },
      `${gate.RUST_OUT}: stale`],
  ])('refuses %s', (_, edits, message) => {
    const { code, said } = run(tree(edits), '--check');
    expect(code).toBe(1);
    expect(said).toContain(message);
  });

  const windowed = (windows: object, more: string) => ({
    [JSON_PATH]: faceWith({ windows }), [RHAI]: `${script}\n${more}`,
  });
  const KEPT = 'keep("bottom", "t", t, "knee", ema);';
  it.each<[string, Record<string, string | null>, string]>([
    ['a window not declared', { [RHAI]: `${script}\nkeep("bottom", "t", t);` },
      'window "bottom" is not declared'],
    ['a window named by an expression', windowed({ bottom: ['t'] }, `${KEPT}\nkeep(phase, t);`),
      'keep() names its window by a string'],
    ['a row without a column', windowed({ bottom: ['t', 'knee'] }, 'keep("bottom", "t", t);'),
      'keep("bottom") misses the column "knee"'],
    ['a column the window has not', windowed({ bottom: ['t', 'knee'] },
      'keep("bottom", "t", t, "knee", ema, "hip", t);'), 'window "bottom" has no column "hip"'],
    ['a column twice', windowed({ bottom: ['t', 'knee'] }, 'keep("bottom", "t", t, "t", t);'),
      'keep("bottom") names "t" twice'],
    ['a column named by an expression', windowed({ bottom: ['t', 'knee'] },
      'keep("bottom", phase, t, "knee", ema);'), 'keep("bottom") names each column by a string'],
    ['a column without its value', windowed({ bottom: ['t', 'knee'] },
      'keep("bottom", "t", t, "knee");'), 'keep("bottom") pairs every column with a value'],
    ['a window never kept', windowed({ bottom: ['t'] }, 'ema = rows("bottom");'),
      'window "bottom" is declared and never kept'],
    ['a read of no column', windowed({ bottom: ['t', 'knee'] },
      `${KEPT}\nema = quantile_where("bottom", "knee", "hip", ema, PUSHUP_UP);`),
    'quantile_where("bottom") names no column of the window at argument 3'],
    ['a read with too few arguments', windowed({ bottom: ['t', 'knee'] },
      `${KEPT}\nema = first("bottom");`), 'first("bottom") takes 2 arguments'],
    ['too many windows', windowed(Object.fromEntries(['a', 'b', 'c', 'd', 'e']
      .map((w) => [w, ['t']])), ['a', 'b', 'c', 'd', 'e'].map((w) => `keep("${w}", "t", t);`)
      .join('\n')), '/windows: more than 4'],
    ['a window of a bad name', windowed({ Bad: ['t'] }, 'keep("Bad", "t", t);'),
      'Bad is not a camelCase name'],
  ])('refuses %s', (_, edits, message) => {
    const { code, said } = run(tree(edits), '--check');
    expect(code).toBe(1);
    expect(said).toContain(message);
  });

  it('derives the windows a script keeps rows in', () => {
    const root = tree(windowed({ bottom: ['t', 'knee'] }, `${KEPT}\nif rows("bottom") > 1 {
    ema = quantile("bottom", "knee", PUSHUP_UP) + first("bottom", "t");
    ema = quantile_where("bottom", "knee", "t", t, PUSHUP_UP);
    forget_before("bottom", t);
} else { forget("bottom"); }`));
    expect(run(root, '--write').code).toBe(0);
    expect(run(root, '--check')).toMatchObject({ code: 0 });
    expect(readFileSync(join(root, gate.RUST_OUT), 'utf8'))
      .toContain('windows: &[("bottom", &["t", "knee"])],');
    expect(gate.windowCalls('keep("w", "a", f(x, (y)), "b", "c,d") // keep("no")'))
      .toEqual([{ fn: 'keep', args: ['"w"', '"a"', 'f(x, (y))', '"b"', '"c,d"'] }]);
  });

  it('writes the derived files from the tree', () => {
    const root = tree({ [UP]: JSON.stringify({ ...up, value: 151.5 }), [gate.TS_OUT]: null });
    expect(run(root, '--write').code).toBe(0);
    expect(run(root, '--check').code).toBe(0);
    expect(readFileSync(join(root, gate.RUST_OUT), 'utf8')).toContain('("PUSHUP_UP", 151.5)');
  });

  it('checks every keyword of its schema subset', () => {
    const say = (schema: object, value: unknown) => gate.validate(schema, value).join('; ');
    expect(say({ format: 'x' }, 1)).toContain('keyword format unsupported');
    expect(say({ const: 1 }, 2)).toContain('must be 1');
    expect(say({ enum: ['a'] }, 'b')).toContain('none of a');
    expect(say({ pattern: '^a' }, 'b')).toContain('does not match');
    expect(say({ minLength: 2 }, 'b')).toContain('shorter than 2');
    expect(say({}, Infinity)).toContain('not finite');
    expect(say({ minimum: 1 }, 0)).toContain('below 1');
    expect(say({ maximum: 1 }, 2)).toContain('above 1');
    expect(say({ exclusiveMinimum: 1 }, 1)).toContain('not above 1');
    expect(say({ minItems: 1 }, [])).toContain('fewer than 1');
    expect(say({ maxItems: 1 }, [1, 2])).toContain('more than 1');
    expect(say({ uniqueItems: true }, [1, 1])).toContain('repeat');
    expect(say({ items: { type: 'string' } }, [1])).toContain('/0: number');
    expect(say({ required: ['a'] }, {})).toContain('a is missing');
    expect(say({ additionalProperties: { type: 'string' } }, { a: null })).toContain('/a: null');
  });
});

describe('definitions in the app', () => {
  it('are looked up by name, and an unknown name throws', () => {
    expect(threshold('PUSHUP_UP')).toBe(THRESHOLD_FILES.PUSHUP_UP.value);
    expect(thresholds(['PUSHUP_DOWN'] as const)).toEqual({ PUSHUP_DOWN: 100 });
    expect(exercise('pushups')).toBe(EXERCISE_FILES.pushups);
    expect(() => threshold('NOPE')).toThrow('content/thresholds/NOPE.json');
    expect(() => exercise('nope')).toThrow('content/exercises/nope.json');
  });
});

describe('definitions in the docs', () => {
  it('lists every definition with its file, and the measured kernel', () => {
    const { thresholds: all, exercises } = gate.loadContent();
    const regions = contentRegions({ exercises,
      thresholds: [{ ...all[0], usedBy: ['pushups'] }, { ...all[1], usedBy: [] }] });
    expect(regions.exercises).toContain('(../content/exercises/pushups.rhai)');
    expect(regions.thresholds).toContain(`(../${all[0].path}#L4)`);
    expect(regions.thresholds).toContain('| — |');
    expect(Object.keys(REPORTS)).toEqual(gate.HOST_FUNCTIONS);
    const { show, ...rest } = REPORTS;
    delete REPORTS.show;
    expect(() => contentRegions({ exercises, thresholds: [] })).toThrow('host function show');
    Object.assign(REPORTS, rest, { show });
    expect(scriptsRegion({ date: '2026-12-07', run: 7, raw: 1234567, gzip: 10, brotli: 9,
      compileMs: 3, frames: 45000, p50: 1, p95: 2, p99: 3 })).toContain('1 234 567 bytes');
  });
});
