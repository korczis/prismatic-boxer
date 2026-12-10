import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUSHUP_DOWN, PUSHUP_SHALLOW, PUSHUP_UP } from '../../src/analysis/pushups';
import {
  BODY_MARK, fillLanding, FOOTER_MARK, HEAD_MARK, landingHtml, NAV_MARK, renderHead,
} from '../../src/landing/html';
import {
  boneAlpha, EXERCISE_LABEL, FACE, FAULT_LABEL, framing, jointAlpha, LiveDiagnosis, place, seen,
} from '../../src/landing/live';
import { SEEN_VISIBILITY } from '../../src/vision/framing';
import { BONES, EXERCISES } from '../../src/vision/types';
import { EXERCISE_NAME, FAULT_TEXT } from '../../src/ui/labels';
import {
  DEFAULT_MOTION, exercisesOf, isMotion, motionOf, MOTIONS, needsScripts, programmeFor,
  programmeOf, readMaximised, readMotion, writeMaximised, writeMotion,
} from '../../src/landing/motions';
import { EXERCISE_FILES } from '../../src/content';
import { P5_VERSION, preventTranslationFetch, translationKey } from '../../src/landing/p5-offline';
import { byRole, ECOSYSTEM, ROLE_NAME, ROLE_ORDER } from '../../src/landing/ecosystem';
import { pipelines, pipelineSvg } from '../../src/landing/pipeline';
import {
  appHref, ecosystem, esc, FOOTER_CLOSE, FOOTER_OPEN, footer, landingSections, NAV_CLOSE,
  NAV_OPEN, NAV_PRIMARY, navbar, prose, renderPage, sourceChip,
} from '../../src/landing/render';
import {
  APP_ROUTES, num, REPO_URL, SITE_URL, sourceUrl, STORY, STORY_STATUS, type SourceLink,
} from '../../src/landing/story';
import { DETECT_HOLD } from '../../src/analysis/coach';
import { GUARD_GRACE } from '../../src/analysis/shadowbox';
import {
  circlesOption, circleVitals, elbowOption, elbowVitals, tokens,
} from '../../src/landing/vitals';
import { programmeAt, programmeLength, PROGRAMMES } from '../../src/demo/synth';
import { plannedTotals } from '../../src/landing/control';
import { defaultRoutine } from '../../src/store/journal';
import { DEFAULT_SETTINGS } from '../../src/workout/types';

describe('story', () => {
  it('tells the six stations of an emergency visit, in order, with unique anchors', () => {
    expect(STORY_STATUS).toBe('draft');
    expect(STORY.chart.map((c) => c.station)).toEqual([
      'Příjem', 'Triáž', 'Diagnóza', 'Ošetření', 'Propouštěcí zpráva', 'Lékařské tajemství',
    ]);
    const ids = STORY.chart.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of STORY.chart) expect(c.points.length).toBeGreaterThan(0);
    // The numbers are the default routine's, as the app builds it (src/landing/control.ts).
    const t = plannedTotals();
    expect(t).toMatchObject({ workS: 900, restS: 285, sets: 8, repsBy: { pushups: 20 } });
    const body = STORY.chart[4].body as (x: typeof t) => string;
    expect(body(t)).toContain(`${num(t.workS)} s měřené práce`);
    expect(body(t)).toContain(t.reps);
    expect((STORY.chart[3].body as (x: typeof t) => string)(t))
      .toContain(t.order.map((e) => EXERCISE_NAME[e]).join(' → '));
    expect(plannedTotals({ ...defaultRoutine(DEFAULT_SETTINGS), order: ['squats'] }))
      .toMatchObject({ workS: 0, sets: 2, repsBy: { squats: 27 } });
  });

  it('says the tagline and names the mechanism of every station', () => {
    expect(STORY.hero.kicker).toBe('Pohotovost pro tvou techniku');
    expect(STORY.meta.title).toContain('techniku');
    for (const c of STORY.chart) {
      expect(c.mechanism.length).toBeGreaterThan(20);
      expect(c.links.length).toBeGreaterThan(0);
    }
  });

  it('reads every threshold it quotes from the analysers', () => {
    const triage = STORY.chart.find((c) => c.id === 'triaz')!;
    expect(triage.mechanism).toContain(`${num(DETECT_HOLD / 1000)} s`);
    const diagnosis = STORY.chart.find((c) => c.id === 'diagnoza')!;
    expect(diagnosis.points.join(' ')).toContain(`${num(GUARD_GRACE / 1000)} s`);
    expect(num(0.8)).toBe('0,8');
  });

  it('links only to files that exist and headings the documents have', () => {
    // GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens.
    const slug = (h: string) => h.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '')
      .replace(/ /g, '-');
    const links: SourceLink[] = [
      ...STORY.chart.flatMap((c) => c.links),
      STORY.simulator.source, STORY.vitals.elbow.source, STORY.vitals.circles.source,
      ...STORY.pipeline.steps.map((s) => ({ label: s.name, path: s.path })),
      ...STORY.pipeline.prose.flat().flatMap((r) => (typeof r === 'string' ? [] : [
        { label: r.text, path: r.path }])),
      ...STORY.tech.items.map((t) => ({ label: t.name, path: t.path })),
      ...STORY.faq.flatMap((f) => ('link' in f && f.link ? [f.link] : [])),
    ];
    expect(links.length).toBeGreaterThan(25);
    for (const l of links) {
      const [file, anchor] = l.path.split('#');
      expect(existsSync(file), l.path).toBe(true);
      if (!anchor) continue;
      const headings = readFileSync(file, 'utf8').split('\n')
        .filter((line) => /^#{1,6} /.test(line)).map((line) => slug(line.replace(/^#+ /, '')));
      expect(headings, l.path).toContain(anchor);
    }
    expect(sourceUrl('a.ts')).toBe(`${REPO_URL}/blob/main/a.ts`);
  });

  it('names every fault and every exercise from the app\'s own tables', () => {
    // Derived, never typed: a new exercise or fault in src/ui/labels.ts reaches the landing.
    expect(EXERCISE_LABEL).toBe(EXERCISE_NAME);
    expect(FAULT_LABEL).toBe(FAULT_TEXT);
    expect(Object.keys(EXERCISE_LABEL).sort()).toEqual([...EXERCISES].sort());
    for (const ex of EXERCISES) expect(EXERCISE_LABEL[ex].length).toBeGreaterThan(0);
    for (const [f, text] of Object.entries(FAULT_TEXT)) {
      expect(FAULT_LABEL[f as keyof typeof FAULT_LABEL]).toBe(text);
    }
  });
});

describe('the motions of the simulator', () => {
  it('show the exercises their programmes show, and need the scripts of the scripted ones', () => {
    // Every exercise the athlete performs alone is a motion of its own, then the faults.
    expect(Object.fromEntries(MOTIONS.map((m) => [m.id, exercisesOf(m.id)]))).toEqual({
      ...Object.fromEntries(EXERCISES.map((e) => [e, [e]])),
      faults: ['pushups', 'shadowbox'],
    });
    expect(MOTIONS.map((m) => m.label).slice(0, EXERCISES.length))
      .toEqual(EXERCISES.map((e) => EXERCISE_NAME[e]));
    expect(MOTIONS.filter((m) => needsScripts(m.id)).map((m) => m.id))
      .toEqual([...EXERCISES.filter((e) => e in EXERCISE_FILES), 'faults']);
  });

  it('take each exercise from the programme that shows it alone, fewest segments first', () => {
    expect(programmeFor('armCircles')).toBe('circles');
    expect(programmeFor('jumpingJacks')).toBe('jacks');
    // A programme of several segments of one exercise loses to one of a single segment.
    expect(programmeFor('shadowbox', {
      many: [{ motion: 'shadowbox', ms: 1 }, { motion: 'shadowbox', ms: 1 }],
      one: [{ motion: 'idle', ms: 1 }, { motion: 'shadowbox', ms: 1 }],
    })).toBe('one');
    expect(programmeFor('plank', { none: [{ motion: 'idle', ms: 1 }] })).toBeUndefined();
    // A drill the athlete's labels do not count qualifies for no exercise.
    expect(programmeFor('shadowbox', { drill: [{ motion: 'boxOrthodox', ms: 1 }] }))
      .toBeUndefined();
  });
});

describe('motion state in the URL', () => {
  it('reads and writes ?motion= and ?max= without dropping other parameters', () => {
    expect(readMotion('')).toBe(DEFAULT_MOTION);
    expect(readMotion('?motion=nope')).toBe(DEFAULT_MOTION);
    expect(readMotion('?motion=faults')).toBe('faults');
    expect(writeMotion('?utm=x', 'armCircles')).toBe('?utm=x&motion=armCircles');
    // An old link that named arm circles by their programme still opens them.
    expect(readMotion('?motion=circles')).toBe('armCircles');
    expect(motionOf(null)).toBeNull();
    // The virtual camera still names arm circles by their programme.
    expect(programmeOf('circles')).toBe(programmeOf('armCircles'));
    expect(() => programmeOf('nope')).toThrow(/no motion nope/);
    expect(motionOf('nope')).toBeNull();
    expect(readMaximised('?max=hero')).toBe(true);
    expect(readMaximised('?max=other')).toBe(false);
    expect(writeMaximised('?motion=faults', true)).toBe('?motion=faults&max=hero');
    expect(writeMaximised('?max=hero', false)).toBe('');
    expect(writeMaximised('?motion=x&max=hero', false)).toBe('?motion=x');
    expect(isMotion('pushups')).toBe(true);
    expect(isMotion(3)).toBe(false);
  });

  it('maps every motion to a demo programme', () => {
    for (const m of MOTIONS) expect(programmeOf(m.id)).toBe(PROGRAMMES[m.programme]);
  });
});

describe('live diagnosis', () => {
  it('recognises push-ups and counts them as the clock advances', () => {
    const live = new LiveDiagnosis(PROGRAMMES.pushups);
    expect(live.diagnosis()).toEqual({ detected: null, count: 0, faults: [] });
    let d = live.step(0).diagnosis;
    for (let t = 0; t <= 11500; t += 16) d = live.step(t).diagnosis;
    expect(d.detected).toBe('pushups');
    expect(d.count).toBe(5);
    expect(live.step(11500).frame).not.toBeNull();
  });

  it('keeps the latest faults, newest first, and starts afresh on each loop', () => {
    const live = new LiveDiagnosis(PROGRAMMES.faults);
    let d = live.step(0).diagnosis;
    for (let t = 0; t <= 8500; t += 33) d = live.step(t).diagnosis;
    expect(d.faults[0]).toBe('hipsSag');
    expect(d.faults.length).toBeLessThanOrEqual(3);
    // The next loop begins: the coach starts again with nothing found.
    d = live.step(live.length + 10).diagnosis;
    expect(d).toEqual({ detected: null, count: 0, faults: [] });
  });

  it('replays at most two seconds after a long pause', () => {
    const live = new LiveDiagnosis(PROGRAMMES.pushups);
    live.step(0);
    const { diagnosis } = live.step(15000);
    // Without the cap the coach would have replayed fifteen seconds and seen seven reps.
    expect(diagnosis.count).toBeLessThanOrEqual(1);
  });

  it('frames each programme once, around every visible joint', () => {
    const plank = framing(PROGRAMMES.pushups);
    const standing = framing(PROGRAMMES.shadowbox);
    expect(plank.w).toBeGreaterThan(plank.h);
    expect(standing.h).toBeGreaterThan(standing.w);
  });

  it('reads a missing, NaN or infinite confidence as unseen, never as fully visible', () => {
    const at = (visibility?: number) => ({ x: 0.5, y: 0.5, z: 0, visibility });
    for (const v of [undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(jointAlpha(at(v)), String(v)).toBe(0);
      expect(boneAlpha(at(1), at(v)), String(v)).toBe(0);
      expect(seen(at(v)), String(v)).toBe(false);
    }
    expect(jointAlpha(undefined)).toBe(0);
    expect(jointAlpha(at(0.8))).toBe(0.8);
    expect(boneAlpha(at(0.9), at(0.6))).toBe(0.6);
    expect(seen(at(SEEN_VISIBILITY))).toBe(true);
    expect(seen(at(SEEN_VISIBILITY - 0.01))).toBe(false);
  });

  it('keeps the skeleton off the portrait\'s face in every motion, desktop and phone', () => {
    const joints = [...new Set(BONES.flat())];
    // One assertion over the misplaced joints: one per joint and frame took most of the time.
    const wrong: string[] = [];
    for (const m of MOTIONS) {
      const programme = programmeOf(m.id);
      const f = framing(programme);
      for (let t = 0; t < programmeLength(programme); t += 50) {
        const frame = programmeAt(programme, t)!;
        // The hero canvas measured at 1280 px (566 × 425) and at 390 px (330 × 248).
        for (const [width, height] of [[566, 425], [330, 248]]) {
          for (const i of joints) {
            const q = place(frame.image[i], f, width, height);
            const inFace = q.x > FACE.x0 * width && q.x < FACE.x1 * width
              && q.y > FACE.y0 * height && q.y < FACE.y1 * height;
            if (inFace || !(q.x >= 0 && q.y <= height)) {
              wrong.push(`${m.id} joint ${i} at ${t} ms, ${width} px`);
            }
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('vital signs', () => {
  it('derives the elbow curve and ten reps from the push-up analyser', () => {
    const v = elbowVitals();
    expect(v.reps).toHaveLength(10);
    expect(Math.max(...v.series.map((p) => p[1]))).toBeGreaterThan(PUSHUP_UP);
    expect(Math.min(...v.series.map((p) => p[1]))).toBeLessThan(PUSHUP_DOWN);
  });

  it('draws the thresholds from the analyser constants, in both themes', () => {
    for (const dark of [true, false]) {
      const o = elbowOption(elbowVitals(4000), { dark });
      const lines = o.series[0].markLine.data.map((d) => d.yAxis);
      expect(lines).toEqual([PUSHUP_UP, PUSHUP_SHALLOW, PUSHUP_DOWN]);
      expect(o.series[0].markPoint.data).toHaveLength(2);
      expect(o.series[0].lineStyle.color).toBe(tokens({ dark }).line);
    }
  });

  it('unwraps arm circles forward then backward, with each circle marked', () => {
    const v = circleVitals();
    const peak = Math.max(...v.series.map((p) => p[1]));
    expect(peak).toBeGreaterThan(4.9);
    expect(v.series.at(-1)![1]).toBeLessThan(0.5);
    expect(v.circles.filter((c) => c.direction === 'forward')).toHaveLength(5);
    expect(v.circles.filter((c) => c.direction === 'backward')).toHaveLength(5);
    const o = circlesOption(v, { dark: false });
    const marks = o.series[0].markPoint.data;
    expect(marks[0].value).toBe('↻');
    expect(marks.at(-1)!.value).toBe('↺');
  });
});

describe('pipeline diagram', () => {
  it('draws one box per station and one arrow per link, in both orientations', () => {
    const { horizontal, vertical } = pipelines();
    for (const svg of [horizontal, vertical]) {
      expect(svg.match(/class="pl-node"/g)).toHaveLength(STORY.pipeline.steps.length);
      expect(svg.match(/class="pl-link"/g)).toHaveLength(STORY.pipeline.steps.length - 1);
    }
    expect(horizontal).toContain('pl-arrow-h');
    expect(vertical).toContain('pl-arrow-v');
    const svg = pipelineSvg([{ id: 'a', name: '<x>', detail: '"y"' }], false, 'L');
    expect(svg).toContain('&lt;x&gt;');
  });
});

describe('page markup', () => {
  const page = renderPage('/prismatic-boxer/');

  it('escapes text', () => {
    expect(esc('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });

  it('links every call to action into the app under the base path', () => {
    for (const route of Object.keys(APP_ROUTES) as Array<keyof typeof APP_ROUTES>) {
      expect(page).toContain(`href="${esc(appHref('/prismatic-boxer/', route))}"`);
    }
    expect(appHref('/', 'camera')).toBe('/app/#/trenink?mode=auto&src=camera');
    expect(page).toContain(REPO_URL);
  });

  it('renders every station, the simulator, both charts and the FAQ', () => {
    for (const c of STORY.chart) expect(page).toContain(`id="${c.id}"`);
    for (const m of MOTIONS) expect(page).toContain(`data-testid="motion-${m.id}"`);
    for (const id of ['hero-canvas', 'hero-count', 'landing-start-camera', 'landing-start-demo',
      'landing-start-routine', 'chart-elbow', 'chart-circles', 'theme-toggle']) {
      expect(page).toContain(`data-testid="${id}"`);
    }
    for (const f of STORY.faq) expect(page).toContain(esc(f.q));
    for (const id of landingSections()) expect(page).toContain(`href="#${id}" data-section="${id}"`);
  });

  it('renders source links as chips and prose with inline links', () => {
    const chip = sourceChip({ label: 'x', path: 'src/x.ts' });
    expect(chip).toContain(`href="${sourceUrl('src/x.ts')}"`);
    expect(chip).toContain('min-h-12');
    expect(prose(['a ', { text: '<b>', path: 'docs/y.md' }, '.'])).toBe(
      `<p>a <a href="${sourceUrl('docs/y.md')}" data-source="docs/y.md">&lt;b&gt;</a>.</p>`,
    );
    expect(page).toContain('data-testid="explainer"');
    expect(page.match(/data-source="/g)!.length).toBeGreaterThan(25);
  });

  it('keeps every in-page link pointing at an anchor that exists', () => {
    const anchors = new Set([...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    for (const id of landingSections()) expect(anchors).toContain(id);
  });

  it('builds the navbar from the sections: the primary ones in its row, the rest behind more', () => {
    const bar = navbar('/', '', ['funkce', 'novinky']);
    expect(bar).toContain('href="#funkce" data-section="funkce" class="flex');
    expect(bar).toContain('data-dropdown-toggle="nav-more"');
    expect(bar).toMatch(/id="nav-more"[^]*href="#novinky"/);
    expect(navbar('/', '', ['funkce'])).not.toContain('nav-more');
    expect(navbar('/', '/x/', ['faq'])).toContain('href="/x/#faq"');
    expect(landingSections()).toEqual(expect.arrayContaining([...NAV_PRIMARY]));
  });
});

describe('index.html rendering', () => {
  it('fills the head and body marks of the landing document only', () => {
    const doc = `<head>${HEAD_MARK}</head><body>${BODY_MARK}</body>`;
    const out = fillLanding(doc, '/');
    expect(out).toContain(`<title>${esc(STORY.meta.title)}</title>`);
    expect(out).toContain('data-testid="hero-canvas"');
    expect(out).not.toContain(BODY_MARK);
    expect(fillLanding('<body>app</body>', '/')).toBe('<body>app</body>');
  });

  it('publishes absolute social-card URLs', () => {
    const head = renderHead();
    expect(head).toContain(`content="${SITE_URL}og/og.png"`);
    expect(head).toContain(`<link rel="canonical" href="${SITE_URL}">`);
  });

  it('is a Vite plugin that renders with the resolved base', () => {
    const plugin = landingHtml();
    plugin.configResolved({ base: '/prismatic-boxer/' });
    const out = plugin.transformIndexHtml.handler(`${HEAD_MARK}${BODY_MARK}`);
    expect(out).toContain('href="/prismatic-boxer/app/#/"');
    expect(plugin.transformIndexHtml.order).toBe('pre');
  });

  it('the committed index.html carries both marks', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain(HEAD_MARK);
    expect(html).toContain(BODY_MARK);
  });
});

describe('p5 offline translations', () => {
  it('pins the installed p5 version', () => {
    const pkg = JSON.parse(readFileSync('node_modules/p5/package.json', 'utf8'));
    expect(P5_VERSION).toBe(pkg.version);
  });

  it('stores an empty translation once, so p5 fetches nothing', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    preventTranslationFetch(() => storage, 'cs-CZ');
    expect(store.get(translationKey('cs-CZ'))).toBe('{}');
    store.set(translationKey('cs-CZ'), '{"a":1}');
    preventTranslationFetch(() => storage, 'cs-CZ');
    expect(store.get(translationKey('cs-CZ'))).toBe('{"a":1}');
  });

  it('survives storage that refuses access', () => {
    expect(() => preventTranslationFetch(() => {
      throw new Error('denied');
    }, 'en')).not.toThrow();
  });
});

describe('index.html shell', () => {
  it('carries the Pro navbar and footer tags the renderer uses, around its marks', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    expect(html).toContain(`${NAV_OPEN}${NAV_MARK}${NAV_CLOSE}`);
    expect(html).toContain(`${FOOTER_OPEN}${FOOTER_MARK}${FOOTER_CLOSE}`);
  });

  it('fills the shell into exactly the page renderPage gives', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const out = fillLanding(html, '/prismatic-boxer/').replace(/\s+/g, ' ');
    const page = renderPage('/prismatic-boxer/').replace(/\s+/g, ' ');
    expect(out).toContain(page.slice(0, 400));
    for (const mark of [NAV_MARK, BODY_MARK, FOOTER_MARK, HEAD_MARK]) {
      expect(out).not.toContain(mark);
    }
    expect(out.replace(/>\s+</g, '><')).toContain(page.replace(/>\s+</g, '><'));
  });
});

describe('the owner\'s projects BoxER is built on', () => {
  it('names each project once, over https, with every claimed use present in the tree', () => {
    const ids = ECOSYSTEM.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of ECOSYSTEM) {
      expect(e.url).toMatch(/^https:\/\//);
      expect(ROLE_ORDER).toContain(e.role);
      expect(e.en.length).toBeGreaterThan(0);
      expect(e.cs.length).toBeGreaterThan(0);
      for (const p of e.evidence) expect(existsSync(join(process.cwd(), p)), p).toBe(true);
      if (e.role !== 'sibling') expect(e.evidence.length, e.id).toBeGreaterThan(0);
    }
  });

  it('orders them by role, keeping the listed order within a role', () => {
    const roles = byRole().map((e) => ROLE_ORDER.indexOf(e.role));
    expect(roles).toEqual([...roles].sort((a, b) => a - b));
    const mixed = [ECOSYSTEM[4], ECOSYSTEM[0], ECOSYSTEM[5]];
    expect(byRole(mixed).map((e) => e.id)).toEqual(['majordomus', 'oscilla', 'algoglyph']);
  });

  it('links every project from the footer, under its Czech role', () => {
    const nav = ecosystem();
    expect(footer('/')).toContain(nav);
    expect(nav).toContain(`aria-label="${STORY.footer.ecosystem}"`);
    for (const e of ECOSYSTEM) {
      expect(nav).toContain(`href="${esc(e.url)}" data-testid="eco-${e.id}"`);
      expect(nav).toContain(esc(ROLE_NAME[e.role].cs));
    }
  });
});
