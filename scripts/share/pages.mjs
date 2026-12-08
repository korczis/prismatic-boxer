// The share pages of the site (src/ui/share.ts): one per route of the app, per index of a kind
// and per entity page, in every served language. What each says and which figure its preview
// shows is derived here from the route table and the entity registry; nothing is typed per page.
// The words around the registry's text are the catalogue's (content/i18n/share.json, through
// shareWord); a route's label and sentence are the route table's in each language. Where the
// registry has no English yet (a kind's names, a summary), the English page says it in Czech and
// the page lists that field in `fallbacks`, so the gap is counted, not hidden.
import { claimOf } from '../gates/claims.mjs';

/** The longest fact a card carries, in characters. */
export const FACT_MAX = 64;
/** The longest description a preview carries; longer ones end at a word with an ellipsis. */
export const DESCRIPTION_MAX = 200;
/** How long a figure window is when a page has only a motion, not a drawn figure (ms). */
export const MOTION_WINDOW = 1000;
/** How many figures an index or a route card shows side by side. */
export const PANELS = 3;
/** A fact read from the visitor's own journal ("máš 0 z 200": you have 0 of 200). */
const PERSONAL = /(?<!\p{L})máš(?!\p{L})/iu;
/** A row id must be a plain path segment: a share page is a directory named after it. */
const SAFE_ID = /^[A-Za-z0-9_-]+$/;
/** schema.org type of a row by kind; every other kind's rows are terms of a vocabulary. */
export const SCHEMA = { exercise: 'ExercisePlan', plan: 'ExercisePlan', planDay: 'ExercisePlan' };

/** The plain text of a fact's pieces. */
export const plain = (parts) => parts.map((p) => (typeof p === 'string' ? p
  : 'constant' in p ? p.value : p.text)).join('');

/** Cuts `s` at a word so that it is at most `n` characters, with an ellipsis when cut. */
export function clip(s, n = DESCRIPTION_MAX) {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[\s,.;:–-]+$/, '')}…`;
}

/**
 * One fact of a row for its card: the first row of its facts tables that is short, does not
 * repeat the row's group (the kicker says it), says nothing about this browser's own journal (a
 * rank's "máš 0 z 200" reads the visitor's history, which a build does not have) and is no claim
 * the claims gate would refuse; facts that name a source file come last. Null when there is none.
 */
export function factOf(e) {
  const rows = e.sections.flatMap((s) => s.blocks).filter((b) => b.t === 'facts')
    .flatMap((b) => b.rows).filter(([, parts]) => plain(parts) !== e.facet)
    .map(([label, parts]) => `${label}: ${plain(parts)}`)
    .filter((t) => t.length <= FACT_MAX && !PERSONAL.test(t) && !claimOf(t, true));
  return rows.find((t) => !/\.ts\b/.test(t)) ?? rows[0] ?? null;
}

/**
 * The figure of a row: its own drawing of the synthetic athlete; else the motion it is measured
 * on (its 3D hook's or its live chart's), with the joints it is about ringed; else the drawing
 * of the first row it relates to that has one; else `fallback`. `of` names the row whose figure
 * it is when it is not this one.
 */
export function figureOf(world, e, fallback) {
  const joints = e.hook?.joints ?? [];
  const lone = joints.length === 1 && joints[0] === 0;
  if (e.figure) {
    return { spec: e.figure, marks: joints.length <= 4 && !lone ? joints : [], of: null };
  }
  const motion = e.hook?.motion ?? e.charts.find((c) => c.type === 'demo')?.motion;
  if (motion) {
    return {
      spec: { motion, from: 0, to: MOTION_WINDOW, hand: null },
      marks: joints.length <= 4 ? joints : [],
      of: null,
    };
  }
  for (const r of [...world.out(e), ...world.back(e).map((b) => b.from)]) {
    const o = world.get(r);
    if (o?.figure) return { spec: o.figure, marks: [], of: o };
  }
  return fallback;
}

/** The English of a text that has none yet: the Czech, with the field recorded as a fallback. */
function inLocale(locale, cs, en, field, fallbacks) {
  if (locale === 'cs') return cs;
  if (en && en !== cs) return en;
  fallbacks.push(field);
  return cs;
}

/**
 * Every route a share page is written for, in order: the app's routes, each public kind's index,
 * each row of each public kind. A kind of the visitor's own journal (`personal`) has none: its
 * rows exist only in one browser.
 */
export function shareRoutes({ world, routes, entityRoot }) {
  const kinds = world.kinds.filter((k) => !k.personal);
  return [
    ...routes.map((r) => r.path),
    ...kinds.map((k) => `${entityRoot}/${k.id}`),
    ...kinds.flatMap((k) => world.rows(k.id).map((e) => `${entityRoot}/${k.id}/${e.id}`)),
  ];
}

/**
 * The model of every share page in every language. `x` carries {world, routes, entityRoot,
 * share (src/ui/share.ts), site, siteName} and `routesIn` ({locale: the route table as the app
 * renders it in that language}; absent, every language reads `routes`). Each page: {route,
 * locale, path, url, image, alternates, kicker, title, en, summary, fact, figures: [{spec, marks, label}], headTitle,
 * description, alt, type, jsonLd, fallbacks}.
 */
export function sharePages(x) {
  const { world, routes, entityRoot, share, site, siteName } = x;
    const kinds = world.kinds.filter((k) => !k.personal);
  for (const k of kinds) {
    for (const e of world.rows(k.id)) {
      if (!SAFE_ID.test(e.id)) {
        throw new Error(`share: ${k.id}/${e.id} is no plain path segment; give the row a plain id`);
      }
    }
  }
  const withFigure = (rows) => rows.filter((e) => e.figure);
  const exercises = withFigure(world.rows('exercise'));
  const first = exercises[0];
  const fallback = { spec: first.figure, marks: [], of: first };
  const link = (route, locale) => ({
    url: share.shareUrl(route, site, locale),
    path: share.sharePath(route, locale),
    image: share.shareImageUrl(route, site, locale),
    alternates: share.shareAlternates(route, site),
  });
  const website = (locale) => ({ '@type': 'WebSite', name: siteName, url: site,
    inLanguage: locale });
  const pages = [];
  for (const locale of share.LOCALES) {
    const say = (w) => share.shareWord(w, locale);
    const panelsOf = (rows, fb) => rows.slice(0, PANELS).map((e) => {
      const f = figureOf(world, e, fallback);
      return { spec: f.spec, marks: f.marks, label: e.title };
    }).concat(rows.length ? [] : [fb]);

    for (const [i, r] of routes.entries()) {
      const fallbacks = [];
      const own = x.routesIn?.[locale]?.[i];
      const label = inLocale(locale, r.label, own?.label, 'route.label', fallbacks);
      const blurb = inLocale(locale, r.blurb, own?.blurb, 'route.blurb', fallbacks);
      const isIndex = r.path === entityRoot;
      const count = kinds.reduce((n, k) => n + world.rows(k.id).length, 0);
      pages.push({
        route: r.path, locale, ...link(r.path, locale),
        kicker: say('app'),
        title: label,
        summary: blurb,
        fact: isIndex ? `${count} ${say('pages')} · ${world.links} ${say('links')}`
          : say('tagline'),
        figures: exercises.slice(0, PANELS).map((e) => ({ spec: e.figure, marks: [],
          label: e.title })),
        headTitle: `${label} — ${siteName}`,
        description: clip(blurb),
        alt: `${label}: ${say('athlete')} (${exercises.slice(0, PANELS).map((e) => e.title)
          .join(', ')})`,
        type: 'website',
        jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: label,
          description: clip(blurb), url: share.shareUrl(r.path, site, locale), inLanguage: locale,
          isPartOf: website(locale) },
        fallbacks,
      });
    }

    for (const k of kinds) {
      const fallbacks = [];
      const route = `${entityRoot}/${k.id}`;
      const rows = world.rows(k.id);
      const title = inLocale(locale, k.title, null, 'kind.title', fallbacks);
      const intro = inLocale(locale, k.intro, null, 'kind.intro', fallbacks);
      const figures = panelsOf(rows, { ...fallback, label: first.title });
      pages.push({
        route, locale, ...link(route, locale),
        kicker: say('index'),
        title,
        summary: intro,
        fact: `${rows.length} ${say('pages')}`,
        figures,
        headTitle: `${title} — ${say('index')} · ${siteName}`,
        description: clip(intro),
        alt: `${title}: ${say('athlete')} (${figures.map((f) => f.label).join(', ')})`,
        type: 'website',
        jsonLd: {
          '@context': 'https://schema.org', '@type': 'DefinedTermSet', name: title,
          description: clip(intro), url: share.shareUrl(route, site, locale), inLanguage: locale,
          isPartOf: website(locale),
          hasDefinedTerm: rows.map((e) => ({ '@type': 'DefinedTerm', name: e.title,
            termCode: e.id, url: share.shareUrl(`${route}/${e.id}`, site, locale) })),
        },
        fallbacks,
      });
    }

    for (const k of kinds) {
      for (const e of world.rows(k.id)) {
        const fallbacks = [];
        const route = `${entityRoot}/${k.id}/${e.id}`;
        const one = inLocale(locale, k.one, null, 'kind.one', fallbacks);
        const kindTitle = inLocale(locale, k.title, null, 'kind.title', fallbacks);
        const title = inLocale(locale, e.title, e.en, 'entity.title', fallbacks);
        const summary = inLocale(locale, e.summary, null, 'entity.summary', fallbacks);
        const facet = inLocale(locale, e.facet, null, 'entity.facet', fallbacks);
        const fact = factOf(e);
        if (fact && locale !== 'cs') fallbacks.push('entity.fact');
        const f = figureOf(world, e, fallback);
        const shows = f.of ? `${say('athlete')}: ${f.of.title}` : say('athlete');
        const type = SCHEMA[k.id] ?? 'DefinedTerm';
        pages.push({
          route, locale, ...link(route, locale),
          kicker: `${one} · ${facet}`,
          title,
          // The other language's name under the title: the English term on a Czech page.
          en: locale === 'cs' ? e.en : (e.en ? e.title : undefined),
          summary,
          fact: fact ?? `${say('linked')}: ${world.near(e)}`,
          figures: [{ spec: f.spec, marks: f.marks,
            label: f.of ? f.of.title : say('athleteShort') }],
          headTitle: `${title} — ${one} · ${siteName}`,
          description: clip(summary),
          alt: `${title} (${one}): ${shows}`,
          type: 'article',
          jsonLd: {
            '@context': 'https://schema.org', '@type': type, name: title,
            ...(e.en && locale === 'cs' ? { alternateName: e.en } : {}),
            description: clip(summary), url: share.shareUrl(route, site, locale),
            inLanguage: locale, image: share.shareImageUrl(route, site, locale),
            ...(type === 'DefinedTerm'
              ? { termCode: e.id, inDefinedTermSet: { '@type': 'DefinedTermSet', name: kindTitle,
                url: share.shareUrl(`${entityRoot}/${k.id}`, site, locale) } }
              : { exerciseType: facet }),
            isPartOf: website(locale),
          },
          fallbacks,
        });
      }
    }
  }
  return pages;
}

/** How many English pages fall back to Czech, by field: the list the i18n gate will close. */
export function fallbackCounts(pages) {
  const out = {};
  for (const p of pages) for (const f of p.fallbacks) out[f] = (out[f] ?? 0) + 1;
  return out;
}
