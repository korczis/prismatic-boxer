import { describe, expect, it } from 'vitest';
import { GUIDES } from '../../src/guides/catalogue';
import { MESSAGES } from '../../src/i18n/t';
import { LOOPS } from '../../src/landing/card-state';
import { NEWS, newsText, type News } from '../../src/landing/family';
import { liveCard, liveCards } from '../../src/landing/live-cards';
import { clipFrames, clipSpec, type Clip } from '../../src/landing/live-clip';
import { APP_ROUTES } from '../../src/landing/story';
import { JOINT_GROUPS } from '../../src/vision/framing';
import { LM } from '../../src/vision/types';
import { PRESET_VIEWS } from '../../src/viz3d/spec';
import { PLANS } from '../../src/workout/plans';

// The carousel's live cards (src/landing/live-cards.ts, live-clip.ts): derived from the news
// list, one per item, each playing what the item declares and leading where it is in the app.

describe('the live cards of the carousel', () => {
  const cards = liveCards('/b/');

  it('are the news list, one card per item in its order, none typed by hand', () => {
    expect(cards.map((c) => c.id)).toEqual(NEWS.map((x) => x.id));
    // A news item added is a card more, with no edit of the carousel.
    const extra: News = { id: 'desk', doc: 'docs/x.md', live: { exercise: 'squats' } };
    expect(liveCards('/', [...NEWS, extra])).toHaveLength(NEWS.length + 1);
  });

  it('lead to the item\'s first page of the app, else to the page of what plays', () => {
    for (const x of NEWS) {
      const c = cards.find((y) => y.id === x.id)!;
      if (x.routes?.length) expect(c.href).toBe(`/b/app/${APP_ROUTES[x.routes[0]]}`);
      else expect(c.href).toMatch(/^\/b\/app\/#\/k\/(exercise|plan|technique)\//);
    }
    const plain = (live: News['live']) => liveCard('/', { id: 'desk', doc: 'd', live }).href;
    expect(plain({ exercise: 'armCircles' })).toBe('/app/#/k/exercise/armCircles');
    expect(plain({ technique: 'jab' })).toBe('/app/#/k/technique/jab');
    expect(plain({ plan: PLANS[0].id })).toBe(`/app/#/k/plan/${PLANS[0].id}`);
  });

  it('name their item and what plays with catalogue keys that exist in both languages', () => {
    for (const c of cards) {
      for (const key of [c.title, ...c.plays]) {
        const m = MESSAGES.get(key);
        expect(m, key).toBeDefined();
        expect(m!.cs && m!.en, key).toBeTruthy();
      }
    }
    for (const x of NEWS) {
      expect(newsText(x, 'title', 'en').length).toBeGreaterThan(0);
      expect(newsText(x, 'body', 'cs').length).toBeGreaterThan(0);
      if (x.figure) expect(newsText(x, 'alt', 'en').length).toBeGreaterThan(0);
    }
  });

  it('play an exercise in its guide\'s motion, a technique, or a plan\'s first day', () => {
    const card = (live: News['live']) => liveCard('/', { id: 'desk', doc: 'd', live });
    const ex = card({ exercise: 'pushups' });
    expect(ex.clip.exercises).toEqual([{ exercise: 'pushups', motion: GUIDES.pushups.motion }]);
    expect(ex.clip.camera).toEqual({ yaw: GUIDES.pushups.view[0], pitch: GUIDES.pushups.view[1],
      dist: PRESET_VIEWS.side.dist });
    expect(ex.plays).toEqual(['labels.exercise.pushups']);
    const jab = card({ technique: 'jab', camera: 'front' });
    expect(jab.clip).toMatchObject({ technique: 'jab', camera: PRESET_VIEWS.front });
    expect(jab.plays).toEqual(['terms.jab']);
    const plan = card({ plan: PLANS[0].id });
    const days = [...new Set(PLANS[0].days[0].steps.map((s) => s.exercise))];
    expect(plan.clip.exercises!.map((e) => e.exercise)).toEqual(days);
    expect(plan.plays).toEqual(days.map((d) => `labels.exercise.${d}`));
    expect(card({ exercise: 'shadowbox', colorBy: 'speed' }).clip.colorBy).toBe('speed');
  });

  it('hide what a camera at a desk does not see, in the still and in the clip', () => {
    const desk = card('desk');
    const legs = [...JOINT_GROUPS.hips, ...JOINT_GROUPS.knees, ...JOINT_GROUPS.ankles];
    expect(desk.clip.hidden).toEqual(legs);
    const full = liveCard('/', { id: 'desk', doc: 'd', live: { exercise: 'shadowbox',
      camera: 'front' } });
    // Fewer bones drawn in the still.
    expect(desk.still.length).toBeLessThan(full.still.length);
    for (const f of clipFrames(desk.clip)) {
      expect(f.joints[LM.lKnee][3]).toBe(0);
      expect(f.joints[LM.lShoulder][3]).toBeGreaterThan(0);
    }
    function card(id: string) {
      return cards.find((c) => c.id === id)!;
    }
  });

  it('refuse a preview that names nothing the registries hold', () => {
    const bad = (live: News['live']) => () => liveCard('/', { id: 'x', doc: 'd', live });
    expect(bad({ technique: 'nope' })).toThrow(/no technique nope/);
    expect(bad({ plan: 'nope' })).toThrow(/no plan nope/);
    expect(bad({})).toThrow(/plays nothing/);
  });
});

describe('the clip of a live card', () => {
  const clip = (c: Partial<Clip>): Clip => ({ camera: PRESET_VIEWS.side, hidden: [], ...c });

  it('plays one loop of each exercise end to end', () => {
    const one = clipFrames(clip({ exercises: [{ exercise: 'pushups', motion: 'pushups' }] }));
    const two = clipFrames(clip({ exercises: [{ exercise: 'pushups', motion: 'pushups' },
      { exercise: 'squats', motion: GUIDES.squats.motion }] }));
    expect(two.length).toBeGreaterThan(one.length);
    for (let i = 1; i < two.length; i++) expect(two[i].t).toBeGreaterThan(two[i - 1].t);
  });

  it('becomes the 3D component\'s spec: a picture without controls, playing or still', () => {
    const one = clipSpec(clip({ exercises: [{ exercise: 'pushups', motion: 'pushups' }] }), true,
      'Kliky');
    expect(one).toMatchObject({ controls: 'none', label: 'Kliky', camera: PRESET_VIEWS.side,
      playback: { autoplay: true, loop: true, at: LOOPS.pushups.still } });
    expect(one.style!.highlight).toEqual(expect.any(Array));
    const many = clipSpec(clip({ exercises: [{ exercise: 'pushups', motion: 'pushups' },
      { exercise: 'squats', motion: GUIDES.squats.motion }], colorBy: 'speed' }), false, 'x');
    expect(many.style).toEqual({ highlight: 'auto', colorBy: 'speed' });
    expect(many.playback).toEqual({ autoplay: false, loop: true });
    const jab = clipSpec(clip({ technique: 'jab' }), true, 'jab');
    expect(jab).toMatchObject({ technique: 'jab', playback: { speed: 0.5 }, style: {} });
    expect(jab.frames).toBeUndefined();
  });
});
