import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  boxerKeys, CSP, cspMeta, deleteAll, KEY_PREFIX, traffic, UNPREFIXED_KEYS, withCsp,
} from '../../src/privacy/local';
import { METRICS_URL, refuseMetrics } from '../../src/privacy/metrics';
import { THEME_KEY } from '../../src/theme/themes';

/** A storage like the browser's, over a Map. */
function storage(entries: Record<string, string>) {
  const m = new Map(Object.entries(entries));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    keys: () => [...m.keys()],
  };
}

describe('content security policy (R07)', () => {
  it('lets no script connect to another origin', () => {
    const directives = Object.fromEntries(CSP.split('; ').map((d) => {
      const [name, ...values] = d.split(' ');
      return [name, values];
    }));
    expect(directives['connect-src']).toEqual(["'self'", 'data:', 'blob:']);
    expect(directives['default-src']).toEqual(["'self'"]);
    expect(directives['object-src']).toEqual(["'none'"]);
    for (const values of Object.values(directives)) {
      for (const v of values) expect(v, 'no other host is named').not.toMatch(/^https?:|^\*$/);
    }
  });

  it('goes into a page right after its charset, once', () => {
    const page = '<html><head>\n    <meta charset="utf-8">\n    <title>x</title></head></html>';
    const out = withCsp(page);
    expect(out).toContain(`<meta charset="utf-8">\n    ${cspMeta()}\n    <title>`);
    expect(withCsp(out)).toBe(out);
    expect(() => withCsp('<html><head></head></html>')).toThrow(/without <meta charset>/);
  });
});

describe('the usage report of MediaPipe', () => {
  it('is refused before it is a request; every other request passes', async () => {
    const sent: unknown[] = [];
    const scope = { fetch: (async (input: unknown) => {
      sent.push(input);
      return new Response('ok');
    }) as typeof fetch };
    refuseMetrics(scope);
    const once = scope.fetch;
    refuseMetrics(scope);
    expect(scope.fetch, 'guarded once, however often the camera starts').toBe(once);
    const post = { method: 'POST', body: 'x' };
    for (const input of [METRICS_URL, new URL(METRICS_URL), new Request(METRICS_URL, post)]) {
      expect((await scope.fetch(input, post)).status).toBe(403);
    }
    expect(sent).toEqual([]);
    expect(await (await scope.fetch('/models/pose.task')).text()).toBe('ok');
    expect(sent).toEqual(['/models/pose.task']);
  });

  it('goes to the address the installed package holds', () => {
    const bundle = readFileSync('node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', 'utf8');
    const hosts = new Set(bundle.match(/https?:\/\/[\w./-]+/g));
    expect([...hosts]).toEqual([METRICS_URL]);
  });
});

describe('what left the device', () => {
  const origin = 'https://korczis.github.io';
  it('counts requests to another origin, never memory of the page', () => {
    expect(traffic([
      { name: `${origin}/prismatic-boxer/assets/app.js` },
      { name: '/prismatic-boxer/models/pose.task' },
      { name: 'data:image/png;base64,AAAA' },
      { name: `blob:${origin}/1234` },
    ], origin)).toEqual({ requests: 4, offDevice: 0 });
    expect(traffic([{ name: 'https://example.com/x.js' }], origin))
      .toEqual({ requests: 1, offDevice: 1 });
    expect(traffic([], origin)).toEqual({ requests: 0, offDevice: 0 });
  });
});

describe('delete-all', () => {
  it('removes every key BoxER wrote, the theme included, and nothing else', () => {
    const s = storage({ 'boxer.journal.v1': '{}', 'boxer.hud.v1': '{}', 'color-theme': 'ruzova',
      other: '1' });
    expect(boxerKeys(s)).toEqual(['boxer.hud.v1', 'boxer.journal.v1', 'color-theme']);
    expect(deleteAll(s)).toEqual(['boxer.hud.v1', 'boxer.journal.v1', 'color-theme']);
    expect(s.keys()).toEqual(['other']);
    expect(UNPREFIXED_KEYS).toEqual([THEME_KEY]);
    expect(boxerKeys(s)).toEqual([]);
    expect(deleteAll(s)).toEqual([]);
    expect(KEY_PREFIX).toBe('boxer.');
  });
});
