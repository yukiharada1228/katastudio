// node --test spikes/e40-01/test/  (or `npm test` in spikes/e40-01)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { buildChildEnv, spawnScrubbed, UnsafeEnvError, BASE_ALLOW } from '../lib/scrubbed-spawn.mjs';
import { makeEnvCanaries, found } from '../lib/canary.mjs';

const DUMP = ['-e', "process.stdout.write(JSON.stringify(process.env)); require('node:child_process').spawnSync('/bin/sh', ['-c', 'env'], { stdio: ['ignore', 'inherit', 'inherit'] })"];

function collect(child) {
  return new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('buildChildEnv keeps only allowlisted names and LC_*', () => {
  const { env } = makeEnvCanaries();
  const parent = { ...env, PATH: '/usr/bin', HOME: '/h', LC_ALL: 'C', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', RANDOM_THING: 'y' };
  const child = buildChildEnv(parent);
  assert.deepEqual(Object.keys(child).sort(), ['HOME', 'LC_ALL', 'PATH']);
  for (const k of Object.keys(child)) assert.ok(BASE_ALLOW.includes(k) || k.startsWith('LC_'));
});

test('buildChildEnv refuses credential-looking names in extraEnv unless allowed explicitly', () => {
  for (const name of ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'NPM_TOKEN', 'DB_PASSWORD', 'MY_SECRET', 'KATA_LAUNCH_TOKEN', 'AWS_ACCESS_KEY_ID', 'GITHUB_TOKEN']) {
    assert.throws(() => buildChildEnv({}, { extraEnv: { [name]: 'v' } }), UnsafeEnvError, name);
  }
  assert.equal(buildChildEnv({}, { extraEnv: { DB_PASSWORD: 'v' }, allowSensitive: ['DB_PASSWORD'] }).DB_PASSWORD, 'v');
  assert.equal(buildChildEnv({}, { extraEnv: { PORT: '5173', NODE_ENV: 'development' } }).PORT, '5173');
});

test('buildChildEnv refuses a Studio secret value under any name', () => {
  const secret = 'studio-secret-0123456789';
  assert.throws(() => buildChildEnv({}, { extraEnv: { VITE_X: `a${secret}b` }, studioSecrets: [secret] }), UnsafeEnvError);
});

test('spawnScrubbed rejects env and shell options', () => {
  assert.throws(() => spawnScrubbed('true', [], { env: process.env }), UnsafeEnvError);
  assert.throws(() => spawnScrubbed('true', [], { shell: true }), UnsafeEnvError);
});

test('negative control: a plain spawn passes the canaries to child and grandchild', async () => {
  const { env, needles } = makeEnvCanaries();
  const { out } = await collect(spawn(process.execPath, DUMP, { env: { ...process.env, ...env } }));
  assert.deepEqual(found(out, needles).sort(), Object.keys(needles).sort());
});

test('spawnScrubbed: no canary reaches the child or its grandchild', async () => {
  const { env, needles } = makeEnvCanaries();
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    const { code, out } = await collect(spawnScrubbed(process.execPath, DUMP, { extraEnv: { PORT: '5173' } }));
    assert.equal(code, 0);
    assert.deepEqual(found(out, needles), []);
    assert.match(out, /"PORT":"5173"/);
    assert.doesNotMatch(out, /"(CLAUDE|ANTHROPIC)[A-Z_]*":/);
  } finally {
    for (const k of Object.keys(env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});
