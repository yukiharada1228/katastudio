// packages/module-registry/schema/manifest.schema.json is generated from the Zod schema and must stay identical.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ModuleManifestSchema, manifestJsonSchema, renderManifestJsonSchema } from '../src/contracts/index.ts';
import { MANIFEST_SCHEMA_FILE } from '../scripts/generate-json-schema.ts';
import { fixture } from './helpers.ts';

interface JsonSchemaObject {
  type?: string;
  properties?: Record<string, JsonSchemaObject>;
  required?: string[];
  additionalProperties?: boolean | JsonSchemaObject;
  items?: JsonSchemaObject;
  oneOf?: JsonSchemaObject[];
  anyOf?: JsonSchemaObject[];
}

describe('manifest JSON Schema', () => {
  it('the committed file is the generated one (run `npm run generate:schema -w @katastudio/cli` after changing manifest.ts)', () => {
    expect(readFileSync(MANIFEST_SCHEMA_FILE, 'utf8')).toBe(renderManifestJsonSchema());
  });

  it('has the same top-level fields and required fields as the Zod schema', () => {
    const js = manifestJsonSchema() as JsonSchemaObject;
    const zodKeys = Object.keys(ModuleManifestSchema.shape).sort();
    expect(Object.keys(js.properties ?? {}).sort()).toEqual(zodKeys);
    expect([...(js.required ?? [])].sort()).toEqual(zodKeys);
  });

  it('closes every object (unknown fields are refused by JSON Schema validators too)', () => {
    const open: string[] = [];
    const walk = (s: JsonSchemaObject, at: string) => {
      if (s.type === 'object' && s.properties && s.additionalProperties !== false) open.push(at);
      for (const [k, v] of Object.entries(s.properties ?? {})) walk(v, `${at}.${k}`);
      if (s.items) walk(s.items, `${at}[]`);
      for (const [i, v] of [...(s.oneOf ?? []), ...(s.anyOf ?? [])].entries()) walk(v, `${at}|${i}`);
    };
    walk(manifestJsonSchema(), '$');
    expect(open).toEqual([]);
  });

  it('structural patterns in the JSON Schema accept the valid fixtures', () => {
    // A light check without a JSON Schema validator dependency: every string leaf with a pattern matches.
    const js = manifestJsonSchema() as JsonSchemaObject;
    const bad: string[] = [];
    const walk = (s: JsonSchemaObject & { pattern?: string; propertyNames?: { pattern?: string } }, v: unknown, at: string) => {
      if (typeof v === 'string' && s.pattern && !new RegExp(s.pattern, 'u').test(v)) bad.push(at);
      if (Array.isArray(v) && s.items) v.forEach((x, i) => walk(s.items!, x, `${at}[${i}]`));
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const [k, x] of Object.entries(v)) {
          const p = s.properties?.[k];
          if (p) walk(p, x, `${at}.${k}`);
          else if (typeof s.additionalProperties === 'object') {
            if (s.propertyNames?.pattern && !new RegExp(s.propertyNames.pattern, 'u').test(k)) bad.push(`${at}.${k}(key)`);
            walk(s.additionalProperties, x, `${at}.${k}`);
          }
        }
        for (const alt of [...(s.oneOf ?? [])]) if (alt.properties && Object.keys(v).every((k) => k in alt.properties!)) walk(alt, v, at);
      }
    };
    for (const f of ['manifest/auth.valid.json', 'manifest/python.valid.json']) walk(js, fixture(f), f);
    expect(bad).toEqual([]);
  });
});
