import { describe, expect, it } from 'vitest';
import { GUIDES } from '../../src/guides/catalogue';
import { MESSAGES } from '../../src/i18n/t';
import { LOOPS } from '../../src/landing/card-state';
import { liveCard, liveCards, type CardEntry } from '../../src/landing/live-cards';
import { clipFrames, clipSpec, type Clip } from '../../src/landing/live-clip';
import { news, playing } from '../../src/landing/news';
import { JOINT_GROUPS } from '../../src/vision/framing';
import { LM } from '../../src/vision/types';
import { PRESET_VIEWS } from '../../src/viz3d/spec';
import { PLANS } from '../../src/workout/plans';

// The carousel's live cards (src/landing/live-cards.ts, live-clip.ts): derived from the news
// (src/landing/news.ts), one per entry whose feature record says what it plays, each playing
// that and leading to the feature's place in the app and to its entry of the news.

describe('the live cards of the carousel', () => {
  const cards = liveCards('/b/');
  const entries = playing(news());
  const entry = (plays: CardEntry['plays']): CardEntry => ({ id: 'x', opens: 'app/#/x',
    version: '1.0.0', plays });

  it('are the news entries that play, in news order, none typed by hand', () => {
    expect(cards.map((c) => c.id)).toEqual(entries.map((x) => x.id));
    expect(cards.length).toBeGreaterThan(3);
    // An entry that plays is a card more, with no edit of the carousel.
    expect(liveCards('/', [...news(), { ...entries[0], id: 'more' }]))
      .toHaveLength(cards.length + 1);
  });

  it('lead to the feature\'s place, and link its entry of the news and its release', () => {
    for (const x of entries) {
      const c = cards.find((y) => y.id === x.id)!;
      expect(c.href).toBe(`/b/${x.opens}`);
      expect(c.news).toBe(`#novinka-${x.id}`);
      expect(c.version).toBe(x.version);
    }
  });

  it('name their feature and what plays with catalogue keys that exist in both languages', () => {
    for (const c of cards) {
      expect(c.title).toBe(`showcase.feature.${c.id}.title`);
      for (const key of [c.title, ...c.plays]) {
        const m = MESSAGES.get(key);
        expect(m, key).toBeDefined();
        expect(m!.cs && m!.en, key).toBeTruthy();
      }
    }
  });

  it('play an exercise in its guide\'s motion, a technique, or a plan\'s first day', () => {
    const card = (plays: CardEntry['plays']) => liveCard('/', entry(plays));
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
    const desk = liveCard('/', entry({ exercise: 'shadowbox', camera: 'front',
      hidden: ['hips', 'knees', 'ankles'] }));
    const legs = [...JOINT_GROUPS.hips, ...JOINT_GROUPS.knees, ...JOINT_GROUPS.ankles];
    expect(desk.clip.hidden).toEqual(legs);
    const full = liveCard('/', entry({ exercise: 'shadowbox', camera: 'front' }));
    // Fewer bones drawn in the still.
    expect(desk.still.length).toBeLessThan(full.still.length);
    for (const f of clipFrames(desk.clip)) {
      expect(f.joints[LM.lKnee][3]).toBe(0);
      expect(f.joints[LM.lShoulder][3]).toBeGreaterThan(0);
    }
  });

  it('refuse a preview that names nothing the registries hold', () => {
    const bad = (plays: CardEntry['plays']) => () => liveCard('/', entry(plays));
    expect(bad({ technique: 'nope' })).toThrow(/no technique nope/);
    expect(bad({ technique: '1-2-3' })).toThrow(/1-2-3 has no terms name/);
    expect(bad({ plan: 'nope' })).toThrow(/no plan nope/);
    expect(bad({ exercise: 'nope' as 'pushups' })).toThrow(/no exercise nope/);
    expect(bad({ exercise: 'pushups', camera: 'nope' as 'side' })).toThrow(/no camera nope/);
    expect(bad({ exercise: 'pushups', hidden: ['nope' as 'hips'] }))
      .toThrow(/no joint group nope/);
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
