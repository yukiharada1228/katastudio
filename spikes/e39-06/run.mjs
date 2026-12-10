// E39-06 measurement harness. Builds the variants, serves them on 127.0.0.1, inspects them in Chromium
// (Playwright) and writes results/*.json. Paths in the results are relative to this folder.
//   node run.mjs [builds|browser|dev|storybook|esbuild|all]   (default all)
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { checkBuiltDir, layerOrder } from './lib.mjs';

const ROOT = resolve(import.meta.dirname);
const RESULTS = join(ROOT, 'results');
mkdirSync(RESULTS, { recursive: true });
mkdirSync(join(ROOT, 'work'), { recursive: true });
const rel = (p) => p.split(ROOT).join('.');
const save = (name, data) => writeFileSync(join(RESULTS, name), JSON.stringify(data, null, 1) + '\n');
const what = process.argv[2] ?? 'all';

const VARIANTS = [
  { name: 'contract-postcss', env: { CSS_VARIANT: 'contract' } },
  { name: 'wrong-postcss', env: { CSS_VARIANT: 'wrong' } },
  { name: 'bundle-postcss', env: { CSS_VARIANT: 'bundle' } },
  { name: 'contract-twvite', env: { CSS_VARIANT: 'contract', TW: 'vite' } },
  { name: 'wrong-twvite', env: { CSS_VARIANT: 'wrong', TW: 'vite' } },
  { name: 'source-condition', env: { CSS_VARIANT: 'contract', SOURCE_CONDITION: '1' } },
];

function build(v) {
  const out = `dist-${v.name}`;
  const t0 = Date.now();
  const r = spawnSync('npx', ['vite', 'build'], {
    cwd: ROOT,
    env: { ...process.env, ...v.env, OUT: out, RESOLVE_LOG: join(ROOT, 'work', `resolve-${v.name}.json`) },
    encoding: 'utf8',
  });
  const res = { name: v.name, env: v.env, exit: r.status, ms: Date.now() - t0 };
  const log = (r.stdout + r.stderr).split('\n').filter((l) => /error|warn|✓/i.test(l)).map((l) => rel(l).trim());
  res.log = log.slice(0, 20);
  if (r.status === 0) {
    const assets = join(ROOT, out, 'assets');
    const cssFiles = readdirSync(assets).filter((f) => f.endsWith('.css'));
    const css = cssFiles.map((f) => readFileSync(join(assets, f), 'utf8')).join('\n');
    res.css = { files: cssFiles.length, bytes: css.length, layerOrder: layerOrder(css), staticCheck: checkBuiltDir(join(ROOT, out)).ok };
    res.css.has = Object.fromEntries(['.p-6{', '.border-4{', '.bg-surface{', '.rounded-none{'].map((k) => [k, css.includes(k)]));
    res.css.layerStatementKept = /@layer reset,theme,base,astryx-base,astryx-theme,components,utilities;/.test(css.replace(/\s/g, ''));
    res.css.gzipBytes = gzipSync(css).length;
    const js = readdirSync(assets).filter((f) => f.endsWith('.js')).map((f) => statSync(join(assets, f)).size);
    res.js = { files: js.length, bytes: js.reduce((a, b) => a + b, 0), largestChunkBytes: Math.max(...js) };
    res.fonts = readdirSync(assets).filter((f) => f.endsWith('.woff2')).length;
    const resolved = JSON.parse(readFileSync(join(ROOT, 'work', `resolve-${v.name}.json`), 'utf8'));
    res.astryxCoreModules = {
      total: resolved.length,
      dist: resolved.filter((p) => p.startsWith('dist/')).length,
      src: resolved.filter((p) => p.startsWith('src/')).length,
      sampleSrc: resolved.filter((p) => p.startsWith('src/')).slice(0, 3),
    };
  }
  return res;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml' };
function serve(dir, extra = {}) {
  return new Promise((ok) => {
    const s = createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      if (extra[url.pathname]) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(extra[url.pathname]); return; }
      let p = join(dir, decodeURIComponent(url.pathname));
      if (!p.startsWith(dir)) { res.writeHead(403); res.end(); return; }
      if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
      if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' });
      res.end(readFileSync(p));
    });
    s.listen(0, '127.0.0.1', () => ok({ server: s, origin: `http://127.0.0.1:${s.address().port}` }));
  });
}

// Runs inside the page (or frame).
function inspect() {
  const cs = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e) : null; };
  const order = [];
  const walk = (rules) => {
    for (const r of rules) {
      if (r.constructor.name === 'CSSLayerStatementRule') r.nameList.forEach((n) => order.includes(n) || order.push(n));
      else if (r.constructor.name === 'CSSLayerBlockRule') order.includes(r.name) || order.push(r.name);
      else if (r.constructor.name === 'CSSImportRule' && r.styleSheet) walk(r.styleSheet.cssRules);
    }
  };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch { order.push('<cross-origin sheet>'); } }
  const u = cs('[data-testid="probe-utility"]');
  const b = cs('[data-testid="probe-button"]') ?? cs('.astryx-button');
  const bridge = cs('[data-testid="probe-bridge"]');
  const openBtn = [...document.querySelectorAll('button')].find((e) => e.textContent?.includes('ダイアログを開く'));
  const ob = openBtn ? getComputedStyle(openBtn) : null;
  const tmp = document.createElement('div');
  tmp.style.background = 'var(--color-background-surface)';
  document.body.appendChild(tmp);
  const surface = getComputedStyle(tmp).backgroundColor;
  tmp.remove();
  return {
    layerOrderCSSOM: order,
    utility: u && { paddingTop: u.paddingTop, marginTop: u.marginTop, borderTopWidth: u.borderTopWidth },
    button: b && { borderTopLeftRadius: b.borderTopLeftRadius, hasTestId: !!document.querySelector('[data-testid="probe-button"]') },
    primaryButton: ob && { backgroundColor: ob.backgroundColor, borderTopLeftRadius: ob.borderTopLeftRadius, paddingLeft: ob.paddingLeft, color: ob.color },
    bridge: bridge && { backgroundColor: bridge.backgroundColor, surfaceToken: surface },
    html: { dataTheme: document.documentElement.dataset.theme ?? null, dataAstryxTheme: document.documentElement.getAttribute('data-astryx-theme'), colorScheme: getComputedStyle(document.documentElement).colorScheme },
    bodyBg: getComputedStyle(document.body).backgroundColor,
    h1Font: cs('h1')?.fontFamily ?? null,
  };
}

const verdict = (r) => ({
  utilitiesWin: r.utility?.paddingTop === '24px' && r.utility?.marginTop === '12px' && r.utility?.borderTopWidth === '4px',
  utilityBeatsAstryxBase: r.button?.borderTopLeftRadius === '0px',
  bridgeResolves: !!r.bridge && r.bridge.backgroundColor === r.bridge.surfaceToken,
  astryxButtonStyled: !!r.primaryButton && r.primaryButton.backgroundColor !== 'rgba(0, 0, 0, 0)' && r.primaryButton.paddingLeft !== '0px',
});

async function openApp(browser, url, opts = {}) {
  const ctx = await browser.newContext({ colorScheme: opts.colorScheme ?? 'light' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text().slice(0, 200)));
  const external = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.hostname !== '127.0.0.1') external.push(u.origin); });
  await page.goto(url, { waitUntil: 'networkidle' });
  return { ctx, page, errors, external };
}

async function browserSuite() {
  const browser = await chromium.launch();
  const out = { chromium: browser.version(), variants: {} };
  for (const v of VARIANTS) {
    const dir = join(ROOT, `dist-${v.name}`);
    if (!existsSync(dir)) { out.variants[v.name] = { skipped: 'not built' }; continue; }
    const { server, origin } = await serve(dir);
    const { ctx, page, errors, external } = await openApp(browser, origin + '/');
    await sleep(300);
    const rendered = await page.locator('[data-testid="main"]').count();
    const r = rendered ? await page.evaluate(inspect) : null;
    out.variants[v.name] = { rendered: rendered > 0, errors, externalRequests: [...new Set(external)], ...(r ?? {}), verdict: r ? verdict(r) : null };
    if (v.name === 'contract-postcss') out.contractDetails = await contractDetails(browser, origin, page);
    await ctx.close();
    server.close();
  }
  await browser.close();
  save('browser.json', out);
  return out;
}

// Popover-type part (DropdownMenu, presentation popover): where it renders and whether it is on top.
async function menuCheck(target, page) {
  await target.getByRole('button', { name: 'メニュー' }).click();
  await sleep(400);
  const r = await target.evaluate(() => {
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent?.includes('項目A'));
    if (!item) return { found: false };
    const rect = item.getBoundingClientRect();
    const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    let layer = item;
    while (layer && !(layer.matches?.(':popover-open') || layer.matches?.(':modal'))) layer = layer.parentElement;
    let z = null;
    for (let e = item; e; e = e.parentElement) { const zi = getComputedStyle(e).zIndex; if (zi !== 'auto') { z = zi; break; } }
    return {
      found: true,
      visible: rect.width > 0 && rect.height > 0 && rect.bottom <= innerHeight && rect.right <= innerWidth,
      topmostIsItem: !!top && item.contains(top),
      inTopLayer: !!layer, topLayerKind: layer ? (layer.matches(':popover-open') ? 'popover' : 'modal') : null,
      insideRoot: !!document.getElementById('root')?.contains(item),
      nearestZIndex: z,
    };
  });
  await page.keyboard.press('Escape');
  await sleep(200);
  return r;
}

async function contractDetails(browser, origin, page) {
  const d = {};
  // Theme: explicit switch and system mode.
  const before = await page.evaluate(inspect);
  await page.getByRole('button', { name: 'ダーク' }).click();
  await sleep(200);
  const dark = await page.evaluate(inspect);
  await page.getByRole('button', { name: 'ライト' }).click();
  await sleep(200);
  const light = await page.evaluate(inspect);
  d.theme = {
    systemUnderLightScheme: before.html, darkClicked: dark.html, lightClicked: light.html,
    bodyBg: { system: before.bodyBg, dark: dark.bodyBg, light: light.bodyBg },
    surfaceToken: { dark: dark.bridge.surfaceToken, light: light.bridge.surfaceToken },
  };
  const sys = await openApp(browser, origin + '/', { colorScheme: 'dark' });
  const sysDark = await sys.page.evaluate(inspect);
  d.theme.systemUnderDarkScheme = { html: sysDark.html, surfaceToken: sysDark.bridge.surfaceToken };
  await sys.ctx.close();

  // Japanese text: which platform font Chromium actually used for the h1.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'h1' });
  const fonts = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  d.japaneseFont = { fontFamily: before.h1Font, platformFonts: fonts.fonts };

  // IME: composition events through CDP (a simulated IME, not a real OS IME).
  const input = page.getByRole('textbox', { name: '名前' });
  await input.click();
  await cdp.send('Input.imeSetComposition', { text: 'にほん', selectionStart: 3, selectionEnd: 3 });
  const during = await page.locator('[data-testid="echo"]').textContent();
  await cdp.send('Input.imeSetComposition', { text: 'にほんご', selectionStart: 4, selectionEnd: 4 });
  await cdp.send('Input.insertText', { text: '日本語' });
  await sleep(100);
  d.ime = { echoDuringComposition: during, inputValue: await input.inputValue(), echo: await page.locator('[data-testid="echo"]').textContent() };

  // Portal / top layer: open the Dialog.
  await page.getByRole('button', { name: 'ダイアログを開く' }).click();
  await sleep(400);
  d.dialog = await page.evaluate(() => {
    const dlg = document.querySelector('dialog');
    const body = document.querySelector('[data-testid="dialog-body"]');
    const rect = body?.getBoundingClientRect();
    const top = rect ? document.elementFromPoint(rect.x + 2, rect.y + 2) : null;
    return {
      dialogElement: !!dlg, open: dlg?.open ?? null, modal: dlg ? dlg.matches(':modal') : null,
      insideRoot: dlg ? !!document.getElementById('root')?.contains(dlg) : null,
      zIndex: dlg ? getComputedStyle(dlg).zIndex : null,
      bodyVisible: !!rect && rect.width > 0 && rect.height > 0,
      topmostIsDialogContent: !!top && !!dlg?.contains(top),
    };
  });
  await page.keyboard.press('Escape');
  await sleep(300);
  d.menu = await menuCheck(page, page);

  // iframe: the app inside a cross-origin iframe of another 127.0.0.1 server.
  const host = await serve(join(ROOT, 'work'), {
    '/host.html': `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="f" src="${origin}/" style="width:900px;height:700px;border:0"></iframe></body>`,
  });
  const h = await openApp(browser, host.origin + '/host.html');
  const frame = h.page.frames().find((f) => f.url().startsWith(origin));
  await frame.waitForSelector('[data-testid="main"]');
  await frame.getByRole('button', { name: 'ダイアログを開く' }).click();
  await sleep(400);
  d.iframe = {
    crossOrigin: host.origin !== origin,
    inspect: await frame.evaluate(inspect),
    dialog: await frame.evaluate(() => {
      const dlg = document.querySelector('dialog');
      const r = document.querySelector('[data-testid="dialog-body"]')?.getBoundingClientRect();
      return { open: dlg?.open ?? null, modal: dlg ? dlg.matches(':modal') : null, withinViewport: !!r && r.width > 0 && r.right <= innerWidth && r.bottom <= innerHeight };
    }),
    hostHtmlDataTheme: await h.page.evaluate(() => document.documentElement.dataset.theme ?? null),
    errors: h.errors,
  };
  d.iframe.verdict = verdict(d.iframe.inspect);
  await h.page.keyboard.press('Escape');
  await sleep(300);
  d.iframe.menu = await menuCheck(frame, h.page);
  await h.ctx.close();
  host.server.close();
  return d;
}

async function waitHttp(url, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fetch(url); if (r.ok) return true; } catch { /* not yet */ } await sleep(250); }
  return false;
}

async function devSuite() {
  const out = {};
  const browser = await chromium.launch();
  for (const variant of ['contract', 'wrong', 'source']) {
    const port = { contract: 5186, wrong: 5187, source: 5188 }[variant];
    const p = spawn('npx', ['vite', '--force', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, env: { ...process.env, CSS_VARIANT: variant === 'wrong' ? 'wrong' : 'contract', ...(variant === 'source' ? { SOURCE_CONDITION: '1' } : {}) }, stdio: 'pipe' });
    let log = '';
    p.stdout.on('data', (b) => (log += b));
    p.stderr.on('data', (b) => (log += b));
    const origin = `http://127.0.0.1:${port}`;
    const up = await waitHttp(origin + '/');
    const r = { serverUp: up };
    if (up) {
      const { ctx, page, errors } = await openApp(browser, origin + '/');
      const rendered = await page.waitForSelector('[data-testid="main"]', { timeout: 8000 }).then(() => true, () => false);
      r.rendered = rendered;
      if (!rendered) { r.errors = errors; await ctx.close(); p.kill('SIGTERM'); await sleep(500); out[variant] = r; continue; }
      await sleep(500);
      const ins = await page.evaluate(inspect);
      r.inspect = ins;
      r.verdict = verdict(ins);
      if (variant === 'contract') {
        const file = join(ROOT, 'src', 'HmrTarget.tsx');
        const orig = readFileSync(file, 'utf8');
        await page.evaluate(() => { window.__e3906 = 'same-document'; });
        const t0 = Date.now();
        try {
          writeFileSync(file, orig.replace('HMR-v1', 'HMR-v2'));
          await page.waitForFunction(() => document.querySelector('[data-testid="hmr"]')?.textContent === 'HMR-v2', null, { timeout: 15000 });
          r.hmr = { updated: true, ms: Date.now() - t0, sameDocument: (await page.evaluate(() => window.__e3906)) === 'same-document' };
        } catch (e) {
          r.hmr = { updated: false, error: String(e).slice(0, 200) };
        } finally {
          writeFileSync(file, orig);
        }
        // CSS HMR: change the CSS entry, then restore it.
        const cssFile = join(ROOT, 'src', 'index.css');
        const css = readFileSync(cssFile, 'utf8');
        try {
          writeFileSync(cssFile, css + '\n.hmr-probe-css { outline: 3px solid rgb(1, 2, 3); }\n');
          await page.evaluate(() => { const e = document.createElement('div'); e.className = 'hmr-probe-css'; e.id = 'hmrcss'; document.body.appendChild(e); });
          await page.waitForFunction(() => getComputedStyle(document.getElementById('hmrcss')).outlineColor === 'rgb(1, 2, 3)', null, { timeout: 15000 });
          r.cssHmr = { updated: true, sameDocument: (await page.evaluate(() => window.__e3906)) === 'same-document', layerOrderAfter: (await page.evaluate(inspect)).layerOrderCSSOM };
        } catch (e) {
          r.cssHmr = { updated: false, error: String(e).slice(0, 200) };
        } finally {
          writeFileSync(cssFile, css);
        }
      }
      r.errors = errors;
      await ctx.close();
    }
    r.serverLog = log.split('\n').filter((l) => /error|warn/i.test(l)).map((l) => rel(l).trim()).slice(0, 10);
    p.kill('SIGTERM');
    await sleep(500);
    out[variant] = r;
  }
  await browser.close();
  save('dev.json', out);
  return out;
}

async function storybookSuite() {
  const dir = join(ROOT, 'storybook-static');
  const out = {};
  if (!existsSync(dir)) { save('storybook.json', { skipped: 'storybook-static missing' }); return; }
  const { server, origin } = await serve(dir);
  const browser = await chromium.launch();
  for (const mode of ['light', 'dark']) {
    const { ctx, page, errors, external } = await openApp(browser, `${origin}/iframe.html?id=spike-appbody--default&viewMode=story&globals=mode:${mode}`);
    await page.waitForSelector('[data-testid="main"]', { timeout: 20000 });
    await sleep(300);
    const ins = await page.evaluate(inspect);
    out[`preview-${mode}`] = { inspect: ins, verdict: verdict(ins), errors, externalRequests: [...new Set(external)] };
    await ctx.close();
  }
  // Manager UI: the story renders in Storybook's own preview iframe; open the Dialog there.
  const m = await openApp(browser, `${origin}/?path=/story/spike-appbody--default`);
  const frame = await (await m.page.waitForSelector('#storybook-preview-iframe', { timeout: 30000 })).contentFrame();
  await frame.waitForSelector('[data-testid="main"]', { timeout: 30000 });
  await frame.getByRole('button', { name: 'ダイアログを開く' }).click();
  await sleep(400);
  out.managerIframeDialog = await frame.evaluate(() => {
    const dlg = document.querySelector('dialog');
    const r = document.querySelector('[data-testid="dialog-body"]')?.getBoundingClientRect();
    return { open: dlg?.open ?? null, modal: dlg ? dlg.matches(':modal') : null, visible: !!r && r.width > 0 && r.height > 0 };
  });
  await m.page.keyboard.press('Escape');
  await sleep(300);
  out.managerIframeMenu = await menuCheck(frame, m.page);
  out.managerErrors = m.errors;
  out.managerExternalRequests = [...new Set(m.external)];
  await m.ctx.close();
  await browser.close();
  server.close();
  save('storybook.json', out);
}

async function esbuildSuite() {
  const esbuild = await import('esbuild');
  const out = { esbuild: esbuild.version };
  for (const conditions of [[], ['source']]) {
    try {
      const r = await esbuild.build({
        entryPoints: [join(ROOT, 'src', 'main.tsx')], bundle: true, write: false, metafile: true, format: 'esm',
        conditions, jsx: 'automatic', logLevel: 'silent', plugins: [{ name: 'css-external', setup: (b) => b.onResolve({ filter: /\.css$/ }, (a) => ({ path: a.path, external: true })) }],
      });
      const inputs = Object.keys(r.metafile.inputs).filter((p) => p.includes('@astryxdesign/core/'));
      out[conditions.join(',') || 'default'] = { ok: true, coreDist: inputs.filter((p) => p.includes('/core/dist/')).length, coreSrc: inputs.filter((p) => p.includes('/core/src/')).length, sampleSrc: inputs.filter((p) => p.includes('/core/src/')).slice(0, 3).map(rel) };
    } catch (e) {
      out[conditions.join(',') || 'default'] = { ok: false, error: String(e.message).slice(0, 300) };
    }
  }
  save('esbuild-conditions.json', out);
}

if (what === 'builds' || what === 'all') save('builds.json', VARIANTS.map(build));
if (what === 'browser' || what === 'all') await browserSuite();
if (what === 'dev' || what === 'all') await devSuite();
if (what === 'storybook' || what === 'all') await storybookSuite();
if (what === 'esbuild' || what === 'all') await esbuildSuite();
console.log('done:', what);
