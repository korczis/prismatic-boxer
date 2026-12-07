import { describe, expect, it } from 'vitest';
import {
  boxerKeys, CSP, cspMeta, deleteAll, KEY_PREFIX, traffic, withCsp,
} from '../../src/privacy/local';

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
  it('removes every key BoxER wrote and nothing else', () => {
    const s = storage({ 'boxer.journal.v1': '{}', 'boxer.hud.v1': '{}', 'color-theme': 'dark',
      other: '1' });
    expect(boxerKeys(s)).toEqual(['boxer.hud.v1', 'boxer.journal.v1']);
    expect(deleteAll(s)).toEqual(['boxer.hud.v1', 'boxer.journal.v1']);
    expect(s.keys()).toEqual(['color-theme', 'other']);
    expect(boxerKeys(s)).toEqual([]);
    expect(deleteAll(s)).toEqual([]);
    expect(KEY_PREFIX).toBe('boxer.');
  });
});
