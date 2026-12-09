import { Group, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANDMARK_COUNT } from '../../src/vision/types';
import { clipOf, type Track } from '../../src/viz3d/clip';
import { estimateNote } from '../../src/viz3d/common';
import { N3 } from '../../src/viz3d/geometry';
import * as X from '../../src/viz3d/immersive';
import { Stage } from '../../src/viz3d/stage';
import { placeXrButton, XR_MODES, xrButton, xrModes } from '../../src/viz3d/xr-button';
import { DEFAULT_THEME, themeById } from '../../src/theme/themes';

// The VR and AR view's pure parts: the controllers' mapping, the person's place in the room,
// the floating values, the support check. The session itself runs in a browser with an emulated
// headset (tests/e2e/viz3d.spec.ts).

const pad = (o: Partial<{ buttons: boolean[]; axes: number[] }> = {}) => ({
  buttons: (o.buttons ?? []).map((pressed) => ({ pressed, touched: pressed, value: +pressed })),
  axes: o.axes ?? [0, 0, 0, 0],
}) as unknown as Gamepad;

/** A stage at the jab's hit, with the values beside the joints. */
async function stageAt(mirror = false): Promise<{ stage: Stage; track: Track }> {
  const track = await clipOf({ technique: 'jab' });
  const stage = new Stage({ layers: ['body', 'skeleton', 'hits', 'labels'] });
  stage.setMirror(mirror);
  const pos = new Float32Array(N3);
  const vis = new Float32Array(LANDMARK_COUNT);
  const t = track.events[0].t;
  const sample = track.sample(t, pos, vis)!;
  stage.update({ track, t, pos, vis, sample });
  return { stage, track };
}

/** A canvas that records what is drawn on it. */
function fakeCanvas() {
  const ctx = { fillRect: vi.fn(), fillText: vi.fn(), fillStyle: '', font: '', textBaseline: '' };
  return { width: 0, height: 0, getContext: vi.fn(() => ctx as unknown as CanvasRenderingContext2D),
    ctx };
}

describe('VR controls', () => {
  it('read the xr-standard gamepad: trigger, grip, B or Y, and the stick past its dead zone', () => {
    expect(X.padOf(null)).toBe(X.IDLE);
    expect(X.padOf(pad({ buttons: [true, false, false, false, false, true],
      axes: [0, 0, 0.7, 0] }))).toEqual({ trigger: true, squeeze: false, exit: true, stick: 0.7 });
    expect(X.padOf(pad({ buttons: [false, true], axes: [0, 0, X.DEAD_ZONE / 2, 0] })))
      .toEqual({ trigger: false, squeeze: true, exit: false, stick: 0 });
    // A gamepad with two axes has its stick at 0.
    expect(X.padOf(pad({ axes: [-0.9, 0] })).stick).toBe(-0.9);
    expect(X.padOf(pad({ axes: [] })).stick).toBe(0);
  });

  it('act once per press, and move time while the stick is held over', () => {
    const down = { ...X.IDLE, trigger: true, squeeze: true, exit: true };
    expect(X.actionsOf(X.IDLE, down, 16).map((a) => a.kind)).toEqual(['toggle', 'slower', 'exit']);
    expect(X.actionsOf(down, down, 16)).toEqual([]);
    expect(X.actionsOf(X.IDLE, { ...X.IDLE, stick: -0.5 }, 100))
      .toEqual([{ kind: 'scrub', ms: -0.5 * X.SCRUB_MS_PER_S * 0.1 }]);
  });

  it('step the speed down and back to real time', () => {
    expect([1, 0.5, 0.25].map(X.nextSpeed)).toEqual([0.5, 0.25, 1]);
    // A panel plays at a third: the next slower is a quarter.
    expect(X.nextSpeed(1 / 3)).toBe(0.25);
  });

  it('drive the view: play and pause, slower, scrub within the clip, leave', () => {
    let state = 'playing';
    const view = { info: () => ({ state, speed: 1, time: 100, duration: 400 }) as never,
      play: vi.fn(), pause: vi.fn(), seek: vi.fn(), setSpeed: vi.fn() };
    const exit = vi.fn();
    X.apply({ kind: 'toggle' }, view, exit);
    expect(view.pause).toHaveBeenCalledOnce();
    state = 'paused';
    X.apply({ kind: 'toggle' }, view, exit);
    expect(view.play).toHaveBeenCalledOnce();
    X.apply({ kind: 'slower' }, view, exit);
    expect(view.setSpeed).toHaveBeenCalledWith(0.5);
    X.apply({ kind: 'scrub', ms: 50 }, view, exit);
    X.apply({ kind: 'scrub', ms: -500 }, view, exit);
    X.apply({ kind: 'scrub', ms: 5000 }, view, exit);
    expect(view.seek.mock.calls).toEqual([[150], [0], [400]]);
    X.apply({ kind: 'exit' }, view, exit);
    expect(exit).toHaveBeenCalledOnce();
  });
});

describe('a held stick', () => {
  it('scrubs by the clock frame after frame, back to the start and on again', () => {
    // A paused clip at 29 ms, frames 11 ms apart on the page's clock (the loop's dt).
    let time = 29;
    const view = { info: () => ({ state: 'paused', speed: 1, time, duration: 400 }) as never,
      play: vi.fn(), pause: vi.fn(), setSpeed: vi.fn(),
      seek: vi.fn((ms: number) => { time = ms; }) };
    const pads = new Map<string, X.Pad>();
    const held = (x: number) => [{ handedness: 'left', gamepad: pad({ axes: [0, 0, x, 0] }) }];
    for (let f = 0; f < 5; f++) X.drive(pads, held(-1), 11, view, vi.fn());
    expect(time).toBe(0);
    for (let f = 0; f < 20; f++) X.drive(pads, held(1), 11, view, vi.fn());
    expect(time).toBeGreaterThan(150);
    const before = time;
    X.drive(pads, held(0.1), 11, view, vi.fn());
    expect(time).toBe(before);
    expect(pads.get('left')).toEqual(X.IDLE);
  });
});

describe('the emulator\'s controllers', () => {
  it('drive the view as the e2e headset does: null slots, the stick on axis 2, B on button 5', () => {
    // Meta's IWER (tests/e2e/viz3d.spec.ts) lays a Touch Plus controller out so: buttons
    // trigger, squeeze, null, thumbstick, a/x, b/y, thumbrest; axes null, null, stick x, stick y.
    const touch = (o: { trigger?: boolean; b?: boolean; x?: number } = {}) => ({
      buttons: [o.trigger, false, null, false, false, o.b, false].map((p) => (p === null ? null
        : { pressed: !!p, touched: !!p, value: +!!p })),
      axes: [null, null, o.x ?? 0, 0],
    }) as unknown as Gamepad;
    let time = 29;
    let state = 'paused';
    const view = { info: () => ({ state, speed: 1, time, duration: 600 }) as never,
      play: vi.fn(() => { state = 'playing'; }), pause: vi.fn(() => { state = 'paused'; }),
      setSpeed: vi.fn(), seek: vi.fn((ms: number) => { time = ms; }) };
    const exit = vi.fn();
    const pads = new Map<string, X.Pad>();
    const frame = (left: Gamepad, right: Gamepad = touch()) => X.drive(pads,
      [{ handedness: 'left', gamepad: left }, { handedness: 'right', gamepad: right }], 13,
      view, exit);
    frame(touch(), touch({ trigger: true }));
    frame(touch(), touch());
    expect(state).toBe('playing');
    frame(touch(), touch({ trigger: true }));
    expect(state).toBe('paused');
    for (let f = 0; f < 4; f++) frame(touch({ x: -1 }));
    expect(time).toBe(0);
    for (let f = 0; f < 15; f++) frame(touch({ x: 1 }));
    expect(time).toBe(195);
    frame(touch(), touch({ b: true }));
    expect(exit).toHaveBeenCalledOnce();
  });
});

describe('VR scene', () => {
  it('stands the person on the skeleton\'s floor, in front of its hips, at true size', async () => {
    const { stage } = await stageAt();
    const hands = [new Group(), new Group()];
    const { rig, camera } = X.buildRig(stage, hands);
    expect(rig.children).toEqual([camera, ...hands]);
    expect(rig.position.y).toBeCloseTo(stage.floorY, 6);
    expect(rig.position.x).toBeCloseTo(stage.hips.x, 6);
    expect(rig.position.z).toBeCloseTo(stage.hips.z + X.STAND_M, 6);
    // Standing hips are about a metre above the drawn floor: the body is not scaled.
    expect(stage.hips.y - stage.floorY).toBeGreaterThan(0.7);
    expect(stage.hips.y - stage.floorY).toBeLessThan(1.2);
    // A mirrored skeleton has its hips on the other side.
    const m = await stageAt(true);
    expect(X.buildRig(m.stage, []).rig.position.x).toBeCloseTo(-m.stage.hips.x, 6);
    // Before any foot was seen the floor is a guess below the hips.
    const fresh = new Stage({ layers: [] });
    expect(X.buildRig(fresh, []).rig.position.y).toBeCloseTo(-X.FLOOR_GUESS_M, 6);
  });

  it('floats each value beside its joint, to the right as seen, readable at arm\'s length',
    async () => {
      const { stage, track } = await stageAt();
      const canvases = [] as Array<ReturnType<typeof fakeCanvas>>;
      const text = new X.FloatingText(() => {
        const c = fakeCanvas();
        canvases.push(c);
        return c;
      });
      const note = estimateNote(track);
      const eye = new Vector3(0, 0, 2);
      const n = X.placeLabels(text, stage, eye, note);
      expect(n).toBe(stage.labels.length);
      expect(n).toBeGreaterThan(0);
      stage.root.updateMatrixWorld();
      stage.labels.forEach((l, i) => {
        const at = stage.root.localToWorld(l.at.clone());
        const s = text.group.children[i];
        // The near edge stands LABEL_GAP_M beside the joint, level with it, to the right of an
        // eye in front (+x).
        const off = s.position.clone().sub(at);
        expect(Math.hypot(off.x, off.z) - s.scale.x / 2).toBeCloseTo(X.LABEL_GAP_M, 6);
        expect([off.y, Math.sign(off.x)]).toEqual([0, 1]);
        const lines = l.lines.length + (l.estimate ? 1 : 0);
        expect(s.scale.y).toBeCloseTo((lines + 0.25) * X.LINE_M, 6);
      });
      const drawn = canvases.flatMap((c) => c.ctx.fillText.mock.calls.map(([t]) => t));
      if (stage.labels.some((l) => l.estimate)) expect(drawn).toContain(`≈ ${note}`);
      // The same text again is not drawn again; a label gone is hidden.
      const calls = canvases.map((c) => c.getContext.mock.calls.length);
      X.placeLabels(text, stage, eye, note);
      expect(canvases.map((c) => c.getContext.mock.calls.length)).toEqual(calls);
      expect(text.keep(new Set())).toBe(0);
      expect(text.group.children.every((s) => !s.visible)).toBe(true);
      const parent = new Group().add(text.group);
      text.dispose();
      expect(parent.children).toEqual([]);
    });

  it('a canvas without a 2D context still gets its size; the guide says what is estimated',
    () => {
      const text = new X.FloatingText(() => ({ width: 0, height: 0, getContext: () => null }));
      const s = text.put('a', 'one\ntwo', new Vector3(), new Vector3(0, 0, 1));
      expect(s.scale.y).toBeCloseTo(2.25 * X.LINE_M, 6);
      // It is turned to the eye that reads it.
      const facing = new Vector3(0, 0, 1).applyQuaternion(s.quaternion);
      const toEye = new Vector3(0, 0, 1).sub(s.position).normalize();
      expect(facing.distanceTo(toEye)).toBeLessThan(1e-6);
      expect(X.guideText('model, 75 kg')).toMatch(/Spoušť[^]*B nebo Y[^]*odhad: model, 75 kg$/);
      const r = X.ray();
      expect(r.geometry.getAttribute('position').count).toBe(2);
    });
});

describe('VR support', () => {
  it('lists the modes the browser offers, none where it refuses or has no WebXR', async () => {
    const xr = { isSessionSupported: vi.fn(async (m: string) => m === 'immersive-vr') };
    expect(await xrModes(xr as never)).toEqual(['immersive-vr']);
    expect(xr.isSessionSupported.mock.calls.map(([m]) => m)).toEqual([...XR_MODES]);
    const refused = { isSessionSupported: () => Promise.reject(new Error('SecurityError')) };
    expect(await xrModes(refused as never)).toEqual([]);
    expect(await xrModes(null)).toEqual([]);
    // The page's own navigator is asked once.
    expect(xrModes()).toBe(xrModes());
    expect(await xrButton(() => null, '', Promise.resolve(['immersive-ar']))).toBeNull();
  });
});

describe('VR words and colours, derived', () => {
  it('writes the speeds from SPEEDS and the distance from STAND_M', () => {
    expect(X.SPEEDS.map(X.speedText)).toEqual(['1×', '½×', '¼×']);
    expect(X.speedsText()).toBe(X.SPEEDS.map(X.speedText).join(', '));
    expect([2, 1 / 3, 0.125, 0.3].map(X.speedText)).toEqual(['2×', '⅓×', '⅛×', '0,3×']);
    expect(X.guideText('n')).toContain(`Úchop: zpomalit (${X.speedsText()})`);
    expect(X.metres(X.STAND_M)).toBe(`${String(X.STAND_M).replace('.', ',')} m`);
    expect(X.metres(1.3)).toBe('1,3 m');
  });

  it('draws the controller ray in the theme\'s skeleton accent', () => {
    const accent = (r: ReturnType<typeof X.ray>) =>
      `#${(r.material as unknown as { color: { getHexString(): string } }).color.getHexString()}`;
    expect(accent(X.ray())).toBe(themeById(DEFAULT_THEME)!.skeleton.accent);
    expect(accent(X.ray(themeById('ruzova')!.skeleton.accent)))
      .toBe(themeById('ruzova')!.skeleton.accent);
  });
});

describe('VR offered only where it can run', () => {
  it('offers no button for a view drawn in 2D or without WebGL', async () => {
    const flat = { xrReady: () => false } as never;
    expect(await xrButton(() => flat, '', Promise.resolve(['immersive-vr']))).toBeNull();
  });

  it('hides the button and starts nothing when the view stopped being ready before the click',
    async () => {
      let click: (() => Promise<void>) | undefined;
      const made = {
        hidden: false, dataset: {} as Record<string, string>,
        addEventListener: (_: string, fn: () => Promise<void>) => { click = fn; },
      };
      vi.stubGlobal('document', { createElement: () => made });
      try {
        let ready = true;
        const view = { xrReady: () => ready } as never;
        const b = await xrButton(() => view, 'c', Promise.resolve(['immersive-vr']));
        expect(b).toBe(made);
        expect(made.hidden).toBe(false);
        ready = false;
        await click!();
        expect(made.hidden).toBe(true);
      } finally {
        vi.unstubAllGlobals();
      }
    });

  it('puts a button made after an async gap only on a page that is still there', async () => {
    const b = {} as HTMLButtonElement;
    const place = vi.fn();
    expect(await placeXrButton(Promise.resolve(b), () => false, place)).toBeNull();
    expect(place).not.toHaveBeenCalled();
    expect(await placeXrButton(Promise.resolve(null), () => true, place)).toBeNull();
    expect(place).not.toHaveBeenCalled();
    expect(await placeXrButton(Promise.resolve(b), () => true, place)).toBe(b);
    expect(place).toHaveBeenCalledWith(b);
  });
});

describe('a VR session', () => {
  afterEach(() => vi.unstubAllGlobals());

  class FakeSession extends EventTarget {
    inputSources = [];
    end = vi.fn(async () => {
      this.dispatchEvent(new Event('end'));
    });
  }

  /** A host on a real stage, a renderer that records, and a session the fake runtime grants. */
  async function host(gl: Record<string, unknown> = {}, xr: Record<string, unknown> = {}) {
    const session = new FakeSession();
    vi.stubGlobal('navigator', { xr: { requestSession: vi.fn(async () => session) } });
    vi.stubGlobal('document', { documentElement: { dataset: { theme: 'ruzova' },
      classList: { contains: () => false } } });
    const { stage, track } = await stageAt();
    const hands = [new Group(), new Group()];
    const renderer = {
      xr: { setReferenceSpaceType: vi.fn(), setSession: vi.fn(async () => undefined),
        getController: (i: number) => hands[i], getCamera: vi.fn(), enabled: false, ...xr },
      setScissorTest: vi.fn(), setClearColor: vi.fn(), setAnimationLoop: vi.fn(), render: vi.fn(),
      ...gl,
    };
    const h = { mode: 'immersive-vr' as const, gl: renderer as never,
      loop: { presenting: false, wake: vi.fn() }, stage, root: { dataset: {} } as HTMLElement,
      view: { track, info: () => ({ speed: 1 }) } as never, background: '#000000',
      step: vi.fn(), ended: vi.fn() };
    return { session, h, hands, renderer, layers: stage.layers };
  }

  it('ends the session when the renderer refuses it, and changes nothing of the page', async () => {
    const { session, h } = await host({}, { setSession: vi.fn(async () => {
      throw new Error('refused');
    }) });
    await expect(X.startXr(h)).rejects.toThrow('refused');
    expect(session.end).toHaveBeenCalledOnce();
    expect(h.loop.presenting).toBe(false);
    expect(h.ended).not.toHaveBeenCalled();
  });

  it('ends the session when the setup after it fails, and puts the page back', async () => {
    const { session, h, renderer } = await host({ setScissorTest: () => {
      throw new Error('lost');
    } });
    await expect(X.startXr(h)).rejects.toThrow('lost');
    expect(session.end).toHaveBeenCalledOnce();
    expect(h.loop.presenting).toBe(false);
    expect(renderer.xr.enabled).toBe(false);
    expect(h.ended).toHaveBeenCalledOnce();
    expect(h.loop.wake).toHaveBeenCalledOnce();
  });

  it('runs in the theme\'s accent, and its end puts everything back', async () => {
    const { session, h, hands, renderer, layers } = await host();
    await X.startXr(h);
    expect(h.loop.presenting).toBe(true);
    expect(h.root.dataset.xr).toBe('immersive-vr');
    expect(h.stage.layers).toContain('labels');
    const ray = hands[0].children[0] as ReturnType<typeof X.ray>;
    expect(`#${(ray.material as unknown as { color: { getHexString(): string } }).color
      .getHexString()}`).toBe(themeById('ruzova')!.skeleton.accent);
    expect(session.end).not.toHaveBeenCalled();
    await session.end();
    expect(h.root.dataset.xr).toBeUndefined();
    expect(hands.map((x) => x.children.length)).toEqual([0, 0]);
    expect(h.stage.layers).toEqual(layers);
    expect(renderer.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect([h.loop.presenting, renderer.xr.enabled]).toEqual([false, false]);
    expect(h.ended).toHaveBeenCalledOnce();
  });
});
