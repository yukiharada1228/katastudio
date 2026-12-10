// E09-04: the initial schema and migration (AT02) and the db scripts on a local D1 database (test plan failure:
// `db:status` reports the unapplied migration on an uninitialized database). Each run uses its own state directory
// (`--persist-to`), never the app's .wrangler/state.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const STARTER = join(import.meta.dirname, "../..");
const MIGRATIONS = join(STARTER, "migrations");
const INIT = "20261210171550_init";

// The statements the starter's migrations must not contain: a table, a row, or what ADR-016 condition (3) keeps
// from being applied automatically (DROP TABLE, a rebuilt __new_ table, PRAGMA foreign_keys, REPLACE, DELETE).
const FORBIDDEN = /\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|INDEX|VIEW|TRIGGER)\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b|\bREPLACE\b|__new_|\bPRAGMA\b/i;
const statements = (sql: string) => sql.split("\n").filter((line) => !/^\s*(?:--.*)?$/.test(line));

describe("initial schema and migration (AT02)", () => {
  it("has exactly one migration, in drizzle-kit 1.0's layout that wrangler.jsonc's migrations_pattern reads", () => {
    expect(readdirSync(MIGRATIONS)).toEqual([INIT]);
    expect(readdirSync(join(MIGRATIONS, INIT)).sort()).toEqual(["migration.sql", "snapshot.json"]);
    const config = readFileSync(join(STARTER, "wrangler.jsonc"), "utf8");
    expect(config).toContain('"migrations_dir": "migrations"');
    expect(config).toContain('"migrations_pattern": "migrations/*/migration.sql"');
  });

  it("creates no table and inserts no row (comments only)", () => {
    const sql = readFileSync(join(MIGRATIONS, INIT, "migration.sql"), "utf8");
    expect(statements(sql)).toEqual([]);
  });

  it("starts drizzle-kit's snapshot chain with an empty SQLite schema", () => {
    const snapshot = JSON.parse(readFileSync(join(MIGRATIONS, INIT, "snapshot.json"), "utf8")) as Record<string, unknown>;
    expect(snapshot).toMatchObject({ version: "7", dialect: "sqlite", ddl: [], renames: [], prevIds: [expect.stringMatching(/^0{8}-0{4}-0{4}-0{4}-0{12}$/)] });
    // The id that the next generated migration names in its prevIds.
    expect(snapshot.id).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  });

  it("the schema that the generator reads (apps/api/src/db-schema.ts) exports no table", () => {
    const source = readFileSync(join(STARTER, "apps/api/src/db-schema.ts"), "utf8");
    expect(source.split("\n").filter((l) => !l.startsWith("//"))).toEqual(["export {};", ""]);
  });

  it("negative: the check catches a table, a row and the statements ADR-016 condition (3) does not apply automatically", () => {
    for (const sql of [
      "CREATE TABLE notes (id text PRIMARY KEY);",
      "INSERT INTO notes VALUES ('a');",
      "DROP TABLE notes;",
      "ALTER TABLE `__new_notes` RENAME TO `notes`;",
      "PRAGMA foreign_keys=OFF;",
      "REPLACE INTO notes VALUES ('a');",
      "DELETE FROM notes;",
      "-- ok\nCREATE INDEX i ON notes (id);",
    ]) {
      expect(statements(sql).some((s) => FORBIDDEN.test(s)), sql).toBe(true);
    }
  });
});

describe("db:status and db:migrate:local on a local D1 database (test plan failure)", () => {
  const state = mkdtempSync(join(tmpdir(), "kata-starter-d1-"));
  afterAll(() => rmSync(state, { recursive: true, force: true }));
  const npm = (script: string) => {
    const r = spawnSync("npm", ["run", "--silent", script, "--", "--persist-to", state], { cwd: STARTER, encoding: "utf8", env: { ...process.env, CI: "1" } });
    return { status: r.status, output: `${r.stdout}${r.stderr}` };
  };

  it("db:status on an uninitialized database reports the initial migration as not applied", () => {
    const r = npm("db:status");
    expect(r.status, r.output).toBe(0);
    expect(r.output).toContain("Migrations to be applied");
    expect(r.output).toContain(`${INIT}/migration.sql`);
  });

  it("db:migrate:local applies it, and db:status then has nothing to apply", () => {
    const applied = npm("db:migrate:local");
    expect(applied.status, applied.output).toBe(0);
    expect(applied.output).toMatch(new RegExp(`${INIT}/migration\\.sql\\s*│\\s*✅`));
    const status = npm("db:status");
    expect(status.status, status.output).toBe(0);
    expect(status.output).toContain("No migrations to apply");
  });

  it("applying again changes nothing", () => {
    const again = npm("db:migrate:local");
    expect(again.status, again.output).toBe(0);
    expect(again.output).toContain("No migrations to apply");
  });

  it("nothing in the output points at a remote database or an account", () => {
    const r = npm("db:status");
    expect(r.output).not.toMatch(/account_id|database_id|workers\.dev|Logged in/i);
  });
}, 180_000);
