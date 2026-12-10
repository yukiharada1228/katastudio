// E39-02: the theme contract of the generated app.
//  - AT03: changing the theme tokens does not change the business logic: the domain and use-case tests (vitest
//    project "unit") give the same results in a copy of the template whose apps/web/src/ui/design-tokens.ts overrides
//    tokens, and no code outside the web app imports the UI or the tokens.
//  - AT04: the theme's text colors reach their WCAG contrast in light and dark (scripts/check-theme-contrast.ts), and
//    the check fails on a token that breaks it. The rendered screens are checked by the stories' axe run in both
//    modes (test/web/ui/WelcomePanel.stories.tsx).
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const STARTER = join(import.meta.dirname, "../..");
const SKIP = new Set(["node_modules", ".wrangler", "dist", "storybook-static", ".git", "logs"]);
const TOKENS = "apps/web/src/ui/design-tokens.ts";
const OVERRIDES = `{
  "--color-accent": ["#0b57d0", "#a8c7fa"],
  "--color-on-accent": ["#ffffff", "#062e6f"],
  "--color-background-body": ["#f8fafd", "#101418"],
  "--radius-container": "4px",
}`;

let root = "";

const node = (args: string[], cwd = root) => {
  const r = spawnSync(process.execPath, args, { cwd, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
};
const withTokens = (body: string) => readFileSync(join(STARTER, TOKENS), "utf8").replace(/export const tokens: ThemeTokens = \{\};/, `export const tokens: ThemeTokens = ${body};`);

interface JsonReport { testResults: { name: string; assertionResults: { fullName: string; status: string }[] }[] }
function unitResults(): string[] {
  const out = join(root, "unit-report.json");
  const r = node([join(root, "node_modules/vitest/vitest.mjs"), "run", "--project", "unit", "--reporter=json", `--outputFile=${out}`]);
  expect(r.status, r.output).toBe(0);
  const report = JSON.parse(readFileSync(out, "utf8")) as JsonReport;
  return report.testResults
    .flatMap((f) => f.assertionResults.map((a) => `${relative(root, f.name).split(sep).join("/")} > ${a.fullName}: ${a.status}`))
    .sort();
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "kata-starter-theme-"));
  cpSync(STARTER, root, { recursive: true, filter: (src) => !SKIP.has(src.slice(STARTER.length + 1).split(/[\\/]/)[0] ?? "") });
  symlinkSync(join(STARTER, "node_modules"), join(root, "node_modules"), "dir");
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("theme tokens and business logic (E39-02-AT03)", () => {
  it("the unit tests (domain, use-cases) give the same results with other theme tokens", () => {
    writeFileSync(join(root, TOKENS), readFileSync(join(STARTER, TOKENS)));
    const before = unitResults();
    writeFileSync(join(root, TOKENS), withTokens(OVERRIDES));
    expect(readFileSync(join(root, TOKENS), "utf8")).toContain("--color-accent");
    const after = unitResults();
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((r) => r.endsWith(": passed")), before.join("\n")).toBe(true);
    expect(after).toEqual(before);
    // the changed tokens are still a valid theme for the type checker
    expect(node([join(root, "node_modules/@typescript/native/bin/tsc"), "-p", "tsconfig.web.json", "--pretty", "false"]).status).toBe(0);
  });

  it("no code outside the web app imports the UI files or the tokens", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : [relative(STARTER, p).split(sep).join("/")];
      });
    const code = [...walk(join(STARTER, "packages")), ...walk(join(STARTER, "apps/api"))].filter((f) => /\.(?:ts|tsx|mts|cts|js|mjs)$/.test(f));
    expect(code.length).toBeGreaterThan(10);
    for (const f of code) expect(readFileSync(join(STARTER, f), "utf8"), f).not.toMatch(/\/ui\/|design-tokens|@astryxdesign\/|app\.css/);
  });
});

describe("theme contrast in light and dark (E39-02-AT04)", () => {
  it("the template's tokens pass", () => {
    const r = node(["scripts/check-theme-contrast.ts", TOKENS], STARTER);
    expect(r.status, r.output).toBe(0);
    expect(r.output).toMatch(/theme contrast: (\d+)\/\1 pairs pass \(light and dark\)/);
  });

  it("changed tokens that keep the contrast pass", () => {
    writeFileSync(join(root, TOKENS), withTokens(OVERRIDES));
    const r = node(["scripts/check-theme-contrast.ts", TOKENS]);
    expect(r.status, r.output).toBe(0);
  });

  it("failure: a text color too close to the background fails, in the mode where it is", () => {
    writeFileSync(join(root, TOKENS), withTokens(`{ "--color-text-secondary": ["#474747", "#3a3a3a"] }`));
    const r = node(["scripts/check-theme-contrast.ts", TOKENS]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("FAIL dark --color-text-secondary on --color-background-surface");
    expect(r.output).not.toContain("FAIL light");
  });
});
