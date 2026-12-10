// E11-02: the client generator (scripts/compute/generate-client.ts). The committed generated client is what the
// generator gives for the committed openapi.json (the diff check), the output is deterministic, the generated
// schemas keep the contract's constraints, and anything outside the supported subset fails instead of being
// dropped. The monorepo also runs the --check against packages/starter-python/openapi.json itself
// (tests/framework/compute-client.test.ts at the repository root).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { generateClient, OpenApiGenerationError } from "../../scripts/compute/generate-client.ts";
import { endpoints, SummaryResponse } from "../fixtures/compute/packages/modules/statistics/adapters/compute-http/kata-compute.generated";

const STARTER = join(import.meta.dirname, "../..");
const OPENAPI = "test/fixtures/compute/services/compute/openapi.json";
const GENERATED = "test/fixtures/compute/packages/modules/statistics/adapters/compute-http/kata-compute.generated.ts";
const openapi = readFileSync(join(STARTER, OPENAPI), "utf8");
const temps: string[] = [];
afterAll(() => {
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});
const run = (...args: string[]) => spawnSync(process.execPath, ["scripts/compute/generate-client.ts", ...args], { cwd: STARTER, encoding: "utf8" });

describe("the committed client", () => {
  it("is what the generator gives for the committed openapi.json (--check)", () => {
    const r = run("--input", OPENAPI, "--output", GENERATED, "--check");
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(readFileSync(join(STARTER, GENERATED), "utf8")).toBe(generateClient(openapi, "openapi.json"));
  });

  it("negative: --check fails on a stale client and on a changed contract", () => {
    const dir = mkdtempSync(join(tmpdir(), "kata-compute-gen-"));
    temps.push(dir);
    const stale = join(dir, "stale.ts");
    writeFileSync(stale, readFileSync(join(STARTER, GENERATED), "utf8").replace("z.int().gte(1)", "z.int()"));
    expect(run("--input", OPENAPI, "--output", stale, "--check").status).toBe(1);
    const changed = JSON.parse(openapi) as { components: { schemas: { SummaryResponse: { properties: Record<string, unknown>; required: string[] } } } };
    changed.components.schemas.SummaryResponse.properties.median = { type: "number" };
    changed.components.schemas.SummaryResponse.required.push("median");
    const input = join(dir, "openapi.json");
    writeFileSync(input, JSON.stringify(changed, null, 2));
    const r = run("--input", input, "--output", join(STARTER, GENERATED), "--check");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("is stale");
  });

  it("is deterministic and does not depend on the input's key order", () => {
    const reordered = JSON.stringify(JSON.parse(openapi), (_k, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v,
    );
    const strip = (s: string) => s.split("\n").slice(1).join("\n"); // the header line carries the input's sha256
    expect(strip(generateClient(reordered, "openapi.json"))).toBe(strip(generateClient(openapi, "openapi.json")));
  });

  it("keeps the contract's constraints (strict objects, integer count >= 1, stdev >= 0, 1..10000 values)", () => {
    expect(SummaryResponse.safeParse({ count: 1, mean: 0, min: 0, max: 0, stdev: 0 }).success).toBe(true);
    for (const bad of [
      { count: 0, mean: 0, min: 0, max: 0, stdev: 0 },
      { count: 1.5, mean: 0, min: 0, max: 0, stdev: 0 },
      { count: 1, mean: 0, min: 0, max: 0, stdev: -0.1 },
      { count: 1, mean: 0, min: 0, max: 0, stdev: 0, extra: 1 },
      { count: 1, mean: 0, min: 0, max: 0 },
    ]) {
      expect(SummaryResponse.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
    expect(endpoints.summarize.request.safeParse({ values: [] }).success).toBe(false);
    expect(endpoints.summarize.request.safeParse({ values: Array.from({ length: 10_001 }, () => 0) }).success).toBe(false);
    expect(endpoints.summarize).toMatchObject({ method: "POST", path: "/v1/summary", errorStatuses: [413, 422, 500] });
  });
});

describe("unsupported input fails with the JSON pointer", () => {
  /** The committed openapi.json with `value` set at `path`. */
  const withSchema = (path: readonly string[], value: unknown) => {
    const doc = JSON.parse(openapi) as Record<string, unknown>;
    let node = doc;
    for (const key of path.slice(0, -1)) node = node[key] as Record<string, unknown>;
    node[path[path.length - 1] ?? ""] = value;
    return JSON.stringify(doc);
  };
  const schema = (...path: string[]) => ["components", "schemas", ...path];
  const summaryPost = (JSON.parse(openapi) as { paths: Record<string, unknown> }).paths["/v1/summary"];
  it.each<[string, string[], unknown, string]>([
    ["an unknown keyword", schema("SummaryRequest", "properties", "values", "pattern"), "x", "#/components/schemas/SummaryRequest/properties/values/pattern"],
    ["a format", schema("ErrorBody", "properties", "message", "format"), "email", 'unsupported keyword "format"'],
    ["a remote $ref", schema("ErrorResponse", "properties", "error"), { $ref: "http://schemas.example" }, "references are supported"],
    ["oneOf", schema("ErrorDetail", "properties", "loc", "items"), { oneOf: [{ type: "string" }] }, "unsupported or missing type"],
    ["a path parameter", ["paths", "/v1/{id}"], summaryPost, "path parameters"],
    ["a recursive schema", schema("ErrorDetail", "properties", "loc"), { $ref: "#/components/schemas/ErrorResponse" }, "recursive"],
    [
      "another error schema",
      ["paths", "/v1/summary", "post", "responses", "500", "content", "application/json", "schema", "$ref"],
      "#/components/schemas/HealthResponse",
      "different schemas",
    ],
    ["OpenAPI 3.0", ["openapi"], "3.0.3", "OpenAPI 3.1"],
    ["a schema named like a declaration of the module", schema("operations"), { type: "boolean" }, "reserved"],
  ])("%s", (_name, path, value, message) => {
    expect(() => generateClient(withSchema(path, value), "openapi.json")).toThrow(OpenApiGenerationError);
    expect(() => generateClient(withSchema(path, value), "openapi.json")).toThrow(message);
  });

  it("the command exits 1 with the message and 2 on bad arguments", () => {
    const dir = mkdtempSync(join(tmpdir(), "kata-compute-gen-"));
    temps.push(dir);
    const input = join(dir, "openapi.json");
    writeFileSync(input, withSchema(["openapi"], "3.0.3"));
    const r = run("--input", input, "--output", join(dir, "out.ts"));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("OpenAPI 3.1 is required");
    expect(run("--input", input).status).toBe(2);
  });
});
