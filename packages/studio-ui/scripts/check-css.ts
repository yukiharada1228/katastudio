// The CSS layer order check of the Studio CSS (ADR-032 (13)), with the same rules as the generated app's: the
// implementation is starter-ui's (MIT; a PolyForm package may depend on it, LICENSING.md).
//   node scripts/check-css.ts --entry src/studio.css     node scripts/check-css.ts dist
import { readFileSync } from "node:fs";
import { checkBuiltDir, checkCssEntry } from "@katastudio/starter-ui/check-css-layers";

const args = process.argv.slice(2);
const problems =
  args[0] === "--entry"
    ? args.slice(1).flatMap((f) => checkCssEntry(readFileSync(f, "utf8")).map((p) => `${f}: ${p}`))
    : args.flatMap((d) => checkBuiltDir(d).problems);
for (const p of problems) console.error(`FAIL ${p}`);
if (args.length === 0) {
  console.error("usage: node scripts/check-css.ts --entry <css>... | <build dir>...");
  process.exit(2);
}
console.log(problems.length ? `css layer check failed (${problems.length})` : `css layer check passed: ${args.join(" ")}`);
process.exit(problems.length ? 1 : 0);
