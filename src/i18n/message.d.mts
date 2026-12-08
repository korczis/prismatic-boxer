/** A parsed message: text, placeholders and plurals. */
export type MessageNode = string | { arg: string; plural?: Record<string, MessageNode[]> };
/** A parameter's value. */
export type ParamValue = string | number;

export const CATEGORIES: readonly string[];
export function parse(src: string): MessageNode[];
export function placeholders(src: string): string[];
export function plurals(src: string): Array<{ arg: string; forms: string[] }>;
export function wholeCategories(tag: string): string[];
export function formatNumber(n: number, tag: string): string;
export function render(ast: MessageNode[], params: Record<string, ParamValue> | undefined,
  tag: string, hash?: string): string;
export function format(src: string, params: Record<string, ParamValue> | undefined,
  tag: string): string;
