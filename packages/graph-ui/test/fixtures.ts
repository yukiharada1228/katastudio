// The GraphEnvelope goldens of the analyzer fixtures (tests/fixtures/analyzer/*/expected/*.golden.json with a
// schemaVersion), read as data. They are the analyzers' own expected outputs, so graph-ui draws real contract data.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { makeNodeId } from "@katastudio/graph-contract";

export const FIXTURES_DIR = join(import.meta.dirname, "..", "..", "..", "tests", "fixtures", "analyzer");

export interface EnvelopeFixture {
  /** `<fixture>/<golden file name without .golden.json>`, e.g. `import-cycle/analyzer-ts.imports`. */
  readonly name: string;
  readonly envelope: unknown;
}

export function envelopeFixtures(): EnvelopeFixture[] {
  const out: EnvelopeFixture[] = [];
  for (const fixture of readdirSync(FIXTURES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const dir = join(FIXTURES_DIR, fixture, "expected");
    let files: string[];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".golden.json")).sort();
    } catch {
      continue;
    }
    for (const f of files) {
      const data = JSON.parse(readFileSync(join(dir, f), "utf8")) as unknown;
      if (data !== null && typeof data === "object" && "schemaVersion" in data)
        out.push({ name: `${fixture}/${f.replace(/\.golden\.json$/, "")}`, envelope: data });
    }
  }
  return out;
}

/** Layer classification of a fixture's architecture golden (`layers[].modules[].files`), keyed by file node id. */
export function architectureLayers(fixture: string): { order: string[]; layerOf: Record<string, string> } | null {
  let data: { layers?: { layer: string; modules: { files: string[] }[] }[] };
  try {
    data = JSON.parse(readFileSync(join(FIXTURES_DIR, fixture, "expected", "analyzer-ts.architecture.golden.json"), "utf8")) as typeof data;
  } catch {
    return null;
  }
  const order: string[] = [];
  const layerOf: Record<string, string> = {};
  for (const l of data.layers ?? []) {
    order.push(l.layer);
    for (const m of l.modules) for (const f of m.files) layerOf[makeNodeId({ kind: "file", path: f })] = l.layer;
  }
  return { order, layerOf };
}
