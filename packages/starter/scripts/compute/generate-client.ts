// Generates the typed client of the optional Python compute service (E11-02, ADR-009) from its committed
// openapi.json: one Zod schema (and its type) per component schema, and one descriptor per operation (method, path,
// request schema, response schema, error statuses and error schema) that packages/platform/compute/http-client.ts
// calls. The response is validated with these schemas before anything is stored.
//
//   node scripts/compute/generate-client.ts --input <openapi.json> --output <generated.ts>
//   node scripts/compute/generate-client.ts --input <openapi.json> --output <generated.ts> --check   (exit 1 if stale)
//
// No dependency: Node built-ins only, so the monorepo can run it against packages/starter-python/openapi.json too.
// It supports the subset of OpenAPI 3.1 / JSON Schema that the service's Pydantic models produce and fails, naming
// the JSON pointer, on anything else (an unsupported keyword is never ignored, so a constraint cannot be lost).
// The output is deterministic: schemas in dependency order then by name, operations by operationId.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

export class OpenApiGenerationError extends Error {
  override name = "OpenApiGenerationError";
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const REF_PREFIX = "#/components/schemas/";
// Names the generated module declares itself.
const RESERVED = new Set(["z", "endpoints", "paths", "components", "operations"]);
// Keywords without a runtime meaning for validation.
const ANNOTATIONS = new Set(["title", "description"]);
const KEYWORDS: Record<string, ReadonlySet<string>> = {
  object: new Set(["type", "properties", "required", "additionalProperties"]),
  array: new Set(["type", "items", "minItems", "maxItems"]),
  number: new Set(["type", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]),
  integer: new Set(["type", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]),
  string: new Set(["type", "enum", "const", "minLength", "maxLength"]),
  boolean: new Set(["type"]),
};

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function fail(pointer: string, message: string): never {
  throw new OpenApiGenerationError(`${pointer}: ${message}`);
}

function objectAt(value: Json | undefined, pointer: string): JsonObject {
  if (!isObject(value)) fail(pointer, "expected an object");
  return value;
}

function finiteNumber(value: Json | undefined, pointer: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(pointer, "expected a finite number");
  return value;
}

function count(value: Json | undefined, pointer: string): number {
  const n = finiteNumber(value, pointer);
  if (!Number.isInteger(n) || n < 0) fail(pointer, "expected a non-negative integer");
  return n;
}

function refName(ref: Json | undefined, pointer: string, known: ReadonlySet<string>): string {
  if (typeof ref !== "string" || !ref.startsWith(REF_PREFIX)) fail(pointer, `only local "${REF_PREFIX}<name>" references are supported`);
  const name = ref.slice(REF_PREFIX.length);
  if (!known.has(name)) fail(pointer, `unknown schema "${name}"`);
  return name;
}

function checkKeywords(schema: JsonObject, allowed: ReadonlySet<string>, pointer: string): void {
  for (const key of Object.keys(schema).sort()) {
    if (!allowed.has(key) && !ANNOTATIONS.has(key)) fail(`${pointer}/${key}`, `unsupported keyword "${key}"`);
  }
}

/** The Zod expression of a schema, and the component names it references. */
function zodOf(schema: Json | undefined, pointer: string, known: ReadonlySet<string>, refs: Set<string>): string {
  const s = objectAt(schema, pointer);
  if ("$ref" in s) {
    checkKeywords(s, new Set(["$ref"]), pointer);
    const name = refName(s.$ref, `${pointer}/$ref`, known);
    refs.add(name);
    return name;
  }
  if ("anyOf" in s) {
    checkKeywords(s, new Set(["anyOf"]), pointer);
    const options = s.anyOf;
    if (!Array.isArray(options) || options.length < 2) fail(`${pointer}/anyOf`, "expected at least two schemas");
    return `z.union([${options.map((o, i) => zodOf(o, `${pointer}/anyOf/${i}`, known, refs)).join(", ")}])`;
  }
  const type = s.type;
  if (typeof type !== "string" || !(type in KEYWORDS)) fail(`${pointer}/type`, `unsupported or missing type ${JSON.stringify(type ?? null)}`);
  checkKeywords(s, KEYWORDS[type] ?? new Set(), pointer);
  switch (type) {
    case "object": {
      const properties = objectAt(s.properties ?? {}, `${pointer}/properties`);
      const required = s.required ?? [];
      if (!Array.isArray(required) || required.some((r) => typeof r !== "string" || !(r in properties))) {
        fail(`${pointer}/required`, "expected names of declared properties");
      }
      const extra = s.additionalProperties;
      if (extra !== undefined && typeof extra !== "boolean") fail(`${pointer}/additionalProperties`, "only true or false is supported");
      const fields = Object.keys(properties).sort().map((name) => {
        if (!IDENTIFIER.test(name)) fail(`${pointer}/properties`, `property name ${JSON.stringify(name)} is not an identifier`);
        const value = zodOf(properties[name], `${pointer}/properties/${name}`, known, refs);
        return `${name}: ${value}${required.includes(name) ? "" : ".optional()"}`;
      });
      // additionalProperties: false (Pydantic extra="forbid") rejects unknown keys; otherwise they are dropped.
      const factory = extra === false ? "z.strictObject" : "z.object";
      return `${factory}({ ${fields.join(", ")} })`;
    }
    case "array": {
      let out = `z.array(${zodOf(s.items, `${pointer}/items`, known, refs)})`;
      if (s.minItems !== undefined) out += `.min(${count(s.minItems, `${pointer}/minItems`)})`;
      if (s.maxItems !== undefined) out += `.max(${count(s.maxItems, `${pointer}/maxItems`)})`;
      return out;
    }
    case "number":
    case "integer": {
      // z.number() and z.int() reject NaN and ±Infinity, which JSON cannot carry anyway.
      let out = type === "integer" ? "z.int()" : "z.number()";
      if (s.minimum !== undefined) out += `.gte(${finiteNumber(s.minimum, `${pointer}/minimum`)})`;
      if (s.exclusiveMinimum !== undefined) out += `.gt(${finiteNumber(s.exclusiveMinimum, `${pointer}/exclusiveMinimum`)})`;
      if (s.maximum !== undefined) out += `.lte(${finiteNumber(s.maximum, `${pointer}/maximum`)})`;
      if (s.exclusiveMaximum !== undefined) out += `.lt(${finiteNumber(s.exclusiveMaximum, `${pointer}/exclusiveMaximum`)})`;
      return out;
    }
    case "string": {
      if (s.const !== undefined) {
        if (typeof s.const !== "string" || s.enum !== undefined || s.minLength !== undefined || s.maxLength !== undefined) {
          fail(`${pointer}/const`, "a string const stands alone");
        }
        return `z.literal(${JSON.stringify(s.const)})`;
      }
      if (s.enum !== undefined) {
        const values = s.enum;
        if (!Array.isArray(values) || values.length === 0 || values.some((v) => typeof v !== "string")) fail(`${pointer}/enum`, "expected string values");
        if (s.minLength !== undefined || s.maxLength !== undefined) fail(`${pointer}/enum`, "an enum stands alone");
        return `z.enum([${values.map((v) => JSON.stringify(v)).join(", ")}])`;
      }
      let out = "z.string()";
      if (s.minLength !== undefined) out += `.min(${count(s.minLength, `${pointer}/minLength`)})`;
      if (s.maxLength !== undefined) out += `.max(${count(s.maxLength, `${pointer}/maxLength`)})`;
      return out;
    }
    default:
      return "z.boolean()";
  }
}

interface Operation {
  readonly id: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly request: string | null;
  readonly response: string;
  readonly errorStatuses: number[];
  readonly error: string | null;
}

function jsonSchemaOf(content: Json | undefined, pointer: string, known: ReadonlySet<string>): string {
  const c = objectAt(content, pointer);
  const keys = Object.keys(c);
  if (keys.length !== 1 || keys[0] !== "application/json") fail(pointer, "only application/json content is supported");
  const media = objectAt(c["application/json"], `${pointer}/application~1json`);
  checkKeywords(media, new Set(["schema"]), `${pointer}/application~1json`);
  const schema = objectAt(media.schema, `${pointer}/application~1json/schema`);
  checkKeywords(schema, new Set(["$ref"]), `${pointer}/application~1json/schema`);
  return refName(schema.$ref, `${pointer}/application~1json/schema/$ref`, known);
}

function operationsOf(paths: JsonObject, known: ReadonlySet<string>): Operation[] {
  const out: Operation[] = [];
  for (const path of Object.keys(paths).sort()) {
    const pathPointer = `#/paths/${path.replaceAll("~", "~0").replaceAll("/", "~1")}`;
    if (!/^\/[A-Za-z0-9/_.-]*$/.test(path)) fail(pathPointer, "path parameters and unusual characters are not supported");
    const item = objectAt(paths[path], pathPointer);
    for (const method of Object.keys(item).sort()) {
      const pointer = `${pathPointer}/${method}`;
      if (method !== "get" && method !== "post") fail(pointer, `unsupported method "${method}"`);
      const op = objectAt(item[method], pointer);
      checkKeywords(op, new Set(["operationId", "requestBody", "responses", "summary", "tags"]), pointer);
      const id = op.operationId;
      if (typeof id !== "string" || !IDENTIFIER.test(id)) fail(`${pointer}/operationId`, "expected an identifier");
      let request: string | null = null;
      if (op.requestBody !== undefined) {
        if (method === "get") fail(`${pointer}/requestBody`, "a GET has no body");
        const body = objectAt(op.requestBody, `${pointer}/requestBody`);
        checkKeywords(body, new Set(["content", "required"]), `${pointer}/requestBody`);
        if (body.required !== true) fail(`${pointer}/requestBody/required`, "an optional body is not supported");
        request = jsonSchemaOf(body.content, `${pointer}/requestBody/content`, known);
      } else if (method === "post") {
        fail(pointer, "a POST without a JSON body is not supported");
      }
      const responses = objectAt(op.responses, `${pointer}/responses`);
      let response: string | null = null;
      let error: string | null = null;
      const errorStatuses: number[] = [];
      for (const status of Object.keys(responses).sort()) {
        const rPointer = `${pointer}/responses/${status}`;
        const r = objectAt(responses[status], rPointer);
        checkKeywords(r, new Set(["content", "description"]), rPointer);
        const schema = jsonSchemaOf(r.content, `${rPointer}/content`, known);
        if (status === "200") {
          response = schema;
        } else if (/^[45]\d\d$/.test(status)) {
          // Every error status shares one schema (ADR-009 (2): one error shape).
          if (error !== null && error !== schema) fail(rPointer, `error statuses use different schemas (${error}, ${schema})`);
          error = schema;
          errorStatuses.push(Number(status));
        } else {
          fail(rPointer, "only 200 and 4xx / 5xx responses are supported");
        }
      }
      if (response === null) fail(`${pointer}/responses`, "a 200 response is required");
      out.push({ id, method: method === "get" ? "GET" : "POST", path, request, response, errorStatuses, error });
    }
  }
  const ids = out.map((o) => o.id);
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
  if (duplicate !== undefined) fail("#/paths", `duplicate operationId "${duplicate}"`);
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The generated TypeScript for an OpenAPI document (its exact text). `source` names the input in the header. */
export function generateClient(text: string, source: string): string {
  let doc: Json;
  try {
    doc = JSON.parse(text) as Json;
  } catch {
    throw new OpenApiGenerationError(`${source}: not JSON`);
  }
  const root = objectAt(doc, "#");
  if (typeof root.openapi !== "string" || !root.openapi.startsWith("3.1.")) fail("#/openapi", "OpenAPI 3.1 is required");
  const info = objectAt(root.info, "#/info");
  const components = objectAt(root.components ?? {}, "#/components");
  checkKeywords(components, new Set(["schemas"]), "#/components");
  const schemas = objectAt(components.schemas ?? {}, "#/components/schemas");
  const known = new Set(Object.keys(schemas));
  for (const name of known) {
    if (!IDENTIFIER.test(name)) fail(`${REF_PREFIX}${name}`, "schema name is not an identifier");
    if (RESERVED.has(name)) fail(`${REF_PREFIX}${name}`, `schema name "${name}" is reserved by the generated module`);
  }

  const bodies = new Map<string, { expr: string; refs: Set<string> }>();
  for (const name of [...known].sort()) {
    const refs = new Set<string>();
    const expr = zodOf(schemas[name], `${REF_PREFIX}${name}`, known, refs);
    bodies.set(name, { expr, refs });
  }
  // Dependency order (a schema after those it references), ties by name; a cycle is not supported.
  const ordered: string[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (name: string, path: string[]): void => {
    if (state.get(name) === "done") return;
    if (state.get(name) === "visiting") fail(`${REF_PREFIX}${name}`, `recursive schemas are not supported (${[...path, name].join(" -> ")})`);
    state.set(name, "visiting");
    for (const ref of [...(bodies.get(name)?.refs ?? [])].sort()) visit(ref, [...path, name]);
    state.set(name, "done");
    ordered.push(name);
  };
  for (const name of [...known].sort()) visit(name, []);

  const operations = operationsOf(objectAt(root.paths, "#/paths"), known);
  const digest = createHash("sha256").update(text).digest("hex");
  const lines = [
    `// Generated by scripts/compute/generate-client.ts from ${source} (sha256 ${digest}). Do not edit:`,
    "// change the Python models, regenerate openapi.json, then run the generator again.",
    `// Service: ${JSON.stringify(info.title ?? "")} ${JSON.stringify(info.version ?? "")}, OpenAPI ${root.openapi}.`,
    'import { z } from "zod";',
    "",
  ];
  for (const name of ordered) {
    lines.push(`export const ${name} = ${bodies.get(name)?.expr ?? ""};`);
    lines.push(`export type ${name} = z.infer<typeof ${name}>;`);
  }
  lines.push("", "/** The operations of the service, by operationId (called through packages/platform/compute/http-client.ts). */");
  lines.push("export const endpoints = {");
  for (const op of operations) {
    lines.push(
      `  ${op.id}: { method: "${op.method}", path: "${op.path}", request: ${op.request ?? "null"}, response: ${op.response}, ` +
        `errorStatuses: [${op.errorStatuses.join(", ")}], error: ${op.error ?? "null"} },`,
    );
  }
  lines.push("} as const;", "");

  // Types only: the same contract in openapi-typescript's declaration form (`paths`, `components`, `operations`),
  // which KataStudio's Analyzer compares with openapi.json (packages/analyzer-python, ADR-009 E16-02).
  lines.push("/** The contract in openapi-typescript's declaration form (types only; read by KataStudio's Analyzer). */");
  lines.push("export interface paths {");
  for (const path of [...new Set(operations.map((o) => o.path))].sort()) {
    const methods = operations
      .filter((o) => o.path === path)
      .sort((a, b) => (a.method < b.method ? -1 : a.method > b.method ? 1 : 0))
      .map((o) => `${o.method.toLowerCase()}: operations[${JSON.stringify(o.id)}]`);
    lines.push(`  ${JSON.stringify(path)}: { ${methods.join("; ")} };`);
  }
  lines.push("}", "export interface components {", "  schemas: {");
  for (const name of [...known].sort()) {
    const s = schemas[name];
    if (isObject(s) && s.type === "object") {
      const properties = isObject(s.properties) ? Object.keys(s.properties).sort() : [];
      const required = Array.isArray(s.required) ? s.required : [];
      const members = properties.map((p) => `${p}${required.includes(p) ? "" : "?"}: ${name}[${JSON.stringify(p)}]`);
      lines.push(`    ${name}: { ${members.join("; ")} };`);
    } else {
      lines.push(`    ${name}: ${name};`);
    }
  }
  lines.push("  };", "}", "export interface operations {");
  for (const op of operations) {
    lines.push(`  ${op.id}: { request: ${op.request ?? "never"}; response: ${op.response}; error: ${op.error ?? "never"} };`);
  }
  lines.push("}", "");
  return lines.join("\n");
}

function parseArgs(argv: readonly string[]): { input: string; output: string; check: boolean } | null {
  let input: string | undefined;
  let output: string | undefined;
  let check = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") check = true;
    else if (arg === "--input") input = argv[++i];
    else if (arg === "--output") output = argv[++i];
    else return null;
  }
  return input && output ? { input, output, check } : null;
}

if (import.meta.main) {
  const args = parseArgs(process.argv.slice(2));
  if (args === null) {
    console.error("usage: node scripts/compute/generate-client.ts --input <openapi.json> --output <generated.ts> [--check]");
    process.exit(2);
  }
  let generated: string;
  try {
    generated = generateClient(readFileSync(args.input, "utf8"), basename(args.input));
  } catch (error) {
    console.error(`generate-client: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
  let current: string | null;
  try {
    current = readFileSync(args.output, "utf8");
  } catch {
    current = null;
  }
  if (args.check) {
    if (current !== generated) {
      console.error(`generate-client: ${args.output} is stale; run node scripts/compute/generate-client.ts --input ${args.input} --output ${args.output}`);
      process.exit(1);
    }
    console.log(`generate-client: ok (${args.output})`);
  } else {
    if (current !== generated) writeFileSync(args.output, generated);
    console.log(`generate-client: ${current === generated ? "up to date" : "written"} (${args.output})`);
  }
}
