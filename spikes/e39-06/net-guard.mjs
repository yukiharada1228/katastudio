// Preloaded with `node --import ./net-guard.mjs`: blocks and records any outbound network attempt
// (TCP/TLS connect, DNS lookup, fetch) made by the process. Records go to $NET_GUARD_LOG (JSON lines).
import { appendFileSync } from 'node:fs';
import dns from 'node:dns';
import net from 'node:net';

const log = (kind, target) => {
  if (process.env.NET_GUARD_LOG) appendFileSync(process.env.NET_GUARD_LOG, JSON.stringify({ kind, target: String(target) }) + '\n');
};
const origConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const o = args[0];
  const target = typeof o === 'object' && o !== null ? (o.path ?? `${o.host ?? ''}:${o.port ?? ''}`) : `${args[1] ?? ''}:${o}`;
  if (typeof o === 'object' && o?.path) return origConnect.apply(this, args); // local IPC sockets are fine
  log('connect', target);
  throw new Error(`net-guard: blocked connect to ${target}`);
};
const origLookup = dns.lookup;
dns.lookup = function (host, ...rest) {
  log('dns', host);
  const cb = rest.find((a) => typeof a === 'function');
  if (cb) process.nextTick(() => cb(new Error(`net-guard: blocked dns ${host}`)));
  return undefined;
};
void origLookup;
globalThis.fetch = async (input) => {
  log('fetch', typeof input === 'string' ? input : (input?.url ?? input));
  throw new Error('net-guard: blocked fetch');
};
