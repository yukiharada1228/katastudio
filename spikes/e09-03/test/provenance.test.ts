// Runs without VideoQ: checks the recorded provenance against the files and the E09-01 inventory,
// the AT02 classification file's arithmetic, and that no canary / real e-mail address is in the spike.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const repo = process.env.KATASTUDIO_ROOT ?? join(root, "..", "..");
type Entry = {
  path: string; mode: "verbatim" | "split" | "new"; local_sha256: string;
  source?: { commit: string; path: string; sha256: string };
  inventory?: { classification: string }; coauthored_by_trailers?: string[]; changes?: string;
};
const prov = JSON.parse(readFileSync(join(root, "PROVENANCE.json"), "utf8")) as { files: Entry[]; counts: Record<string, number> };
const inventory = JSON.parse(readFileSync(join(repo, "tests/fixtures/videoq-inventory.json"), "utf8")) as {
  source: { commit: string };
  contributors: {
    non_author_commits: { commits: { files: string[] }[] }[];
    blame: { files_with_non_author_lines: { file: string }[] };
    co_author_trailers: { files: string[] }[];
  };
};
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");

describe("provenance (PROVENANCE.json)", () => {
  it("lists every file under app/ with its current sha256", () => {
    const files = walk(join(root, "app")).map((p) => relative(root, p)).sort();
    expect(prov.files.map((e) => e.path).sort()).toEqual(files);
    for (const e of prov.files) expect(sha(join(root, e.path)), e.path).toBe(e.local_sha256);
  });
  it("verbatim copies are byte-identical to the recorded VideoQ file; split copies differ and say why", () => {
    for (const e of prov.files.filter((x) => x.mode !== "new")) {
      expect(e.source?.commit).toBe(inventory.source.commit);
      if (e.mode === "verbatim") expect(e.local_sha256, e.path).toBe(e.source?.sha256);
      else expect(e.changes, e.path).toBeTruthy();
    }
  });
  it("copied files are core/optional, have no non-author commit or line, and no Co-authored-by trailer", () => {
    const c = inventory.contributors;
    const dirty = new Set([
      ...c.non_author_commits.flatMap((g) => g.commits.flatMap((x) => x.files)),
      ...c.blame.files_with_non_author_lines.map((x) => x.file),
    ]);
    const coauthored = new Set(c.co_author_trailers.flatMap((t) => t.files));
    for (const e of prov.files.filter((x) => x.mode !== "new")) {
      expect(["core", "optional"]).toContain(e.inventory?.classification);
      expect(dirty.has(e.source!.path), e.path).toBe(false);
      expect(coauthored.has(e.source!.path), e.path).toBe(false);
      expect(e.coauthored_by_trailers).toEqual([]);
    }
  });
  it("new files say so on their first line", () => {
    for (const e of prov.files.filter((x) => x.mode === "new")) {
      expect(readFileSync(join(root, e.path), "utf8").startsWith("// NEW (KataStudio, E09-03)"), e.path).toBe(true);
    }
  });
});

describe("AT02 classification file", () => {
  const cls = JSON.parse(readFileSync(join(root, "results/sql-classification.json"), "utf8")) as {
    source: { commit: string };
    manual: { total: number; counts: Record<string, number>; occurrences: { class: string }[] };
    heuristic_d1: { total: number; counts: Record<string, number> };
    totals: Record<string, { occurrences: number }>;
  };
  it("counts add up and refer to the inventory commit", () => {
    expect(cls.source.commit).toBe(inventory.source.commit);
    expect(Object.values(cls.manual.counts).reduce((a, b) => a + b, 0)).toBe(cls.manual.total);
    expect(cls.manual.occurrences).toHaveLength(cls.manual.total);
    expect(Object.values(cls.heuristic_d1.counts).reduce((a, b) => a + b, 0)).toBe(cls.heuristic_d1.total);
    expect(cls.heuristic_d1.total).toBe(cls.totals["apps/api/src/persistence/d1"]!.occurrences);
  });
});

describe("security: no canary or real e-mail address in the spike", () => {
  const files = walk(root).filter((p) => !/\/(node_modules|\.bundle|\.wrangler)\//.test(p) && !p.endsWith("package-lock.json"));
  it("has no canary marker", () => {
    for (const f of files) expect(readFileSync(f, "utf8").includes("KATA_CANARY" + "_"), f).toBe(false);
  });
  it("uses only reserved example domains in e-mail addresses", () => {
    const re = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
    for (const f of files) {
      for (const m of readFileSync(f, "utf8").match(re) ?? []) {
        expect(m, `${f}: ${m}`).toMatch(/@(example\.(test|com|org)|anthropic\.com)$|^[^@]+@[\d.]+$|@[a-z-]+\/|@better-auth|@cloudflare/);
      }
    }
  });
});
