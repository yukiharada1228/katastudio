#!/usr/bin/env node
// E32-12 measurements. `node phases.mjs <a|b|c|d|e|f|g|h|i|m|r|s|x|all>`; results go to results/<phase>.json
// (local paths redacted). See README.md and docs/spikes/E32-12.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createFixture, git, DB_PATH } from './lib/fixture.mjs';
import { createPlan, dryRunView } from './lib/plan.mjs';
import { apply, recover, readJournals, readLock } from './lib/apply.mjs';
import { treeFingerprint, contentState, sha256, hashFileOrNull, EngineError } from './lib/util.mjs';
import { generate, generateBulk, moduleRef, LOCK_PATH, COMPOSITION, ANCHOR } from './modules/registry.mjs';
import { workDir, runCli, runCliPair, Writer, saveResult, env, SPIKE, TMP, WORK } from './lib/harness.mjs';

const AUTH = { mod: 'auth@1.0.0', inputs: { provider: 'google' } };
// Project files as the user sees them: everything except .git and the engine's .studio directory, plus
// the module lock (.studio/modules.lock.json), which is a project file. Content and mode only.
const userFp = (root) => sha256(`${treeFingerprint(root, { exclude: (r) => r === '.git' || r === '.studio', withMtime: false }).digest}:${hashFileOrNull(path.join(root, LOCK_PATH))}`);
const planFor = (root, spec = AUTH) => {
  const [name, version] = spec.mod.split('@');
  return createPlan(root, moduleRef(name, version), spec.inputs, name === 'bulk' ? generateBulk : generate);
};
const tally = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] * 1000) / 1000 : null;
};

// One fixture per phase; copies are cheap (fs.cpSync) and keep the .git directory.
function template(name) {
  const d = workDir(`${name}-tpl`);
  createFixture(path.join(d, 'p'));
  return path.join(d, 'p');
}
function copyOf(tpl, name) {
  const d = workDir(name);
  const p = path.join(d, 'p');
  fs.cpSync(tpl, p, { recursive: true, verbatimSymlinks: true });
  return p;
}

// ------------------------------------------------------------------ a: AT01 dry-run changes nothing
function phaseA() {
  const root = template('a');
  const planOut = path.join(path.dirname(root), 'plan.json');
  const fp = () => ({
    tree: treeFingerprint(root).digest, // whole project incl. .git and the DB, with mtimes
    gitIndex: hashFileOrNull(path.join(root, '.git/index')),
    db: hashFileOrNull(path.join(root, DB_PATH)),
  });
  const before = fp();
  const runs = [
    ['plain', runCli(['plan', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs)])],
    ['with --out outside the project', runCli(['plan', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs), '--out', planOut])],
    ['under readonly-project.sb', runCli(['plan', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs)], { root, sandbox: 'readonly-project' })],
    ['under claude-like.sb, withSkill', runCli(['plan', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify({ ...AUTH.inputs, withSkill: true })], { root, sandbox: 'claude-like' })],
  ].map(([name, r]) => ({ name, exit: r.code, planDigest: r.json?.planDigest, changes: r.json?.changes?.length, diagnostics: r.json?.diagnostics }));
  const after = fp();
  // Same plan object twice gives the same digest (determinism), and apply consumes the plan file.
  const digests = new Set(runs.slice(0, 3).map((r) => r.planDigest));
  // Negative control: an apply does change the fingerprint; touching one file's mtime does too.
  const ctl = copyOf(root, 'a-ctl');
  const c0 = treeFingerprint(ctl).digest;
  const now = new Date();
  fs.utimesSync(path.join(ctl, 'src/registry.ts'), now, new Date(now.getTime() + 5000));
  const c1 = treeFingerprint(ctl).digest;
  const plan = JSON.parse(fs.readFileSync(planOut, 'utf8'));
  const applied = runCli(['apply', '--root', ctl, '--plan', planOut, '--digest', plan.planDigest]);
  const c2 = treeFingerprint(ctl).digest;
  return {
    before,
    after,
    unchanged: JSON.stringify(before) === JSON.stringify(after),
    runs,
    sameDigestAcrossRuns: digests.size === 1,
    negativeControl: { mtimeTouchDetected: c0 !== c1, applyExit: applied.code, applyDetected: c1 !== c2 },
  };
}

// ------------------------------------------------------------------ b: AT02 preimage conflict
async function phaseB() {
  const tpl = template('b');
  const writer = new Writer();
  await writer.next(); // ready
  const cases = [];
  const run = async (name, mutate, check) => {
    const root = copyOf(tpl, `b-${cases.length}`);
    const planOut = path.join(path.dirname(root), 'plan.json');
    const dr = runCli(['plan', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs), '--out', planOut]);
    const w = await mutate(root, planOut);
    const fpBefore = userFp(root);
    const r = runCli(['apply', '--root', root, '--plan', planOut, '--digest', w?.digest ?? dr.json.planDigest]);
    cases.push({
      name,
      writer: w?.writer,
      exit: r.code,
      status: r.json?.status,
      reason: r.json?.reason ?? r.json?.code,
      conflicts: r.json?.conflicts?.map((c) => ({ path: c.path, kind: c.kind })),
      userFilesUnchanged: userFp(root) === fpBefore,
      ...(check ? check(root) : {}),
      journal: readJournals(root).map((j) => j.state),
      lockLeft: readLock(root) !== null,
    });
  };
  const W = 'export default "user edit from the IDE";\n';
  await run('IDE in-place save of an update target (src/composition.ts)', async (root) => ({ writer: await writer.save(path.join(root, COMPOSITION), W) }), (root) => ({
    targetIsUserContent: fs.readFileSync(path.join(root, COMPOSITION), 'utf8') === W,
  }));
  await run('IDE atomic save (temp+rename) of package.json', async (root) => ({ writer: await writer.save(path.join(root, 'package.json'), '{"name":"user"}\n', { mode: 'atomic' }) }), (root) => ({
    targetIsUserContent: fs.readFileSync(path.join(root, 'package.json'), 'utf8') === '{"name":"user"}\n',
  }));
  await run('user creates a file the plan creates (src/adapters/auth/index.ts)', async (root) => {
    fs.mkdirSync(path.join(root, 'src/adapters/auth'), { recursive: true });
    return { writer: await writer.save(path.join(root, 'src/adapters/auth/index.ts'), W) };
  }, (root) => ({ targetIsUserContent: fs.readFileSync(path.join(root, 'src/adapters/auth/index.ts'), 'utf8') === W }));
  await run('user deletes an update target', async (root) => {
    fs.rmSync(path.join(root, COMPOSITION));
    return { writer: 'rm' };
  }, (root) => ({ targetStillAbsent: !fs.existsSync(path.join(root, COMPOSITION)) }));
  await run('plan file tampered (content changed, digest kept)', async (root, planOut) => {
    const p = JSON.parse(fs.readFileSync(planOut, 'utf8'));
    p.changes[0].contentBase64 = Buffer.from('tampered').toString('base64');
    fs.writeFileSync(planOut, JSON.stringify(p));
    return { writer: 'tamper' };
  });
  await run('wrong --digest (stale plan id)', async () => ({ writer: 'none', digest: 'f'.repeat(64) }));
  writer.close();
  return { cases };
}

// ------------------------------------------------------------------ c: race between apply and an IDE save
async function phaseC() {
  const focusedTrials = Number(process.env.C_TRIALS || 150);
  const uniformTrials = Math.ceil(focusedTrials / 3);
  const maxUs = Number(process.env.C_MAX_US || 400);
  const tpl = template('c');
  const writer = new Writer();
  await writer.next();
  const plan0 = planFor(tpl);
  const targetIdx = plan0.changes.findIndex((c) => c.path === COMPOSITION);
  const out = [];
  for (const [schedule, trials] of [
    ['focused', focusedTrials],
    ['uniform', uniformTrials],
  ]) {
    for (const strategy of ['rename', 'aside', 'tmpdir', 'git']) {
      for (const mode of ['inplace', 'atomic']) {
        const outcomes = [];
        const durations = [];
        const samples = {};
        for (let t = 0; t < trials; t++) {
          const root = copyOf(tpl, 'c');
          const plan = planFor(root);
          const signal = path.join(path.dirname(root), 'go');
          const W = `// user save ${t} ${mode}\n${fs.readFileSync(path.join(root, COMPOSITION), 'utf8')}// more\n`;
          // focused: fire right before the target file is committed, plus 0..maxUs.
          // uniform: fire when apply starts, plus 0..(typical apply duration).
          const delayUs = schedule === 'focused' ? Math.random() * maxUs : Math.random() * 60_000;
          writer.send({ path: path.join(root, COMPOSITION), content: W, mode, delayUs, signal });
          await writer.next(); // armed
          const fireOn = schedule === 'focused' ? (strategy === 'git' ? 'before-commit-git' : `before-commit-${targetIdx}`) : 'planned';
          const t0 = performance.now();
          const r = apply(root, plan, {
            strategy,
            onEvent: (l) => {
              if (l === fireOn) fs.writeFileSync(signal, '');
            },
          });
          durations.push(performance.now() - t0);
          if (!fs.existsSync(signal)) fs.writeFileSync(signal, ''); // release the writer if apply stopped early
          const w = await writer.next();
          const final = fs.readFileSync(path.join(root, COMPOSITION), 'utf8');
          const post = Buffer.from(plan.changes[targetIdx].contentBase64, 'base64').toString('utf8');
          let k;
          if (w.error) k = `writer-error:${w.error}`;
          else if (r.exitCode === 0 && final === post) k = 'LOST-USER-SAVE';
          else if (r.exitCode === 0 && final === W) k = 'ide-saved-after-commit';
          else if (r.exitCode === 3 && final === W) k = 'conflict-user-kept';
          else if (r.exitCode === 5) k = fs.readdirSync(path.join(root, '.studio/txn')).some((id) => {
            const b = path.join(root, '.studio/txn', id, 'backup');
            return fs.existsSync(b) && fs.readdirSync(b).some((f) => fs.readFileSync(path.join(b, f), 'utf8') === W);
          }) || final === W ? 'recovery-required-user-kept' : 'recovery-required-USER-MISSING';
          else k = `other:exit${r.exitCode}:${final === W ? 'W' : final === post ? 'P' : '?'}`;
          outcomes.push(k);
          if (!k.startsWith('conflict') && (samples[k] = samples[k] || []).length < 2) {
            samples[k].push({ exit: r.exitCode, reason: r.reason, conflict: r.conflicts?.[0] ?? r.conflict, classes: r.classes?.filter((x) => x.class !== 'applied'), final: final === W ? 'user' : final === post ? 'module' : 'other' });
          }
          fs.rmSync(path.dirname(root), { recursive: true, force: true });
        }
        out.push({ schedule, strategy, mode, trials: outcomes.length, outcomes: tally(outcomes), samples, applyMs: { p50: pct(durations, 50), p95: pct(durations, 95) } });
        process.stderr.write(`c ${schedule} ${strategy} ${mode} ${JSON.stringify(tally(outcomes))}\n`);
      }
    }
  }
  writer.close();
  return { focusedTrials, uniformTrials, maxUs, uniformMaxUs: 60_000, targetIndex: targetIdx, changes: plan0.changes.length, cells: out };
}

// ------------------------------------------------------------------ d: two concurrent applies
async function phaseD() {
  const trials = Number(process.env.D_TRIALS || 30);
  const tpl = template('d');
  const res = [];
  for (const kind of ['same plan twice', 'auth vs storage (both edit composition.ts and the module lock)', 'disjoint bulk plans (no shared file)']) {
    const rows = [];
    for (let t = 0; t < trials; t++) {
      const root = copyOf(tpl, 'd');
      let a = ['apply', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs)];
      let b = a;
      if (kind.startsWith('auth vs')) b = ['apply', '--root', root, '--module', 'storage@1.0.0', '--inputs', '{"binding":"FILES"}'];
      if (kind.startsWith('disjoint')) {
        a = ['apply', '--root', root, '--module', 'bulk@0', '--inputs', '{"count":20,"salt":"a","dir":"a"}'];
        b = ['apply', '--root', root, '--module', 'bulk@0', '--inputs', '{"count":20,"salt":"b","dir":"b"}'];
      }
      const [ra, rb] = await runCliPair(a, b);
      const codes = [ra.code, rb.code].sort().join('+');
      rows.push({ codes, reasons: [ra.json?.reason, rb.json?.reason].filter(Boolean).sort().join('+'), lockLeft: readLock(root) !== null, open: readJournals(root).filter((j) => !['committed', 'aborted'].includes(j.state)).length });
      fs.rmSync(path.dirname(root), { recursive: true, force: true });
    }
    res.push({ kind, trials, codes: tally(rows.map((r) => r.codes)), reasons: tally(rows.map((r) => r.reasons || '-')), lockLeft: rows.filter((r) => r.lockLeft).length, openJournals: rows.reduce((s, r) => s + r.open, 0) });
  }
  return { rows: res };
}

// ------------------------------------------------------------------ e: kill at each stage, then recover
async function phaseE() {
  const tpl = template('e');
  const planOut = path.join(path.dirname(tpl), 'plan.json');
  const plan = planFor(tpl);
  fs.writeFileSync(planOut, JSON.stringify(plan));
  const n = plan.changes.length;
  const pre = userFp(tpl);
  const postRoot = copyOf(tpl, 'e-post');
  apply(postRoot, plan);
  const post = userFp(postRoot);
  const labels = (strategy) => [
    'planned',
    'staged',
    'prepared',
    'locked',
    'applying',
    ...(strategy === 'git' ? ['before-commit-git', 'applied-all'] : plan.changes.flatMap((c, i) => [`before-commit-${i}`, ...(strategy === 'rename' || c.preimageSha256 === null ? [] : [`aside-${i}`]), `applied-${i}`])),
    'verifying',
    'committed',
  ];
  const rows = [];
  for (const strategy of ['aside', 'rename', 'git', 'tmpdir']) {
    for (const label of labels(strategy)) {
      const root = copyOf(tpl, 'e');
      const k = runCli(['apply', '--root', root, '--plan', planOut, '--digest', plan.planDigest, '--strategy', strategy], { env: { KILL_AT: label } });
      const afterKill = userFp(root);
      const journalAfterKill = readJournals(root).map((j) => j.state).join(',');
      const lockAfterKill = readLock(root) !== null;
      // A different operation must not run on top of a half-applied tree.
      const probe = copyOf(root, 'e-probe');
      const other = runCli(['apply', '--root', probe, '--module', 'storage@1.0.0', '--inputs', '{"binding":"FILES"}']);
      fs.rmSync(path.dirname(probe), { recursive: true, force: true });
      const rec = runCli(['recover', '--root', root]);
      const final = userFp(root);
      const rec2 = runCli(['recover', '--root', root]);
      const again = runCli(['apply', '--root', root, '--plan', planOut, '--digest', plan.planDigest, '--strategy', strategy]);
      rows.push({
        strategy,
        killAt: label,
        killed: k.signal,
        afterKill: afterKill === pre ? 'pre' : afterKill === post ? 'post' : 'MIXED',
        journalAfterKill,
        lockAfterKill,
        otherApplyExit: other.code,
        otherApplyReason: (other.json?.reason ?? other.json?.code),
        recoverExit: rec.code,
        recoverAction: rec.json?.reports?.map((x) => `${x.was}->${x.action}`).join(','),
        lockStolen: rec.json?.lock?.stolen ? rec.json.lock.stolen.pidState : null,
        final: final === pre ? 'pre' : final === post ? 'post' : 'MIXED',
        secondRecover: rec2.json?.status,
        reapplyExit: again.code,
        reapplyReason: (again.json?.reason ?? again.json?.code),
        leftovers: fs.existsSync(path.join(root, '.studio/txn')) ? fs.readdirSync(path.join(root, '.studio/txn')).flatMap((id) => fs.readdirSync(path.join(root, '.studio/txn', id)).filter((f) => f !== 'journal.json')) : [],
      });
      fs.rmSync(path.dirname(root), { recursive: true, force: true });
    }
  }
  // Foreign edits after a crash: recovery must not roll them back.
  const writer = new Writer();
  await writer.next();
  const foreign = [];
  const idxReadme = plan.changes.findIndex((c) => c.path === 'src/adapters/auth/README.md');
  const idxComp = plan.changes.findIndex((c) => c.path === COMPOSITION);
  for (const [killAt, rel, mode, desc] of [
    [`applied-${idxReadme}`, 'src/adapters/auth/README.md', 'inplace', 'IDE edits a file kata already created'],
    [`applied-${idxReadme}`, 'package.json', 'atomic', 'IDE edits a file kata already updated'],
    [`aside-${idxComp}`, COMPOSITION, 'atomic', 'IDE recreates a file kata had moved aside'],
    ['verifying', COMPOSITION, 'inplace', 'IDE edits after all replacements'],
  ]) {
    const root = copyOf(tpl, 'e-foreign');
    runCli(['apply', '--root', root, '--plan', planOut, '--digest', plan.planDigest], { env: { KILL_AT: killAt } });
    const W = `// foreign edit after crash (${desc})\n`;
    await writer.save(path.join(root, rel), W, { mode });
    const rec = runCli(['recover', '--root', root]);
    const rec2 = runCli(['recover', '--root', root]);
    const other = runCli(['apply', '--root', root, '--module', 'storage@1.0.0', '--inputs', '{"binding":"FILES"}']);
    foreign.push({
      desc,
      killAt,
      edited: rel,
      recoverExit: rec.code,
      status: rec.json?.status,
      classes: rec.json?.reports?.[0]?.classes,
      foreignContentKept: fs.readFileSync(path.join(root, rel), 'utf8') === W,
      secondRecoverExit: rec2.code,
      otherApplyExit: other.code,
      otherApplyReason: (other.json?.reason ?? other.json?.code),
    });
  }
  writer.close();
  return { changes: plan.changes.map((c) => `${c.op} ${c.path}`), rows, foreign };
}

// ------------------------------------------------------------------ f: stage-time failures leave the worktree alone
function phaseF() {
  const tpl = template('f');
  const cases = [];
  const check = (name, root, fn) => {
    const before = userFp(root);
    const r = fn();
    cases.push({ name, exit: r.code ?? r.exitCode, status: r.json?.status ?? r.status, reason: r.json?.reason ?? r.json?.code ?? r.reason, diagnostics: (r.json ?? r).diagnostics, error: (r.json ?? r).error, userFilesUnchanged: userFp(root) === before, journals: readJournals(root).map((j) => j.state) });
  };
  let root = copyOf(tpl, 'f');
  check('validation hook fails at stage (e.g. typecheck)', root, () => apply(root, planFor(root), { validate: () => [{ code: 'typecheck-failed' }] }));
  root = copyOf(tpl, 'f');
  const badPlan = createPlan(root, moduleRef('auth', '1.0.0'), {}, (tree) => tree.write('package.json', '{ not json'));
  check('postimage is invalid JSON', root, () => apply(root, badPlan));
  root = copyOf(tpl, 'f');
  const inputsSkill = JSON.stringify({ ...AUTH.inputs, withSkill: true });
  check('target under .claude/skills, claude-like.sb, with writability probe', root, () => runCli(['apply', '--root', root, '--module', AUTH.mod, '--inputs', inputsSkill], { root, sandbox: 'claude-like' }));
  root = copyOf(tpl, 'f');
  check('same, probe disabled (KATA_NO_PROBE=1): fails during commit, rolled back', root, () => runCli(['apply', '--root', root, '--module', AUTH.mod, '--inputs', inputsSkill], { root, sandbox: 'claude-like', env: { KATA_NO_PROBE: '1' } }));
  // path validation at plan time
  root = copyOf(tpl, 'f');
  fs.symlinkSync(path.join(WORK), path.join(root, 'src/linked'));
  for (const [name, target] of [
    ['secret file', '.dev.vars'],
    ['traversal', '../escape.txt'],
    ['absolute', '/tmp/x'],
    ['.git', '.git/hooks/post-checkout'],
    ['symlinked dir', 'src/linked/x.ts'],
    ['reserved name', 'src/con.ts'],
    ['engine state', '.studio/txn/x'],
  ]) {
    let res;
    try {
      createPlan(root, moduleRef('auth', '1.0.0'), {}, (tree) => tree.write(target, 'x'));
      res = { code: 0 };
    } catch (e) {
      res = e instanceof EngineError ? { code: e.exit, reason: e.details.reason } : { code: 1, reason: e.message };
    }
    cases.push({ name: `plan rejects ${name} (${target})`, exit: res.code, reason: res.reason });
  }
  try {
    createPlan(root, moduleRef('auth', '1.0.0'), {}, (tree) => {
      tree.write('src/Case.ts', 'a');
      tree.write('src/case.ts', 'b');
    });
    cases.push({ name: 'plan rejects case-insensitive collision', exit: 0 });
  } catch (e) {
    cases.push({ name: 'plan rejects case-insensitive collision', exit: e.exit, reason: e.code });
  }
  return { cases };
}

// ------------------------------------------------------------------ g: under the Claude-Code-like Seatbelt profile
async function phaseG() {
  const tpl = template('g');
  const rows = [];
  const post = (() => {
    const r = copyOf(tpl, 'g-post');
    apply(r, planFor(r));
    return userFp(r);
  })();
  for (const strategy of ['aside', 'rename', 'tmpdir', 'git']) {
    const root = copyOf(tpl, 'g');
    const r = runCli(['apply', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs), '--strategy', strategy], { root, sandbox: 'claude-like' });
    rows.push({ case: `apply, strategy ${strategy}`, exit: r.code, status: r.json?.status, reason: r.json?.reason ?? r.json?.code, error: r.json?.error ?? r.json?.message, result: userFp(root) === post ? 'post' : 'not-post', lockHeldMs: r.json?.lock?.heldMs });
  }
  // kill inside the sandbox, recover inside the sandbox: is the dead owner recognised?
  {
    const root = copyOf(tpl, 'g');
    const k = runCli(['apply', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs)], { root, sandbox: 'claude-like', env: { KILL_AT: 'applied-1' } });
    const owner = readLock(root);
    const rec = runCli(['recover', '--root', root], { root, sandbox: 'claude-like' });
    rows.push({ case: 'kill at applied-1 in sandbox, recover in sandbox (owner pid dead)', killed: k.signal, ownerPid: owner ? 'recorded' : null, recoverExit: rec.code, status: rec.json?.status, lockStolen: rec.json?.lock?.stolen?.pidState ?? null });
  }
  // lock held by a live process outside the sandbox
  for (const [aged, sandbox] of [
    [false, null],
    [true, null],
    [false, 'claude-like'],
    [true, 'claude-like'],
  ]) {
    const root = copyOf(tpl, 'g');
    const sleeper = (await import('node:child_process')).spawn('sleep', ['30']);
    fs.mkdirSync(path.join(root, '.studio'), { recursive: true });
    const lockPath = path.join(root, '.studio/apply.mutex');
    fs.writeFileSync(lockPath, JSON.stringify({ pid: sleeper.pid, opId: 'outside', acquiredAt: new Date().toISOString() }));
    if (aged) {
      const old = new Date(Date.now() - 120_000);
      fs.utimesSync(lockPath, old, old);
    }
    const r = runCli(['apply', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs), '--lock-wait-ms', '300'], { root, sandbox });
    sleeper.kill();
    rows.push({ case: `lock held by a live process outside${sandbox ? ', apply inside claude-like.sb' : ', apply unsandboxed'}, lock age ${aged ? '120 s' : '0 s'}`, exit: r.code, status: r.json?.status, reason: r.json?.reason, lockStolen: r.json?.lock?.stolen?.pidState ?? null });
  }
  // dead pid seen from inside the sandbox
  {
    const root = copyOf(tpl, 'g');
    const dead = spawnSync('sh', ['-c', 'echo $$']).stdout.toString().trim();
    fs.mkdirSync(path.join(root, '.studio'), { recursive: true });
    fs.writeFileSync(path.join(root, '.studio/apply.mutex'), JSON.stringify({ pid: Number(dead), opId: 'dead', acquiredAt: new Date().toISOString() }));
    const r = runCli(['apply', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs), '--lock-wait-ms', '300'], { root, sandbox: 'claude-like' });
    rows.push({ case: 'lock left by an exited process, apply inside claude-like.sb', exit: r.code, status: r.json?.status, lockStolen: r.json?.lock?.stolen?.pidState ?? null });
  }
  // what the module engine may write: .git objects (git strategy) and the module lock under .studio
  {
    const root = copyOf(tpl, 'g');
    const r = spawnSync('sandbox-exec', ['-f', path.join(SPIKE, 'sandbox/claude-like.sb'), '-D', `PROJECT=${root}`, '-D', `TMPDIR=${TMP}`, 'sh', path.join(SPIKE, 'sandbox/probe.sh'), root, TMP, WORK, String(process.pid)], { encoding: 'utf8' });
    rows.push({ case: 'profile self-check (sandbox/probe.sh)', lines: r.stdout.trim().split('\n') });
  }
  return { profile: 'sandbox/claude-like.sb (mimic, not Claude Code)', rows };
}

// ------------------------------------------------------------------ h: staging strategies, timings and watcher noise
async function phaseH() {
  const reps = Number(process.env.H_REPS || 3);
  const tpl = template('h');
  const rows = [];
  for (const count of [10, 100, 1000]) {
    for (const strategy of ['aside', 'rename', 'tmpdir', 'git']) {
      const totals = [];
      const held = [];
      const staged = [];
      let events = null;
      let gitObjects = null;
      let indexSame = null;
      for (let r = 0; r < reps; r++) {
        const root = copyOf(tpl, 'h');
        const plan = planFor(root, { mod: 'bulk@0', inputs: { count, salt: `r${r}` } });
        const objBefore = countFiles(path.join(root, '.git/objects'));
        const idxBefore = hashFileOrNull(path.join(root, '.git/index'));
        const seen = [];
        const w = fs.watch(root, { recursive: true }, (_e, f) => seen.push(String(f)));
        const t0 = performance.now();
        const res = apply(root, plan, { strategy });
        totals.push(performance.now() - t0);
        await new Promise((r2) => setTimeout(r2, 300));
        w.close();
        if (res.exitCode !== 0) throw new Error(`h: ${strategy} failed ${JSON.stringify(res)}`);
        held.push(res.lock.heldMs);
        staged.push(res.timings.staged);
        if (r === 0) {
          events = { total: seen.length, underStudio: seen.filter((f) => f.startsWith('.studio')).length, underSrc: seen.filter((f) => f.startsWith('src')).length, underGit: seen.filter((f) => f.startsWith('.git')).length };
          gitObjects = countFiles(path.join(root, '.git/objects')) - objBefore;
          indexSame = hashFileOrNull(path.join(root, '.git/index')) === idxBefore;
        }
        fs.rmSync(path.dirname(root), { recursive: true, force: true });
      }
      rows.push({ count, strategy, totalMs: { p50: pct(totals, 50), max: pct(totals, 100) }, stageMs: pct(staged, 50), lockHeldMs: { p50: pct(held, 50), max: pct(held, 100) }, watcherEvents: events, gitObjectsAdded: gitObjects, gitIndexUnchanged: indexSame });
      process.stderr.write(`h ${count} ${strategy} ${pct(totals, 50)}ms\n`);
    }
  }
  return { reps, rows };
}
function countFiles(d) {
  let n = 0;
  for (const e of fs.readdirSync(d, { withFileTypes: true, recursive: true })) if (e.isFile()) n++;
  return n;
}

// ------------------------------------------------------------------ m: how long a target is absent with the "aside" commit
function phaseM() {
  const tpl = template('m');
  const idx = planFor(tpl).changes.findIndex((c) => c.path === COMPOSITION);
  const gaps = [];
  let absentSeen = 0;
  for (let t = 0; t < 200; t++) {
    const root = copyOf(tpl, 'm');
    let t0 = 0;
    apply(root, planFor(root), {
      onEvent: (l) => {
        if (l === `aside-${idx}`) {
          t0 = performance.now();
          if (!fs.existsSync(path.join(root, COMPOSITION))) absentSeen++;
        }
        if (l === `applied-${idx}`) gaps.push((performance.now() - t0) * 1000);
      },
    });
    fs.rmSync(path.dirname(root), { recursive: true, force: true });
  }
  return { runs: gaps.length, targetAbsentAtAsidePoint: absentSeen, gapUs: { p50: pct(gaps, 50), p95: pct(gaps, 95), max: pct(gaps, 100) }, note: 'gap = from the moment the file was moved aside to the moment the postimage was linked in (includes hashing the moved file)' };
}

// ------------------------------------------------------------------ x: tmpdir staging across volumes (hdiutil image)
function phaseX() {
  const d = workDir('x');
  const img = path.join(d, 'vol.dmg');
  const mnt = path.join(d, 'mnt');
  fs.mkdirSync(mnt);
  const sh = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });
  const c = sh('hdiutil', ['create', '-size', '16m', '-fs', 'APFS', '-volname', 'e3212', '-quiet', img]);
  const a = sh('hdiutil', ['attach', img, '-mountpoint', mnt, '-nobrowse', '-quiet']);
  const out = { create: c.status, attach: a.status };
  try {
    if (a.status !== 0) return { ...out, stderr: a.stderr.trim() };
    const root = copyOf(template('x'), 'x');
    const plan = planFor(root);
    const devProject = fs.statSync(root).dev;
    const devStage = fs.statSync(mnt).dev;
    const t0 = performance.now();
    process.env.KATA_STAGE_TMP = mnt;
    const r = apply(root, plan, { strategy: 'tmpdir' });
    delete process.env.KATA_STAGE_TMP;
    out.sameDevice = devProject === devStage;
    out.exit = r.exitCode;
    out.ms = Math.round(performance.now() - t0);
    out.renameAcrossVolumes = (() => {
      const f = path.join(mnt, 'probe');
      fs.writeFileSync(f, 'x');
      try {
        fs.renameSync(f, path.join(root, 'probe'));
        return 'ok';
      } catch (e) {
        return e.code;
      } finally {
        fs.rmSync(f, { force: true });
        fs.rmSync(path.join(root, 'probe'), { force: true });
      }
    })();
    out.linkAcrossVolumes = (() => {
      const f = path.join(mnt, 'probe2');
      fs.writeFileSync(f, 'x');
      try {
        fs.linkSync(f, path.join(root, 'probe2'));
        return 'ok';
      } catch (e) {
        return e.code;
      } finally {
        fs.rmSync(f, { force: true });
      }
    })();
  } finally {
    out.detach = sh('hdiutil', ['detach', mnt, '-quiet']).status;
    fs.rmSync(d, { recursive: true, force: true });
  }
  return out;
}

// ------------------------------------------------------------------ i: what the module lock needs for P1 3-way update
function phaseI() {
  const root = copyOf(template('i'), 'i');
  const res = {};
  const authPlan = planFor(root);
  apply(root, authPlan);
  const lock1 = JSON.parse(fs.readFileSync(path.join(root, LOCK_PATH), 'utf8'));
  const authEntry = lock1.modules.find((m) => m.name === 'auth');
  // user edits a module-owned file, then installs another module that also edits composition.ts
  const userLine = '\n// user: also accept API keys\nexport const allowApiKeys = true;\n';
  fs.appendFileSync(path.join(root, 'src/adapters/auth/index.ts'), userLine);
  apply(root, planFor(root, { mod: 'storage@1.0.0', inputs: { binding: 'FILES' } }));
  const lock2 = JSON.parse(fs.readFileSync(path.join(root, LOCK_PATH), 'utf8'));

  // 1) module-owned file: regenerate base from (registry commit, module version, generator, inputs)
  const base = renderOwned('1.0.0', authEntry.inputs);
  res.ownedFile = {
    path: 'src/adapters/auth/index.ts',
    baseRegeneratedMatchesLock: sha256(Buffer.from(base)) === authEntry.files.find((f) => f.path === 'src/adapters/auth/index.ts').postimageSha256,
  };
  const ours = fs.readFileSync(path.join(root, 'src/adapters/auth/index.ts'), 'utf8');
  const theirs = renderOwned('1.1.0', authEntry.inputs);
  const merged = merge3(path.dirname(root), ours, base, theirs);
  res.ownedFile.mergeExit = merged.code;
  res.ownedFile.mergedKeepsUserLine = merged.text.includes('allowApiKeys');
  res.ownedFile.mergedHasNewVersion = merged.text.includes('length >= 16');

  // 2) the same without inputs in the lock: base cannot be regenerated (different provider)
  res.ownedFileWithoutInputs = { baseMatches: sha256(Buffer.from(renderOwned('1.0.0', { provider: 'github' }))) === sha256(Buffer.from(base)) };

  // 3) shared file composition.ts after two modules: whole-file base is not reproducible from auth's
  //    provenance alone; the structured edit (anchor + payload + seq) is.
  const comp = fs.readFileSync(path.join(root, COMPOSITION), 'utf8');
  const authEdit = authEntry.integrationEdits[0];
  res.sharedFile = {
    path: COMPOSITION,
    modulesEditingIt: lock2.modules.filter((m) => m.integrationEdits.some((e) => e.path === COMPOSITION)).map((m) => `${m.name}#${m.installSeq}`),
    wholeFileHashAtAuthInstallEqualsNow: sha256(Buffer.from(comp)) === authPlan.changes.find((c) => c.path === COMPOSITION).postimageSha256,
    editPayloadFoundByHash: comp.split('\n').some((l) => sha256(Buffer.from(l)) === authEdit.payloadSha256),
    anchorStillPresent: comp.includes(ANCHOR),
  };
  // 4) regenerating a shared file's pre-install content from git needs a clean tree at plan time
  const root2 = copyOf(template('i2'), 'i2');
  fs.appendFileSync(path.join(root2, COMPOSITION), '// uncommitted user edit before kata add\n');
  const p2 = planFor(root2);
  const fromGit = execFileSync('git', ['-C', root2, 'show', `${p2.baseRevision}:${COMPOSITION}`]);
  res.baseFromGitRevision = {
    worktreeDirtyAtPlan: true,
    gitShowMatchesPreimage: sha256(fromGit) === p2.changes.find((c) => c.path === COMPOSITION).preimageSha256,
  };
  res.lockEntryExample = authEntry;
  return res;
}
function renderOwned(version, inputs) {
  // Same template the generator uses, rendered on an empty virtual tree.
  let content = null;
  const fake = { write: (p, c) => p === 'src/adapters/auth/index.ts' && (content = c), readText: (p) => (p === COMPOSITION ? `${ANCHOR}\n` : p === 'package.json' ? '{}' : null), read: () => null };
  generate(fake, inputs, moduleRef('auth', version));
  return content;
}
function merge3(dir, ours, base, theirs) {
  const f = (n, t) => {
    const p = path.join(dir, n);
    fs.writeFileSync(p, t);
    return p;
  };
  const r = spawnSync('git', ['merge-file', '-p', f('ours', ours), f('base', base), f('theirs', theirs)], { encoding: 'utf8' });
  return { code: r.status, text: r.stdout };
}

// ------------------------------------------------------------------ s: secrets and personal data stay out of outputs
function phaseS() {
  const d = workDir('s');
  const root = path.join(d, 'p');
  const { canary } = createFixture(root);
  const outputs = [];
  const planOut = path.join(d, 'plan.json');
  outputs.push(JSON.stringify(runCli(['plan', '--root', root, '--module', AUTH.mod, '--inputs', JSON.stringify(AUTH.inputs), '--out', planOut])));
  const digest = JSON.parse(fs.readFileSync(planOut, 'utf8')).planDigest;
  outputs.push(JSON.stringify(runCli(['apply', '--root', root, '--plan', planOut, '--digest', digest], { env: { KILL_AT: 'applied-2' } })));
  outputs.push(JSON.stringify(runCli(['recover', '--root', root])));
  outputs.push(JSON.stringify(runCli(['apply', '--root', root, '--plan', planOut, '--digest', digest])));
  outputs.push(JSON.stringify(runCli(['inspect', '--root', root])));
  outputs.push(fs.readFileSync(planOut, 'utf8'));
  let secretTarget;
  try {
    createPlan(root, moduleRef('auth', '1.0.0'), {}, (tree) => tree.write('.dev.vars', 'X=1'));
  } catch (e) {
    secretTarget = e.details?.reason;
  }
  const engineFiles = fs.readdirSync(path.join(root, '.studio'), { recursive: true }).map((f) => path.join(root, '.studio', String(f))).filter((f) => fs.statSync(f).isFile());
  const scanned = [...outputs, ...engineFiles.map((f) => fs.readFileSync(f, 'utf8'))];
  const hits = scanned.filter((t) => t.includes(canary)).length;
  const resultFiles = fs.readdirSync(path.join(SPIKE, 'results')).filter((f) => f.endsWith('.json') && f !== 's-secrets.json');
  const resultHits = resultFiles.filter((f) => /E3212_CANARY_|@(?!example\.invalid)[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(fs.readFileSync(path.join(SPIKE, 'results', f), 'utf8')));
  return { canaryPrefix: 'E3212_CANARY_', scannedOutputs: outputs.length, scannedEngineFiles: engineFiles.length, canaryHits: hits, secretTargetRejected: secretTarget, resultFilesScanned: resultFiles.length, resultFilesWithCanaryOrEmail: resultHits };
}

// ------------------------------------------------------------------ r: race between a rollback and an IDE save
// (review finding) A conflict on the last file (composition.ts, written in-process just before its
// commit) makes apply roll back the four files it already replaced. The separate writer process saves
// to one of those four files, fired when rollback has classified the files (+0..maxUs). Compares the
// original check-then-write restore (`rename`) with the move-aside + verify + no-clobber restore (`aside`).
async function phaseR() {
  const trials = Number(process.env.R_TRIALS || 160);
  const maxUs = Number(process.env.R_MAX_US || 1500);
  const tpl = template('r');
  const writer = new Writer();
  await writer.next();
  const plan0 = planFor(tpl);
  const last = plan0.changes.findIndex((c) => c.path === COMPOSITION);
  const others = plan0.changes.map((c, i) => i).filter((i) => i !== last);
  const out = [];
  for (const restore of ['rename', 'aside']) {
    for (const mode of ['inplace', 'atomic']) {
      const outcomes = [];
      const perFile = {};
      const exits = [];
      const rbUs = [];
      for (let t = 0; t < trials; t++) {
        const root = copyOf(tpl, 'r');
        const plan = planFor(root);
        const idx = others[t % others.length];
        const rel = plan.changes[idx].path;
        const signal = path.join(path.dirname(root), 'go');
        const W = `// user save ${t} ${mode}\n`;
        writer.send({ path: path.join(root, rel), content: W, mode, delayUs: Math.random() * maxUs, signal });
        await writer.next(); // armed
        let tRb = 0;
        const r = apply(root, plan, {
          restore,
          onEvent: (l) => {
            if (l === `before-commit-${last}`) fs.writeFileSync(path.join(root, COMPOSITION), `// user edit ${t}\n`);
            if (l === 'rollback-classified') {
              fs.writeFileSync(signal, '');
              tRb = performance.now();
            }
          },
        });
        if (tRb) rbUs.push((performance.now() - tRb) * 1000);
        if (!fs.existsSync(signal)) fs.writeFileSync(signal, '');
        const w = await writer.next();
        exits.push(r.exitCode);
        const final = hashFileOrNull(path.join(root, rel)) === sha256(W);
        const txn = path.join(root, '.studio/txn');
        const inTxn = fs.existsSync(txn) && fs.readdirSync(txn, { recursive: true }).some((f) => {
          const p = path.join(txn, String(f));
          return fs.statSync(p).isFile() && fs.readFileSync(p, 'utf8') === W;
        });
        let k;
        if (w.error) k = `writer-error:${w.error}`;
        else if (final) k = r.exitCode === 5 ? 'recovery-required-user-kept' : 'user-kept';
        else if (inTxn) k = 'recovery-required-user-kept-in-txn';
        else k = `LOST-USER-SAVE:exit${r.exitCode}`;
        outcomes.push(k);
        const pf = (perFile[rel] = perFile[rel] || {});
        pf[k] = (pf[k] || 0) + 1;
        fs.rmSync(path.dirname(root), { recursive: true, force: true });
      }
      out.push({ restore, mode, trials, outcomes: tally(outcomes), exits: tally(exits.map(String)), perFile, classifiedToReturnUs: { p50: pct(rbUs, 50), p95: pct(rbUs, 95) } });
      process.stderr.write(`r ${restore} ${mode} ${JSON.stringify(tally(outcomes))}\n`);
    }
  }
  writer.close();
  return { trials, maxUs, conflictOn: COMPOSITION, racedFiles: others.map((i) => plan0.changes[i].path), cells: out };
}

const PHASES = { a: phaseA, b: phaseB, c: phaseC, d: phaseD, e: phaseE, f: phaseF, g: phaseG, h: phaseH, x: phaseX, m: phaseM, i: phaseI, s: phaseS, r: phaseR };
const NAMES = { a: 'a-dry-run-no-change', b: 'b-preimage-conflict', c: 'c-ide-save-race', d: 'd-concurrent-apply', e: 'e-kill-recover', f: 'f-stage-failure', g: 'g-sandbox', h: 'h-staging-strategies', x: 'x-cross-volume', m: 'm-missing-window', i: 'i-lock-3way', s: 's-secrets', r: 'r-rollback-race' };
const which = process.argv[2] === 'all' ? Object.keys(PHASES) : process.argv.slice(2);
for (const k of which) {
  const t0 = Date.now();
  const r = await PHASES[k]();
  const file = saveResult(NAMES[k], { phase: NAMES[k], env: env(), seconds: Math.round((Date.now() - t0) / 100) / 10, result: r });
  process.stderr.write(`${k}: ${path.relative(SPIKE, file)} (${Math.round((Date.now() - t0) / 1000)} s)\n`);
}
void dryRunView;
void contentState;
void git;
void recover;
