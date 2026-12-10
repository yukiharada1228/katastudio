// Applies starter-ui to the generated-app template (E39-02): copies its sources, the design tokens and the two check
// scripts into packages/starter, which is copied out of this repository as a whole and so cannot depend on the
// workspace packages. The copies are identical to their sources; `--check` fails when one differs or is missing, or
// when packages/starter/apps/web/src/ui/ has a file that is not a copy.
//
//   node scripts/sync-starter.ts           write the copies
//   node scripts/sync-starter.ts --check   compare only (exit 1 on a difference)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export const REPO = join(import.meta.dirname, "../../..");
const UI_DIR = "packages/starter/apps/web/src/ui";

/** [source, copy] pairs, relative to the repository root. */
export function syncPairs(repo: string = REPO): [string, string][] {
  const src = "packages/starter-ui/src";
  const pairs: [string, string][] = readdirSync(join(repo, src))
    .filter((f) => f !== "design-tokens.ts" && !/\.(test|stories)\.tsx?$/.test(f))
    .sort()
    .map((f) => [`${src}/${f}`, `${UI_DIR}/${f}`]);
  pairs.push(["packages/design-tokens/src/tokens.ts", `${UI_DIR}/design-tokens.ts`]);
  for (const s of ["check-css-layers.ts", "check-theme-contrast.ts"]) pairs.push([`packages/starter-ui/scripts/${s}`, `packages/starter/scripts/${s}`]);
  return pairs;
}

/** Differences between the sources and the copies (empty when in sync). */
export function checkSync(repo: string = REPO): string[] {
  const problems: string[] = [];
  const pairs = syncPairs(repo);
  for (const [from, to] of pairs) {
    if (!existsSync(join(repo, to))) problems.push(`${to}: missing (copy of ${from})`);
    else if (readFileSync(join(repo, to), "utf8") !== readFileSync(join(repo, from), "utf8")) problems.push(`${to}: differs from ${from}`);
  }
  const copies = new Set(pairs.map(([, to]) => to));
  if (existsSync(join(repo, UI_DIR)))
    for (const f of readdirSync(join(repo, UI_DIR), { recursive: true, withFileTypes: true }).filter((d) => d.isFile())) {
      const rel = relative(repo, join(f.parentPath, f.name)).split("\\").join("/");
      if (!copies.has(rel)) problems.push(`${rel}: not a copy of a starter-ui or design-tokens file (edit those packages instead)`);
    }
  return problems;
}

if (import.meta.main) {
  if (process.argv.includes("--check")) {
    const problems = checkSync();
    for (const p of problems) console.error(`FAIL ${p}`);
    if (problems.length) console.error("run: node packages/starter-ui/scripts/sync-starter.ts");
    else console.log("starter-ui copies in packages/starter are in sync");
    process.exit(problems.length ? 1 : 0);
  }
  for (const [from, to] of syncPairs()) {
    mkdirSync(dirname(join(REPO, to)), { recursive: true });
    writeFileSync(join(REPO, to), readFileSync(join(REPO, from)));
    console.log(`${from} -> ${to}`);
  }
}
