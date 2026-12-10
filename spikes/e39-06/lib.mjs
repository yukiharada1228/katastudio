// Shared helpers for the E39-06 measurement scripts.

// Top-level cascade layer names in order of first appearance. For layers that are not nested, the order of
// first appearance (in a layer statement or a layer block) is the cascade order: later layers win.
export function layerOrder(css) {
  const order = [];
  const add = (n) => {
    n = n.trim();
    if (n && !order.includes(n)) order.push(n);
  };
  let depth = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      const j = css.indexOf(c, i + 1);
      i = j < 0 ? css.length : j;
      continue;
    }
    if (c === '/' && css[i + 1] === '*') {
      const j = css.indexOf('*/', i + 2);
      i = j < 0 ? css.length : j + 1;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0 && css.startsWith('@layer', i)) {
      const m = /^@layer\s*([^;{]*)([;{])/.exec(css.slice(i, i + 300));
      if (m) m[1].split(',').forEach(add);
    }
  }
  return order;
}

// The contract order (docs/design-system/astryx-contract.md section 3). Tailwind may add `properties`
// (its @property fallback layer) in front; it holds only custom-property defaults.
export const CONTRACT_ORDER = ['reset', 'theme', 'base', 'astryx-base', 'astryx-theme', 'components', 'utilities'];

// Static check usable in CI: the built CSS keeps the contract order (ignoring a leading `properties`).
export function checkLayerOrder(css) {
  const order = layerOrder(css).filter((n) => n !== 'properties');
  const relevant = order.filter((n) => CONTRACT_ORDER.includes(n));
  const ok = relevant.length === CONTRACT_ORDER.length && relevant.every((n, i) => n === CONTRACT_ORDER[i]);
  return { ok, order };
}
