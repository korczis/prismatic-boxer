import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import { assessFraming } from '../../src/vision/framing';
import type { PoseFrame } from '../../src/vision/types';
import { outsideRepository } from '../local-only';

/**
 * Opt-in, local only: BOXER_REAL_LANDMARKS names a dump tests/e2e/real-camera.spec.ts wrote from
 * a real recording, outside this repository. Nothing measured on a person is committed.
 */
const path = process.env.BOXER_REAL_LANDMARKS;

describe.skipIf(!path)('a real recording at a desk (BOXER_REAL_LANDMARKS)', () => {
  it('has someone in view and is never taken for push-ups', () => {
    const frames = JSON.parse(readFileSync(outsideRepository(path!), 'utf8')) as PoseFrame[];
    const c = new Coach();
    const events = frames.flatMap((f) => c.update(f, f.t));
    expect(events.find((e) => e.type === 'presence')).toMatchObject({ present: true });
    expect(events.some((e) => e.type === 'detected' && e.exercise === 'pushups')).toBe(false);
    const nobody = frames.filter((f) => assessFraming(f).advice === 'nobody').length;
    expect(nobody / frames.length).toBeLessThan(0.5);
  });
});

describe('a file made from a real recording', () => {
  it('is refused inside the repository and accepted outside it', () => {
    expect(() => outsideRepository('tests/x.landmarks.json')).toThrow(/inside the repository/);
    expect(outsideRepository(join(tmpdir(), 'x.landmarks.json'))).toMatch(/x\.landmarks\.json$/);
    expect(readFileSync('.gitignore', 'utf8').split('\n')).toContain('*.landmarks.json');
  });
});
