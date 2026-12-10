// Self-test of the static layer-order check (node --test lib.test.mjs), including the cases a check that only
// reads depth-0 `@layer` rules or joins sheets alphabetically gets wrong.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkBuiltDir, checkLayerOrder, layerOrder } from './lib.mjs';

const CONTRACT = '@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;';

test('contract statement passes; a leading properties layer is ignored', () => {
  assert.equal(checkLayerOrder(CONTRACT).ok, true);
  assert.equal(checkLayerOrder(`@layer properties;${CONTRACT}`).ok, true);
});

test('@layer inside @media / @supports / @container counts as a top-level layer', () => {
  for (const wrap of ['@media all', '@supports (display:grid)', '@container (min-width: 1px)']) {
    const r = checkLayerOrder(`${wrap}{@layer utilities{a{color:red}}}${CONTRACT}`);
    assert.equal(r.ok, false, wrap);
    assert.deepEqual(r.conditional, ['utilities']);
  }
});

test('@layer nested in another @layer or in a style rule is not top-level', () => {
  assert.deepEqual(layerOrder('@layer reset{@layer utilities{a{}}}'), ['reset']);
  assert.deepEqual(layerOrder('a{@layer utilities{b{}}}@layer reset;'), ['reset']);
  assert.equal(checkLayerOrder(`@layer reset{@layer utilities{a{}}}${CONTRACT}`).ok, true);
});

test('@import ... layer(name) declares the layer', () => {
  assert.deepEqual(layerOrder('@import url("x.css") layer(utilities);@layer reset;'), ['utilities', 'reset']);
});

test('strings and comments are skipped', () => {
  assert.deepEqual(layerOrder('/* @layer utilities; */a{content:"@layer x;"}@layer reset;'), ['reset']);
  assert.deepEqual(layerOrder('/*! license */\n@layer properties{a{}}@layer reset;'), ['properties', 'reset']);
});

function withSite(files, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'e39-06-layer-'));
  try {
    for (const [f, c] of Object.entries(files)) {
      mkdirSync(join(dir, f, '..'), { recursive: true });
      writeFileSync(join(dir, f), c);
    }
    fn(checkBuiltDir(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('sheets are judged in the order the page links them, not by file name', () => {
  // Alphabetical order (a.css, b.css) would read the contract first; the page loads b.css first.
  withSite(
    {
      'index.html': '<link rel="stylesheet" href="/assets/b.css"><link rel="stylesheet" href="./assets/a.css">',
      'assets/a.css': CONTRACT,
      'assets/b.css': '@layer utilities{a{}}',
    },
    (r) => assert.equal(r.ok, false),
  );
  // And the other way round: alphabetical order would fail a page that is right.
  withSite(
    {
      'index.html': '<link rel="stylesheet" href="/assets/b.css"><link rel="stylesheet" href="/assets/a.css">',
      'assets/a.css': '@layer utilities{a{}}',
      'assets/b.css': CONTRACT,
    },
    (r) => assert.equal(r.ok, true),
  );
});

test('a later (code-split) sheet passes when the linked sheets fix the whole order first', () => {
  withSite(
    {
      'index.html': '<link rel="stylesheet" href="/assets/z-entry.css">',
      'assets/z-entry.css': CONTRACT,
      'assets/a-chunk.css': '@layer utilities{a{}}@layer reset{b{}}',
    },
    (r) => assert.equal(r.ok, true),
  );
});

test('a later sheet that declares a contract layer the linked sheets lack fails', () => {
  withSite(
    {
      'index.html': '<link rel="stylesheet" href="/assets/entry.css">',
      'assets/entry.css': '@layer reset, theme, base, astryx-base, astryx-theme, components;',
      'assets/chunk.css': '@layer utilities{a{}}',
    },
    (r) => {
      assert.equal(r.ok, false);
      assert.deepEqual(r.laterProblems.map((l) => l.sheet), ['assets/chunk.css']);
    },
  );
});

test('layered CSS that no page links fails', () => {
  withSite({ 'index.html': '<p>no css</p>', 'assets/x.css': CONTRACT }, (r) => {
    assert.equal(r.ok, false);
    assert.equal(r.unlinkedLayeredCss, true);
  });
});
