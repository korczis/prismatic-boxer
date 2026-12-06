import { describe, expect, it } from 'vitest';
import { createFrameClock } from '../../src/ui/clock';
import { isDay, plural } from '../../src/ui/format';
import { countWord } from '../../src/ui/labels';

describe('frame clock', () => {
  it('anchors a source to the wall clock at its first frame, pose or not', () => {
    let wall = Date.UTC(2026, 11, 7, 8, 0, 0);
    const c = createFrameClock(() => wall);
    // A camera: the first frames have nobody in them, but carry performance.now time.
    expect(c.seen(50_000)).toBe(50_000);
    wall += 2000;
    c.seen(52_000);
    expect(c.t).toBe(52_000);
    // A set that began at camera time 51 000 began a second after the first frame.
    expect(c.wallOf(51_000).getTime()).toBe(Date.UTC(2026, 11, 7, 8, 0, 1));
    // A new source starts from scratch: the demo athlete's time begins at 0.
    c.reset();
    expect(c.t).toBe(0);
    c.seen(0);
    expect(c.wallOf(1500).getTime()).toBe(wall + 1500);
  });

  it('before any frame, a moment is placed relative to now', () => {
    const c = createFrameClock(() => 10_000);
    expect(c.wallOf(250).getTime()).toBe(10_250);
    expect(createFrameClock().wallOf(0).getTime()).toBeGreaterThan(0);
  });
});

describe('Czech plurals', () => {
  it('pick the form by the number', () => {
    expect(plural(1, 'trénink', 'tréninky', 'tréninků')).toBe('1 trénink');
    expect(plural(3, 'trénink', 'tréninky', 'tréninků')).toBe('3 tréninky');
    expect(plural(5, 'trénink', 'tréninky', 'tréninků')).toBe('5 tréninků');
    expect(plural(0, 'trénink', 'tréninky', 'tréninků')).toBe('0 tréninků');
  });
});

describe('days in the address', () => {
  it('accepts a real calendar day only', () => {
    expect(isDay('2026-12-07')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('2026-12-7')).toBe(false);
    expect(isDay('garbage')).toBe(false);
    expect(isDay('')).toBe(false);
    expect(isDay(null)).toBe(false);
  });
});

describe('counted words', () => {
  it('agree with the number the way Czech does', () => {
    expect([0, 1, 2, 4, 5, 21].map((n) => countWord('pushups', n))).toEqual([
      'kliků', 'klik', 'kliky', 'kliky', 'kliků', 'kliků',
    ]);
    expect(countWord('armCircles', 3)).toBe('kruhy');
    expect(countWord('shadowbox', 1)).toBe('úder');
  });
});
