// Static detection: fails (exit 1) when built CSS in <dir> does not keep the contract layer order, judged in
// the order the pages load it (lib.mjs checkBuiltDir).
//   node check-layer-order.mjs dist-contract-postcss storybook-static
import { CONTRACT_ORDER, checkBuiltDir } from './lib.mjs';

let failed = false;
for (const dir of process.argv.slice(2)) {
  const r = checkBuiltDir(dir);
  for (const p of r.pages) {
    const cond = p.conditional.length ? ` (first declared inside @media/@supports/@container: ${p.conditional.join(', ')})` : '';
    console.log(`${p.ok ? 'ok  ' : 'FAIL'} ${dir}/${p.page} [${p.sheets.join(', ')}]: ${p.order.join(' > ')}${cond}`);
  }
  for (const l of r.laterSheets) console.log(`     ${dir}/${l.sheet} (not linked; loaded later): ${l.contractLayers.join(', ') || 'no contract layers'}`);
  if (r.laterProblems.length) console.log(`FAIL ${dir}: later sheets declare contract layers the linked sheets lack: ${r.laterProblems.map((l) => l.sheet).join(', ')}`);
  if (r.unlinkedLayeredCss) console.log(`FAIL ${dir}: layered CSS that no page links (load order unknown)`);
  if (!r.ok) failed = true;
}
if (failed) console.log(`expected: ${CONTRACT_ORDER.join(' > ')}`);
process.exit(failed ? 1 : 0);
