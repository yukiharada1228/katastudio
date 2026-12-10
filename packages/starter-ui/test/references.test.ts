// E39-02-AT02: starter-ui's sources (and their copies in the generated-app template) contain no StyleX source API, no
// reference to studio-ui and no reference to the Studio's management API, server or session; and no file of the three
// UI packages carries the design system's copyright line (ADR-032 (10): no source derived from it).
// The forbidden patterns F1-F10 of the contract are read from docs/design-system/astryx-contract.md.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO, syncPairs } from "../scripts/sync-starter.ts";

const contract = readFileSync(join(REPO, "docs/design-system/astryx-contract.md"), "utf8");
const block = /```json astryx-forbidden-patterns\n([\s\S]*?)\n```/.exec(contract)?.[1] ?? "[]";
const CONTRACT_PATTERNS = (JSON.parse(block) as { id: string; pattern: string }[]).map((f) => ({ id: f.id, re: new RegExp(f.pattern) }));

/** References a generated app must not have (design doc §29.11, ADR-043 (2)). */
const STUDIO_PATTERNS: { id: string; re: RegExp }[] = [
  { id: "stylex.create", re: /\bstylex\s*\.\s*create\b/ },
  { id: "studio-ui", re: /studio-ui/ },
  { id: "Studio package", re: /@katastudio\/(?:studio-|control-)|\b(?:studio-(?:server|web)|control-(?:api|adapters|application|domain|contracts))\b/ },
  { id: "Studio management API", re: /\/(?:api\/)?(?:studio|admin|manage(?:ment)?)\/|\/__studio|\bstudioApi\b|\bmanagementApi\b/i },
  { id: "Studio session", re: /\bstudio[-_.]?session\b|\bkata[-_]session\b|\.studio\/|\bSTUDIO_(?:TOKEN|SESSION|PORT)\b/i },
];
const ALL = [...CONTRACT_PATTERNS, ...STUDIO_PATTERNS];
const COPYRIGHT_LINE = /Copyright \(c\) Meta Platforms/i;

const findings = (text: string) => ALL.filter((p) => p.re.test(text)).map((p) => p.id);
// A package.json declares the theme package by its bare name (F6 is about importing it), so F6 is not applied there.
const findingsIn = (file: string) => findings(readFileSync(join(REPO, file), "utf8")).filter((id) => !(id === "F6" && file.endsWith("package.json")));

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    if (n === "node_modules" || n === "dist" || n.startsWith(".test-build-")) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const rel = (p: string) => relative(REPO, p).split(sep).join("/");
// What a generated app receives: starter-ui's sources and the copied scripts, and the copies in packages/starter.
const distributed = [...new Set(syncPairs().flat())];
const starterUiFiles = walk(join(REPO, "packages/starter-ui")).map(rel).filter((f) => !f.startsWith("packages/starter-ui/test/") && !f.endsWith(".md") && f !== "packages/starter-ui/LICENSE");

describe("starter-ui references (E39-02-AT02)", () => {
  it("finds the distributed files", () => {
    expect(distributed).toContain("packages/starter-ui/src/welcome-panel.tsx");
    expect(distributed).toContain("packages/starter/apps/web/src/ui/welcome-panel.tsx");
    expect(CONTRACT_PATTERNS.map((p) => p.id)).toEqual(["F1", "F2", "F3", "F4", "F6", "F7", "F8", "F9", "F10"]);
  });

  it("has 0 hits of stylex.create, studio-ui or the management API in starter-ui and its copies", () => {
    const hits = [...new Set([...distributed, ...starterUiFiles])]
      .flatMap((f) => findingsIn(f).map((id) => `${f}: ${id}`));
    expect(hits).toEqual([]);
  });

  it("starter-ui depends on no Studio package (package.json)", () => {
    const manifest = JSON.parse(readFileSync(join(REPO, "packages/starter-ui/package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;
    const deps = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].flatMap((k) => Object.keys(manifest[k] ?? {}));
    expect(deps.filter((d) => /^@katastudio\/(?:studio-|control-)/.test(d))).toEqual([]);
  });

  it("no file of the three UI packages has the design system's copyright line (no derived source)", () => {
    const files = ["starter-ui", "studio-ui", "design-tokens"].flatMap((p) => walk(join(REPO, "packages", p))).concat(walk(join(REPO, "packages/starter/apps/web/src/ui")));
    expect(files.length).toBeGreaterThan(10);
    // this file names the pattern; it is a test, not distributed
    const hits = files.map(rel).filter((f) => f !== "packages/starter-ui/test/references.test.ts" && COPYRIGHT_LINE.test(readFileSync(join(REPO, f), "utf8")));
    expect(hits).toEqual([]);
  });

  it("negative: each kind of forbidden reference is detected", () => {
    const cases: [string, string][] = [
      ["const s = stylex.create({ root: {} });", "stylex.create"],
      ['import * as stylex from "@stylexjs/stylex";', "F2"],
      ['<Button xstyle={styles.root} label="x" />', "F3"],
      ['import { neutralTheme } from "@astryxdesign/theme-neutral";', "F6"],
      ['import { Button } from "@astryxdesign/core/src/Button";', "F7"],
      ['import stylexPlugin from "@stylexjs/unplugin";', "F8"],
      ["npx astryx init", "F9"],
      ['resolve: { conditions: ["source"] }', "F10"],
      ['import { Shell } from "@katastudio/studio-ui";', "studio-ui"],
      ['import { client } from "@katastudio/control-contracts";', "Studio package"],
      ['await fetch("/api/studio/projects");', "Studio management API"],
      ['const s = cookies.get("studio_session");', "Studio session"],
    ];
    for (const [src, id] of cases) expect(findings(src), src).toContain(id);
    expect(COPYRIGHT_LINE.test("// Copyright (c) Meta Platforms, Inc. and affiliates.")).toBe(true);
  });

  it("positive: pre-built components, the built theme and className are allowed", () => {
    for (const src of [
      'import { Heading } from "@astryxdesign/core/Heading";',
      'import { neutralTheme } from "@astryxdesign/theme-neutral/built";',
      '<Heading level={1} className="font-normal">x</Heading>',
      'await fetch("/api/trpc/system.echo");',
    ])
      expect(findings(src), src).toEqual([]);
  });
});
