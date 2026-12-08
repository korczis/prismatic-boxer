import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BUDGET, ensureKernel, fetchKernel, measure, overBudget, sourceHash, staleKernel,
  // @ts-expect-error -- plain ESM script, no type declarations
} from '../../scripts/wasm.mjs';

// scripts/wasm.mjs without a Rust build: the hash that names a kernel's sources, the fetch of
// the kernel CI built from them, and the budget CI holds the shipped kernel to.

let root = '';
const put = (p: string, text: string) => {
  mkdirSync(dirname(join(root, p)), { recursive: true });
  writeFileSync(join(root, p), text);
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'boxer-wasm-'));
  put('crates/kernel/Cargo.toml', 'a');
  put('crates/kernel/Cargo.lock', 'b');
  put('crates/kernel/src/lib.rs', 'c');
  put('content/exercises/x.rhai', 'd');
  put('content/exercises/x.json', '{}');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A `gh` that lists `artifacts` and downloads a kernel of sources `carries`. */
const gh = (artifacts: object[], carries = sourceHash(root)) => (args: string[]) => {
  if (args[0] === 'api') return JSON.stringify({ artifacts });
  const dir = args[args.indexOf('--dir') + 1];
  writeFileSync(join(dir, 'boxer_kernel.wasm'), `kernel of run ${args[2]}`);
  writeFileSync(join(dir, 'source.txt'), `${carries}\n`);
  return '';
};
const artifact = (id: number, from = 1, expired = false) =>
  ({ expired, workflow_run: { id, repository_id: 1, head_repository_id: from } });

describe('the kernel without a Rust build', () => {
  it('is named by what it is compiled from, and by nothing else', () => {
    const before = sourceHash(root);
    put('content/exercises/x.json', '{"doc": "reworded"}');
    expect(sourceHash(root)).toBe(before);
    put('content/exercises/x.rhai', 'e');
    expect(sourceHash(root)).not.toBe(before);
  });

  it('is fetched from a run of this repository, never from a fork or an expired one', () => {
    expect(staleKernel(root)).toContain('is missing');
    const said: string[] = [];
    ensureKernel(root, gh([artifact(7, 2), artifact(8, 1, true), artifact(9)]),
      (l: string) => said.push(l));
    expect(said.join('\n')).toContain('from run 9');
    expect(readFileSync(join(root, 'public/wasm/boxer_kernel.wasm'), 'utf8')).toContain('run 9');
    expect(staleKernel(root)).toBeNull();
    ensureKernel(root, () => { throw new Error('a current kernel needs no gh'); });
    put('crates/kernel/src/lib.rs', 'changed');
    expect(staleKernel(root)).toContain('not from these');
    rmSync(join(root, 'public/wasm/source.txt'));
    expect(staleKernel(root)).toContain('sources unknown');
  });

  it('says what to do when CI holds none, and refuses one of other sources', () => {
    expect(() => ensureKernel(root, gh([artifact(7, 2)]), () => {}))
      .toThrow(/CI holds no kernel-.*push the branch[\s\S]*wasm\.mjs --fetch/);
    expect(() => fetchKernel(root, gh([artifact(9)], 'other'))).toThrow('does not carry');
    expect(existsSync(join(root, 'public/wasm'))).toBe(false);
  });

  it('prints its hash and checks itself from the command line', () => {
    const cli = (...args: string[]) => spawnSync('node', ['scripts/wasm.mjs', ...args],
      { encoding: 'utf8', env: { ...process.env, WASM_ROOT: root } });
    expect(cli('--hash').stdout.trim()).toBe(sourceHash(root));
    expect(cli('--check')).toMatchObject({ status: 1 });
    fetchKernel(root, gh([artifact(9)]));
    expect(cli('--check')).toMatchObject({ status: 0 });
  });
});

describe('the budget of the shipped kernel', () => {
  it('measures the kernel here', async () => {
    const now = await measure(readFileSync('public/wasm/boxer_kernel.wasm'),
      { frames: 300, warmup: 30, quality: 1 });
    expect(now.brotli).toBeLessThan(now.raw);
    expect(now.p50).toBeLessThanOrEqual(now.p95);
  });

  it('refuses growth and a slow frame', () => {
    const recorded = { raw: 1000 };
    expect(overBudget({ raw: 1000, p95: 5 }, recorded)).toEqual([]);
    expect(overBudget({ raw: 1051, p95: BUDGET.p95 + 1 }, recorded)).toHaveLength(2);
  });
});
