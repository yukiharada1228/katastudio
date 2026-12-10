// Fast regression tests for the spike engine: `node --test test/` (from spikes/e32-12).
// The full measurements are in phases.mjs; these cover the Test Plan's five categories.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createFixture } from '../lib/fixture.mjs';
import { spawn } from 'node:child_process';
import { createPlan, dryRunView, validateTarget, isSandboxProtected } from '../lib/plan.mjs';
import { apply, readJournals, readLock } from '../lib/apply.mjs';
import { treeFingerprint, sha256, hashFileOrNull, EngineError } from '../lib/util.mjs';
import { generate, moduleRef, COMPOSITION, LOCK_PATH } from '../modules/registry.mjs';
import { workDir, runCli, runCliPair, Writer, CLI } from '../lib/harness.mjs';

const AUTH = moduleRef('auth', '1.0.0');
const INPUTS = { provider: 'google' };
const fresh = (name) => createFixture(path.join(workDir(name), 'p'));
const userFp = (root) => sha256(`${treeFingerprint(root, { exclude: (r) => r === '.git' || r === '.studio', withMtime: false }).digest}:${hashFileOrNull(path.join(root, LOCK_PATH))}`);

test('normal: plan -> stage -> commit, journal ends committed, lock released', () => {
  const { root } = fresh('t-normal');
  const plan = createPlan(root, AUTH, INPUTS, generate);
  const r = apply(root, plan, { expectedDigest: plan.planDigest });
  assert.equal(r.status, 'committed');
  assert.deepEqual(readJournals(root).map((j) => j.state), ['committed']);
  assert.equal(readLock(root), null);
  for (const c of plan.changes) assert.equal(hashFileOrNull(path.join(root, c.path)), c.postimageSha256);
});

test('AT01: dry-run leaves the tree, git index and DB unchanged; dry-run and apply share one plan', () => {
  const { root } = fresh('t-dry');
  const before = treeFingerprint(root).digest;
  let calls = 0;
  const plan = createPlan(root, AUTH, INPUTS, (t, i, m) => {
    calls++;
    generate(t, i, m);
  });
  const view = dryRunView(plan);
  assert.equal(treeFingerprint(root).digest, before);
  assert.equal(view.planDigest, plan.planDigest);
  const r = apply(root, plan);
  assert.equal(r.planDigest, view.planDigest);
  assert.equal(calls, 1, 'apply must not re-run the generator');
});

test('AT02: a file changed by another process after planning is not overwritten', async () => {
  const { root } = fresh('t-conflict');
  const plan = createPlan(root, AUTH, INPUTS, generate);
  const w = new Writer();
  await w.next();
  await w.save(path.join(root, COMPOSITION), 'user edit\n');
  w.close();
  const r = apply(root, plan);
  assert.equal(r.exitCode, 3);
  assert.equal(fs.readFileSync(path.join(root, COMPOSITION), 'utf8'), 'user edit\n');
  assert.equal(hashFileOrNull(path.join(root, 'src/adapters/auth/index.ts')), null);
});

test('edge: two processes applying at once -> exactly one succeeds', async () => {
  const { root } = fresh('t-pair');
  const args = ['apply', '--root', root, '--module', 'auth@1.0.0', '--inputs', JSON.stringify(INPUTS)];
  const [a, b] = await runCliPair(args, args);
  assert.deepEqual([a.code, b.code].sort(), [0, 3]);
  assert.equal(readLock(root), null);
});

test('failure: a stage-time validation failure leaves project files unchanged', () => {
  const { root } = fresh('t-stagefail');
  const before = userFp(root);
  const r = apply(root, createPlan(root, AUTH, INPUTS, generate), { validate: () => [{ code: 'typecheck-failed' }] });
  assert.equal(r.exitCode, 4);
  assert.equal(userFp(root), before);
});

test('AT03: SIGKILL at every stage, then recover -> all-before or all-after, never mixed', () => {
  const { root: tpl } = fresh('t-kill-tpl');
  const plan = createPlan(tpl, AUTH, INPUTS, generate);
  const planFile = path.join(path.dirname(tpl), 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify(plan));
  const pre = userFp(tpl);
  const labels = ['planned', 'prepared', 'locked', 'applying', ...plan.changes.map((_, i) => `applied-${i}`), 'aside-4', 'verifying', 'committed'];
  for (const label of labels) {
    const root = path.join(workDir('t-kill'), 'p');
    fs.cpSync(tpl, root, { recursive: true });
    const k = runCli(['apply', '--root', root, '--plan', planFile, '--digest', plan.planDigest], { env: { KILL_AT: label } });
    assert.equal(k.signal, 'SIGKILL', label);
    const rec = runCli(['recover', '--root', root]);
    assert.equal(rec.code, 0, label);
    const states = plan.changes.map((c) => hashFileOrNull(path.join(root, c.path)));
    const allPre = plan.changes.every((c, i) => states[i] === c.preimageSha256);
    const allPost = plan.changes.every((c, i) => states[i] === c.postimageSha256);
    assert.ok(allPre || allPost, `${label}: mixed state after recovery`);
    if (allPre) assert.equal(userFp(root), pre, label);
    assert.equal(readLock(root), null, label);
  }
});

test('AT03: a foreign edit after a crash is reported as recovery-required and kept', async () => {
  const { root } = fresh('t-foreign');
  const plan = createPlan(root, AUTH, INPUTS, generate);
  const planFile = path.join(path.dirname(root), 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify(plan));
  runCli(['apply', '--root', root, '--plan', planFile, '--digest', plan.planDigest], { env: { KILL_AT: 'applied-2' } });
  const w = new Writer();
  await w.next();
  await w.save(path.join(root, 'src/adapters/auth/README.md'), 'mine\n');
  w.close();
  const rec = runCli(['recover', '--root', root]);
  assert.equal(rec.code, 5);
  assert.equal(fs.readFileSync(path.join(root, 'src/adapters/auth/README.md'), 'utf8'), 'mine\n');
  const blocked = runCli(['plan', '--root', root, '--module', 'storage@1.0.0', '--inputs', '{"binding":"F"}']);
  assert.equal(blocked.code, 5);
});

test('security: unsafe targets are rejected; the canary never reaches outputs or engine files', () => {
  const { root, canary } = fresh('t-sec');
  for (const bad of ['.dev.vars', '.env.local', '../x', '/abs', '.git/config', 'a/../b', 'src/nul.ts']) {
    assert.throws(() => validateTarget(root, bad), EngineError, bad);
  }
  fs.symlinkSync(root, path.join(root, 'loop'));
  assert.throws(() => validateTarget(root, 'loop/x.ts'), EngineError);
  const outs = [runCli(['plan', '--root', root, '--module', 'auth@1.0.0', '--inputs', JSON.stringify(INPUTS)]), runCli(['apply', '--root', root, '--module', 'auth@1.0.0', '--inputs', JSON.stringify(INPUTS)])];
  const files = fs.readdirSync(path.join(root, '.studio'), { recursive: true }).map((f) => path.join(root, '.studio', String(f))).filter((f) => fs.statSync(f).isFile());
  const text = [...outs.map((o) => JSON.stringify(o)), ...files.map((f) => fs.readFileSync(f, 'utf8'))].join('\n');
  assert.ok(!text.includes(canary));
});

const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function spawnCli(args) {
  const c = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  c.stdout.on('data', (d) => (out += d));
  return new Promise((resolve) => c.on('close', (code) => resolve({ code, json: JSON.parse(out.trim() || 'null') })));
}

test('review: recover started while a live apply is in "applying" reads the journal under the lock', async () => {
  const { root } = fresh('t-rec-live');
  const plan = createPlan(root, AUTH, INPUTS, generate);
  let child;
  const r = apply(root, plan, {
    onEvent: (l) => {
      if (l !== 'applying') return;
      child = spawnCli(['recover', '--root', root]);
      sleepMs(300); // recover starts and waits for the lock (500 ms) while this apply still holds it
    },
  });
  assert.equal(r.status, 'committed');
  const rec = await child;
  assert.equal(rec.code, 0, JSON.stringify(rec.json));
  assert.deepEqual(readJournals(root).map((j) => j.state), ['committed']);
  for (const c of plan.changes) assert.equal(hashFileOrNull(path.join(root, c.path)), c.postimageSha256);
  assert.equal(runCli(['plan', '--root', root, '--module', 'storage@1.0.0', '--inputs', '{"binding":"F"}']).code, 0);
});

test('review: recover leaves the staging of a live prepared apply alone', () => {
  const { root } = fresh('t-rec-prepared');
  const plan = createPlan(root, AUTH, INPUTS, generate);
  let rec;
  const r = apply(root, plan, {
    onEvent: (l) => {
      if (l === 'prepared') rec = runCli(['recover', '--root', root]); // synchronous; the apply holds no lock yet
    },
  });
  assert.equal(rec.code, 0, JSON.stringify(rec.json));
  assert.equal(rec.json.reports[0]?.status, 'owner-may-be-running');
  assert.equal(r.status, 'committed');
});

test('review: rollback keeps an IDE save that lands after classify (aside restore); the rename restore loses it', () => {
  for (const restore of ['aside', 'rename']) {
    const { root } = fresh(`t-rb-${restore}`);
    const plan = createPlan(root, AUTH, INPUTS, generate);
    const last = plan.changes.findIndex((c) => c.path === COMPOSITION);
    const pkg = path.join(root, 'package.json');
    const r = apply(root, plan, {
      restore,
      onEvent: (l) => {
        if (l === `before-commit-${last}`) fs.writeFileSync(path.join(root, COMPOSITION), 'user edit\n'); // forces a rollback
        if (l === 'rollback-classified') fs.writeFileSync(pkg, 'user save\n'); // in place, after classify()
      },
    });
    const kept = fs.readFileSync(pkg, 'utf8') === 'user save\n';
    assert.equal(fs.readFileSync(path.join(root, COMPOSITION), 'utf8'), 'user edit\n');
    if (restore === 'aside') {
      assert.equal(r.exitCode, 5, JSON.stringify(r));
      assert.ok(kept);
      assert.ok(r.classes.some((x) => x.path === 'package.json' && x.class === 'foreign-at-restore'));
    } else {
      assert.equal(r.exitCode, 3);
      assert.ok(!kept, 'the check-then-write restore overwrites the save');
    }
  }
});

test('review: path checks are case- and normalisation-insensitive', () => {
  const { root } = fresh('t-case');
  for (const bad of ['.DEV.VARS', '.Env', '.ENV.local', '.STUDIO/txn/x', '.Studio/apply.mutex', '.STUDIO/modules.lock.json', '.GIT/config', 'SRC/x.ts', 'Package.json', '.CLAUDE/skills/a/SKILL.md']) {
    assert.throws(() => validateTarget(root, bad), EngineError, bad);
  }
  validateTarget(root, '.studio/modules.lock.json');
  fs.writeFileSync(path.join(root, 'src', 'café.ts'), ''); // NFD name on disk
  assert.throws(() => validateTarget(root, 'src/café.ts'), EngineError);
  assert.throws(() => createPlan(root, AUTH, {}, (t) => t.readText('.DEV.VARS')), EngineError);
  assert.ok(isSandboxProtected('.CLAUDE/Skills/a/SKILL.md'));
  assert.ok(isSandboxProtected('.VSCode/settings.json'));
});
