// E40-03: port takeover measurements at the socket level (no browser).
// Two listeners ("studio" = first, "other" = second) try to bind the same port on different addresses;
// then we connect to each address and record which one answers.
// Output: results/port-takeover.json (LAN address redacted).
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createServer, get } from 'node:http';
import os from 'node:os';
import { freePort, closeServer } from './lib/servers.mjs';

const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('100.'))?.address;

function named(name) {
  return createServer((_req, res) => { res.end(name); });
}
function tryListen(server, opts) {
  return new Promise((resolve) => {
    const onErr = (e) => resolve({ ok: false, code: e.code });
    server.once('error', onErr);
    server.listen(opts, () => { server.off('error', onErr); resolve({ ok: true }); });
  });
}
function whoAnswers(host, port) {
  return new Promise((resolve) => {
    const req = get({ host, port, path: '/', timeout: 1500 }, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => resolve(b));
    });
    req.on('error', (e) => resolve(`error:${e.code}`));
    req.on('timeout', () => { req.destroy(); resolve('error:timeout'); });
  });
}
async function probe(port) {
  const out = { '127.0.0.1': await whoAnswers('127.0.0.1', port), '::1': await whoAnswers('::1', port), localhost: await whoAnswers('localhost', port) };
  if (lan) out['<LAN IPv4>'] = await whoAnswers(lan, port);
  return out;
}

async function pair(id, first, second) {
  const port = await freePort();
  const a = named('studio');
  const b = named('other');
  const ra = await tryListen(a, { port, ...first });
  const rb = await tryListen(b, { port, ...second });
  const answers = await probe(port);
  let lsof = '';
  try {
    lsof = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fn'], { encoding: 'utf8' })
      .split('\n').filter((l) => l.startsWith('n')).map((l) => l.slice(1)).join(' ');
  } catch { lsof = '(lsof failed)'; }
  if (ra.ok) await closeServer(a);
  if (rb.ok) await closeServer(b);
  return { id, first, second, firstListen: ra, secondListen: rb, answers, lsofListeners: lsof.replaceAll(lan ?? '\u0000', '<LAN IPv4>') };
}

// A process that does not set SO_REUSEADDR (Python's socket default) or sets it explicitly.
function pyBind(host, port, reuse) {
  const code = `import socket,sys\nfam=socket.AF_INET6 if ':' in sys.argv[1] else socket.AF_INET\ns=socket.socket(fam)\n${reuse ? 's.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)\n' : ''}try:\n  s.bind((sys.argv[1], int(sys.argv[2]))); s.listen(); print('ok', flush=True)\nexcept OSError as e:\n  print('err', e.errno, flush=True); sys.exit(0)\nimport time; time.sleep(3)`;
  return new Promise((resolve) => {
    const p = spawn('python3', ['-I', '-c', code, host, String(port)]);
    p.stdout.once('data', (d) => resolve({ result: String(d).trim(), kill: () => p.kill() }));
  });
}

async function pyPair(id, studioHost, otherHost, reuse) {
  const port = await freePort();
  const a = named('studio');
  const ra = await tryListen(a, { port, host: studioHost });
  const py = await pyBind(otherHost, port, reuse);
  const answers = await probe(port);
  py.kill();
  await closeServer(a);
  return { id, first: { host: studioHost, by: 'node' }, second: { host: otherHost, by: `python3 ${reuse ? 'SO_REUSEADDR' : 'no SO_REUSEADDR'}` }, firstListen: ra, secondListen: py.result, answers };
}

async function previewTakeover() {
  // legit dev server stops, another process binds the same port right away
  const port = await freePort();
  const legit = named('legit-dev-server');
  await tryListen(legit, { port, host: '127.0.0.1' });
  const before = await whoAnswers('127.0.0.1', port);
  await closeServer(legit);
  const t0 = process.hrtime.bigint();
  const evil = named('other-process');
  const r = await tryListen(evil, { port, host: '127.0.0.1' });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const after = await whoAnswers('127.0.0.1', port);
  await closeServer(evil);
  return { id: 'PT-preview-takeover', before, rebindAfterClose: r, rebindMs: Math.round(ms * 10) / 10, after };
}

async function studioFailClosed() {
  // Studio must notice EADDRINUSE and stop instead of opening the browser to someone else's server
  const port = await freePort();
  const other = named('other');
  await tryListen(other, { port, host: '127.0.0.1' });
  const studio = named('studio');
  const r = await tryListen(studio, { port, host: '127.0.0.1' });
  await closeServer(other);
  return { id: 'PT-studio-port-busy', studioListen: r, expectation: 'Studio sees EADDRINUSE and must exit without opening the launch URL' };
}

const results = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: `${os.type()} ${os.release()} ${os.arch()}`,
  lanAddressPresent: Boolean(lan),
  cases: [
    await pair('PT-01 127.0.0.1 then 127.0.0.1', { host: '127.0.0.1' }, { host: '127.0.0.1' }),
    await pair('PT-02 127.0.0.1 then 127.0.0.1 reusePort', { host: '127.0.0.1' }, { host: '127.0.0.1', reusePort: true }),
    await pair('PT-03 127.0.0.1 then 0.0.0.0', { host: '127.0.0.1' }, { host: '0.0.0.0' }),
    await pair('PT-04 0.0.0.0 then 127.0.0.1', { host: '0.0.0.0' }, { host: '127.0.0.1' }),
    await pair('PT-05 127.0.0.1 then ::1', { host: '127.0.0.1' }, { host: '::1' }),
    await pair('PT-06 127.0.0.1 then :: (dual stack)', { host: '127.0.0.1' }, { host: '::' }),
    await pair('PT-07 :: (dual stack) then 127.0.0.1', { host: '::' }, { host: '127.0.0.1' }),
    await pair('PT-08 localhost then 127.0.0.1', { host: 'localhost' }, { host: '127.0.0.1' }),
    await pyPair('PT-09 127.0.0.1 then python 0.0.0.0 (no SO_REUSEADDR)', '127.0.0.1', '0.0.0.0', false),
    await pyPair('PT-10 127.0.0.1 then python 0.0.0.0 (SO_REUSEADDR)', '127.0.0.1', '0.0.0.0', true),
    await pyPair('PT-11 127.0.0.1 then python ::1 (no SO_REUSEADDR)', '127.0.0.1', '::1', false),
    // S-03 binds Studio to both 127.0.0.1 and ::1: can another process take ::1 after an explicit ::1 bind?
    await pair('PT-12 ::1 then ::1', { host: '::1' }, { host: '::1' }),
    await pair('PT-13 ::1 then :: (dual stack)', { host: '::1' }, { host: '::' }),
    await previewTakeover(),
    await studioFailClosed(),
  ],
};
mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
writeFileSync(new URL('./results/port-takeover.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
for (const c of results.cases) console.log(JSON.stringify(c));
