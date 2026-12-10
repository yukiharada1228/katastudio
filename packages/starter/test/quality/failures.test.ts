// E38-03 (test plan failure): the typecheck and lint jobs fail on negative examples in the web code.
// Each case is written into a copy of the template, then checked with the template's own tsc and ESLint (the
// same approach as test/boundaries). A control file passes both. The story-level failures (play function,
// accessibility, Tailwind missing) need a browser and are recorded in docs/framework/extraction-map.md (E38-03).
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const STARTER = join(import.meta.dirname, "../..");
const SKIP = new Set(["node_modules", ".wrangler", "dist", "storybook-static", ".git"]);

interface TypeCase {
  readonly name: string;
  readonly tsconfig: string;
  readonly file: string;
  readonly source: string;
  readonly error: string;
}

const typeCases: TypeCase[] = [
  {
    name: "web component passes a number where a string prop is required",
    tsconfig: "tsconfig.web.json",
    file: "test/web/neg/wrong-prop.tsx",
    source: `import { Counter } from "../probe/Counter";\nexport const C = () => <Counter label={42} />;\n`,
    error: "TS2322",
  },
  {
    name: "web code uses a Node API (no Node types in the browser config)",
    tsconfig: "tsconfig.web.json",
    file: "test/web/neg/node-api.ts",
    source: `export const cwd = process.cwd();\n`,
    error: "TS2591",
  },
  {
    name: "web test calls a jest-dom matcher that does not exist (the matcher types are real, not any)",
    tsconfig: "tsconfig.web-test.json",
    file: "test/web/neg/matcher.test.tsx",
    source: `import { expect, it } from "vitest";\nit("x", () => { expect(document.body).toHaveTextContentTypo("x"); });\n`,
    error: "TS2551",
  },
  {
    name: "story passes an arg of the wrong type",
    tsconfig: "tsconfig.storybook.json",
    file: "test/web/neg/Wrong.stories.tsx",
    source: [
      `import type { Meta, StoryObj } from "@storybook/react-vite";`,
      `import { Counter } from "../probe/Counter";`,
      `const meta = { component: Counter, args: { label: "x" } } satisfies Meta<typeof Counter>;`,
      `export default meta;`,
      `export const Bad: StoryObj<typeof meta> = { args: { max: "three" } };`,
      ``,
    ].join("\n"),
    error: "TS2322",
  },
];

interface LintCase {
  readonly name: string;
  readonly file: string;
  readonly source: string;
  readonly rule: string;
}

const lintCases: LintCase[] = [
  {
    name: "hook called conditionally",
    file: "test/web/neg/conditional-hook.tsx",
    source: `import { useState } from "react";\nexport function C({ on }: { on: boolean }) {\n  if (on) {\n    const [v] = useState(0);\n    return <p>{v}</p>;\n  }\n  return null;\n}\n`,
    rule: "react-hooks/rules-of-hooks",
  },
  {
    name: "effect with a missing dependency",
    file: "test/web/neg/effect-deps.tsx",
    source: `import { useEffect } from "react";\nexport function C({ id }: { id: string }) {\n  useEffect(() => {\n    document.title = id;\n  }, []);\n  return null;\n}\n`,
    rule: "react-hooks/exhaustive-deps",
  },
  {
    name: "component module also exports a non-component (breaks fast refresh)",
    file: "test/web/neg/mixed-exports.tsx",
    source: `export const limit = { max: 3 };\nexport function C() {\n  return <p>{limit.max}</p>;\n}\n`,
    rule: "react-refresh/only-export-components",
  },
  {
    name: "floating promise in an event handler (type-aware rule on .tsx)",
    file: "test/web/neg/floating.tsx",
    source: `async function save(): Promise<void> {}\nexport function C() {\n  return <button type="button" onClick={() => { save(); }}>Save</button>;\n}\n`,
    rule: "@typescript-eslint/no-floating-promises",
  },
];

const control = {
  file: "test/web/neg/Control.tsx",
  source: `import { useState } from "react";\nexport function Control() {\n  const [n, setN] = useState(0);\n  return <button type="button" onClick={() => { setN(n + 1); }}>{n}</button>;\n}\n`,
};

let root = "";

function run(script: string, args: string[]) {
  const r = spawnSync(process.execPath, [join(root, "node_modules", script), ...args], { cwd: root, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

function write(file: string, source: string) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), source);
}

function only(file: string, source: string) {
  rmSync(join(root, "test/web/neg"), { recursive: true, force: true });
  write(control.file, control.source);
  write(file, source);
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "kata-starter-quality-"));
  cpSync(STARTER, root, { recursive: true, filter: (src) => !SKIP.has(src.slice(STARTER.length + 1).split(/[\\/]/)[0] ?? "") });
  symlinkSync(join(STARTER, "node_modules"), join(root, "node_modules"), "dir");
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("typecheck job fails on type errors in the web code", () => {
  it.each(typeCases)("$name: tsc -p $tsconfig fails with $error", (c) => {
    only(c.file, c.source);
    const r = run("@typescript/native/bin/tsc", ["-p", c.tsconfig, "--pretty", "false"]);
    expect(r.status, r.output).not.toBe(0);
    expect(r.output).toContain(c.file);
    expect(r.output).toContain(`error ${c.error}`);
  });

  it("the control passes every web tsconfig", () => {
    only(control.file, control.source);
    for (const p of ["tsconfig.web.json", "tsconfig.web-test.json", "tsconfig.storybook.json"]) {
      const r = run("@typescript/native/bin/tsc", ["-p", p, "--pretty", "false"]);
      expect(r.status, `${p}\n${r.output}`).toBe(0);
    }
  });
});

describe("lint job fails on React and type-aware lint errors", () => {
  it("reports each case with its rule, nothing for the control, and exits non-zero", () => {
    rmSync(join(root, "test/web/neg"), { recursive: true, force: true });
    for (const c of lintCases) write(c.file, c.source);
    write(control.file, control.source);
    const r = run("eslint/bin/eslint.js", ["--format", "json", "--max-warnings", "0", ...lintCases.map((c) => c.file), control.file]);
    const results = JSON.parse(r.output.slice(r.output.indexOf("["))) as { filePath: string; messages: { ruleId: string | null }[] }[];
    const rulesOf = (file: string) => results.find((x) => x.filePath.endsWith(file))?.messages.map((m) => m.ruleId) ?? [];
    for (const c of lintCases) expect(rulesOf(c.file), c.name).toContain(c.rule);
    expect(rulesOf(control.file)).toEqual([]);
    expect(r.status).not.toBe(0);
  });
});
