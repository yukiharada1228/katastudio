// Preloaded with `node --import ./net-guard-local.mjs` (through NODE_OPTIONS, so child Node processes are guarded too).
// Like spikes/e39-06/net-guard.mjs, but lets loopback / unspecified addresses through so a dev server can listen
// and a browser driver can talk to its local browser. Every attempt is recorded to $NET_GUARD_LOG (JSON lines)
// with `allowed`; anything that is not local is blocked. Only Node processes are covered, not a launched browser.
// Local = loopback, the unspecified addresses, and this machine's own interface addresses (a port check binds
// to those; a lookup of a literal IP resolves without the network).
import { appendFileSync } from 'node:fs';
import dns from 'node:dns';
import net from 'node:net';
import os from 'node:os';

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0', '::', '0:0:0:0:0:0:0:0', '']);
for (const a of Object.values(os.networkInterfaces()).flat()) if (a) LOCAL.add(a.address.toLowerCase());
const isLocal = (h) => {
  const s = String(h ?? '').replace(/^\[|\]$/g, '').toLowerCase().replace(/(^|:)0{1,4}(?=:|$)/g, '$10');
  return LOCAL.has(s) || /^127\./.test(s);
};
const log = (kind, target, allowed) => {
  if (process.env.NET_GUARD_LOG) {
    appendFileSync(process.env.NET_GUARD_LOG, JSON.stringify({ kind, target: String(target), allowed }) + '\n');
  }
};

const origConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const o = args[0];
  if (typeof o === 'object' && o !== null && o.path) return origConnect.apply(this, args); // local IPC sockets
  const host = typeof o === 'object' && o !== null ? o.host : typeof args[1] === 'string' ? args[1] : 'localhost';
  const port = typeof o === 'object' && o !== null ? o.port : o;
  const ok = isLocal(host);
  log('connect', `${host ?? ''}:${port ?? ''}`, ok);
  if (ok) return origConnect.apply(this, args);
  throw new Error(`net-guard: blocked connect to ${host}:${port}`);
};

const origLookup = dns.lookup;
dns.lookup = function (host, ...rest) {
  const ok = isLocal(host);
  log('dns', host, ok);
  if (ok) return origLookup.call(this, host, ...rest);
  const cb = rest.find((a) => typeof a === 'function');
  if (cb) process.nextTick(() => cb(new Error(`net-guard: blocked dns ${host}`)));
  return undefined;
};

const origFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
  let ok = false;
  try {
    ok = isLocal(new URL(url).hostname);
  } catch {
    ok = false;
  }
  log('fetch', url, ok);
  if (ok) return origFetch(input, init);
  throw new Error(`net-guard: blocked fetch ${url}`);
};
