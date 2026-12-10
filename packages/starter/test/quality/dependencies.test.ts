// E38-04 (ADR-031): the unapproved-dependency check (scripts/check-dependencies.mjs, `npm run deps:check`).
// Each negative fixture is a copy of this template's package.json, package-lock.json and dependency-allowlist.json
// in a temporary directory with one change, so the fixtures follow the template as its dependencies move.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { AllowlistError, checkProject, parseAllowlist, satisfies } from "../../scripts/check-dependencies.mjs";

const STARTER = join(import.meta.dirname, "../..");
const SCRIPT = join(STARTER, "scripts/check-dependencies.mjs");
const TODAY = "2026-12-10";

type Json = Record<string, unknown>;
interface Lock { lockfileVersion: number; packages: Record<string, Json & { version?: string; peerDependencies?: Record<string, string> }> }
interface Manifest { name: string; dependencies: Record<string, string>; devDependencies: Record<string, string>; peerDependencies?: Record<string, string>; peerDependenciesMeta?: Record<string, { optional?: boolean }>; overrides: Record<string, unknown>; workspaces?: string[] }
interface Fixture { dir: string; manifest: Manifest; lock: Lock; allowlist: Json & { exceptions: Json[]; packages: Json[] } }

const read = <T>(file: string): T => JSON.parse(readFileSync(join(STARTER, file), "utf8")) as T;
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

/** A copy of the template's three files; `change` edits them before they are written. */
function fixture(change: (f: Fixture) => void = () => {}): string {
  const dir = mkdtempSync(join(tmpdir(), "kata-e38-04-"));
  dirs.push(dir);
  const f: Fixture = { dir, manifest: read("package.json"), lock: read("package-lock.json"), allowlist: read("dependency-allowlist.json") };
  change(f);
  writeFileSync(join(dir, "package.json"), JSON.stringify(f.manifest, null, 2));
  writeFileSync(join(dir, "package-lock.json"), JSON.stringify(f.lock, null, 2));
  writeFileSync(join(dir, "dependency-allowlist.json"), JSON.stringify(f.allowlist, null, 2));
  return dir;
}

/** Declares a dependency the way `npm install --ignore-scripts` would: package.json, the lockfile root and its entry. */
function addDependency(f: Fixture, section: "dependencies" | "devDependencies" | "peerDependencies", name: string, version: string) {
  f.manifest[section] = { ...f.manifest[section], [name]: version };
  const root = f.lock.packages[""] as Record<string, Record<string, string>>;
  root[section] = { ...root[section], [name]: version };
  f.lock.packages[`node_modules/${name}`] = { version, license: "MIT" };
}

function run(dir: string, today = TODAY, extra: string[] = []) {
  const r = spawnSync(process.execPath, [SCRIPT, "--dir", dir, "--today", today, ...extra], { encoding: "utf8", env: { ...process.env, KATA_E38_04_CANARY: "canary-e38-04-do-not-print" } });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const exception = (over: Json = {}): Json => ({
  name: "left-pad",
  version: "1.3.0",
  dependency_type: "dependencies",
  reason: "E38-04 test: a dependency waiting for its ADR-031 review",
  approver: "tech-lead",
  expires: "2026-12-31",
  ...over,
});

describe("normal: the template as committed", () => {
  it("passes against its own allowlist (npm run deps:check)", () => {
    const r = spawnSync("npm", ["run", "--silent", "deps:check"], { cwd: STARTER, encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/direct dependencies of .* match dependency-allowlist\.json/);
  });

  it("an unchanged copy passes, with no finding and no notice", () => {
    const result = checkProject({ dir: fixture(), today: TODAY });
    expect(result.findings).toEqual([]);
    expect(result.notices).toEqual([]);
    expect(result.checked).toBeGreaterThan(30);
  });
});

describe("acceptance", () => {
  it("AT01: a dependency missing from the allowlist fails and is named", () => {
    const r = run(fixture((f) => addDependency(f, "dependencies", "left-pad", "1.3.0")));
    expect(r.status).toBe(1);
    expect(r.out).toContain("[unlisted] left-pad (package.json dependencies)");
    expect(r.out).toMatch(/1 unapproved dependency finding/);
  });

  it("AT01: forbidden alternatives fail by name (router, state library, old UI), also behind an npm alias", () => {
    const r = run(
      fixture((f) => {
        addDependency(f, "dependencies", "@tanstack/react-router", "1.140.0");
        addDependency(f, "dependencies", "zustand", "5.0.9");
        addDependency(f, "devDependencies", "shadcn", "3.5.0");
        f.manifest.dependencies["store"] = "npm:zustand@5.0.9";
      }),
    );
    expect(r.status).toBe(1);
    for (const name of ["@tanstack/react-router", "zustand", "shadcn", "store (npm:zustand)"])
      expect(r.out).toContain(`[forbidden] ${name} `);
  });

  it("AT01: every entry of the allowlist's forbidden list is rejected (a scope pattern by a package inside it)", () => {
    const forbidden = read<{ forbidden: { name: string }[] }>("dependency-allowlist.json").forbidden.map((f) => f.name.replace(/\*$/, "x"));
    expect(forbidden.length).toBeGreaterThan(10);
    const r = run(fixture((f) => forbidden.forEach((name) => addDependency(f, "dependencies", name, "1.0.0"))));
    expect(r.status).toBe(1);
    for (const name of forbidden) expect(r.out).toContain(`[forbidden] ${name} (package.json dependencies)`);
    expect(r.out).not.toContain("[unlisted]");
  });

  it("AT02: the same dependency registered as an exception with reason and expiry passes, and the exception is shown", () => {
    const r = run(
      fixture((f) => {
        addDependency(f, "dependencies", "left-pad", "1.3.0");
        f.allowlist.exceptions = [exception()];
      }),
    );
    expect(r.out).not.toContain("unapproved");
    expect(r.status).toBe(0);
    expect(r.out).toContain("exception in use: left-pad@1.3.0 (dependencies) until 2026-12-31, approved by tech-lead");
  });

  it("AT02: the exception is valid through its expires day (UTC)", () => {
    const dir = fixture((f) => {
      addDependency(f, "dependencies", "left-pad", "1.3.0");
      f.allowlist.exceptions = [exception()];
    });
    expect(run(dir, "2026-12-31").status).toBe(0);
  });

  it("AT03: an expired exception fails", () => {
    const r = run(
      fixture((f) => {
        addDependency(f, "dependencies", "left-pad", "1.3.0");
        f.allowlist.exceptions = [exception({ expires: "2026-12-09" })];
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[exception] left-pad");
    expect(r.out).toContain("expired on 2026-12-09");
    expect(r.out).toContain("[unlisted] left-pad");
  });

  it("AT03: an expired exception fails even when nothing uses it any more", () => {
    const r = run(fixture((f) => (f.allowlist.exceptions = [exception({ expires: "2026-01-01" })])));
    expect(r.status).toBe(1);
    expect(r.out).toContain("expired on 2026-01-01");
  });
});

describe("edge", () => {
  it("dependencies and devDependencies are told apart: an allowlisted package in the wrong section fails", () => {
    const r = run(
      fixture((f) => {
        const v = f.manifest.devDependencies.vite ?? "";
        delete f.manifest.devDependencies.vite;
        f.manifest.dependencies.vite = v;
        const root = f.lock.packages[""] as Record<string, Record<string, string>>;
        delete root.devDependencies?.vite;
        root.dependencies = { ...root.dependencies, vite: v };
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[section] vite (package.json dependencies): belongs in devDependencies");
  });

  // npm 7+ installs the root's peerDependencies (`npm install --package-lock-only` writes node_modules/<peer>), so a
  // peer is a direct dependency: an unlisted or forbidden one must not slip through that section.
  it("root peerDependencies are checked: unlisted, forbidden, and an allowlisted package as a peer all fail", () => {
    const r = run(
      fixture((f) => {
        addDependency(f, "peerDependencies", "left-pad", "1.3.0");
        addDependency(f, "peerDependencies", "zustand", "5.0.8");
        addDependency(f, "peerDependencies", "@tanstack/react-router", "1.140.0");
        f.manifest.peerDependencies = { ...f.manifest.peerDependencies, hono: f.manifest.dependencies.hono ?? "" };
        const root = f.lock.packages[""] as Record<string, Record<string, string>>;
        root.peerDependencies = { ...root.peerDependencies, hono: f.manifest.dependencies.hono ?? "" };
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[unlisted] left-pad (package.json peerDependencies)");
    expect(r.out).toContain("[forbidden] zustand (package.json peerDependencies)");
    expect(r.out).toContain("[forbidden] @tanstack/react-router (package.json peerDependencies)");
    expect(r.out).toContain("[section] hono (package.json peerDependencies): belongs in dependencies");
    expect(r.out).not.toContain("[lockfile]");
  });

  it("a peerDependency in a workspace package is checked too, and a peer only in the lockfile is drift", () => {
    const dir = fixture((f) => {
      f.manifest.workspaces = ["packages/*"];
      (f.lock.packages[""] as Record<string, Record<string, string>>).peerDependencies = { zustand: "5.0.8" };
    });
    mkdirSync(join(dir, "packages/ui"), { recursive: true });
    writeFileSync(join(dir, "packages/ui/package.json"), JSON.stringify({ name: "@app/ui", peerDependencies: { "left-pad": "1.3.0" } }));
    const result = checkProject({ dir, today: TODAY });
    expect(result.findings.map((x) => `${x.kind} ${x.name} ${x.where}`)).toEqual([
      "unlisted left-pad packages/ui/package.json peerDependencies",
      "lockfile peerDependencies package-lock.json",
    ]);
  });

  it("a peer allowed by an exception for peerDependencies passes; an optional peer need not be installed", () => {
    const r = run(
      fixture((f) => {
        addDependency(f, "peerDependencies", "left-pad", "1.3.0");
        delete f.lock.packages["node_modules/left-pad"];
        f.manifest.peerDependenciesMeta = { "left-pad": { optional: true } };
        f.allowlist.exceptions = [exception({ dependency_type: "peerDependencies" })];
      }),
    );
    expect(r.out).not.toContain("unapproved");
    expect(r.status).toBe(0);
    expect(r.out).toContain("exception in use: left-pad@1.3.0 (peerDependencies)");
  });

  it("an exception for one section does not allow the package in another", () => {
    const r = run(
      fixture((f) => {
        addDependency(f, "devDependencies", "left-pad", "1.3.0");
        f.allowlist.exceptions = [exception()];
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[unlisted] left-pad (package.json devDependencies)");
    expect(r.out).toContain("matches no declaration");
  });

  it("internal workspace packages (file:, workspace names) are not checked, their own dependencies are", () => {
    const dir = fixture((f) => {
      f.manifest.workspaces = ["packages/*"];
      f.manifest.dependencies["@app/contracts"] = "file:packages/contracts";
      const root = f.lock.packages[""] as Record<string, Record<string, string>>;
      root.dependencies = { ...root.dependencies, "@app/contracts": "file:packages/contracts" };
      f.lock.packages["node_modules/@app/contracts"] = { resolved: "packages/contracts", link: true };
    });
    mkdirSync(join(dir, "packages/contracts"), { recursive: true });
    mkdirSync(join(dir, "packages/ui"), { recursive: true });
    writeFileSync(join(dir, "packages/contracts/package.json"), JSON.stringify({ name: "@app/contracts", dependencies: { zod: "4.6.7" } }));
    writeFileSync(join(dir, "packages/ui/package.json"), JSON.stringify({ name: "@app/ui", dependencies: { "@app/contracts": "*", "left-pad": "1.3.0" } }));
    const result = checkProject({ dir, today: TODAY });
    expect(result.findings.map((x) => `${x.kind} ${x.name} ${x.where}`)).toEqual(["unlisted left-pad packages/ui/package.json dependencies"]);
  });

  it("a range instead of the exact version fails", () => {
    const r = run(
      fixture((f) => {
        f.manifest.dependencies.react = "^19.3.1";
        (f.lock.packages[""] as Record<string, Record<string, string>>).dependencies.react = "^19.3.1";
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[version] react (package.json dependencies): declares ^19.3.1, the allowlist pins 19.3.1");
  });

  it("an npm alias must point at the allowlisted package (alias_of)", () => {
    const r = run(
      fixture((f) => {
        f.manifest.devDependencies.typescript = "npm:typescript@6.0.2";
        (f.lock.packages[""] as Record<string, Record<string, string>>).devDependencies.typescript = "npm:typescript@6.0.2";
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[version] typescript");
    expect(r.out).toContain("npm:@typescript/typescript6@6.0.2");
  });

  it("an override the allowlist does not inherit or add fails; an override the allowlist drops is named as such", () => {
    const r = run(
      fixture((f) => {
        f.manifest.overrides = { ...f.manifest.overrides, "left-pad": "1.3.0", qs: "6.16.2", glob: "^13.0.0" };
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[override] left-pad");
    expect(r.out).toContain("[override] qs (package.json overrides): the allowlist does not take this override (decision: drop)");
    expect(r.out).toContain("[override] glob (package.json overrides): value ^13.0.0, the allowlist has ^14.0.6");
  });

  it("a lockfile that is out of date or installs another version fails", () => {
    const r = run(
      fixture((f) => {
        (f.lock.packages[""] as Record<string, Record<string, string>>).dependencies.hono = "4.13.20";
        f.lock.packages["node_modules/zod"].version = "4.6.6";
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[lockfile] dependencies (package-lock.json): dependencies differ from package.json");
    expect(r.out).toContain("[lockfile] zod (package-lock.json): installs 4.6.6, package.json pins 4.6.7");
  });

  it("a peer of peer_constraints outside the range the lockfile records fails", () => {
    const r = run(
      fixture((f) => {
        f.lock.packages["node_modules/react-dom"].peerDependencies = { react: "^20.0.0" };
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[peer] react-dom -> react (node_modules/react-dom): react 19.3.1 (node_modules/react) does not satisfy ^20.0.0");
  });
});

describe("failure", () => {
  it("a corrupted allowlist fails with exit 2 (not JSON)", () => {
    const dir = fixture();
    writeFileSync(join(dir, "dependency-allowlist.json"), '{ "packages": [ ');
    const r = run(dir);
    expect(r.status).toBe(2);
    expect(r.out).toContain("cannot read");
  });

  it.each([
    ["no packages list", (a: Json) => delete a.packages],
    ["a range in packages", (a: Json & { packages: Json[] }) => (a.packages[0] = { ...a.packages[0], version: "^1.0.0" })],
    ["an exception without reason", (a: Json) => (a.exceptions = [exception({ reason: "" })])],
    ["an exception with a malformed date", (a: Json) => (a.exceptions = [exception({ expires: "2026-02-30" })])],
    ["an exception approved by an email address", (a: Json) => (a.exceptions = [exception({ approver: ["someone", "example.com"].join("@") })])],
    ["a forbidden entry without reason", (a: Json) => (a.forbidden = [{ name: "zustand" }])],
  ])("a malformed allowlist fails with exit 2: %s", (_label, change) => {
    const r = run(fixture((f) => change(f.allowlist)));
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/^deps:check: /);
  });

  it("a missing lockfile fails", () => {
    const dir = fixture();
    rmSync(join(dir, "package-lock.json"));
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.out).toContain("[lockfile] package-lock.json");
  });

  it("a forbidden package cannot be excepted", () => {
    const r = run(
      fixture((f) => {
        addDependency(f, "dependencies", "zustand", "5.0.9");
        f.allowlist.exceptions = [exception({ name: "zustand", version: "5.0.9" })];
      }),
    );
    expect(r.status).toBe(1);
    expect(r.out).toContain("[exception] zustand");
    expect(r.out).toContain("[forbidden] zustand");
  });

  it("parseAllowlist throws AllowlistError on a non-object", () => {
    expect(() => parseAllowlist([])).toThrow(AllowlistError);
    expect(() => parseAllowlist(null)).toThrow(AllowlistError);
  });

  it("usage errors exit 2", () => {
    expect(run(fixture(), "tomorrow").status).toBe(2);
    expect(run(fixture(), TODAY, ["--unknown"]).status).toBe(2);
  });
});

describe("security", () => {
  it("prints neither the environment (canary) nor anything but the findings", () => {
    const r = run(fixture((f) => addDependency(f, "dependencies", "left-pad", "1.3.0")));
    expect(r.out).not.toContain("canary-e38-04-do-not-print");
    for (const line of r.out.trim().split("\n")) expect(line).toMatch(/^(?:deps:check: | {2}- \[)/);
  });

  it("the committed allowlist names no person: approvers are roles or account names", () => {
    const al = read<{ exceptions: { approver: string }[] }>("dependency-allowlist.json");
    for (const e of al.exceptions) expect(e.approver).not.toMatch(/@/);
  });
});

describe("semver subset used for the peer ranges", () => {
  it.each([
    ["6.0.2", ">=4.8.4 <6.1.0", true],
    ["6.1.0", ">=4.8.4 <6.1.0", false],
    ["6.0.2", "^5 || ^6 || ^7", true],
    ["8.0.0", "^5 || ^6 || ^7", false],
    ["6.0.2", ">=5.9.x", true],
    ["1.0.0-rc.6", "^0.45.2 || >=1.0.0-rc.1 <2.0.0", true],
    ["1.0.0-rc.6", ">=0.31.4 || >=1.0.0-beta.1", true],
    ["1.1.0-rc.1", ">=1.0.0", false],
    ["0.45.9", "^0.45.2", true],
    ["0.46.0", "^0.45.2", false],
    ["11.32.2", "^10.10.0 || >11.0.0-rc", true],
    ["11.32.2", "11.32.2", true],
    ["11.32.3", "11.32.2", false],
    ["5.0.5", "^4.0.0 || ^5.0.0", true],
    ["1.65.1", "*", true],
    ["5.20261129.1", "^5.20261119.1", true],
    ["0.19.2", "^0.19.0", true],
    ["0.20.0", "^0.19.0", false],
    ["0.0.4", "^0.0.3", false],
    ["1.2.3", "1.2.0 - 1.3", true],
    ["1.4.0", "1.2.0 - 1.3", false],
    ["2.1.0", "~2.1", true],
    ["2.2.0", "~2.1", false],
    ["3.0.8", ">=2", true],
  ])("%s satisfies %s: %s", (version, range, want) => {
    expect(satisfies(version, range)).toBe(want);
  });

  it("returns undefined for a range it cannot read", () => {
    expect(satisfies("1.0.0", "latest")).toBeUndefined();
  });
});
