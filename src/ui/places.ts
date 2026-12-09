import { scriptFailure, scriptsReady, watchScripts } from '../kernel/scripts';
import { renderAnalyser } from './analyser';
import { renderGlossary } from './glossary';
import { renderGuides } from './guides';
import { renderLibrary } from './library';
import { renderOverview } from './overview';
import { renderPlans } from './plans';
import { renderLost } from './notfound';
import { parse, type Route } from './router';
import { routeAt, ROUTES, type RouteInfo, type RoutePath } from './routes';
import { renderSettings } from './settings';
import { renderTraining } from './train';

/** A view: draws itself into `root` for the route and returns its cleanup. */
export type View = (root: HTMLElement, r: Route) => () => void;

/** A view loaded when first opened, not with the app; it says so when its code is lost. */
const lazy = (load: () => Promise<View>): View => (root, r) => {
  let off: (() => void) | null = null;
  let gone = false;
  void load().then((view) => {
    if (!gone) off = view(root, r);
  }).catch(() => {
    if (!gone) renderLost(root);
  });
  return () => {
    gone = true;
    off?.();
  };
};

/** A view that runs the analysers while it draws: it waits for the exercise scripts (ADR 0012).
 *  When they fail it opens all the same, under the page's alert, and again once they are back. */
const simulated = (load: () => Promise<View>): View => (root, r) => {
  const open = lazy(() => scriptsReady.then(load));
  let off = open(root, r);
  let without = false;
  const unwatch = watchScripts(() => {
    if (without && !scriptFailure()) {
      off();
      root.innerHTML = '';
      off = open(root, parse());
    }
    without = scriptFailure() !== null;
  });
  return () => {
    unwatch();
    off();
  };
};

/** The view of every route of src/ui/routes.ts: a route without one does not compile. */
const VIEWS: Record<RoutePath, View> = {
  '/': (root) => renderOverview(root),
  '/trenink': renderTraining,
  '/plany': renderPlans,
  '/po-porodu': lazy(() => import('./postpartum').then((m) => m.renderPostpartum)),
  '/ar': lazy(() => import('./ar').then((m) => m.renderAr)),
  // The history, the analyses and the entity pages pull in ECharts.
  '/historie': lazy(() => import('./history').then((m) => m.renderHistory)),
  '/analyza': simulated(() => import('./analyses').then((m) => m.renderAnalyses)),
  '/akademie': simulated(() => import('./academy').then((m) => m.renderAcademy)),
  '/knihovna': simulated(async () => renderLibrary),
  '/navody': renderGuides,
  '/slovnik': renderGlossary,
  '/galerie': lazy(() => import('../viz3d/gallery').then((m) => m.renderGallery)),
  '/laborator': lazy(() => import('../viz3d/lab').then((m) => m.renderLab)),
  '/analyzator': simulated(async () => renderAnalyser),
  '/k': simulated(() => import('./entity').then((m) => m.renderEntities)),
  '/zmeny': lazy(() => import('./changelog').then((m) => m.renderChangelog)),
  '/nastaveni': (root) => renderSettings(root),
};

export interface Place extends RouteInfo {
  view: View;
}

/** The route table with its views, in the navigation's order. */
export const PLACES: readonly Place[] = ROUTES.map((r) => ({ ...r, view: VIEWS[r.path] }));

/** The place an address leads to, or undefined when none does. */
export function placeOf(path: string): Place | undefined {
  return PLACES.find((p) => p.path === routeAt(path)?.path);
}
