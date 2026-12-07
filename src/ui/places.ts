import { renderAnalyser } from './analyser';
import { renderGlossary } from './glossary';
import { renderGuides } from './guides';
import { renderLibrary } from './library';
import { renderOverview } from './overview';
import { renderPlans } from './plans';
import { renderLost } from './notfound';
import type { Route } from './router';
import { ROUTES, type RouteInfo, type RoutePath } from './routes';
import { renderSettings } from './settings';
import { renderTraining } from './train';

/** A view: draws itself into `root` for the route and returns its cleanup. */
export type View = (root: HTMLElement, r: Route) => () => void;

/** The view of every route of src/ui/routes.ts: a route without one does not compile. */
const VIEWS: Record<RoutePath, View> = {
  '/': (root) => renderOverview(root),
  '/trenink': renderTraining,
  '/plany': renderPlans,
  // The history pulls in ECharts; it loads when first opened, not with the app.
  '/historie': (root, r) => {
    let off: (() => void) | null = null;
    let gone = false;
    void import('./history').then(({ renderHistory }) => {
      if (!gone) off = renderHistory(root, r);
    }).catch(() => {
      if (!gone) renderLost(root);
    });
    return () => {
      gone = true;
      off?.();
    };
  },
  '/knihovna': renderLibrary,
  '/navody': renderGuides,
  '/slovnik': renderGlossary,
  '/analyzator': renderAnalyser,
  '/nastaveni': (root) => renderSettings(root),
};

export interface Place extends RouteInfo {
  view: View;
}

/** The route table with its views, in the navigation's order. */
export const PLACES: readonly Place[] = ROUTES.map((r) => ({ ...r, view: VIEWS[r.path] }));

/** The place an address leads to, or undefined when none does. */
export function placeOf(path: string): Place | undefined {
  return PLACES.find((p) => p.path === path);
}
