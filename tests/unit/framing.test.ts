import { describe, expect, it } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import { dist } from '../../src/analysis/geometry';
import { pose } from '../../src/demo/synth';
import {
  ARM_TO_SHOULDERS, assessFraming, CENTRE_BAND, MIN_SHOULDERS, NEEDS,
} from '../../src/vision/framing';
import { EXERCISES, LM, type PoseFrame } from '../../src/vision/types';
import { frames, upperBody } from './helpers';

/** A frame as a camera `zoom` times closer sees it, `centre` in the middle (4:3 picture). */
function zoomed(f: PoseFrame, zoom: number, centre = { x: 0.5, y: 0.35 }, aspect = 4 / 3) {
  return {
    ...f,
    image: f.image.map((p) => ({
      ...p,
      x: 0.5 + ((p.x - centre.x) * zoom) / aspect,
      y: 0.5 + (p.y - centre.y) * zoom,
    })),
  };
}

describe('framing', () => {
  const windmill = pose('circlesSide', 250)!;

  it('says nobody is there without a frame or without a shoulder', () => {
    expect(assessFraming(null).advice).toBe('nobody');
    const hidden = structuredClone(windmill);
    hidden.image[LM.lShoulder].visibility = 0.1;
    hidden.image[LM.rShoulder].visibility = 0.1;
    const f = assessFraming(hidden);
    expect(f.advice).toBe('nobody');
    expect(f.missing.armCircles).toContain('shoulders');

    const unknownConfidence = structuredClone(windmill);
    delete unknownConfidence.image[LM.lShoulder].visibility;
    delete unknownConfidence.image[LM.rShoulder].visibility;
    expect(assessFraming(unknownConfidence).advice).toBe('nobody');
  });

  it('frames the upper body at a desk, and asks to step back or come closer', () => {
    const desk = assessFraming(zoomed(windmill, 1.6));
    expect(desk.advice).toBe('ok');
    expect(desk.reach).toHaveLength(2);
    expect(desk.reach.every((r) => r.overflow <= 0.1)).toBe(true);
    expect(assessFraming(zoomed(windmill, 3.2)).advice).toBe('back');
    const far = assessFraming(zoomed(windmill, 0.45));
    expect(far.shoulders!).toBeLessThan(MIN_SHOULDERS);
    expect(far.advice).toBe('closer');
  });

  it('moves the person to the middle, in their own (mirrored) directions', () => {
    const small = zoomed(windmill, 0.9);
    const shift = (dx: number) => ({
      ...small,
      image: small.image.map((p) => ({ ...p, x: p.x + dx })),
    });
    expect(assessFraming(shift(0)).advice).toBe('ok');
    const atScreenLeft = shift(CENTRE_BAND + 0.03);
    // Mirrored, a picture shifted to the camera's right shows on the screen's left.
    expect(assessFraming(atScreenLeft, 4 / 3, true).advice).toBe('right');
    expect(assessFraming(atScreenLeft, 4 / 3, false).advice).toBe('left');
    expect(assessFraming(shift(-CENTRE_BAND - 0.03), 4 / 3, false).advice).toBe('right');
  });

  it('frames push-ups side on, whole body, and names what each exercise misses', () => {
    const plank = pose('pushups', 0)!;
    const f = assessFraming(plank);
    expect(f.lying).toBe(true);
    expect(f.advice).toBe('ok');
    expect(f.missing.pushups).toEqual([]);
    const cut = structuredClone(plank);
    for (const id of [LM.lAnkle, LM.rAnkle]) cut.image[id].x = 1.2;
    const g = assessFraming(cut);
    expect(g.advice).toBe('back');
    expect(g.missing.pushups).toEqual(['ankles']);
    // Each requirement names a group the overlay shows.
    for (const ex of EXERCISES) expect(NEEDS[ex].length).toBeGreaterThan(0);
  });

  it('reports the model confidence separately from joints that are clipped out of the picture', () => {
    const clipped = structuredClone(windmill);
    for (const id of [LM.lElbow, LM.rElbow, LM.lWrist, LM.rWrist]) clipped.image[id].x = 1.2;
    const f = assessFraming(clipped);
    expect(f.missing.armCircles).toContain('elbows');
    expect(f.missing.armCircles).toContain('wrists');
    // The model can be confident about a point and still place it outside the visible frame.
    expect(f.confidence.elbows).toBeGreaterThan(0.5);
    expect(f.confidence.wrists).toBeGreaterThan(0.5);
  });

  it('keeps the arm reach in proportion to the synthetic athlete', () => {
    const w = pose('idle', 0)!.world;
    const armLen = dist(w[LM.lShoulder], w[LM.lElbow]) + dist(w[LM.lElbow], w[LM.lWrist]);
    const ratio = armLen / dist(w[LM.lShoulder], w[LM.rShoulder]);
    expect(Math.abs(ratio - ARM_TO_SHOULDERS)).toBeLessThan(0.1);
  });
});

describe('the synthetic athlete at a desk, too close to the camera', () => {
  // Hips and legs under the table, the arms circling out of the picture.
  const desk = upperBody(frames('circlesSide', 6000)).map((f) => zoomed(f!, 3.2));

  it('is in view, is asked to step back, and cannot be judged for push-ups', () => {
    for (const f of desk) {
      const judged = assessFraming(f);
      expect(judged.advice).toBe('back');
      expect(judged.missing.pushups).toContain('ankles');
    }
  });

  it('is never taken for push-ups, and the coach sees someone throughout', () => {
    const c = new Coach();
    const events = desk.flatMap((f) => c.update(f, f.t));
    expect(events.filter((e) => e.type === 'presence')).toMatchObject([{ present: true }]);
    expect(events.filter((e) => e.type === 'detected').map((e) => e.exercise))
      .toEqual(['armCircles']);
  });
});
