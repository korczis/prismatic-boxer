export interface Namespace {
  name: string;
  path: string;
  messages: Record<string, Record<string, unknown>>;
}
export const I18N_DIR: string;
export const I18N_OUT: string;
export function schemaLocales(root: string): string[];
export function messageProblems(entry: unknown, locales?: readonly string[]): string[];
export function loadCatalogue(root: string): { namespaces: Namespace[]; errors: string[] };
export function keysOf(namespaces: Namespace[]): string[];
export function i18nSource(namespaces: Namespace[], locales?: readonly string[]): string;
export function i18nDerived(catalogue: { namespaces: Namespace[] }): Record<string, string>;
