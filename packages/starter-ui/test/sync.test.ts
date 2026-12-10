// E39-02 scope: starter-ui is applied to the generated-app template (packages/starter) as source copies. The copies are
// identical to their sources, and the check reports a changed, missing or extra file.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REPO, checkSync, syncPairs } from "../scripts/sync-starter.ts";

const tmp: string[] = [];
afterAll(() => {
  for (const d of tmp) rmSync(d, { recursive: true, force: true });
});

function copyRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "kata-sync-"));
  tmp.push(dir);
  for (const [from, to] of syncPairs()) {
    cpSync(join(REPO, from), join(dir, from));
    cpSync(join(REPO, to), join(dir, to));
  }
  return dir;
}

describe("starter-ui in the template", () => {
  it("the template's copies are in sync", () => {
    expect(checkSync()).toEqual([]);
    const pairs = syncPairs().map(([, to]) => to);
    expect(pairs).toEqual(
      expect.arrayContaining([
        "packages/starter/apps/web/src/ui/app.css",
        "packages/starter/apps/web/src/ui/app-theme.tsx",
        "packages/starter/apps/web/src/ui/design-tokens.ts",
        "packages/starter/scripts/check-css-layers.ts",
      ]),
    );
  });

  it("the template uses them: the CSS entry first in main.tsx, the theme around the app, the panel on the welcome screen", () => {
    const main = readFileSync(join(REPO, "packages/starter/apps/web/src/main.tsx"), "utf8");
    const imports = [...main.matchAll(/^import .*$/gm)].map((m) => m[0]);
    expect(imports[0]).toBe('import "./ui/app.css";');
    expect(main).toMatch(/<AppTheme>[\s\S]*<App \/>[\s\S]*<\/AppTheme>/);
    expect(readFileSync(join(REPO, "packages/starter/apps/web/src/pages/home.tsx"), "utf8")).toContain("<WelcomePanel");
    const manifest = JSON.parse(readFileSync(join(REPO, "packages/starter/package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(manifest.scripts.build).toContain("node scripts/check-css-layers.ts --entry apps/web/src/ui/app.css && node scripts/check-css-layers.ts dist/web");
  });

  it("failure: a changed, missing or extra copy is reported", () => {
    const dir = copyRepo();
    writeFileSync(join(dir, "packages/starter/apps/web/src/ui/app.css"), "/* edited */");
    rmSync(join(dir, "packages/starter/scripts/check-theme-contrast.ts"));
    writeFileSync(join(dir, "packages/starter/apps/web/src/ui/extra.tsx"), "export {};\n");
    expect(checkSync(dir)).toEqual([
      "packages/starter/apps/web/src/ui/app.css: differs from packages/starter-ui/src/app.css",
      "packages/starter/scripts/check-theme-contrast.ts: missing (copy of packages/starter-ui/scripts/check-theme-contrast.ts)",
      "packages/starter/apps/web/src/ui/extra.tsx: not a copy of a starter-ui or design-tokens file (edit those packages instead)",
    ]);
  });
});
