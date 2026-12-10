// E26-02 (ADR-016, ADR-021): db:generate, db:check, db:status and db:migrate:local. The rules are tested as functions;
// the commands run with `npm run` in a temporary copy of the app's db files (package.json, drizzle.config.ts,
// wrangler.jsonc, migrations/, scripts/, the schema; node_modules linked), each with its own local D1 state folder.
// The template's own migrations/ and .wrangler/state are never written.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseArgs } from "../../scripts/db/lib/args.ts";
import { declaredSchema, diffSchema, isEmptyDiff, miniflareObjectId, readDatabase } from "../../scripts/db/lib/local-d1.ts";
import { historyProblems } from "../../scripts/db/lib/migrations.ts";
import { policyFindings } from "../../scripts/db/lib/policy.ts";
import { sqlFlags, withoutComments } from "../../scripts/db/lib/sql-flags.ts";

const STARTER = join(import.meta.dirname, "../..");
const INIT = "20261210171550_init";
const ZERO = [8, 4, 4, 4, 12].map((n) => "0".repeat(n)).join("-");
const SCHEMA_IMPORT = 'import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";\n';
const NOTES = `${SCHEMA_IMPORT}export const notes = sqliteTable("notes", { id: integer("id").primaryKey({ autoIncrement: true }), title: text("title").notNull() }, (t) => [index("notes_title").on(t.title)]);\n`;
const NOTES_WITH_BODY = `${SCHEMA_IMPORT}export const notes = sqliteTable("notes", { id: integer("id").primaryKey({ autoIncrement: true }), title: text("title").notNull(), body: text("body") }, (t) => [index("notes_title").on(t.title)]);\n`;
// Adding a NOT NULL default to an existing column makes drizzle-kit 1.0.0-rc.6 rebuild the table (__new_notes).
const NOTES_REBUILT = `${SCHEMA_IMPORT}export const notes = sqliteTable("notes", { id: integer("id").primaryKey({ autoIncrement: true }), title: text("title").notNull().default("untitled"), body: text("body") }, (t) => [index("notes_title").on(t.title)]);\n`;

const temps: string[] = [];
afterAll(() => {
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});

/** A copy of the app's db files in a new temporary folder. */
function app(): string {
  const dir = mkdtempSync(join(tmpdir(), "kata-starter-db-"));
  temps.push(dir);
  for (const f of ["package.json", ".npmrc", "drizzle.config.ts", "wrangler.jsonc"]) cpSync(join(STARTER, f), join(dir, f));
  for (const d of ["migrations", "scripts"]) cpSync(join(STARTER, d), join(dir, d), { recursive: true });
  mkdirSync(join(dir, "apps/api/src"), { recursive: true });
  cpSync(join(STARTER, "apps/api/src/db-schema.ts"), join(dir, "apps/api/src/db-schema.ts"));
  symlinkSync(join(STARTER, "node_modules"), join(dir, "node_modules"), "dir");
  return dir;
}
const setSchema = (dir: string, source: string) => writeFileSync(join(dir, "apps/api/src/db-schema.ts"), source);
const migrations = (dir: string) => readdirSync(join(dir, "migrations")).sort();

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}
let proxyEnv: Record<string, string> = {};
/** `npm run --silent <script> -- <args>` in `dir`, asynchronously (the recording proxy below runs in this process). */
function npm(dir: string, script: string, ...args: string[]): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn("npm", ["run", "--silent", script, ...(args.length > 0 ? ["--", ...args] : [])], { cwd: dir, env: { ...process.env, CI: "1", ...proxyEnv } });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}
const json = <T,>(r: Run) => JSON.parse(r.stdout) as T;

interface StatusJson {
  status: "ok" | "unknown";
  database: string;
  reason: string | null;
  migrations: { total: number; applied: string[]; pending: { id: string; auto_apply: boolean; reasons: string[] }[] } | null;
  declared_vs_database: { missing_in_database: { tables: string[]; columns: string[]; indexes: string[] }; extra_in_database: { tables: string[]; columns: string[] }; changed_columns: unknown[] } | null;
  schema_changes_not_generated: { status: string };
}

// Every outbound request of drizzle-kit, Wrangler and Miniflare goes to this proxy, which records and refuses it
// (spikes/e26-03/proxy-log.mjs). NODE_USE_ENV_PROXY makes Node's own fetch use it too.
const outbound: string[] = [];
let proxy: Server;
beforeAll(async () => {
  proxy = createServer((req, res) => {
    outbound.push(`${req.method ?? ""} ${req.url ?? ""}`);
    res.writeHead(403).end();
  });
  proxy.on("connect", (req: { url?: string }, socket: { end: (s: string) => void }) => {
    outbound.push(`CONNECT ${req.url ?? ""}`);
    socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const port = (proxy.address() as { port: number }).port;
  const url = `http://127.0.0.1:${port}`;
  proxyEnv = { HTTPS_PROXY: url, HTTP_PROXY: url, https_proxy: url, http_proxy: url, NODE_USE_ENV_PROXY: "1", NO_PROXY: "", no_proxy: "" };
});
afterAll(() => new Promise<void>((resolve) => proxy.close(() => resolve())));

describe("ADR-016 condition (3): what is never applied automatically (interim rule until E27-01)", () => {
  it("flags DROP TABLE, a rebuilt __new_ table, PRAGMA foreign_keys, REPLACE and DELETE", () => {
    const rules = (sql: string) => sqlFlags(sql).map((f) => f.rule);
    expect(rules("DROP TABLE `notes`;")).toEqual(["drop-table"]);
    expect(rules("drop   table notes;")).toEqual(["drop-table"]);
    expect(rules("CREATE TABLE `__new_notes` (id integer);")).toEqual(["rebuilt-table"]);
    expect(rules("PRAGMA foreign_keys=OFF;")).toEqual(["foreign-keys-pragma"]);
    expect(rules("pragma main.foreign_keys = 0;")).toEqual(["foreign-keys-pragma"]);
    expect(rules("INSERT OR REPLACE INTO notes VALUES (1);")).toEqual(["replace"]);
    expect(rules("UPDATE OR REPLACE notes SET id = 2;")).toEqual(["replace"]);
    expect(rules("REPLACE INTO notes VALUES (1);")).toEqual(["replace"]);
    expect(rules("DELETE FROM notes;")).toEqual(["delete"]);
    expect(rules("CREATE TRIGGER t AFTER INSERT ON a BEGIN DELETE FROM b; END;")).toEqual(["delete"]);
    // A keyword inside a string is still flagged (safe side), and `--` in a string does not hide the rest of the line.
    expect(rules("INSERT INTO notes VALUES ('--'); DELETE FROM notes;")).toEqual(["delete"]);
    expect(rules("INSERT INTO notes (title) VALUES ('please delete me');")).toEqual(["delete"]);
  });

  it("does not flag comments, CREATE / ALTER ADD / CREATE INDEX / DROP INDEX, or the ON DELETE clause of a foreign key", () => {
    const sql = [
      "-- drop table notes; delete everything (a comment)",
      "/* PRAGMA foreign_keys=OFF; REPLACE */",
      "CREATE TABLE `notes` (`id` integer PRIMARY KEY, `owner` integer REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION);",
      "--> statement-breakpoint",
      "ALTER TABLE `notes` ADD `body` text;",
      "CREATE INDEX `notes_owner` ON `notes` (`owner`);",
      "DROP INDEX `notes_title`;",
      "CONSTRAINT `fk` FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON\n  DELETE SET NULL",
    ].join("\n");
    expect(sqlFlags(sql)).toEqual([]);
    expect(withoutComments("a -- b\nc /* d\ne */ f").split("\n").map((l) => l.trim())).toEqual(["a", "c", "f"]);
  });

  it("reports the line of each flagged statement", () => {
    expect(sqlFlags("CREATE TABLE a (id integer);\nPRAGMA foreign_keys=OFF;\nDROP TABLE b;")).toEqual([
      { rule: "foreign-keys-pragma", line: 2, text: "PRAGMA foreign_keys" },
      { rule: "drop-table", line: 3, text: "DROP TABLE" },
    ]);
  });
});

describe("history checks (ADR-016 condition (1), the snapshot chain)", () => {
  const snapshot = (id: string, prev: string) => JSON.stringify({ version: "7", dialect: "sqlite", id, prevIds: [prev], ddl: [], renames: [] });
  function history(entries: Record<string, string | null>): string {
    const dir = mkdtempSync(join(tmpdir(), "kata-starter-history-"));
    temps.push(dir);
    for (const [name, snap] of Object.entries(entries)) {
      mkdirSync(join(dir, "migrations", name), { recursive: true });
      writeFileSync(join(dir, "migrations", name, "migration.sql"), "-- x\n");
      if (snap !== null) writeFileSync(join(dir, "migrations", name, "snapshot.json"), snap);
    }
    return dir;
  }

  it("accepts the template's history", () => {
    expect(historyProblems(STARTER)).toEqual([]);
  });

  it("negative: two migrations with the same time prefix", () => {
    const dir = history({ "20261210000000_a": snapshot("a", ZERO), "20261210000001_b": snapshot("b", "a"), "20261210000001_c": snapshot("c", "b") });
    expect(historyProblems(dir).map((p) => [p.rule, p.where])).toEqual([["duplicate-time", "migrations/20261210000001_b, migrations/20261210000001_c"]]);
  });

  it("negative: a broken chain (two migrations generated from the same parent, e.g. on two branches)", () => {
    const dir = history({ "20261210000000_a": snapshot("a", ZERO), "20261210000001_b": snapshot("b", "a"), "20261210000002_c": snapshot("c", "a") });
    expect(historyProblems(dir).map((p) => [p.rule, p.where])).toEqual([["chain", "migrations/20261210000002_c/snapshot.json"]]);
  });

  it("negative: a missing snapshot, a bad folder name and a stray file", () => {
    const dir = history({ "20261210000000_a": snapshot("a", ZERO), "20261210000001_b": null, "add_c": snapshot("c", "b") });
    writeFileSync(join(dir, "migrations", "0001_x.sql"), "");
    expect(historyProblems(dir).map((p) => p.rule).sort()).toEqual(["chain", "layout", "name", "snapshot"]);
  });
});

describe("no drizzle-kit push, no Drizzle migrator, no DDL at startup (design §9.1.1, AT03)", () => {
  it("finds nothing in the template", () => {
    expect(policyFindings(STARTER)).toEqual([]);
  });

  it("AT03 negative fixture: a script that calls drizzle-kit push fails db:check, which names the place", async () => {
    const dir = app();
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { scripts: Record<string, string> };
    manifest.scripts["db:push"] = "drizzle-kit push";
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest, null, 2));
    writeFileSync(join(dir, "scripts", "reset.ts"), 'import { spawnSync } from "node:child_process";\nspawnSync("node", ["node_modules/drizzle-kit/bin.js", "push", "--force"]);\n');
    mkdirSync(join(dir, "packages/platform/db"), { recursive: true });
    writeFileSync(join(dir, "packages/platform/db/boot.ts"), 'import { migrate } from "drizzle-orm/d1/migrator";\nexport const boot = (db: D1Database) => db.exec("CREATE TABLE IF NOT EXISTS notes (id integer)");\nexport { migrate };\n');
    const r = await npm(dir, "db:check", "--json");
    expect(r.status, r.stderr).toBe(1);
    const report = json<{ status: string; findings: { check: string; rule: string; where: string }[] }>(r);
    expect(report.status).toBe("failed");
    expect(report.findings.filter((f) => f.check === "policy").map((f) => [f.rule, f.where])).toEqual([
      ["drizzle-kit-push", "package.json#scripts.db:push"],
      ["drizzle-migrator", "packages/platform/db/boot.ts:1"],
      ["startup-ddl", "packages/platform/db/boot.ts:2"],
      ["drizzle-kit-push", "scripts/reset.ts:2"],
    ]);
    const text = await npm(dir, "db:check");
    expect(text.status).toBe(1);
    expect(text.stderr).toContain("package.json#scripts.db:push: drizzle-kit push changes the database without a migration.");
  });

  // Review of PR #351: spellings a line-by-line text check missed. Each is a separate fixture app (no drizzle-kit run).
  const fixture = (files: Record<string, string>, scripts: Record<string, string> = {}) => {
    const dir = mkdtempSync(join(tmpdir(), "kata-starter-policy-"));
    temps.push(dir);
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "fixture", private: true, type: "module", scripts }));
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(join(dir, rel, ".."), { recursive: true });
      writeFileSync(join(dir, rel), text);
    }
    return policyFindings(dir).map((f) => [f.rule, f.where]);
  };
  const spawnKit = (cmd: string) => `import { spawnSync } from "node:child_process";\nspawnSync(process.execPath, ["node_modules/drizzle-kit/bin.js", "${cmd}"]);\n`;

  it("checks every file under scripts/db/ except the runner and the checker", () => {
    expect(fixture({ "scripts/db/reset.ts": spawnKit("push") }, { "db:reset": "node scripts/db/reset.ts" })).toEqual([["drizzle-kit-push", "scripts/db/reset.ts:2"]]);
    expect(fixture({ "scripts/db/studio.ts": spawnKit("studio") })).toEqual([["drizzle-kit-command", "scripts/db/studio.ts:2"]]);
    // The bin path itself, whatever the command: drizzle-kit is started only by scripts/db/lib/drizzle-kit.ts.
    expect(fixture({ "scripts/db/x.ts": 'const bin = "node_modules/drizzle-kit/bin.js";\nexport { bin };\n' })).toEqual([["drizzle-kit-command", "scripts/db/x.ts:1"]]);
    expect(fixture({ "scripts/db/lib/drizzle-kit.ts": spawnKit("generate") })).toEqual([]);
  });

  it("finds drizzle-kit's programmatic API (drizzle-kit/api-*, cli, payload) but allows the config helper", () => {
    expect(fixture({
      "scripts/seed.ts": 'import { pushSQLiteSchema } from "drizzle-kit/api-sqlite";\nexport { pushSQLiteSchema };\n',
      "apps/api/src/boot.ts": 'export const load = () => import("drizzle-kit/cli");\n',
      "drizzle.config.ts": 'import { defineConfig } from "drizzle-kit";\nexport default defineConfig({ dialect: "sqlite" });\n',
    })).toEqual([["drizzle-kit-api", "apps/api/src/boot.ts:1"], ["drizzle-kit-api", "scripts/seed.ts:1"]]);
  });

  it("reads code after an inline comment and ignores real comments", () => {
    expect(fixture({
      "scripts/a.ts": '/**/ spawnSync("npx", ["drizzle-kit", "push"]);\n// spawnSync("npx", ["drizzle-kit", "push"]);\n/* drizzle-kit push\n CREATE TABLE x */\n',
    })).toEqual([["drizzle-kit-push", "scripts/a.ts:1"]]);
  });

  it("reads commands and DDL spread over several lines, array elements, + and template literals", () => {
    expect(fixture({
      "scripts/a.ts": 'spawnSync("npx", [\n  "drizzle-kit",\n  "push",\n]);\nexecFileSync("drizzle-kit",\n ["migrate"]);\n',
      "packages/platform/db/boot.ts": 'export const a = (db: D1Database) => db.exec(`CREATE\n  TABLE notes (id integer)`);\nexport const b = "ALTER " + "TABLE notes ADD c";\nexport const c = sql`DROP ${"TABLE"} x`;\n',
    })).toEqual([
      ["startup-ddl", "packages/platform/db/boot.ts:1"],
      ["startup-ddl", "packages/platform/db/boot.ts:3"],
      ["startup-ddl", "packages/platform/db/boot.ts:4"],
      ["drizzle-kit-push", "scripts/a.ts:1"],
      ["drizzle-kit-command", "scripts/a.ts:5"],
    ]);
  });

  it("reads shell files and the files package.json scripts name, whatever their type", () => {
    expect(fixture(
      { "tools/push.sh": "#!/bin/sh\nnpx drizzle-kit \\\n  push --force\n", "tools/run.txt": "drizzle-kit studio\n", "Makefile": "db:\n\tnpx drizzle-kit pull\n" },
      { "db:push": "sh tools/push.sh", "db:other": "node tools/run.txt", "db:pull": "make db" },
    )).toEqual([["drizzle-kit-command", "Makefile:2"], ["drizzle-kit-push", "tools/push.sh:2"], ["drizzle-kit-command", "tools/run.txt:1"]]);
  });

  it("the runner starts generate and check only, also at run time", async () => {
    const { runDrizzleKit } = await import("../../scripts/db/lib/drizzle-kit.ts");
    expect(() => runDrizzleKit(STARTER, "push" as "check", [])).toThrow(/only generate and check/);
  });
});

describe("local D1 database file (Wrangler 4.167.0 / Miniflare)", () => {
  it("names the file as Miniflare's idFromName of the binding (measured: wrangler d1 migrations apply DB --local)", () => {
    expect(miniflareObjectId("DB")).toBe("e7352547963de7050bd7d94658afc4fe78b61811b7815da12d90be8e863abf4d");
  });

  it("reports unknown, not uninitialized, when the state folder holds another database", () => {
    const dir = app();
    const objects = join(dir, "st/v3/d1/miniflare-D1DatabaseObject");
    mkdirSync(objects, { recursive: true });
    writeFileSync(join(objects, `${"0".repeat(64)}.sqlite`), "");
    const state = readDatabase(dir, "st");
    expect(state.kind).toBe("unknown");
  });

  it("compares the declared schema with the database", () => {
    const declared = declaredSchema({ id: "x", prevIds: [ZERO], ddl: [
      { entityType: "tables", name: "notes" },
      { entityType: "columns", table: "notes", name: "id", type: "integer", notNull: false },
      { entityType: "columns", table: "notes", name: "body", type: "text", notNull: true },
      { entityType: "indexes", name: "notes_body" },
    ] });
    const diff = diffSchema(declared, { tables: ["notes", "old"], columns: [{ table: "notes", name: "id", type: "integer", notNull: false }, { table: "notes", name: "body", type: "text", notNull: false }, { table: "old", name: "id", type: "integer", notNull: false }], indexes: [] });
    expect(diff).toEqual({
      missing_in_database: { tables: [], columns: [], indexes: ["notes_body"] },
      extra_in_database: { tables: ["old"], columns: ["old.id"], indexes: [] },
      changed_columns: [{ column: "notes.body", declared: "text not null", database: "text" }],
    });
    expect(isEmptyDiff(diffSchema(declared, { tables: declared.tables, columns: declared.columns, indexes: declared.indexes }))).toBe(true);
  });
});

describe("arguments (ADR-021: refused with exit 2, nothing done)", () => {
  it("parses the allowed forms and refuses everything else", () => {
    const spec = { values: { "--persist-to": (v: string) => v !== "" && !v.startsWith("-") }, switches: ["--json"] };
    expect(parseArgs("db:status", ["--json", "--persist-to=x"], spec)).not.toBeTypeOf("string");
    for (const bad of [["--remote"], ["-r"], ["--persist-to"], ["--persist-to", "--json"], ["--persist-to", "a", "--persist-to", "b"], ["push"]]) {
      expect(parseArgs("db:status", bad, spec), bad.join(" ")).toBeTypeOf("string");
    }
  });

  it("each db script exits 2 on an argument it does not allow, before doing anything", async () => {
    const dir = app();
    for (const [script, arg] of [["db:generate", "--out=elsewhere"], ["db:check", "--fix"], ["db:status", "--remote"], ["db:migrate:local", "--remote"], ["db:generate", "push"]] as const) {
      const r = await npm(dir, script, arg);
      expect(r.status, `${script} ${arg}`).toBe(2);
      expect(r.stderr, `${script} ${arg}`).toContain(`"${arg}" is not an option of npm run ${script}.`);
    }
    expect(migrations(dir)).toEqual([INIT]);
    expect(existsSync(join(dir, ".wrangler"))).toBe(false);
  });
});

describe("generate, apply and status on a temporary local D1 database", () => {
  let dir: string;
  const run = (script: string, ...args: string[]) => npm(dir, script, ...args, ...(script === "db:status" || script === "db:migrate:local" ? ["--persist-to", "st"] : []));
  beforeAll(() => {
    dir = app();
  });

  it("test plan normal: applies every migration to an empty database", async () => {
    const before = json<StatusJson>(await run("db:status", "--json"));
    expect(before.database).toBe("uninitialized");
    expect(before.migrations?.pending.map((p) => p.id)).toEqual([INIT]);
    const applied = await run("db:migrate:local");
    expect(applied.status, applied.stderr).toBe(0);
    const after = json<StatusJson>(await run("db:status", "--json"));
    expect(after).toMatchObject({ status: "ok", database: "initialized", migrations: { applied: [INIT], pending: [] } });
  });

  it("test plan edge: db:generate without a schema change writes nothing", async () => {
    const r = await run("db:generate");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("No schema changes: nothing generated.");
    expect(migrations(dir)).toEqual([INIT]);
  });

  it("AT01: a new table and then a new column are generated, applied, and db:status reports 0 pending", async () => {
    setSchema(dir, NOTES);
    const notGenerated = json<StatusJson>(await run("db:status", "--json"));
    expect(notGenerated.schema_changes_not_generated.status).toBe("pending");
    expect((await run("db:check")).status).toBe(1);

    const first = await run("db:generate", "--name", "add_notes", "--json");
    expect(first.status, first.stderr).toBe(0);
    const created = json<{ status: string; migration: { id: string; auto_apply: boolean } }>(first);
    expect(created).toMatchObject({ status: "ok", migration: { auto_apply: true } });
    expect(created.migration.id).toMatch(/^\d{14}_add_notes$/);
    expect(readFileSync(join(dir, "migrations", created.migration.id, "migration.sql"), "utf8")).toContain("CREATE TABLE `notes`");

    // AT02: the pending migration's id and what the database lacks against the declared schema.
    const pending = await run("db:status", "--json");
    expect(pending.status).toBe(0);
    const p = json<StatusJson>(pending);
    expect(p.migrations?.pending.map((m) => [m.id, m.auto_apply])).toEqual([[created.migration.id, true]]);
    expect(p.declared_vs_database?.missing_in_database).toEqual({ tables: ["notes"], columns: ["notes.id", "notes.title"], indexes: ["notes_title"] });
    expect(p.schema_changes_not_generated.status).toBe("none");

    expect((await run("db:migrate:local")).status).toBe(0);

    setSchema(dir, NOTES_WITH_BODY);
    const second = await run("db:generate", "--name", "add_body");
    expect(second.status, second.stderr).toBe(0);
    const ids = migrations(dir);
    expect(ids).toHaveLength(3);
    const time = (id: string) => id.slice(0, 14);
    // ADR-016 condition (1): a later migration never shares the time prefix of the one before it.
    expect(time(ids[2] ?? "") > time(ids[1] ?? "")).toBe(true);
    expect(readFileSync(join(dir, "migrations", ids[2] ?? "", "migration.sql"), "utf8")).toBe("ALTER TABLE `notes` ADD `body` text;");

    const applied = await run("db:migrate:local");
    expect(applied.status, applied.stderr).toBe(0);
    const status = json<StatusJson>(await run("db:status", "--json"));
    expect(status.status).toBe("ok");
    expect(status.migrations?.pending).toEqual([]);
    expect(status.migrations?.applied).toEqual(ids);
    expect(isEmptyDiff(status.declared_vs_database as never)).toBe(true);
    expect(status.schema_changes_not_generated.status).toBe("none");
    const text = await run("db:status");
    expect(text.status).toBe(0);
    expect(text.stdout).toContain("No migrations to apply.");
    expect(text.stdout).toContain("Schema: the database matches the schema the migrations declare.");
    expect((await run("db:check")).status).toBe(0);
  });

  it("a generated table rebuild is shown as pending and not applied automatically", async () => {
    setSchema(dir, NOTES_REBUILT);
    const generated = await run("db:generate", "--name", "title_default", "--json");
    expect(generated.status, generated.stderr).toBe(0);
    const g = json<{ migration: { id: string; auto_apply: boolean; reasons: string[] } }>(generated);
    // drizzle-kit rebuilds the table: ADR-016 condition (3) keeps it from being applied automatically.
    expect(g.migration.auto_apply).toBe(false);
    expect(g.migration.reasons.join("\n")).toMatch(/PRAGMA foreign_keys[\s\S]*__new_[\s\S]*DROP TABLE/);

    const r = await run("db:status", "--json");
    expect(r.status).toBe(0);
    const status = json<StatusJson>(r);
    expect(status.migrations?.pending.map((p) => [p.id, p.auto_apply])).toEqual([[g.migration.id, false]]);
    const text = await run("db:status");
    expect(text.stdout).toContain(`${g.migration.id}  (not applied automatically: ADR-016 condition (3))`);
  });

  it("db:migrate:local refuses the flagged migration unless it is named, and then applies it", async () => {
    const pending = json<StatusJson>(await run("db:status", "--json")).migrations?.pending ?? [];
    const id = pending[0]?.id ?? "";
    const refused = await run("db:migrate:local");
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain(`${id} is not applied automatically`);
    expect(refused.stderr).toContain(`--allow-flagged ${id}`);
    expect(json<StatusJson>(await run("db:status", "--json")).migrations?.pending.map((p) => p.id)).toEqual([id]);
    expect((await run("db:migrate:local", "--allow-flagged", "20261210000000_other")).status).toBe(2);

    const applied = await run("db:migrate:local", "--allow-flagged", id);
    expect(applied.status, applied.stderr).toBe(0);
    const status = json<StatusJson>(await run("db:status", "--json"));
    expect(status.migrations?.pending).toEqual([]);
    expect(isEmptyDiff(status.declared_vs_database as never)).toBe(true);
  });

  it("AT02: a database changed outside the migrations shows up as a difference", async () => {
    // Remove the newest snapshot's view of the body column by declaring it NOT NULL in a copy of the history.
    const copy = app();
    rmSync(join(copy, "migrations"), { recursive: true });
    cpSync(join(dir, "migrations"), join(copy, "migrations"), { recursive: true });
    cpSync(join(dir, "st"), join(copy, "st"), { recursive: true });
    const ids = migrations(copy);
    const last = join(copy, "migrations", ids[ids.length - 1] ?? "", "snapshot.json");
    const snap = JSON.parse(readFileSync(last, "utf8")) as { ddl: Record<string, unknown>[] };
    snap.ddl = snap.ddl.map((e) => (e.entityType === "columns" && e.name === "body" ? { ...e, notNull: true } : e));
    snap.ddl.push({ entityType: "tables", name: "tags" });
    writeFileSync(last, JSON.stringify(snap));
    const status = json<StatusJson>(await npm(copy, "db:status", "--json", "--persist-to", "st"));
    expect(status.declared_vs_database?.changed_columns).toEqual([{ column: "notes.body", declared: "text not null", database: "text" }]);
    expect(status.declared_vs_database?.missing_in_database.tables).toEqual(["tags"]);
  });

  it("test plan failure: an unreadable local database is reported as unknown (exit 1), and nothing is applied", async () => {
    const broken = app();
    const objects = join(broken, "st/v3/d1/miniflare-D1DatabaseObject");
    mkdirSync(objects, { recursive: true });
    const file = join(objects, `${miniflareObjectId("DB")}.sqlite`);
    writeFileSync(file, "this is not a SQLite database, padded to look like a page".repeat(100));
    const r = await npm(broken, "db:status", "--json", "--persist-to", "st");
    expect(r.status).toBe(1);
    const status = json<StatusJson>(r);
    expect(status).toMatchObject({ status: "unknown", database: "unknown", migrations: null, declared_vs_database: null });
    expect(status.reason).toMatch(/Cannot read the local D1 database/);
    const text = await npm(broken, "db:status", "--persist-to", "st");
    expect(text.status).toBe(1);
    expect(text.stdout).not.toMatch(/No migrations to apply/);
    expect(text.stderr).toContain("Local D1 database: unknown.");
    const migrate = await npm(broken, "db:migrate:local", "--persist-to", "st");
    expect(migrate.status).toBe(1);
    expect(migrate.stderr).toContain("Nothing was applied.");
    expect(readFileSync(file, "utf8")).toMatch(/^this is not a SQLite database/);
  });

  it("security: nothing went out (recording proxy), and the output names no account, remote database or home folder", async () => {
    const status = await run("db:status", "--json");
    expect(outbound).toEqual([]);
    expect(status.stdout).toContain('"database_file": "st/v3/d1/miniflare-D1DatabaseObject/');
    expect(status.stdout).not.toMatch(/account_id|database_id|workers\.dev|Logged in/i);
    expect(status.stdout).not.toContain(tmpdir());
    // Control: a child process with the same environment that does make a request is seen by the proxy.
    await new Promise<void>((resolve) => {
      spawn(process.execPath, ["-e", "fetch('http://outbound.example').catch(() => {})"], { env: { ...process.env, ...proxyEnv } }).on("close", () => resolve());
    });
    expect(outbound).toHaveLength(1);
    expect(outbound[0]).toContain("outbound.example");
  });
}, 300_000);

