// E29-01: the persistence boundary in ESLint (eslint.config.js, "Persistence boundary"). Each violation is written
// into a copy of the template, which is then linted with the template's own ESLint:
// - Drizzle only in persistence adapters (adapters/, not the router), platform/db and the composition root;
// - drizzle-orm/d1 and DB drivers nowhere but drizzle-orm/d1 in the composition root;
// - the same for dynamic import("…"), require("…") and import x = require("…") with a literal specifier;
// - the composition root injects bindings only: no builder call, no D1 binding call, no drizzle-orm operator;
// - db.transaction, $client, sql.raw / sql.identifier / sql.join …, .getSQL() nowhere in app code.
// These rules are syntactic and interim; the type-aware forbidden-API checker is E29-02 (ADR-019 D-2 … D-7).
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const STARTER = join(import.meta.dirname, "../..");
const SKIP = new Set(["node_modules", ".wrangler", "dist", ".git", "logs", "storybook-static"]);
const MODULE = "test/fixtures/booking/packages/modules/booking";
const COMPOSITION = "test/fixtures/booking/apps/api/src/composition.ts";

type Rule = "no-restricted-imports" | "no-restricted-properties" | "no-restricted-syntax";

interface Case {
  readonly name: string;
  readonly file: string;
  /** New file content, or code appended to the file's original content. */
  readonly source?: string;
  readonly append?: string;
  readonly rule: Rule | null;
}

const cases: Case[] = [
  {
    name: "the tRPC router of a module imports drizzle-orm",
    file: `${MODULE}/adapters/router.ts`,
    append: `import { eq as leakedEq } from "drizzle-orm";\nexport const leak = leakedEq;\n`,
    rule: "no-restricted-imports",
  },
  {
    name: "a module's contracts file imports drizzle-orm/sqlite-core",
    file: `${MODULE}/contracts.ts`,
    append: `import { text as leakedText } from "drizzle-orm/sqlite-core";\nexport const leak = leakedText;\n`,
    rule: "no-restricted-imports",
  },
  {
    name: "the api router imports drizzle-orm",
    file: "apps/api/src/uses-drizzle.ts",
    source: `import { sql } from "drizzle-orm";\nexport const leak = sql;\n`,
    rule: "no-restricted-imports",
  },
  {
    name: "a web screen imports drizzle-orm",
    file: "apps/web/src/uses-drizzle.ts",
    source: `import { eq } from "drizzle-orm";\nexport const leak = eq;\n`,
    rule: "no-restricted-imports",
  },
  {
    name: "a persistence adapter imports drizzle-orm/d1",
    file: `${MODULE}/adapters/own-connection.ts`,
    source: `import { drizzle } from "drizzle-orm/d1";\nexport const connect = drizzle;\n`,
    rule: "no-restricted-imports",
  },
  {
    name: "a persistence adapter imports a DB driver",
    file: `${MODULE}/adapters/driver.ts`,
    source: `import Database from "better-sqlite3";\nexport const open = Database;\n`,
    rule: "no-restricted-imports",
  },
  {
    name: "platform/db imports node:sqlite",
    file: "packages/platform/db/backup.ts",
    source: `import { DatabaseSync } from "node:sqlite";\nexport const open = DatabaseSync;\n`,
    rule: "no-restricted-imports",
  },
  {
    name: "a persistence adapter imports drizzle-orm/d1 dynamically",
    file: `${MODULE}/adapters/dynamic-connection.ts`,
    source: `export const connect = async () => (await import("drizzle-orm/d1")).drizzle;\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "the api imports a DB driver dynamically",
    file: "apps/api/src/dynamic-driver.ts",
    source: `export const open = () => import("better-sqlite3");\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "the api imports a DB driver through a template literal",
    file: "apps/api/src/template-driver.ts",
    source: "export const open = () => import(`node:sqlite`);\n",
    rule: "no-restricted-syntax",
  },
  {
    name: "a web screen requires drizzle-orm",
    file: "apps/web/src/requires-drizzle.ts",
    source: `declare const require: (id: string) => unknown;\nexport const leak = require("drizzle-orm");\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "platform/db uses import = require for a DB driver",
    file: "packages/platform/db/legacy-driver.ts",
    source: `import Database = require("better-sqlite3");\nexport const open = Database;\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "the tRPC router of a module imports drizzle-orm dynamically",
    file: `${MODULE}/adapters/router.ts`,
    append: `export const leakSql = async () => (await import("drizzle-orm")).sql;\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "a persistence adapter uses db.transaction",
    file: `${MODULE}/adapters/uses-transaction.ts`,
    source: `import type { Db } from "../../../platform/db/db";\nexport const run = (db: Db) => db.transaction(async () => undefined);\n`,
    rule: "no-restricted-properties",
  },
  {
    name: "a persistence adapter reads $client",
    file: `${MODULE}/adapters/uses-client.ts`,
    source: `import type { Db } from "../../../platform/db/db";\nexport const client = (db: Db): unknown => Reflect.get(db, "x") ?? (db as unknown as { $client: unknown }).$client;\n`,
    rule: "no-restricted-properties",
  },
  {
    name: "a persistence adapter uses sql.raw",
    file: `${MODULE}/adapters/uses-raw.ts`,
    source: `import { sql } from "drizzle-orm";\nexport const order = (column: string) => sql.raw(column);\n`,
    rule: "no-restricted-properties",
  },
  {
    name: "a persistence adapter uses sql.identifier",
    file: `${MODULE}/adapters/uses-identifier.ts`,
    source: `import { sql } from "drizzle-orm";\nexport const name = (n: string) => sql.identifier(n);\n`,
    rule: "no-restricted-properties",
  },
  {
    name: "the composition root runs a query",
    file: COMPOSITION,
    append: `export const peek = (platform: Platform) => platform.db.$count(bookingsTable);\nimport { bookings as bookingsTable } from "../../../packages/modules/booking";\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "the composition root runs a batch",
    file: COMPOSITION,
    append: `export const touch = (platform: Platform) => platform.db.batch([platform.db.select().from(bookingsTable)]);\nimport { bookings as bookingsTable } from "../../../packages/modules/booking";\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "the composition root calls the D1 binding",
    file: COMPOSITION,
    append: `export const ping = (env: Bindings) => env.DB.prepare("SELECT 1");\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "the composition root imports a Drizzle operator dynamically",
    file: COMPOSITION,
    append: `export const leakEq = async () => (await import("drizzle-orm")).eq;\n`,
    rule: "no-restricted-syntax",
  },
  {
    name: "the composition root imports a Drizzle operator",
    file: COMPOSITION,
    append: `import { eq as leakedEq } from "drizzle-orm";\nexport const leak = leakedEq;\n`,
    rule: "no-restricted-imports",
  },
];

const controls: Case[] = [
  {
    name: "control: a persistence adapter with builders, operators, sqlite-core and db.batch",
    file: `${MODULE}/adapters/allowed.ts`,
    source: [
      `import { count, eq } from "drizzle-orm";`,
      `import { text } from "drizzle-orm/sqlite-core";`,
      `import type { Db } from "../../../platform/db/db";`,
      `import { bookingChanges, bookings } from "./schema";`,
      `export const column = text("x");`,
      `export const read = async (db: Db, id: string) => {`,
      `  const [rows, totals] = await db.batch([db.select().from(bookings).where(eq(bookings.id, id)), db.select({ n: count() }).from(bookingChanges)]);`,
      `  return { rows, totals };`,
      `};`,
      ``,
    ].join("\n"),
    rule: null,
  },
  {
    name: "control: a persistence adapter imports drizzle-orm/sqlite-core dynamically",
    file: `${MODULE}/adapters/allowed-dynamic.ts`,
    source: `export const column = async () => (await import("drizzle-orm/sqlite-core")).text("x");\n`,
    rule: null,
  },
  {
    name: "control: the api imports its own module dynamically",
    file: "apps/api/src/allowed-dynamic.ts",
    source: `export const load = () => import("./composition");\n`,
    rule: null,
  },
  { name: "control: the composition root as it is", file: COMPOSITION, rule: null },
  { name: "control: the starter's composition root as it is", file: "apps/api/src/composition.ts", rule: null },
];

let root = "";

function lint(files: string[]) {
  const r = spawnSync(process.execPath, [join(root, "node_modules", "eslint/bin/eslint.js"), "--format", "json", ...files], { cwd: root, encoding: "utf8" });
  const output = `${r.stdout}${r.stderr}`;
  return { status: r.status, results: JSON.parse(output.slice(output.indexOf("["))) as { filePath: string; messages: { ruleId: string | null; message: string }[] }[] };
}

function write(c: Case) {
  const path = join(root, c.file);
  if (c.source !== undefined) writeFileSync(path, c.source);
  else writeFileSync(path, readFileSync(join(STARTER, c.file), "utf8") + (c.append ?? ""));
}

function restore(c: Case) {
  if (c.source !== undefined) rmSync(join(root, c.file), { force: true });
  else writeFileSync(join(root, c.file), readFileSync(join(STARTER, c.file), "utf8"));
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "kata-starter-persistence-"));
  cpSync(STARTER, root, { recursive: true, filter: (src) => !SKIP.has(src.slice(STARTER.length + 1).split(/[\\/]/)[0] ?? "") });
  symlinkSync(join(STARTER, "node_modules"), join(root, "node_modules"), "dir");
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("persistence boundary: ESLint", () => {
  // Cases that edit the same file run one at a time; the others are linted together.
  const shared = cases.filter((c) => c.source !== undefined);
  const edits = cases.filter((c) => c.source === undefined);

  it("reports each new-file violation with the expected rule", () => {
    for (const c of shared) write(c);
    const { status, results } = lint(shared.map((c) => c.file));
    for (const c of shared) {
      const rules = results.find((x) => x.filePath.endsWith(c.file))?.messages.map((m) => m.ruleId) ?? [];
      expect(rules, c.name).toContain(c.rule);
    }
    expect(status).not.toBe(0);
    for (const c of shared) restore(c);
  });

  it.each(edits)("$name: reported by $rule", (c) => {
    write(c);
    try {
      const { status, results } = lint([c.file]);
      expect(results[0]?.messages.map((m) => m.ruleId), c.name).toContain(c.rule);
      expect(status).not.toBe(0);
    } finally {
      restore(c);
    }
  });

  it("reports nothing for the controls", () => {
    for (const c of controls) write(c);
    const { status, results } = lint(controls.map((c) => c.file));
    for (const c of controls) {
      const messages = results.find((x) => x.filePath.endsWith(c.file))?.messages ?? [];
      expect(messages, c.name).toEqual([]);
    }
    expect(status).toBe(0);
    for (const c of controls) restore(c);
  });
});
