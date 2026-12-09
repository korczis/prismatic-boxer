/**
 * The one automatic redirect of the bilingual site (ADR 0014), as the inline script the Czech
 * landing's head carries (src/i18n/html.ts puts it there, before the first paint). It acts only
 * on the bare root entry, the site's own address without a page or a language in it, and never
 * for a crawler, which must index both languages at their own addresses:
 *
 * - a stored choice (`LANG_KEY`, written by the switcher) decides: `en` goes to `/en/`,
 *   `cs` stays;
 * - without one, the browser's languages decide once per session: Czech or Slovak stays,
 *   anything else goes to `/en/`. Coming back to `/` in the same session stays.
 *
 * Every deeper address (`/app/#/trenink`, `/en/`) is the language it names and is never moved.
 * The query and the hash go along. It is a string because it runs before any module; the unit
 * tests run it against a fake window and prove it agrees with `negotiate` of scheme.mjs.
 */
import { prefixOf } from './scheme.mjs';
import { LANG_KEY } from './switcher';

/** User agents that index the site: they get the address they asked for. */
export const CRAWLER = /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|lighthouse/i;

/** The session's note that the browser's languages already decided once. */
export const AUTO_KEY = `${LANG_KEY}.auto`;

/** The inline script for a site served under `base`. */
export function entryScript(base: string): string {
  const b = `${base.replace(/\/+$/, '')}/`;
  return '(function(w){try{'
    + `var l=w.location,n=w.navigator,b=${JSON.stringify(b)},k=${JSON.stringify(LANG_KEY)};`
    + 'var st=w.localStorage,ss=w.sessionStorage;'
    + "if(l.pathname!==b&&l.pathname!==b+'index.html')return;"
    + `if(${CRAWLER}.test(n.userAgent||''))return;`
    + 'var s=st.getItem(k);if(s===\'cs\')return;'
    + `if(s!=='en'){if(ss.getItem(${JSON.stringify(AUTO_KEY)}))return;`
    + `ss.setItem(${JSON.stringify(AUTO_KEY)},'1');`
    + "var ls=n.languages&&n.languages.length?n.languages:[n.language||''],p='';"
    + "for(var i=0;i<ls.length&&!p;i++)p=String(ls[i]).toLowerCase().split('-')[0];"
    + "if(p==='cs'||p==='sk')return;}"
    + `l.replace(b+${JSON.stringify(prefixOf('en'))}+l.search+l.hash);`
    + '}catch(e){}})(window);';
}
