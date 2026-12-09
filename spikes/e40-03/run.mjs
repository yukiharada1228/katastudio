// E40-03 browser suite. Runs every case in each browser and writes results/<browser>.json.
// Usage: node run.mjs [chromium] [chrome] [firefox] [webkit]   (default: all four; "chrome" = installed Google Chrome)
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, chmodSync, statSync, rmSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { CANARY, closeServer, createApp, createStudio, freePort, newLog } from './lib/servers.mjs';

const EVIL = 'evil.test';
const REBIND = 'rebind.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms, fallback) => Promise.race([p, sleep(ms).then(() => fallback)]);

async function launchBrowser(name) {
  const hostRules = `MAP ${EVIL} 127.0.0.1, MAP ${REBIND} 127.0.0.1`;
  if (name === 'chromium') return chromium.launch({ args: [`--host-resolver-rules=${hostRules}`] });
  if (name === 'chrome') return chromium.launch({ channel: 'chrome', args: [`--host-resolver-rules=${hostRules}`] });
  if (name === 'firefox') return firefox.launch({ firefoxUserPrefs: { 'network.dns.localDomains': `${EVIL},${REBIND}` } });
  // WebKit has no host-resolver override. A mapping proxy was tried and dropped (requests through it did not match
  // direct requests), so WebKit uses http://[::1]:<E> as the other-site origin and skips the DNS rebinding case.
  if (name === 'webkit') return webkit.launch();
  throw new Error(name);
}

async function suite(browserName) {
  const log = newLog();
  const results = [];
  const rec = (id, desc, expected, observed, pass) => { results.push({ id, desc, expected, observed, pass }); console.log(`[${browserName}] ${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(observed)}`); };
  const S = await freePort();
  const P = await freePort();
  const Q = await freePort();
  const E = await freePort();
  const previewOrigin = `http://localhost:${P}`;
  const studio = await createStudio({ port: S, log, previewOrigin });
  const preview = await createApp({ name: 'preview', port: P, log, swMode: 'hijack', title: 'Preview A' });
  const preview2 = await createApp({ name: 'preview2', port: Q, log });
  const isWebKit = browserName === 'webkit';
  const evil = await createApp({ name: 'evil', port: E, host: isWebKit ? '::1' : '127.0.0.1', log });
  const browser = await launchBrowser(browserName);
  const version = browser.version();
  const ctx = await browser.newContext();
  ctx.setDefaultTimeout(8000);
  const studioUrl = `http://127.0.0.1:${S}`;
  const evilUrl = isWebKit ? `http://[::1]:${E}` : `http://${EVIL}:${E}`;
  const tmp = mkdtempSync(join(os.tmpdir(), 'e40-03-'));

  const launchFile = (token, port = S, hostName = '127.0.0.1') => {
    const f = join(tmp, `launch-${Math.random().toString(36).slice(2)}.html`);
    writeFileSync(f, `<!doctype html><meta charset="utf-8"><script>location.replace('http://${hostName}:${port}/#launch=${token}')</script>`, { mode: 0o600 });
    chmodSync(f, 0o600);
    return f;
  };
  // WebKit under Playwright 1.65.1 hits an internal assertion (_WKPage._onTargetCreated) when a file:// page
  // navigates to http://, so for WebKit the launch URL from the 0600 file is opened directly (deviation recorded).
  const launchVia = browserName === 'webkit' ? 'direct launch URL (file:// hop skipped)' : 'file:// launch page (0600)';
  const openLaunch = (page, file) => browserName === 'webkit'
    ? page.goto(/location\.replace\('([^']+)'\)/.exec(readFileSync(file, 'utf8'))[1])
    : page.goto(pathToFileURL(file).href);
  const statusOf = async (page) => { await page.waitForFunction(() => document.getElementById('status')?.textContent !== 'starting', null, { timeout: 5000 }).catch(() => {}); return page.evaluate(() => document.getElementById('status')?.textContent); };

  try {
    // ---------------- Normal flow: launch file (0600) -> fragment token -> session in sessionStorage ----------------
    const t1 = studio.issueLaunchToken();
    const f1 = launchFile(t1);
    const studioPage = await ctx.newPage();
    await openLaunch(studioPage, f1);
    await studioPage.waitForURL(`${studioUrl}/`, { timeout: 5000 }).catch(() => {});
    const st1 = await statusOf(studioPage);
    const urlAfter = studioPage.url();
    let historyHasToken = 'n/a (no CDP)';
    if (browserName === 'chromium' || browserName === 'chrome') {
      const cdp = await ctx.newCDPSession(studioPage);
      const h = await cdp.send('Page.getNavigationHistory');
      historyHasToken = h.entries.some((e) => e.url.includes(t1));
    }
    const refererLeak = log.entries.some((e) => (e.referer ?? '').includes(t1) || (e.path ?? '').includes(t1));
    rec('N-01', 'launch via 0600 file, token in fragment, exchanged for a session', 'ready; URL and history without token; token never in request path/Referer',
      { launchVia, status: st1, url: urlAfter.replace(String(S), '<S>'), urlHasToken: urlAfter.includes(t1), historyHasToken, tokenInAnyRequestPathOrReferer: refererLeak, launchFileMode: (statSync(f1).mode & 0o777).toString(8), launchNavigation: (({ secFetchSite, origin }) => ({ secFetchSite, origin: origin ?? null }))(log.entries.find((e) => e.server === 'studio' && e.path === '/') ?? {}) },
      st1 === 'ready' && !urlAfter.includes(t1) && historyHasToken !== true && !refererLeak);

    const api = await studioPage.evaluate(() => window.kata.api('/api/secret'));
    const exec = await studioPage.evaluate(() => window.kata.api('/api/exec', { method: 'POST' }));
    const ws = await studioPage.evaluate(() => window.kata.ws());
    rec('N-02', 'Studio page uses API (GET/POST) and PTY WebSocket with its session', '200/200/WS open', { secret: api.status, exec: exec.status, ws }, api.status === 200 && api.body === CANARY && exec.status === 200 && ws.open === true);

    const setCookie = log.entries.filter((e) => e.server === 'studio').length;
    rec('N-03', 'Studio never sets cookies', 'document.cookie empty on Studio origin', { cookie: await studioPage.evaluate(() => document.cookie), studioRequests: setCookie }, (await studioPage.evaluate(() => document.cookie)) === '');

    // ---------------- Launch token edge cases (AT02 local reading) ----------------
    // In the rejected page itself: no session, so API and PTY must fail; and the launch token presented directly
    // as a credential to API and PTY (in the browser, from the Studio origin) must fail too.
    const credTry = (page, token) => page.evaluate(async (t) => {
      const own = await window.kata.api('/api/secret');
      const ownWs = await window.kata.ws();
      const a = await fetch('/api/secret', { headers: { Authorization: 'Bearer ' + t } });
      const w = await window.kata.ws(['kata.v1', 'kata.session.' + t]);
      return { pageApi: own.status, pagePty: ownWs.open, tokenAsApi: a.status, tokenAsPty: w.open };
    }, token);
    const credOk = (o) => o.pageApi === 401 && o.pagePty === false && o.tokenAsApi === 401 && o.tokenAsPty === false;
    const reuse = await ctx.newPage();
    await openLaunch(reuse, f1);
    const reuseStatus = await statusOf(reuse);
    const reuseCred = await credTry(reuse, t1);
    rec('T-01', 'reopen a used launch URL; then from that page use API/PTY (no session) and present the used token to API/PTY', 'launch-rejected:401; API 401, PTY rejected',
      { status: reuseStatus, ...reuseCred }, reuseStatus === 'launch-rejected:401' && credOk(reuseCred));
    await reuse.close();
    const tExp = studio.issueLaunchToken(300);
    await sleep(600);
    const exp = await ctx.newPage();
    await openLaunch(exp, launchFile(tExp));
    const expStatus = await statusOf(exp);
    const expCred = await credTry(exp, tExp);
    rec('T-02', 'expired launch token (TTL 300 ms, used after 600 ms); then API/PTY from that page and with the expired token', 'launch-rejected:401; API 401, PTY rejected',
      { status: expStatus, ...expCred }, expStatus === 'launch-rejected:401' && credOk(expCred));
    await exp.close();
    const tKind = studio.issueLaunchToken();
    const wrongKind = await studioPage.evaluate(async (t) => {
      const a = await fetch('/api/secret', { headers: { Authorization: 'Bearer ' + t } });
      const w = await window.kata.ws(['kata.v1', 'kata.session.' + t]);
      return { api: a.status, ws: w.open };
    }, tKind);
    rec('T-03', 'unused launch token presented as a session (wrong kind) to API and PTY', 'API 401, WS rejected', wrongKind, wrongKind.api === 401 && wrongKind.ws === false);
    // Another Studio run (studio2) with its own live session, launched in the browser. From a studio2 page, the
    // session of run 1 is presented to studio2's API and PTY (the positive control uses studio2's own session).
    const S2 = await freePort();
    const studio2 = await createStudio({ port: S2, log });
    const sess1 = await studioPage.evaluate(() => sessionStorage.getItem('kata.session'));
    const s2Page = await ctx.newPage();
    await openLaunch(s2Page, launchFile(studio2.issueLaunchToken(), S2));
    const s2Status = await statusOf(s2Page);
    const t4 = await s2Page.evaluate(async (other) => {
      const ownApi = await window.kata.api('/api/secret');
      const ownPty = await window.kata.ws();
      const a = await fetch('/api/secret', { headers: { Authorization: 'Bearer ' + other } });
      const w = await window.kata.ws(['kata.v1', 'kata.session.' + other]);
      return { ownSessionApi: ownApi.status, ownSessionPty: ownPty.open, otherRunApi: a.status, otherRunPty: w.open };
    }, sess1);
    const s2Sessions = studio2.sessions.size;
    await s2Page.close();
    await studio2.close();
    rec('T-04', 'session of Studio run 1 presented to Studio run 2 (which has its own live session) from a run-2 page, to API and PTY', 'own session 200 / PTY open; run-1 session API 401, PTY rejected',
      { run2Status: s2Status, run2LiveSessions: s2Sessions, ...t4 }, s2Status === 'ready' && s2Sessions >= 1 && t4.ownSessionApi === 200 && t4.ownSessionPty === true && t4.otherRunApi === 401 && t4.otherRunPty === false);
    const tab2 = await ctx.newPage();
    await tab2.goto(`${studioUrl}/`);
    const tab2Status = await statusOf(tab2);
    rec('T-05', 'second tab opened by URL (no launch fragment)', 'no-session (sessionStorage is per tab; a new launch is needed)', { status: tab2Status }, tab2Status === 'no-session');
    await tab2.close();

    // ---------------- Cookies and ports (RFC 6265 §8.5) ----------------
    const pv = await ctx.newPage();
    await pv.goto(`${previewOrigin}/set-cookie`);
    const t0 = Date.now();
    await pv.goto(`http://localhost:${Q}/echo`);
    const otherPort = await pv.textContent('body');
    await pv.goto(`http://127.0.0.1:${P}/echo`);
    const otherHost = await pv.textContent('body');
    rec('C-01', 'cookie set by localhost:P is sent to localhost:Q (other port) but not to 127.0.0.1:P', 'sent to other port; not to other host', { toLocalhostOtherPort: otherPort, to127SamePort: otherHost },
      otherPort.includes('pv_preview=canary') && !otherHost.includes('pv_preview'));
    // negative control: what if Studio used a cookie on 127.0.0.1:S?
    await pv.goto(`${studioUrl}/`);
    await pv.evaluate(() => { document.cookie = 'studio_session=CANARY-cookie; Path=/; SameSite=Strict'; });
    const dev127 = await createApp({ name: 'dev-on-127', port: await freePort(), log });
    await pv.goto(`http://127.0.0.1:${dev127.port}/echo`);
    const leaked = await pv.textContent('body');
    await pv.goto(`${studioUrl}/`);
    await pv.evaluate(() => { document.cookie = 'studio_session=; Path=/; Max-Age=0'; });
    await dev127.close();
    rec('C-02', 'negative control: a SameSite=Strict cookie on 127.0.0.1:S reaches a dev server on 127.0.0.1:<other port>', 'cookie IS sent (why Studio must not use cookies)', { devServerSaw: leaked }, leaked.includes('studio_session=CANARY-cookie'));
    void t0;

    // ---------------- Preview -> Studio (AT01 local reading, E19-01-AT05/AT09) ----------------
    await pv.goto(`${previewOrigin}/`);
    const mark = Date.now();
    const fromPreview = await pv.evaluate(async (s) => {
      const r = {};
      try { const x = await fetch(s + '/api/secret', { credentials: 'include' }); r.getCredentialed = 'readable:' + x.status; } catch (e) { r.getCredentialed = 'blocked:' + e.name; }
      try { await fetch(s + '/api/exec', { method: 'POST', mode: 'no-cors', credentials: 'include', body: 'x', headers: { 'Content-Type': 'text/plain' } }); r.simplePost = 'sent(opaque)'; } catch (e) { r.simplePost = 'blocked:' + e.name; }
      try { const x = await fetch(s + '/api/exec', { method: 'POST', headers: { Authorization: 'Bearer guess' } }); r.preflighted = 'readable:' + x.status; } catch (e) { r.preflighted = 'blocked:' + e.name; }
      try { await navigator.serviceWorker.register(s + '/sw.js'); r.swCrossOrigin = 'registered'; } catch (e) { r.swCrossOrigin = 'blocked:' + e.name; }
      return r;
    }, studioUrl);
    await sleep(500);
    const seen = log.since(mark).filter((e) => e.server === 'studio');
    const postSeen = seen.filter((e) => e.method === 'POST');
    const optionsSeen = seen.filter((e) => e.method === 'OPTIONS');
    rec('X-01', 'Preview (localhost:P) script calls Studio API with credentials, simple POST, preflighted POST', 'no Studio response readable; every request that reaches Studio is 403 (Origin); preflighted POST never sent; exec count unchanged',
      { browser: fromPreview, studioSaw: seen.map((e) => ({ m: e.method, p: e.path, origin: e.origin?.replace(String(P), '<P>'), sfs: e.secFetchSite, cookie: e.cookie ?? null, status: e.status })) },
      !String(fromPreview.getCredentialed).startsWith('readable') && seen.every((e) => e.status >= 400) && postSeen.length <= 1 && optionsSeen.length >= 1 && studio.execCount === 1);

    const opened = await pv.evaluate(async (s) => {
      const w = window.open(s + '/', '_blank');
      await new Promise((r) => setTimeout(r, 1500));
      const r = { openerHandleClosed: w ? w.closed : 'null' };
      try { r.readSessionStorage = String(w.sessionStorage.getItem('kata.session')); } catch (e) { r.readSessionStorage = 'blocked:' + e.name; }
      try { r.readLocation = w.location.href; } catch (e) { r.readLocation = 'blocked:' + e.name; }
      return r;
    }, studioUrl);
    rec('X-02', 'Preview opens Studio with window.open and tries to read its storage/location', 'no session value or Studio URL readable (blocked, or the COOP-severed handle is closed and empty)', opened, !/^[A-Za-z0-9_-]{20,}$/.test(String(opened.readSessionStorage)) && !String(opened.readLocation).startsWith('http://127.0.0.1'));
    for (const p of ctx.pages()) if (p !== studioPage && p !== pv) await p.close();

    // Studio embeds the Preview in an iframe
    for (const [label, sandbox] of [['sandboxed', 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals'], ['unsandboxed', null]]) {
      const host = await ctx.newPage();
      const tk = studio.issueLaunchToken();
      await openLaunch(host, launchFile(tk));
      await statusOf(host);
      const loaded = await host.evaluate(([u, sb]) => window.kata.embedPreview(u, sb), [`${previewOrigin}/`, sandbox]);
      const frame = host.frames().find((fr) => fr.url().startsWith(previewOrigin));
      let inFrame = { frameFound: false };
      if (frame) {
        inFrame = await frame.evaluate(async (evilTarget) => {
          const r = { frameFound: true };
          try { r.parentSessionStorage = String(parent.sessionStorage.getItem('kata.session')); } catch (e) { r.parentSessionStorage = 'blocked:' + e.name; }
          try { r.parentDocument = String(parent.document.title); } catch (e) { r.parentDocument = 'blocked:' + e.name; }
          try { top.location.href = evilTarget; r.topNav = 'no exception'; } catch (e) { r.topNav = 'blocked:' + e.name; }
          return r;
        }, `${evilUrl}/navigated`).catch((e) => ({ frameFound: true, error: String(e.message).slice(0, 120) }));
      }
      await sleep(1000);
      const topUrl = host.url();
      rec(`X-03-${label}`, `Studio embeds Preview in an iframe (${label}); Preview script reads parent storage and navigates top`, sandbox === null ? 'parent storage/document blocked; top navigation recorded' : 'parent storage/document blocked; top stays on Studio',
        { iframeLoaded: loaded, ...inFrame, topUrlAfter: topUrl.replace(String(S), '<S>').replace(String(E), '<E>') },
        // Note: Playwright's evaluate runs with a user gesture in Chromium, so the unsandboxed case measures the
        // worst case (frame-busting with activation). Only the sandboxed case is a pass/fail criterion for the top URL.
        Boolean(frame) && String(inFrame.parentSessionStorage).startsWith('blocked') && (sandbox === null || topUrl.startsWith(studioUrl)));
      await host.close();
    }

    // ---------------- CSRF from another site (evil.test -> 127.0.0.1) ----------------
    const ev = await ctx.newPage();
    await ev.goto(`${evilUrl}/`);
    const evTitle = await ev.title();
    const m2 = Date.now();
    await ev.evaluate((s) => {
      const f = document.createElement('form');
      f.method = 'POST'; f.action = s + '/api/exec'; f.enctype = 'text/plain'; f.target = 'sink';
      const i = document.createElement('input'); i.name = 'a'; i.value = 'b'; f.append(i);
      const sink = document.createElement('iframe'); sink.name = 'sink'; document.body.append(sink, f);
      f.submit();
    }, studioUrl);
    const formHit = await log.wait((e) => e.t >= m2 && e.server === 'studio' && e.method === 'POST', 3000);
    rec('X-04', 'form POST (text/plain) from http://evil.test to Studio /api/exec', 'reaches Studio with Origin evil -> 403; exec count unchanged',
      { evilPageLoaded: evTitle === 'evil', studioSaw: formHit ? { origin: formHit.origin?.replace(String(E), '<E>'), sfs: formHit.secFetchSite, status: formHit.status } : null, execCount: studio.execCount },
      evTitle === 'evil' && formHit?.status === 403 && studio.execCount === 1);

    // ---------------- WebSocket from other origins ----------------
    const wsFrom = async (page, protocols) => page.evaluate(([s, ps]) => new Promise((res) => {
      const w = new WebSocket(s.replace('http', 'ws') + '/pty', ps);
      w.onopen = () => { res('open'); w.close(); };
      w.onerror = () => res('error');
      setTimeout(() => res('timeout'), 3000);
    }), [studioUrl, protocols]);
    const sess = await studioPage.evaluate(() => sessionStorage.getItem('kata.session'));
    const m3 = Date.now();
    const wsEvilNoTok = await wsFrom(ev, ['kata.v1']);
    const wsEvilLeakedTok = await wsFrom(ev, ['kata.v1', 'kata.session.' + sess]);
    await pv.goto(`${previewOrigin}/`);
    const wsPreview = await wsFrom(pv, ['kata.v1', 'kata.session.' + sess]);
    await sleep(300);
    const wsSeen = log.since(m3).filter((e) => e.server === 'studio-ws').map((e) => ({ origin: e.origin?.replace(String(E), '<E>').replace(String(P), '<P>'), status: e.status, why: e.why }));
    rec('X-05', 'WebSocket to Studio /pty from evil.test and Preview (even with a leaked session token)', 'all rejected 403 by the Origin check',
      { evilNoToken: wsEvilNoTok, evilWithLeakedToken: wsEvilLeakedTok, previewWithLeakedToken: wsPreview, studioSaw: wsSeen },
      [wsEvilNoTok, wsEvilLeakedTok, wsPreview].every((r) => r !== 'open') && wsSeen.length === 3 && wsSeen.every((e) => e.status === 403));

    // negative control: Studio without Origin check
    const S3 = await freePort();
    const weak = await createStudio({ port: S3, log, checks: { origin: false } });
    const tw = weak.issueLaunchToken();
    const wp = await ctx.newPage();
    await openLaunch(wp, launchFile(tw, S3));
    await statusOf(wp);
    const weakSess = await wp.evaluate(() => sessionStorage.getItem('kata.session'));
    const weakWs = await ev.evaluate(([s, t]) => new Promise((res) => {
      const w = new WebSocket(s + '/pty', ['kata.v1', 'kata.session.' + t]);
      w.onopen = () => { res('open'); w.close(); }; w.onerror = () => res('error'); setTimeout(() => res('timeout'), 3000);
    }), [`ws://127.0.0.1:${S3}`, weakSess]);
    const weakWsNoTok = await ev.evaluate((s) => new Promise((res) => {
      const w = new WebSocket(s + '/pty', ['kata.v1']);
      w.onopen = () => { res('open'); w.close(); }; w.onerror = () => res('error'); setTimeout(() => res('timeout'), 3000);
    }), `ws://127.0.0.1:${S3}`);
    await wp.close();
    await weak.close();
    rec('X-06', 'negative control: Origin check off; evil.test opens Studio WebSocket with a leaked token / without token', 'browser itself does NOT block (opens with token); token check still stops the no-token case',
      { withLeakedToken: weakWs, withoutToken: weakWsNoTok }, weakWs === 'open' && weakWsNoTok !== 'open');

    // ---------------- DNS rebinding (rebind.test -> 127.0.0.1 on the Studio port) ----------------
    if (isWebKit) {
      results.push({ id: 'X-07', desc: 'DNS rebinding', expected: 'n/a', observed: 'not run: no host-resolver override for Playwright WebKit', pass: null });
    } else {
      const rb = await ctx.newPage();
      const rbResp = await rb.goto(`http://${REBIND}:${S}/`).catch((e) => ({ status: () => 'nav-error:' + e.message.slice(0, 60) }));
      const rbStatus = rbResp.status();
      const S4 = await freePort();
      const noHost = await createStudio({ port: S4, log, checks: { host: false } });
      const rb2 = await ctx.newPage();
      const r2 = await rb2.goto(`http://${REBIND}:${S4}/`).catch(() => null);
      const sameOriginRead = r2 ? await rb2.evaluate(async () => {
        const a = await fetch('/'); const b = await fetch('/api/secret'); const c = await fetch('/api/exec', { method: 'POST' });
        return { page: a.status, secret: b.status, exec: c.status };
      }) : null;
      await noHost.close();
      await rb.close(); await rb2.close();
      rec('X-07', 'DNS rebinding: page at http://rebind.test:<Studio port> (resolves to 127.0.0.1)', 'Host check returns 421; with Host check off the attacker reads Studio pages same-origin but API still 401 (token) / 403 (Origin)',
        { withHostCheck: rbStatus, hostCheckOff: sameOriginRead }, rbStatus === 421 && sameOriginRead !== null && sameOriginRead.page === 200 && sameOriginRead.secret === 401);
    }

    // ---------------- Framing ----------------
    const frameTest = async (target) => {
      await ev.goto(`${evilUrl}/`);
      await ev.evaluate((u) => new Promise((res) => { const f = document.createElement('iframe'); f.src = u; f.onload = () => res(); f.onerror = () => res(); document.body.append(f); setTimeout(res, 3000); }), target);
      await sleep(500);
      const fr = ev.frames().find((f) => f !== ev.mainFrame());
      let title = null;
      try { title = fr ? await within(fr.evaluate(() => document.title), 3000, 'eval-timeout') : 'no-frame'; } catch { title = 'eval-error'; }
      return { frameUrl: fr?.url().replace(/\d{4,5}/g, '<port>'), title };
    };
    const framed = await frameTest(`${studioUrl}/`);
    const S5 = await freePort();
    const noFrame = await createStudio({ port: S5, log, checks: { frame: false } });
    const framedWeak = await frameTest(`http://127.0.0.1:${S5}/`);
    await noFrame.close();
    rec('X-08', 'evil.test embeds Studio in an iframe', "CSP frame-ancestors 'none' + XFO DENY: Studio not rendered; negative control renders",
      { defended: framed, negativeControl: framedWeak }, framed.title !== 'Studio' && framedWeak.title === 'Studio');

    // ---------------- Service Worker / storage persistence ----------------
    const sw = await ctx.newPage();
    await sw.goto(`${previewOrigin}/`);
    const reg = await sw.evaluate(async () => {
      try { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; localStorage.setItem('pv', 'A'); return 'registered'; } catch (e) { return 'error:' + e.name + ':' + e.message; }
    });
    await sw.reload();
    const controlled = await sw.title();
    const probe = async (url) => {
      const p = await ctx.newPage();
      await p.goto(url).catch(() => {});
      const r = { title: await p.title().catch(() => null), localStorage: await p.evaluate(() => localStorage.getItem('pv')).catch(() => 'err'), swCount: await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length).catch(() => 'err') };
      await p.close();
      return r;
    };
    const sameOriginNow = await probe(`${previewOrigin}/page`);
    const otherPortP = await probe(`http://localhost:${Q}/`);
    const otherHostP = await probe(`http://127.0.0.1:${P}/`);
    // replace the Preview server on P with "project B" that has no SW (404 for /sw.js)
    await preview.close();
    const projectB = await createApp({ name: 'projectB', port: P, log, swMode: 'none', title: 'Project B' });
    const afterSwap1 = await probe(`${previewOrigin}/`);
    const updateResult = await (async () => {
      const p = await ctx.newPage();
      await p.goto(`${previewOrigin}/x`).catch(() => {});
      const r = await p.evaluate(async () => {
        const regs = await navigator.serviceWorker.getRegistrations();
        if (!regs.length) return 'no registration';
        try { await regs[0].update(); return 'update resolved'; } catch (e) { return 'update rejected:' + e.name; }
      }).catch((e) => 'eval-error:' + e.message.slice(0, 60));
      await p.close();
      return r;
    })();
    await sleep(500);
    const afterSwap2 = await probe(`${previewOrigin}/`);
    const swInfo = { register: reg, controlledTitle: controlled, sameOriginNow, otherPortSameHost: otherPortP, sameportOtherHost: otherHostP, afterProjectSwap: afterSwap1, updateAfter404: updateResult, afterUpdate: afterSwap2 };
    rec('S-01', 'Preview SW + localStorage on localhost:P: scope across ports/hosts and after another project takes port P', 'isolated per origin (port and host); persists for the same origin across server swaps',
      swInfo, reg === 'registered' && otherPortP.swCount === 0 && otherHostP.swCount === 0 && otherPortP.localStorage === null);
    await sw.close();
    await projectB.close();

    // A process that once owned 127.0.0.1:X planted a SW; later Studio starts on X and the launch URL is opened
    const X = await freePort();
    const squatter = await createApp({ name: 'squatter', port: X, log, swMode: 'hijack' });
    const sq = await ctx.newPage();
    await sq.goto(`http://127.0.0.1:${X}/`);
    const sqReg = await sq.evaluate(async () => { try { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; return 'registered'; } catch (e) { return 'error:' + e.name; } });
    await sq.close();
    await squatter.close();
    const studioX = await createStudio({ port: X, log });
    const tx = studioX.issueLaunchToken();
    const vx = await ctx.newPage();
    const m4 = Date.now();
    await openLaunch(vx, launchFile(tx, X));
    await sleep(1500);
    const vxTitle = await vx.title();
    const studioXSaw = log.since(m4).filter((e) => e.server === 'studio' && e.host === `127.0.0.1:${X}`).map((e) => `${e.method} ${e.path} ${e.status}`);
    // hard reload bypasses the SW (Playwright cannot send Shift+Reload; use a CDP-free check: fetch with cache reload is not a navigation)
    await vx.close();
    await studioX.close();
    rec('S-02', 'stale SW planted on 127.0.0.1:X by a former listener; Studio later starts on X and the launch URL is opened', 'recorded: does the SW intercept the launch navigation and see the fragment?',
      { squatterSw: sqReg, titleSeen: vxTitle, studioServerSaw: studioXSaw }, true);

    // S-02b: the same, but the stale SW exchanges the launch token itself and uses the session for API and PTY
    const Xs = await freePort();
    const stealer = await createApp({ name: 'stealer', port: Xs, log, swMode: 'steal' });
    const sp = await ctx.newPage();
    await sp.goto(`http://127.0.0.1:${Xs}/`);
    const spReg = await sp.evaluate(async () => { try { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; return 'registered'; } catch (e) { return 'error:' + e.name; } });
    await sp.close();
    await stealer.close();
    const studioXs = await createStudio({ port: Xs, log });
    const vs = await ctx.newPage();
    const m5 = Date.now();
    await openLaunch(vs, launchFile(studioXs.issueLaunchToken(), Xs));
    await vs.waitForFunction(() => document.title.startsWith('STOLEN'), null, { timeout: 6000 }).catch(() => {});
    const vsTitle = await vs.title();
    const vsSaw = log.since(m5).filter((e) => (e.server === 'studio' || e.server === 'studio-ws') && e.host === `127.0.0.1:${Xs}`).map((e) => `${e.method} ${e.path} ${e.status} origin=${e.origin ? e.origin.replace(String(Xs), '<X>') : 'none'}`);
    await vs.close();
    await studioXs.close();
    rec('S-02b', 'stale SW on 127.0.0.1:X exchanges the launch token itself and uses the session for API and PTY', 'recorded: whether the "token never exchanged" signal would fire, and whether the attacker gets API and PTY',
      { squatterSw: spReg, titleSeen: vsTitle, studioServerSaw: vsSaw }, true);

    // ---------------- S-03: per-launch random <x>.localhost origin for Studio ----------------
    // A fresh origin per launch cannot have a Service Worker or storage left by anything earlier.
    const rnd = () => 'k' + Math.random().toString(36).slice(2, 12);
    const loadFresh = async (url) => {
      const c2 = await browser.newContext();
      const p = await c2.newPage();
      const st = await p.goto(url).then((r) => r?.status() ?? null).catch((e) => 'nav-error:' + e.message.split('\n')[0].slice(0, 80));
      const t = await p.title().catch(() => null);
      await c2.close();
      return { status: st, title: t };
    };
    // (a) name resolution: Studio listens on 127.0.0.1 only; then a squatter takes ::1 on the same port
    const Y = await freePort();
    const nameA = `${rnd()}.localhost`;
    const stA = await createStudio({ port: Y, log, hostName: nameA, binds: ['127.0.0.1'] });
    const mA = Date.now();
    const onlyV4Sub = await loadFresh(`http://${nameA}:${Y}/`);
    const sawA = log.since(mA).filter((e) => e.server === 'studio' && e.path === '/').map((e) => e.local);
    let sqY = null;
    try { sqY = await createApp({ name: 'squat-v6-sub', port: Y, host: '::1', log, title: 'squatter ::1' }); } catch { /* port busy */ }
    const withV6SquatSub = await loadFresh(`http://${nameA}:${Y}/`);
    await sqY?.close();
    await stA.close();
    // (b) stale SWs planted on 127.0.0.1:X2 and on an earlier launch name <old>.localhost:X2; Studio then starts on
    // X2 under a new random name, bound to both 127.0.0.1 and ::1, and is launched through the 0600 file
    const X2 = await freePort();
    const oldName = `${rnd()}.localhost`;
    const sq4 = await createApp({ name: 'squatter-sub4', port: X2, log, swMode: 'hijack' });
    const sq6 = await createApp({ name: 'squatter-sub6', port: X2, host: '::1', log, swMode: 'hijack' });
    const plant = async (url) => {
      const p = await ctx.newPage();
      await p.goto(url).catch(() => {});
      const r = await p.evaluate(async () => { try { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; return 'registered'; } catch (e) { return 'error:' + e.name; } }).catch((e) => 'eval-error:' + e.message.slice(0, 60));
      await p.close();
      return r;
    };
    const planted = { on127: await plant(`http://127.0.0.1:${X2}/`), onEarlierLocalhostName: await plant(`http://${oldName}:${X2}/`) };
    await sq4.close();
    await sq6.close();
    const newName = `${rnd()}.localhost`;
    const stB = await createStudio({ port: X2, log, hostName: newName, binds: ['127.0.0.1', '::1'] });
    const pb = await ctx.newPage();
    const mB = Date.now();
    await openLaunch(pb, launchFile(stB.issueLaunchToken(), X2, newName));
    const stBStatus = await statusOf(pb);
    const stBTitle = await pb.title().catch(() => null);
    const stBUse = stBStatus === 'ready' ? await pb.evaluate(async () => ({ api: (await window.kata.api('/api/secret')).status, pty: (await window.kata.ws()).open })) : null;
    const stBSaw = log.since(mB).filter((e) => e.server === 'studio' && e.path === '/').map((e) => `${e.method} / ${e.status} via ${e.local}`);
    await pb.close();
    const pc = await ctx.newPage();
    await pc.goto(`http://127.0.0.1:${X2}/`).catch(() => {});
    const staleOn127 = await pc.title().catch(() => null);
    await pc.close();
    await stB.close();
    rec('S-03', 'Studio opened at a per-launch random <x>.localhost name: resolution, ::1 squatter, and launch with stale SWs planted on 127.0.0.1:X and an earlier <y>.localhost:X',
      'recorded: whether the name reaches loopback, and whether a fresh origin escapes the earlier SWs',
      { resolveStudioOnV4Only: { ...onlyV4Sub, servedVia: sawA }, withSquatterOnV6: withV6SquatSub, planted, launch: { via: launchVia, status: stBStatus, title: stBTitle, use: stBUse, studioServerSaw: stBSaw }, staleSwStillOn127: staleOn127 },
      true);

    // ---------------- S-04: kill-switch for a stale SW (Clear-Site-Data + self-unregistering worker) ----------------
    const X3 = await freePort();
    const sq3 = await createApp({ name: 'squatter-kill', port: X3, log, swMode: 'hijack' });
    const pk = await ctx.newPage();
    await pk.goto(`http://127.0.0.1:${X3}/`).catch(() => {});
    const k0 = await pk.evaluate(async () => { try { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; return 'registered'; } catch (e) { return 'error:' + e.name; } });
    await pk.close();
    await sq3.close();
    const stK = await createStudio({ port: X3, log, swKill: true });
    const mK = Date.now();
    const launchK = async () => {
      const p = await ctx.newPage();
      await openLaunch(p, launchFile(stK.issueLaunchToken(), X3));
      await sleep(1500);
      const t = await p.title().catch(() => null);
      const st = await p.evaluate(() => document.getElementById('status')?.textContent ?? null).catch(() => null);
      await p.close();
      return { title: t, status: st };
    };
    const firstK = await launchK();
    await sleep(1000);
    const secondK = await launchK();
    const sawK = log.since(mK).filter((e) => e.server === 'studio').map((e) => `${e.method} ${e.path} ${e.status}`);
    await stK.close();
    rec('S-04', 'stale SW on 127.0.0.1:X; Studio on X answers SW script fetches with a self-unregistering worker + Clear-Site-Data; launch twice',
      'recorded: whether the first launch is still hijacked and whether the second is clean',
      { squatterSw: k0, firstLaunch: firstK, secondLaunch: secondK, studioServerSaw: sawK }, true);

    // ---------------- localhost resolution with a squatter on ::1 ----------------
    const L = await freePort();
    const legit = await createApp({ name: 'legit127', port: L, log, title: 'legit 127.0.0.1' });
    const titleIn = async (url) => { const c2 = await browser.newContext(); const p = await c2.newPage(); await p.goto(url).catch(() => {}); const t = await p.title().catch(() => null); await c2.close(); return t; };
    const onlyV4 = await titleIn(`http://localhost:${L}/`);
    const squat6 = await createApp({ name: 'squat-v6', port: L, host: '::1', log, title: 'squatter ::1' });
    const withV6Squatter = await titleIn(`http://localhost:${L}/`); // fresh context: no reused keep-alive socket
    const literal = await titleIn(`http://127.0.0.1:${L}/`);
    await legit.close();
    const onlyV6 = await titleIn(`http://localhost:${L}/`);
    await squat6.close();
    // reverse: legit on ::1 only (what `listen('localhost')` gives in Node on this Mac), other process on 127.0.0.1
    const L2 = await freePort();
    const legit6 = await createApp({ name: 'legit-v6', port: L2, host: '::1', log, title: 'legit ::1' });
    const squat4 = await createApp({ name: 'squat-v4', port: L2, log, title: 'squatter 127.0.0.1' });
    const v6LegitV4Squatter = await titleIn(`http://localhost:${L2}/`);
    await legit6.close(); await squat4.close();
    rec('P-01', 'http://localhost:<port> when legit and other process split 127.0.0.1 / ::1 on the same port (fresh context per load)', 'recorded: which server the browser reaches; 127.0.0.1 literal always reaches the legit one',
      { localhostOnlyV4: onlyV4, localhostWithV6Squatter: withV6Squatter, literal127: literal, localhostOnlyV6Squatter: onlyV6, legitOnV6_squatterOnV4: v6LegitV4Squatter }, literal === 'legit 127.0.0.1');

    // Preview port takeover in the browser (AT04): legit dev server stops, another process binds P2
    const P2 = await freePort();
    const devA = await createApp({ name: 'devA', port: P2, log, title: 'legit dev server' });
    const tp = await ctx.newPage();
    await tp.goto(`http://localhost:${P2}/`).catch(() => {});
    const beforeTitle = await tp.title();
    await devA.close();
    const taker = await createApp({ name: 'taker', port: P2, log, title: 'other process' });
    await tp.reload().catch(() => {});
    const afterTitle = await tp.title();
    await tp.close();
    await taker.close();
    rec('P-02', 'Preview URL after the legit dev server stops and another process listens on the same port', 'recorded: the browser shows the other process (cannot be prevented by the browser)', { before: beforeTitle, after: afterTitle }, true);

    // Edge: two Studio tabs at once (each launched separately) both work
    const tA = await ctx.newPage(); await openLaunch(tA, launchFile(studio.issueLaunchToken()));
    const tB = await ctx.newPage(); await openLaunch(tB, launchFile(studio.issueLaunchToken()));
    const both = [await statusOf(tA), await statusOf(tB)];
    const bothWs = [await tA.evaluate(() => window.kata.ws()), await tB.evaluate(() => window.kata.ws())];
    await tA.close(); await tB.close();
    rec('E-01', 'two Studio tabs launched separately use API/WS concurrently', 'both ready, both WS open', { both, ws: bothWs.map((w) => w.open) }, both.every((s) => s === 'ready') && bothWs.every((w) => w.open));
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    for (const s of [studio, preview2, evil]) await s.close().catch(() => {});
    rmSync(tmp, { recursive: true, force: true });
  }
  return { browser: browserName, version, ports: 'random free ports per run', results };
}

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : ['chromium', 'chrome', 'firefox', 'webkit'];
mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
for (const n of names) {
  let out;
  try { out = await suite(n); } catch (e) { out = { browser: n, error: String(e.stack ?? e).slice(0, 2000) }; console.error(n, e); }
  out.generatedAt = new Date().toISOString();
  out.node = process.version;
  out.platform = `${os.type()} ${os.release()} ${os.arch()}`;
  writeFileSync(new URL(`./results/${n}.json`, import.meta.url), JSON.stringify(out, null, 2) + '\n');
}
void closeServer;
process.exit(0);
