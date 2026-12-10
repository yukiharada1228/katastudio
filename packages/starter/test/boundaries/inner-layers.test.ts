// E10-02-AT03: an import of drizzle-orm or hono (or another outer dependency) from the domain or application fails
// the type check (tsconfig.inner.json) and the ESLint import restriction (the interim check until E16-01).
// ESLint is the check that covers every case; tsc misses relative paths into node_modules and triple-slash references.
// Each case is written into a copy of the template, which is then checked with the template's own tsc and ESLint.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const STARTER = join(import.meta.dirname, "../..");
const SKIP = new Set(["node_modules", ".wrangler", "dist", ".git"]);

interface Case {
  readonly name: string;
  readonly file: string;
  readonly source: string;
  /**
   * Expected to fail tsc -p tsconfig.inner.json. false marks a measured gap of the type check that only ESLint
   * closes (relative path into node_modules, triple-slash references); the test pins that tsc indeed passes there.
   */
  readonly tsc: boolean;
  /** Expected ESLint rule of the violation, or null when ESLint has nothing to say. */
  readonly eslint: "no-restricted-imports" | "no-restricted-syntax" | "@typescript-eslint/triple-slash-reference" | null;
}

const DOMAIN = "packages/modules/system/domain";
const APPLICATION = "packages/modules/system/application";

const cases: Case[] = [
  {
    name: "domain imports drizzle-orm",
    file: `${DOMAIN}/uses-drizzle.ts`,
    source: `import { eq } from "drizzle-orm";\nexport const same = eq;\n`,
    tsc: true,
    eslint: "no-restricted-imports",
  },
  {
    name: "domain imports a type from hono",
    file: `${DOMAIN}/uses-hono.ts`,
    source: `import type { Context } from "hono";\nexport type Handler = (c: Context) => void;\n`,
    tsc: true,
    eslint: "no-restricted-imports",
  },
  {
    name: "domain imports drizzle-orm for its side effects only",
    file: `${DOMAIN}/side-effect.ts`,
    source: `import "drizzle-orm";\nexport const x = 1;\n`,
    tsc: true,
    eslint: "no-restricted-imports",
  },
  {
    name: "domain names a Drizzle type through import('…')",
    file: `${DOMAIN}/import-type.ts`,
    source: `export type Query = import("drizzle-orm").SQL;\n`,
    tsc: true,
    eslint: "no-restricted-syntax",
  },
  {
    name: "domain uses the HTTP Request type of the runtime",
    file: `${DOMAIN}/uses-request.ts`,
    source: `export type Incoming = Request;\n`,
    tsc: true,
    eslint: null,
  },
  {
    name: "domain imports drizzle-orm through a relative path into node_modules",
    file: `${DOMAIN}/relative-node-modules.ts`,
    source: `import { eq } from "../../../../node_modules/drizzle-orm";\nexport const same = eq;\n`,
    tsc: false,
    eslint: "no-restricted-imports",
  },
  {
    name: "domain re-exports drizzle-orm through a relative path into node_modules",
    file: `${DOMAIN}/reexport-node-modules.ts`,
    source: `export { eq } from "../../../../node_modules/drizzle-orm/index.js";\n`,
    tsc: false,
    eslint: "no-restricted-imports",
  },
  {
    name: "domain imports a package through an absolute path",
    file: `${DOMAIN}/absolute.ts`,
    source: `import "/drizzle-orm";\nexport const x = 1;\n`,
    tsc: true,
    eslint: "no-restricted-imports",
  },
  {
    name: "domain pulls in Workers types with /// <reference types>",
    file: `${DOMAIN}/reference-types.ts`,
    source: `/// <reference types="@cloudflare/workers-types" />\nexport type Db = D1Database;\nexport type Incoming = Request;\n`,
    tsc: false,
    eslint: "@typescript-eslint/triple-slash-reference",
  },
  {
    name: "domain pulls in DOM types with /// <reference lib>",
    file: `${DOMAIN}/reference-lib.ts`,
    source: `/// <reference lib="dom" />\nexport type Incoming = Request;\n`,
    tsc: false,
    eslint: "@typescript-eslint/triple-slash-reference",
  },
  {
    name: "application pulls in an outer file with /// <reference path>",
    file: `${APPLICATION}/reference-path.ts`,
    source: `/// <reference path="../adapters/router.ts" />\nexport const x = 1;\n`,
    tsc: true,
    eslint: "@typescript-eslint/triple-slash-reference",
  },
  {
    name: "application imports hono",
    file: `${APPLICATION}/uses-hono.ts`,
    source: `import { Hono } from "hono";\nexport const app = new Hono();\n`,
    tsc: true,
    eslint: "no-restricted-imports",
  },
  {
    name: "application imports an adapter of its module (outer layer, which imports @trpc/server)",
    file: `${APPLICATION}/uses-adapter.ts`,
    source: `import { systemRouter } from "../adapters/router";\nexport const r = systemRouter;\n`,
    tsc: true,
    eslint: "no-restricted-imports",
  },
];

const control: Case = {
  name: "control: a pure domain file that uses the shared kit",
  file: `${DOMAIN}/pure.ts`,
  source: [
    `import type { Operation, ValueObject } from "../../../shared/domain-kit";`,
    `import { ok } from "../../../shared/result";`,
    `export type Count = ValueObject<"Count", number>;`,
    `export const increment: Operation<Count, Count, never> = (n) => ok((n + 1) as Count);`,
    ``,
  ].join("\n"),
  tsc: false,
  eslint: null,
};

let root = "";

function run(script: string, args: string[]) {
  const r = spawnSync(process.execPath, [join(root, "node_modules", script), ...args], { cwd: root, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

function tscInner(only: Case) {
  for (const c of [...cases, control]) rmSync(join(root, c.file), { force: true });
  writeFileSync(join(root, only.file), only.source);
  return run("@typescript/native/bin/tsc", ["-p", "tsconfig.inner.json", "--pretty", "false"]);
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "kata-starter-boundaries-"));
  cpSync(STARTER, root, { recursive: true, filter: (src) => !SKIP.has(src.slice(STARTER.length + 1).split(/[\\/]/)[0] ?? "") });
  symlinkSync(join(STARTER, "node_modules"), join(root, "node_modules"), "dir");
  mkdirSync(join(root, DOMAIN), { recursive: true });
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("inner layers: tsc -p tsconfig.inner.json", () => {
  it.each(cases.filter((c) => c.tsc))("$name: fails", (c) => {
    const r = tscInner(c);
    expect(r.status, r.output).not.toBe(0);
    expect(r.output).toMatch(/error TS\d+/);
  });

  // Known gaps of the type check, closed by ESLint below. Pinned so that the docs stay true if tsc changes.
  it.each(cases.filter((c) => !c.tsc))("$name: passes tsc (gap closed by ESLint only)", (c) => {
    const r = tscInner(c);
    expect(r.status, r.output).toBe(0);
  });

  it("the control passes", () => {
    const r = tscInner(control);
    expect(r.status, r.output).toBe(0);
  });
});

describe("inner layers: ESLint import restriction", () => {
  it("reports each violation with the expected rule and nothing for the control", () => {
    for (const c of [...cases, control]) writeFileSync(join(root, c.file), c.source);
    const r = run("eslint/bin/eslint.js", ["--format", "json", ...[...cases, control].map((c) => c.file)]);
    const results = JSON.parse(r.output.slice(r.output.indexOf("["))) as { filePath: string; messages: { ruleId: string | null }[] }[];
    const rulesOf = (c: Case) => results.find((x) => x.filePath.endsWith(c.file))?.messages.map((m) => m.ruleId) ?? [];
    for (const c of cases) {
      if (c.eslint === null) continue;
      expect(rulesOf(c), c.name).toContain(c.eslint);
    }
    expect(rulesOf(control)).toEqual([]);
    expect(r.status).not.toBe(0);
  });
});
