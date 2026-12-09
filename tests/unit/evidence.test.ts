import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOURCE_LIST } from '../../src/content/generated';

// The literature dossier (docs/evidence/forensic-biomechanics.md) marks every number it infers
// by simulation [I-sim]. Its two simulations are seeded and pure Python: rerun here, they must
// print what is committed beside them, and every [I-sim] number must be what they print.

const DOSSIER = readFileSync('docs/evidence/forensic-biomechanics.md', 'utf8');
const run = (script: string) =>
  execFileSync('python3', ['-I', `scripts/evidence/${script}.py`], { encoding: 'utf8' });
const committed = (name: string) => readFileSync(`scripts/evidence/${name}-output.txt`, 'utf8');

/** Section A of sim.py's output: per channel, pulse width and rate, the ratios it prints. */
interface Row { mean: number; p5: number; tErr: number; acc: number }
function sectionA(text: string): Record<string, Record<string, Row>> {
  const out: Record<string, Record<string, Row>> = {};
  let channel = '';
  for (const line of text.split('\n')) {
    if (line.startsWith('## A')) {
      channel = /image units/.test(line) ? 'image' : /metres/.test(line) ? 'metres' : 'raw';
    } else if (line.startsWith('## ')) channel = '';
    const m = /^\s*(\d+)\s+(\d+) \| ([\d.]+) ([\d.]+) \| [\d.]+ [\d.]+ \|\s+([\d.]+) \| ([\d.]+)/
      .exec(line);
    if (channel && m) {
      (out[channel] ??= {})[`${m[1]}@${m[2]}`] = { mean: Number(m[3]), p5: Number(m[4]),
        tErr: Number(m[5]), acc: Number(m[6]) };
    }
  }
  return out;
}

/** Whether `x` rounds to the decimal written as `text`. */
const roundsTo = (x: number, text: string) =>
  Math.abs(x - Number(text)) <= 0.5 * 10 ** -(text.split('.')[1]?.length ?? 0) + 1e-9;

describe('the dossier\'s simulations', () => {
  const sim = run('sim');
  const angle = run('sim_angle');
  const a = sectionA(sim);

  it('print, rerun, exactly what is committed', () => {
    expect(sim).toBe(committed('sim'));
    expect(angle).toBe(committed('sim-angle'));
  });

  it('give every cell of the dossier\'s peak-recovery table', () => {
    const rows = [...DOSSIER.matchAll(/^\| (\d+) ms[^|]*\|(.+)\|$/gm)];
    expect(rows.length).toBe(5);
    const rates = [15, 30, 60, 120, 240];
    for (const [, width, cells] of rows) {
      cells.split('|').map((c) => c.trim()).forEach((cell, i) => {
        const r = a.raw[`${width}@${rates[i]}`];
        const [mean, p5] = cell.split(' / ');
        expect(roundsTo(r.mean, mean), `${width} ms at ${rates[i]} fps: ${cell}`).toBe(true);
        if (p5) expect(roundsTo(r.p5, p5), `${width} ms at ${rates[i]} fps: ${cell}`).toBe(true);
      });
    }
  });

  it('give the acceleration, timing and One Euro numbers the dossier quotes', () => {
    // Peak acceleration reads 0.47 (80 ms) to 0.60 (100 ms) at 30 fps.
    expect(roundsTo(a.raw['80@30'].acc, '0.47')).toBe(true);
    expect(roundsTo(a.raw['100@30'].acc, '0.60')).toBe(true);
    // The peak's timing error is about 0.29 frame intervals whatever the pulse.
    for (const [key, r] of Object.entries(a.raw)) {
      expect(r.tErr / (1000 / Number(key.split('@')[1])), key).toBeGreaterThan(0.27);
      expect(r.tErr / (1000 / Number(key.split('@')[1])), key).toBeLessThan(0.31);
    }
    expect(a.raw['80@30'].tErr).toBe(9.8);
    // Through the One Euro defaults a 100 ms pulse reads 0.58 (image) or 0.63 (metres) at 30 fps.
    expect(roundsTo(a.image['100@30'].mean, '0.58')).toBe(true);
    expect(roundsTo(a.metres['100@30'].mean, '0.63')).toBe(true);
    // At 120-240 fps it over-reads peak speed by 3-15 % and acceleration by 22-68 %: true of
    // punch-like pulses of 100-200 ms in both channels and of 80 ms in metres; the 80 ms pulse in
    // image units still under-reads at 120 fps, and a 300 ms pulse in metres is over-read by 2 %.
    const punchLike = [...[100, 150, 200].flatMap((w) => ['image', 'metres'].map((ch) => [ch, w])),
      ['metres', 80]] as Array<[string, number]>;
    for (const [ch, w] of punchLike) {
      for (const fs of [120, 240]) {
        const r = a[ch][`${w}@${fs}`];
        expect(r.mean, `${ch} ${w}@${fs}`).toBeGreaterThanOrEqual(1.025);
        expect(r.mean, `${ch} ${w}@${fs}`).toBeLessThanOrEqual(1.15);
        expect(r.acc, `${ch} ${w}@${fs}`).toBeGreaterThanOrEqual(1.215);
        expect(r.acc, `${ch} ${w}@${fs}`).toBeLessThanOrEqual(1.685);
      }
    }
    expect(roundsTo(a.image['80@120'].mean, '0.957')).toBe(true);
    for (const fs of [120, 240]) {
      expect(a.metres[`300@${fs}`].mean).toBeGreaterThanOrEqual(1.017);
      expect(a.metres[`300@${fs}`].mean).toBeLessThanOrEqual(1.021);
    }
    expect(DOSSIER).toContain('under**-reads at 120 fps (0.957 of its peak)');
    expect(DOSSIER).toContain('over-read by only 1.7–2.1%');
    // Table 8a: >= 120 fps for <= 5 % bias, 240 fps for <= 2 %, even for an 80 ms pulse.
    expect(1 - a.raw['80@120'].mean).toBeLessThanOrEqual(0.05);
    expect(1 - a.raw['80@240'].mean).toBeLessThanOrEqual(0.02);
  });

  it('give the derivative noise, frame quantisation and filter lag the dossier quotes', () => {
    expect(sim).toContain('sigma=5 mm | fs=15: v 0.053  a 2.8 | fs=30: v 0.106  a 11.0');
    expect(sim).toMatch(/fs=240: v 0\.849 {2}a 705\.5/);
    expect(sim).toContain('fs=30: frame 33.3 ms, event u 9.6 ms, duration u 13.6 ms, '
      + 'max error event +-16.7 ms');
    expect(sim).toContain('fc=1.5 Hz: tau 106 ms');
    expect(sim).toContain('fc=1.0 Hz: tau 159 ms');
  });

  it('bound the projected knee angle by camera yaw as the dossier says', () => {
    const worst: Record<string, number> = {};
    for (const m of angle.matchAll(/yaw(\d+):\s*([+-][\d.]+)/g)) {
      worst[m[1]] = Math.max(worst[m[1]] ?? 0, Math.abs(Number(m[2])));
    }
    expect(worst).toMatchObject({ 10: 0.7, 20: 2.9, 30: 6.6, 45: 15.4 });
    expect(DOSSIER).toContain('≤ 0.7° at 10°, ≤ 2.9° at 20°, ≤ 6.6° at 30°');
  });
});

describe('the dossier\'s sources', () => {
  it('are all in content/sources.json with a kind, and every one it cites exists', () => {
    const ids = new Set(SOURCE_LIST.map((s) => s.id));
    const cited = new Set([...DOSSIER.matchAll(/\[S: ([^\]]+)\]/g)].flatMap((m) =>
      m[1].split(/;\s*/).map((c) => c.split(/[\s,]/)[0])));
    const unknown = [...cited].filter((c) => /^[a-z][a-z0-9-]*\d{4}$|^[a-z]+-[a-z0-9-]+$/.test(c)
      && !ids.has(c));
    expect(unknown).toEqual([]);
    for (const s of SOURCE_LIST) expect(s.kind).toBeTruthy();
  });

  it('name no local path and no private record', () => {
    expect(DOSSIER).not.toMatch(/\/Users\/|\/private\/|~\/|scratchpad/);
    expect(readFileSync('content/sources.json', 'utf8')).not.toMatch(/\/Users\/|\/private\/|~\//);
  });
});
