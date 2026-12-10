// The existence matrix of the project page, made a tool (src/landing/existence.ts renders it):
// filter by text, domain, a column's gaps or any gap; every filter and the maximised frame live
// in the address (`?ex-q=…&ex-domain=…&ex-col=…&ex-gaps=1&ex-max=1#existence`), so a view is a
// link; a gap count in the footer filters by its column; the frame fills the viewport and Escape
// brings it back (src/ui/viz-frame.ts, the same frame every chart of the site uses).
import { maximisable, MAX } from '../ui/viz-frame';

/** The state of the filters, as the address carries it. */
export interface ExistenceFilter {
  q: string;
  domain: string;
  col: string;
  gaps: boolean;
  max: boolean;
}

/** The filters an address asks for. */
export function readFilter(search: string): ExistenceFilter {
  const p = new URLSearchParams(search);
  return {
    q: p.get('ex-q') ?? '', domain: p.get('ex-domain') ?? '', col: p.get('ex-col') ?? '',
    gaps: p.get('ex-gaps') === '1', max: p.get('ex-max') === '1',
  };
}

/** The address's query with the filters written in (others kept, empty ones dropped). */
export function writeFilter(search: string, f: ExistenceFilter): string {
  const p = new URLSearchParams(search);
  const set = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
  set('ex-q', f.q.trim());
  set('ex-domain', f.domain);
  set('ex-col', f.col);
  set('ex-gaps', f.gaps ? '1' : '');
  set('ex-max', f.max ? '1' : '');
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** Does a row (its data attributes) pass the filters? */
export function passes(row: { search: string; domain: string; gaps: string }, f: ExistenceFilter):
boolean {
  const gaps = row.gaps.split(' ').filter(Boolean);
  return (!f.q || row.search.includes(f.q.trim().toLowerCase()))
    && (!f.domain || row.domain === f.domain)
    && (!f.col || gaps.includes(f.col))
    && (!f.gaps || gaps.length > 0);
}

/** Wires the section under `doc`, when the page has one; returns the way to unwire it. */
export function mountExistence(doc: Document, win: Window): () => void {
  const section = doc.getElementById('existence');
  if (!section) return () => {};
  const $ = <T extends HTMLElement>(id: string) =>
    section.querySelector<T>(`[data-testid="${id}"]`)!;
  const q = $<HTMLInputElement>('existence-search');
  const domain = $<HTMLSelectElement>('existence-domain');
  const col = $<HTMLSelectElement>('existence-column');
  const gaps = $<HTMLInputElement>('existence-gaps');
  const frame = $('existence-frame');
  const rows = [...section.querySelectorAll<HTMLElement>('[data-testid="existence-row"]')];

  const current = (): ExistenceFilter => ({
    q: q.value, domain: domain.value, col: col.value, gaps: gaps.checked,
    max: frame.classList.contains(MAX),
  });
  const apply = (write: boolean) => {
    const f = current();
    let shown = 0;
    for (const r of rows) {
      const ok = passes({ search: r.dataset.search!, domain: r.dataset.domain!,
        gaps: r.dataset.gaps! }, f);
      // The row is a grid below xl: its display is set, and the attribute says it too.
      r.hidden = !ok;
      r.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }
    $('existence-shown').textContent = String(shown);
    $('existence-empty').hidden = shown > 0;
    for (const c of section.querySelectorAll<HTMLElement>('[data-testid="existence-cell"]')) {
      c.classList.toggle('ring-2', !!f.col && c.dataset.col === f.col);
    }
    if (write) {
      const url = `${win.location.pathname}${writeFilter(win.location.search, f)}#existence`;
      win.history.replaceState(win.history.state, '', url);
    }
  };

  // Wired on the section: the frame's Escape looks for the maximised frame inside it.
  const unwire = maximisable(section, () => apply(true));
  const f = readFilter(win.location.search);
  q.value = f.q;
  domain.value = [...domain.options].some((o) => o.value === f.domain) ? f.domain : '';
  col.value = [...col.options].some((o) => o.value === f.col) ? f.col : '';
  gaps.checked = f.gaps;
  if (f.max) frame.querySelector<HTMLElement>('[data-viz-max]')!.click();
  apply(false);

  const onInput = () => apply(true);
  const form = $('existence-filters');
  form.addEventListener('input', onInput);
  form.addEventListener('change', onInput);
  form.addEventListener('submit', (e) => e.preventDefault());
  $('existence-reset').addEventListener('click', () => {
    q.value = '';
    domain.value = '';
    col.value = '';
    gaps.checked = false;
    apply(true);
  });
  for (const b of section.querySelectorAll<HTMLElement>('[data-testid="existence-gap-count"]')) {
    b.addEventListener('click', () => {
      col.value = b.dataset.col!;
      apply(true);
      frame.scrollIntoView({ block: 'start' });
    });
  }
  return unwire;
}
