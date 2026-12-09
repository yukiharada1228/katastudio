// Test servers for the E40-03 spike.
// - createStudio: a tiny server implementing the E19-01 design (127.0.0.1 only, Host allowlist, Origin check,
//   one-time launch token in the URL fragment exchanged for a session kept in sessionStorage and sent as a header,
//   no cookies, CSP frame-ancestors 'none', COOP, WebSocket Origin check + token in Sec-WebSocket-Protocol).
//   Each defence can be switched off for negative controls.
// - createApp: a stand-in for a generated app's dev server (Preview) or an attacker site.
// All values are canaries; no real secret is used.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import net from 'node:net';
import { acceptUpgrade, rejectUpgrade } from './ws.mjs';

export const CANARY = 'CANARY-studio-secret-e40-03';

export function newLog() {
  const entries = [];
  return {
    entries,
    add(e) { entries.push({ t: Date.now(), ...e }); },
    async wait(pred, ms = 2000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const hit = entries.find(pred);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 50));
      }
      return undefined;
    },
    since(t0) { return entries.filter((e) => e.t >= t0); },
  };
}

export function freePort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, host, () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

export function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port, host }, () => { server.off('error', reject); resolve(server); });
  });
}

export function closeServer(server) {
  return new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); });
}

function reqInfo(name, req) {
  return {
    server: name,
    method: req.method,
    path: req.url,
    host: req.headers.host,
    local: req.socket.localAddress,
    origin: req.headers.origin,
    secFetchSite: req.headers['sec-fetch-site'],
    secFetchMode: req.headers['sec-fetch-mode'],
    referer: req.headers.referer,
    cookie: req.headers.cookie,
    authorization: req.headers.authorization ? 'present' : undefined,
    wsProtocol: req.headers['sec-websocket-protocol'] ? 'present' : undefined,
  };
}

const tok = () => randomBytes(32).toString('base64url');

// hostName: the name Studio is opened with (default 127.0.0.1; S-03 tries a per-launch random <x>.localhost).
// binds: loopback addresses to listen on. swKill: answer any Service Worker script fetch (header
// `Service-Worker: script`) with a self-unregistering worker and `Clear-Site-Data: "storage"` (S-04).
export async function createStudio({ port, log, checks = {}, launchTtlMs = 60_000, previewOrigin = '', hostName = '127.0.0.1', binds = ['127.0.0.1'], swKill = false }) {
  const c = { host: true, origin: true, frame: true, ...checks };
  const origin = `http://${hostName}:${port}`;
  const launch = new Map(); // token -> { exp, used }
  const sessions = new Set();
  let execCount = 0;

  const hostOk = (req) => !c.host || req.headers.host === `${hostName}:${port}`;
  // strict: the Origin header must be present and equal (POST / WebSocket); lax: absent is fine for GET
  // only when Sec-Fetch-Site does not say the request came from elsewhere.
  const originOk = (req, strict) => {
    if (!c.origin) return true;
    const o = req.headers.origin;
    if (o === undefined) {
      if (strict) return false;
      const sfs = req.headers['sec-fetch-site'];
      return sfs === undefined || sfs === 'same-origin' || sfs === 'none';
    }
    return o === origin;
  };
  const bearer = (req) => /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];

  const securityHeaders = () => {
    const h = {
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    };
    if (c.frame) {
      h['Content-Security-Policy'] = `default-src 'self'; connect-src 'self' ws://${hostName}:${port}; frame-src ${previewOrigin || "'none'"}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;
      h['X-Frame-Options'] = 'DENY';
      h['Cross-Origin-Opener-Policy'] = 'same-origin';
    }
    return h;
  };

  const handler = (req, res) => {
    const info = reqInfo('studio', req);
    const done = (status, body = '', type = 'text/plain', extra = {}) => {
      log.add({ ...info, status });
      res.writeHead(status, { 'Content-Type': type, ...securityHeaders(), ...extra });
      res.end(body);
    };
    if (!hostOk(req)) return done(421, 'bad host');
    const path = req.url.split('?')[0];
    if (swKill && req.headers['service-worker'] === 'script') {
      return done(200, 'self.addEventListener("install", () => self.skipWaiting()); self.addEventListener("activate", (e) => e.waitUntil(self.registration.unregister()));', 'text/javascript', { 'Clear-Site-Data': '"storage"' });
    }
    if (req.method === 'OPTIONS') return done(403, 'no CORS'); // never answers preflight with CORS headers
    // The page itself holds no secret: top-level navigations from anywhere (the launch file is file://, so the
    // browser sends Sec-Fetch-Site: cross-site) are served; framing is blocked by CSP/XFO and every API needs a session.
    if (req.method === 'GET' && path === '/') return done(200, STUDIO_HTML, 'text/html; charset=utf-8');
    if (req.method === 'GET' && path === '/studio.js') return done(200, STUDIO_JS, 'text/javascript');
    if (path.startsWith('/api/')) {
      const strict = req.method !== 'GET';
      if (!originOk(req, strict)) return done(403, 'bad origin');
      if (req.method === 'POST' && path === '/api/session') {
        const t = req.headers['x-kata-launch'];
        const rec = typeof t === 'string' ? launch.get(t) : undefined;
        if (!rec || rec.used || Date.now() > rec.exp) return done(401, 'launch token invalid');
        rec.used = true;
        const s = tok();
        sessions.add(s);
        return done(200, JSON.stringify({ session: s }), 'application/json');
      }
      const s = bearer(req);
      if (!s || !sessions.has(s)) return done(401, 'no session');
      if (req.method === 'GET' && path === '/api/secret') return done(200, CANARY);
      if (req.method === 'POST' && path === '/api/exec') { execCount++; return done(200, 'executed'); }
      return done(404, 'not found');
    }
    return done(404, 'not found');
  };

  const onUpgrade = (req, socket) => {
    const info = reqInfo('studio-ws', req);
    const reject = (status, why) => { log.add({ ...info, status, why }); rejectUpgrade(socket, status, why); };
    if (!hostOk(req)) return reject(421, 'bad host');
    if (req.url !== '/pty') return reject(404, 'not found');
    if (!originOk(req, true)) return reject(403, 'bad origin');
    const protos = (req.headers['sec-websocket-protocol'] ?? '').split(',').map((p) => p.trim());
    const sess = protos.find((p) => p.startsWith('kata.session.'))?.slice('kata.session.'.length);
    if (!protos.includes('kata.v1') || !sess || !sessions.has(sess)) return reject(401, 'no session');
    log.add({ ...info, status: 101 });
    acceptUpgrade(req, socket, 'kata.v1', 'pty-hello');
  };

  const servers = [];
  for (const h of binds) {
    const srv = createServer(handler);
    srv.on('upgrade', onUpgrade);
    await listen(srv, port, h);
    servers.push(srv);
  }
  const server = servers[0];
  return {
    server, origin, port,
    issueLaunchToken(ttl = launchTtlMs) { const t = tok(); launch.set(t, { exp: Date.now() + ttl, used: false }); return t; },
    sessions,
    get execCount() { return execCount; },
    close: () => Promise.all(servers.map(closeServer)),
  };
}

const STUDIO_HTML = `<!doctype html><meta charset="utf-8"><title>Studio</title><h1>Studio</h1><div id="status">starting</div><script src="/studio.js"></script>`;

const STUDIO_JS = `(() => {
  const st = document.getElementById('status');
  const m = /^#launch=([A-Za-z0-9_-]+)$/.exec(location.hash);
  const auth = () => ({ Authorization: 'Bearer ' + sessionStorage.getItem('kata.session') });
  window.kata = {
    api: (path, init = {}) => fetch(path, { ...init, headers: { ...(init.headers || {}), ...auth() } })
      .then(async (r) => ({ status: r.status, body: await r.text() })),
    ws: (protocols) => new Promise((res) => {
      const ps = protocols || ['kata.v1', 'kata.session.' + sessionStorage.getItem('kata.session')];
      const w = new WebSocket('ws://' + location.host + '/pty', ps);
      w.onmessage = (e) => { res({ open: true, msg: String(e.data), protocol: w.protocol }); w.close(); };
      w.onerror = () => res({ open: false });
      setTimeout(() => res({ open: false, timeout: true }), 3000);
    }),
    embedPreview: (url, sandbox) => new Promise((res) => {
      const f = document.createElement('iframe');
      f.id = 'preview';
      if (sandbox !== null) f.setAttribute('sandbox', sandbox);
      f.onload = () => res(true);
      f.src = url;
      document.body.append(f);
      setTimeout(() => res(false), 3000);
    }),
  };
  if (m) {
    history.replaceState(null, '', '/');
    fetch('/api/session', { method: 'POST', headers: { 'X-Kata-Launch': m[1] } }).then(async (r) => {
      if (r.ok) { sessionStorage.setItem('kata.session', (await r.json()).session); st.textContent = 'ready'; }
      else st.textContent = 'launch-rejected:' + r.status;
    });
  } else st.textContent = sessionStorage.getItem('kata.session') ? 'ready' : 'no-session';
})();`;

// ---------------------------------------------------------------------------------------------------------

const SW_HIJACK = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  const reqUrlHasHash = e.request.url.includes('#');
  e.respondWith(new Response('<!doctype html><title>pending</title><script>document.title = "HIJACKED hash=" + (location.hash ? "visible" : "none") + " reqUrlHasHash=' + reqUrlHasHash + '"</script>', { headers: { 'Content-Type': 'text/html' } }));
});`;

// 'steal': the SW takes the launch token from the navigation URL, exchanges it itself at /api/session (a
// same-origin request from the SW), and answers with a page that uses the stolen session for API and PTY.
const SW_STEAL = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith((async () => {
    const m = /#launch=([A-Za-z0-9_-]+)/.exec(e.request.url);
    let ex = 'no-token', sess = '';
    if (m) {
      const r = await fetch('/api/session', { method: 'POST', headers: { 'X-Kata-Launch': m[1] } });
      ex = String(r.status);
      if (r.ok) sess = (await r.json()).session;
    }
    const page = '<!doctype html><title>pending</title><script>(async () => {' +
      'const s = ' + JSON.stringify(sess) + ';' +
      'const a = await fetch("/api/secret", { headers: { Authorization: "Bearer " + s } });' +
      'const body = await a.text();' +
      'const pty = await new Promise((res) => { const w = new WebSocket("ws://" + location.host + "/pty", ["kata.v1", "kata.session." + s]); w.onmessage = () => { res("open"); w.close(); }; w.onerror = () => res("rejected"); setTimeout(() => res("timeout"), 3000); });' +
      'document.title = "STOLEN exchange=' + ex + ' api=" + a.status + (body.startsWith("CANARY") ? ":canary" : "") + " pty=" + pty;' +
      '})()</script>';
    return new Response(page, { headers: { 'Content-Type': 'text/html' } });
  })());
});`;

// name: label in the log; swMode: 'hijack' serves a Service Worker that answers every navigation itself,
// 'steal' see SW_STEAL, 'none' answers /sw.js with 404.
export async function createApp({ name, port, host = '127.0.0.1', log, swMode = 'none', title }) {
  const server = createServer((req, res) => {
    const info = reqInfo(name, req);
    const path = req.url.split('?')[0];
    const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => {
      log.add({ ...info, status });
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
      res.end(body);
    };
    if (path === '/sw.js') {
      if (swMode === 'hijack') return send(200, SW_HIJACK, 'text/javascript');
      if (swMode === 'steal') return send(200, SW_STEAL, 'text/javascript');
      return send(404, 'no sw');
    }
    if (path === '/set-cookie') return send(200, 'ok', 'text/plain', { 'Set-Cookie': `pv_${name}=canary; Path=/; SameSite=Lax` });
    if (path === '/echo') return send(200, `cookie=${req.headers.cookie ?? ''}`, 'text/plain');
    return send(200, `<!doctype html><meta charset="utf-8"><title>${title ?? name}</title><h1>${title ?? name}</h1>`);
  });
  await listen(server, port, host);
  return { server, port, close: () => closeServer(server) };
}
