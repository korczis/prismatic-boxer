/**
 * A JSON Schema validator for the subset the API's contract uses (src/api/schema.ts): `$ref` into
 * `#/components/schemas/` or `#/$defs/`, `type` (one or several), `const`, `enum`, `minimum`,
 * `maximum`, `properties`, `required`, `additionalProperties`, `items` and
 * `oneOf`. The tests hold every served document to its schema with it, and the MCP server checks
 * a tool's arguments with it; a keyword outside the subset is refused rather than ignored, so the
 * contract cannot use one it does not enforce.
 */
import type { Schema } from './schema';

const KNOWN = new Set(['$ref', '$defs', 'type', 'const', 'enum', 'properties', 'required',
  'additionalProperties', 'items', 'oneOf', 'description', 'minimum', 'maximum']);

const typeOf = (v: unknown): string => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
};

const isType = (v: unknown, t: string): boolean => {
  if (t === 'integer') return Number.isInteger(v);
  if (t === 'number') return typeof v === 'number' && Number.isFinite(v);
  return typeOf(v) === t;
};

/** Every way `value` breaks `schema`, as `path: message`; empty when it conforms. `schemas` are
 *  the named schemas a `$ref` may name. */
export function validate(value: unknown, schema: Schema, named: Record<string, Schema> = {},
  path = '$'): string[] {
  // A self-contained schema (an MCP tool's) carries its own: `#/$defs/<name>`.
  const schemas = schema.$defs ? { ...named, ...(schema.$defs as Record<string, Schema>) } : named;
  const unknown = Object.keys(schema).filter((k) => !KNOWN.has(k));
  if (unknown.length) return [`${path}: the schema uses ${unknown.join(', ')}, not enforced`];
  if (typeof schema.$ref === 'string') {
    const name = schema.$ref.replace(/^#\/(components\/schemas|\$defs)\//, '');
    const target = schemas[name];
    if (!target) return [`${path}: $ref ${schema.$ref} names no schema`];
    return validate(value, target, schemas, path);
  }
  if (Array.isArray(schema.oneOf)) {
    const passing = (schema.oneOf as Schema[])
      .filter((s) => validate(value, s, schemas, path).length === 0).length;
    return passing === 1 ? [] : [`${path}: matches ${passing} of the oneOf schemas, not one`];
  }
  const out: string[] = [];
  if (schema.type !== undefined) {
    const types = ([] as string[]).concat(schema.type as string | string[]);
    if (!types.some((t) => isType(value, t))) {
      return [`${path}: expected ${types.join(' or ')}, got ${typeOf(value)}`];
    }
  }
  if ('const' in schema && value !== schema.const) {
    out.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    out.push(`${path}: ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`);
  }
  if (typeof schema.minimum === 'number' && typeof value === 'number' && value < schema.minimum) {
    out.push(`${path}: ${value} is below ${schema.minimum}`);
  }
  if (typeof schema.maximum === 'number' && typeof value === 'number' && value > schema.maximum) {
    out.push(`${path}: ${value} is above ${schema.maximum}`);
  }
  if (typeOf(value) === 'object') {
    const o = value as Record<string, unknown>;
    const props = (schema.properties ?? {}) as Record<string, Schema>;
    for (const k of (schema.required ?? []) as string[]) {
      if (!(k in o)) out.push(`${path}: ${k} is required`);
    }
    for (const [k, v] of Object.entries(o)) {
      if (props[k]) out.push(...validate(v, props[k], schemas, `${path}.${k}`));
      else if (schema.additionalProperties === false) out.push(`${path}: ${k} is not allowed`);
      else if (typeof schema.additionalProperties === 'object') {
        out.push(...validate(v, schema.additionalProperties as Schema, schemas, `${path}.${k}`));
      }
    }
  }
  if (Array.isArray(value) && schema.items) {
    value.forEach((v, i) => out.push(...validate(v, schema.items as Schema, schemas,
      `${path}[${i}]`)));
  }
  return out;
}
