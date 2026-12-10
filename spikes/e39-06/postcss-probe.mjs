// Runs @tailwindcss/postcss directly on each CSS entry, with and without its `optimize` step, to see which
// stage keeps or drops the leading `@layer ...;` statement. Writes results/postcss-probe.json.
import postcss from 'postcss';
import tw from '@tailwindcss/postcss';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLayerOrder } from './lib.mjs';

const root = import.meta.dirname;
const out = [];
for (const file of ['src/index.css', 'src/index.wrong.css', 'src/index.bundle.css']) {
  for (const optimize of [false, true]) {
    const r = await postcss([tw({ optimize, base: root })]).process(readFileSync(join(root, file), 'utf8'), {
      from: join(root, file),
    });
    out.push({
      file,
      optimize,
      firstLayerStatement: (r.css.match(/@layer [a-z, -]+;/) ?? [null])[0],
      ...checkLayerOrder(r.css),
    });
  }
}
writeFileSync(join(root, 'results', 'postcss-probe.json'), JSON.stringify(out, null, 1) + '\n');
for (const o of out) console.log(o.file, 'optimize=' + o.optimize, o.ok, o.order.join('>'), o.firstLayerStatement);
