// Static detection: fails (exit 1) when the built CSS in <dir> does not keep the contract layer order.
//   node check-layer-order.mjs dist-contract-postcss storybook-static
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checkLayerOrder, CONTRACT_ORDER } from './lib.mjs';

const cssFiles = (dir) =>
  readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? cssFiles(p) : p.endsWith('.css') ? [p] : [];
  });

let failed = false;
for (const dir of process.argv.slice(2)) {
  // Only stylesheets that define cascade layers take part (Storybook also emits its own unlayered CSS).
  const sheets = cssFiles(dir).map((f) => readFileSync(f, 'utf8')).filter((c) => c.includes('@layer'));
  const r = checkLayerOrder(sheets.join('\n'));
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${dir}: ${r.order.join(' > ')}`);
  if (!r.ok) failed = true;
}
if (failed) console.log(`expected: ${CONTRACT_ORDER.join(' > ')}`);
process.exit(failed ? 1 : 0);
