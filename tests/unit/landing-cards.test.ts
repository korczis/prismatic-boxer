import { describe, expect, it } from 'vitest';
import { TECHNIQUES } from '../../src/analysis/techniques';
import { OVERLAYS } from '../../src/biomech/exercise';
import { buildWorld } from '../../src/entities/registry';
import { parseEntityPath } from '../../src/entities/route';
import type { Ref } from '../../src/entities/types';
import { GUIDES } from '../../src/guides/catalogue';
import {
  CARD_VIEWS, exerciseFrames, hasSides, litJoints, LOOPS, readCards, readGauge, wantsCards,
  writeCards, writeGauge, type CardSettings,
} from '../../src/landing/card-state';
import { cameraFor, panelHtml } from '../../src/landing/card-panel';
import { GAUGE_STILL_MS, gaugeHtml, gaugeReplay, INSIGHT, loadHtml } from '../../src/landing/insight';
import { demoWeeks, esc, renderPage, tileLinks } from '../../src/landing/render';
import { stillSvg, tileGroups, tiles } from '../../src/landing/tiles';
import { DEMO_WEEKS } from '../../src/store/demo';
import { EXERCISES, LANDMARK_COUNT, LM } from '../../src/vision/types';
import { labHref } from '../../src/viz3d/panel';
import { parseSpec } from '../../src/viz3d/spec';
import { PRESET_NAMES } from '../../src/viz3d/view';

// Plan issue I040: the live cards of the landing's #cviky, derived from the app's registries. The
// real page in a real browser is tests/e2e/landing-cards.spec.ts.

const page = renderPage('/b/');
const all = tiles();

describe('the cards come from the registries', () => {
  it('has one card per exercise and technique, each with its own id', () => {
    expect(new Set(all.map((t) => t.id)).size).toBe(EXERCISES.length + TECHNIQUES.length);
    expect(all.filter((t) => t.kind === 'exercise').map((t) => t.id)).toEqual([...EXERCISES]);
    expect(all.filter((t) => t.kind === 'technique').map((t) => t.id).sort())
      .toEqual(TECHNIQUES.map((t) => t.id).sort());
    const groups = tileGroups(all);
    expect(groups[0]).toEqual({ id: 'exercise', title: 'Cviky', count: EXERCISES.length });
    expect(groups.reduce((n, g) => n + g.count, 0)).toBe(all.length);
  });

  it('renders each as one link to its page, with a still, its guide and its own address', () => {
    const world = buildWorld({ sessions: [] });
    for (const t of all) {
      const to = tileLinks('/b/', t);
      const ref = parseEntityPath(to.page.split('#')[1]) as Ref;
      expect(world.get(ref)?.title, to.page).toBe(t.name);
      expect(page).toContain(`<a href="${esc(to.page)}" data-card data-testid="card-${t.id}"`);
      expect(page).toContain(`href="${esc(to.guide)}" data-testid="card-guide"`);
      expect(page).toContain(`href="?card=${t.id}#cviky" data-toggle`);
      expect(to.lab).toBe(t.kind === 'exercise' ? null : `/b/app/${labHref(t)}`);
      expect(t.still).not.toContain('NaN');
      expect(t.text).not.toContain('{');
      expect(t.text.length).toBeGreaterThan(20);
    }
  });

  it('offers a stance where the movement has one and is not itself one', () => {
    const stance = (id: string) => all.find((t) => t.id === id)!.stance;
    expect(stance('jab')).toBe('orthodox');
    expect(stance('shadowbox')).toBe('orthodox');
    expect(stance('pushups')).toBeNull();
    for (const t of all.filter((x) => x.group === 'stance')) expect(t.stance).toBeNull();
  });

  it('draws a still inside its box', () => {
    const numbers = [...stillSvg('pushups', 1000, [25, 12]).match(/ d="([^"]*)"/)![1]
      .matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(numbers.length).toBeGreaterThan(20);
    for (const [x, y] of numbers) {
      expect(x >= 0 && x <= 160 && y >= 0 && y <= 120).toBe(true);
    }
  });
});

describe('an exercise as a clip of the 3D component', () => {
  it('is a whole loop the component accepts, with the lowest joint at one height', () => {
    for (const ex of EXERCISES) {
      const frames = exerciseFrames(ex, GUIDES[ex].motion);
      expect(parseSpec({ frames, style: { highlight: litJoints(ex) } }).errors, ex).toEqual([]);
      expect(frames.at(-1)!.t, ex).toBeCloseTo(LOOPS[ex].ms, 3);
      expect(frames[0].joints).toHaveLength(LANDMARK_COUNT);
      const low = frames.map((f) => Math.max(...f.joints.map((j) => j[1])));
      expect(Math.max(...low) - Math.min(...low), ex).toBeLessThan(1e-9);
      // It loops: the last pose is the first one again.
      const gap = Math.max(...frames[0].joints.map((j, i) =>
        Math.hypot(...[0, 1, 2].map((k) => j[k] - frames.at(-1)!.joints[i][k]))));
      expect(gap, ex).toBeLessThan(0.02);
    }
    // The hips of a squat go down, the feet stay.
    const squat = exerciseFrames('squats', 'squats');
    const hip = (i: number) => squat[i].joints[LM.lHip][1];
    expect(hip(Math.round(squat.length / 2)) - hip(0)).toBeGreaterThan(0.2);
  });
});

describe('the address keeps a card', () => {
  const base: CardSettings = { speed: 0.5, view: 'own', side: 'left', stance: 'orthodox' };
  const none = { card: null, group: null, paused: false, maximised: false, settings: {} };

  it('reads what it wrote and leaves the rest of the query alone', () => {
    const state = { card: 'jab', group: null, paused: true, maximised: true,
      settings: { speed: 0.25, view: 'side', side: 'right', stance: 'southpaw' } } as const;
    const q = writeCards('?motion=faults&card=old&max=karta', state, base);
    expect(q).toBe('?motion=faults&cp=0&card=jab&cs=0.25&cv=side&cd=right&ct=southpaw&max=karta');
    expect(readCards(q)).toEqual(state);
    expect(writeCards(q, none, null)).toBe('?motion=faults');
    expect(writeCards('?card=jab', none, null)).toBe('');
    expect(writeCards('?max=hero', { ...none, card: 'jab', group: 'punch' }, base))
      .toBe('?max=hero&cg=punch&card=jab');
  });

  it('refuses values no control offers', () => {
    expect(readCards('?cs=7&cv=toString&cd=up&ct=none')).toEqual(none);
    expect([wantsCards('?motion=faults'), wantsCards('?max=hero'), wantsCards('?max=karta'),
      wantsCards('?cg=punch')]).toEqual([false, false, true, true]);
    expect(readGauge(writeGauge('?card=jab', 'plank'))).toBe('plank');
    expect(readGauge('')).toBeNull();
  });

  it('turns the settings into a camera', () => {
    expect(cameraFor(base, [25, 12])).toMatchObject({ yaw: 25, pitch: 12 });
    expect(cameraFor({ ...base, side: 'right' }, [25, 12])).toMatchObject({ yaw: 335, pitch: 12 });
    expect(cameraFor({ ...base, side: 'right', view: 'side' }, [25, 12]).yaw).toBe(270);
    expect(cameraFor({ ...base, side: 'right', view: 'top' }, [25, 12]).yaw).toBe(0);
    expect([hasSides('own'), hasSides('front')]).toEqual([true, false]);
    for (const v of ['front', 'side', 'top'] as const) expect(CARD_VIEWS[v]).toBe(PRESET_NAMES[v]);
  });

  it('says the state on the controls and disables a side the view does not have', () => {
    const html = panelHtml({ ...base, view: 'front', stance: 'southpaw', side: 'right' }, true, true, 'x');
    for (const text of ['Postoj: pravá vpředu', 'Strana: pravá', 'Pauza', 'Zavřít celou',
      '<option value="front" selected>', '0,25×']) expect(html).toContain(text);
    expect(html).toMatch(/data-testid="card-side"[^>]* disabled>/);
    const plain = panelHtml({ ...base, stance: null }, false, false, '');
    expect(plain).not.toContain('card-stance');
    expect(plain).toContain('Přehrát');
  });
});

describe('the analyses card and the threshold gauge', () => {
  it('shows the demo journal week by week and says whose data it is', () => {
    const weeks = demoWeeks();
    expect(weeks).toHaveLength(DEMO_WEEKS);
    expect(weeks.reduce((n, w) => n + w.trainings, 0)).toBeGreaterThan(DEMO_WEEKS);
    const html = loadHtml(weeks, 3, false);
    expect(page).toContain(html);
    expect(html).toContain(INSIGHT.demo);
    expect(html.match(/data-days=/g)).toHaveLength(DEMO_WEEKS);
    expect(loadHtml(weeks, 3, true)).toContain(INSIGHT.own);
  });

  it('reads every exercise\'s gauge from the training overlay, thresholds by name', () => {
    for (const ex of EXERCISES) {
      expect(OVERLAYS[ex].exercise).toBe(ex);
      const at = gaugeReplay(ex, GUIDES[ex].motion);
      const html = gaugeHtml(at(1500));
      expect(html).not.toContain('NaN');
      for (const t of at(1500).ticks) expect(html).toContain(t.name);
      expect(page).toContain(`data-testid="gauge-${ex}"`);
    }
    // The page is built with a reading, whichever exercise comes first.
    for (const ex of EXERCISES) {
      expect(gaugeReplay(ex, GUIDES[ex].motion)(GAUGE_STILL_MS).value, ex).not.toBeNull();
    }
    expect(page).toMatch(/data-testid="gauge-value">[^<–]*\d[^<–]*<\/span>/);
    const pushups = gaugeReplay('pushups', 'pushups');
    expect(pushups(0).status).toMatch(/^0/);
    expect(pushups(4500).status).toMatch(/^[12] /);
    expect(gaugeHtml({ ...pushups(4500), value: null })).toContain('–');
  });
});
