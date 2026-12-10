// E38-03 (test plan normal / edge): every tool of the quality setup runs at the version fixed by the dependency
// allowlist (ADR-031), and the two TypeScripts are wired as the overrides say: `tsc` is the native TypeScript 7
// (@typescript/native = npm:typescript@7.0.2) and typescript-eslint loads the TypeScript 6 API
// (typescript = npm:@typescript/typescript6@6.0.2, overrides "typescript": "$typescript").
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STARTER = join(import.meta.dirname, "../..");
const NM = join(STARTER, "node_modules");

interface Manifest {
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  overrides: Record<string, string>;
}
interface AllowedPackage {
  name: string;
  version: string;
  alias_of?: string;
}

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const manifest = readJson<Manifest>(join(STARTER, "package.json"));
const allow = readJson<{ packages: AllowedPackage[] }>(join(STARTER, "dependency-allowlist.json"));
const lock = readJson<{ packages: Record<string, { version?: string; name?: string }> }>(join(STARTER, "package-lock.json"));
const contract = new Map(allow.packages.map((p) => [p.name, p]));
const installed = (name: string) => readJson<{ name: string; version: string }>(join(NM, name, "package.json"));

function bin(path: string, args: string[]) {
  const r = spawnSync(process.execPath, [join(NM, path), ...args], { cwd: STARTER, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout}${r.stderr}`.trim() };
}

// The packages this issue brings in (the web quality setup) and the tools it runs.
const QUALITY = [
  "@storybook/addon-a11y",
  "@storybook/addon-docs",
  "@storybook/addon-vitest",
  "@storybook/react-vite",
  "@tailwindcss/postcss",
  "@testing-library/jest-dom",
  "@testing-library/react",
  "@testing-library/user-event",
  "@types/react",
  "@types/react-dom",
  "@typescript/native",
  "@vitejs/plugin-react-swc",
  "@vitest/browser",
  "@vitest/browser-playwright",
  "eslint",
  "eslint-plugin-react-hooks",
  "eslint-plugin-react-refresh",
  "globals",
  "jsdom",
  "playwright",
  "react",
  "react-dom",
  "storybook",
  "tailwindcss",
  "typescript",
  "typescript-eslint",
  "vite",
  "vitest",
] as const;

describe("fixed versions of the quality setup (ADR-031)", () => {
  it.each(QUALITY)("%s: declared, locked and installed at the allowlisted version", (name) => {
    const p = contract.get(name);
    expect(p, `${name} is not in the allowlist`).toBeDefined();
    const spec = manifest.dependencies[name] ?? manifest.devDependencies[name];
    expect(spec, name).toBe(p?.alias_of ? `npm:${p.alias_of}@${p.version}` : p?.version);
    expect(lock.packages[`node_modules/${name}`]?.version, name).toBe(p?.version);
    expect(installed(name).version, name).toBe(p?.version);
    if (p?.alias_of) expect(installed(name).name, name).toBe(p.alias_of);
  });

  it("the tools report the fixed versions when run", () => {
    expect(bin("@typescript/native/bin/tsc", ["--version"]).output).toBe("Version 7.0.2");
    // The TS 6 alias @typescript/typescript6@6.0.2 is a shim over `@typescript/old` (npm:typescript@^6), which the
    // lockfile resolves to typescript 6.0.3, as in the source lockfile of ADR-031. The compiler reports that version.
    expect(bin("typescript/bin/tsc6", ["--version"]).output).toBe("Version 6.0.3");
    expect(bin("eslint/bin/eslint.js", ["--version"]).output).toBe("v10.15.0");
    expect(bin("vitest/vitest.mjs", ["--version"]).output).toMatch(/^vitest\/5\.0\.5 /);
    // Not `storybook --version`: every subcommand except dev, build, index, ai, tools and skills runs @storybook/cli
    // through the package runner (npx), which downloads it outside the lockfile. The installed version is checked above.
    expect(bin("playwright/cli.js", ["--version"]).output).toBe("Version 1.65.1");
    expect(bin("vite/bin/vite.js", ["--version"]).output).toMatch(/^vite\/8\.3\.8 /);
  });
});

describe("TypeScript native for tsc, TypeScript 6 API for ESLint (edge: matches the overrides)", () => {
  it("the overrides pin every typescript peer to the direct TS 6 alias and the vitest family to one version", () => {
    expect(manifest.overrides.typescript).toBe("$typescript");
    expect(manifest.overrides.vitest).toBe("$vitest");
    expect(manifest.overrides["@vitest/browser"]).toBe("$@vitest/browser");
  });

  it("the lockfile has a single typescript, the TS 6 alias over typescript 6.0.3, and no other copy under a dependency", () => {
    const copies = Object.entries(lock.packages).filter(([k]) => k === "node_modules/typescript" || k.endsWith("/node_modules/typescript"));
    expect(copies.map(([k, v]) => [k, v.name, v.version])).toEqual([["node_modules/typescript", "@typescript/typescript6", "6.0.2"]]);
    const old = Object.entries(lock.packages).filter(([k]) => k.endsWith("node_modules/@typescript/old"));
    expect(old.map(([k, v]) => [k, v.name, v.version])).toEqual([["node_modules/@typescript/old", "typescript", "6.0.3"]]);
    const natives = Object.keys(lock.packages).filter((k) => k.endsWith("node_modules/@typescript/native"));
    expect(natives).toEqual(["node_modules/@typescript/native"]);
  });

  it("typescript-eslint's parser resolves the TS 6 API, within its peer range", () => {
    const fromParser = createRequire(createRequire(join(NM, "typescript-eslint", "package.json")).resolve("@typescript-eslint/typescript-estree"));
    const ts = fromParser("typescript") as { version: string };
    // typescript-eslint 8.73.0 accepts typescript >=4.8.4 <6.1.0 (ADR-031 (6)).
    expect(ts.version).toBe("6.0.3");
    expect(realpathSync(fromParser.resolve("typescript"))).toBe(realpathSync(createRequire(join(STARTER, "package.json")).resolve("typescript")));
  });

  it("every typecheck runs the native TypeScript 7 by its path (not node_modules/.bin/tsc, see scripts/ci/toolchain.ts)", () => {
    const steps = manifest.scripts.typecheck.split(" && ");
    expect(steps.every((s) => s.startsWith("node node_modules/@typescript/native/bin/tsc -p "))).toBe(true);
    const projects = steps.map((s) => s.split(" -p ")[1]);
    expect(projects).toEqual([
      "tsconfig.json",
      "tsconfig.inner.json",
      "tsconfig.test.json",
      "tsconfig.node.json",
      "tsconfig.compute.json",
      "tsconfig.web.json",
      "tsconfig.web-test.json",
      "tsconfig.web-fixture.json",
      "tsconfig.storybook.json",
    ]);
  });
});

describe("skipLibCheck is turned off for the web code and on only for Storybook and the booking fixture (ADR-032 (14))", () => {
  // tsconfig files are JSONC: drop the line comments (no "//" occurs inside their strings).
  const tsconfig = (f: string) =>
    JSON.parse(readFileSync(join(STARTER, f), "utf8").replace(/^\s*\/\/.*$/gm, "")) as { extends?: string; compilerOptions?: { skipLibCheck?: boolean } };

  it("app and tests check dependency types; the Storybook config and stories skip them", () => {
    expect(tsconfig("tsconfig.web.json").compilerOptions?.skipLibCheck).toBe(false);
    expect(tsconfig("tsconfig.web-test.json").extends).toBe("./tsconfig.web.json");
    expect(tsconfig("tsconfig.web-test.json").compilerOptions?.skipLibCheck).toBeUndefined();
    expect(tsconfig("tsconfig.storybook.json").compilerOptions?.skipLibCheck).toBe(true);
  });

  it("only the Program that loads the booking fixture's API (drizzle-orm type definitions) skips them", () => {
    const fixture = tsconfig("tsconfig.web-fixture.json") as { extends?: string; compilerOptions?: { skipLibCheck?: boolean }; include?: string[] };
    expect(fixture.extends).toBe("./tsconfig.web-test.json");
    expect(fixture.compilerOptions).toEqual({ skipLibCheck: true });
    // test/e2e/fixture/web: the E2E suite's browser entry of the same fixture (E38-06).
    expect(fixture.include?.every((p) => p.startsWith("test/fixtures/") || p.startsWith("test/web/") || p.startsWith("test/e2e/fixture/web/"))).toBe(true);
    expect(fixture.include?.some((p) => p.startsWith("apps/"))).toBe(false);
  });
});

describe("the Storybook dev script makes no request outside the PC (ADR-050)", () => {
  // `storybook dev` fetches versions.json from storybook.js.org at most once a day unless CI is set or
  // --no-version-updates is given (storybook/dist/core-server, updateCheck); `core.disableTelemetry` does not stop it.
  it("turns the update check off and listens on 127.0.0.1", () => {
    const args = manifest.scripts.storybook.split(" ");
    expect(args.slice(0, 2)).toEqual(["storybook", "dev"]);
    expect(args).toEqual(expect.arrayContaining(["--no-version-updates", "--no-open", "--host", "127.0.0.1"]));
  });
  it("the installed Storybook still gates the update check on that option", () => {
    expect(readFileSync(join(NM, "storybook/dist/bin/core.js"), "utf8")).toContain('"--no-version-updates", "Suppress update check"');
    expect(readFileSync(join(NM, "storybook/dist/core-server/index.js"), "utf8")).toContain("versionUpdates ? updateCheck(storybookVersion)");
  });
});
