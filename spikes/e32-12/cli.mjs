#!/usr/bin/env node
// Spike CLI: `node cli.mjs <plan|apply|recover|inspect> --root <dir> ...`. stdout carries JSON only.
// Exit codes (design doc §22.2 proposal): 0 ok, 2 input, 3 conflict/busy, 4 verification failed, 5 recovery required.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { createPlan, dryRunView } from './lib/plan.mjs';
import { apply, recover, readJournals, readLock, pendingJournals } from './lib/apply.mjs';
import { EngineError, EXIT } from './lib/util.mjs';
import { generate, generateBulk, moduleRef } from './modules/registry.mjs';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    root: { type: 'string' },
    module: { type: 'string' },
    inputs: { type: 'string', default: '{}' },
    out: { type: 'string' },
    plan: { type: 'string' },
    digest: { type: 'string' },
    strategy: { type: 'string', default: 'aside' },
    'lock-wait-ms': { type: 'string', default: '2000' },
    'stale-ms': { type: 'string', default: '60000' },
  },
});

const out = (obj, code) => {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
  process.exitCode = code;
};

function makePlan() {
  const [name, version] = values.module.split('@');
  const inputs = JSON.parse(values.inputs);
  const mod = moduleRef(name, version);
  return createPlan(values.root, mod, inputs, name === 'bulk' ? generateBulk : generate);
}

try {
  if (!values.root) throw new EngineError('usage', EXIT.input, '--root is required');
  const cmd = positionals[0];
  if (cmd === 'plan' || cmd === 'apply') {
    // Read-only check: a crashed or stopped operation may have left the tree half-applied.
    const pending = pendingJournals(values.root);
    if (pending.length) {
      throw new EngineError('recovery-pending', EXIT.recovery, 'an earlier operation did not finish; run recover', { pending: pending.map((o) => ({ opId: o.opId, state: o.state })) });
    }
  }
  if (cmd === 'plan') {
    const plan = makePlan();
    if (values.out) fs.writeFileSync(values.out, JSON.stringify(plan)); // plan file goes outside the project
    out(dryRunView(plan), EXIT.ok);
  } else if (cmd === 'apply') {
    const plan = values.plan ? JSON.parse(fs.readFileSync(values.plan, 'utf8')) : makePlan();
    const r = apply(values.root, plan, {
      expectedDigest: values.digest,
      strategy: values.strategy,
      lockWaitMs: Number(values['lock-wait-ms']),
      staleMs: Number(values['stale-ms']),
    });
    out(r, r.exitCode);
  } else if (cmd === 'recover') {
    const r = recover(values.root, { staleMs: Number(values['stale-ms']) });
    out(r, r.exitCode);
  } else if (cmd === 'inspect') {
    out({ schemaVersion: 1, status: 'ok', lock: readLock(values.root), journals: readJournals(values.root).map((j) => ({ opId: j.opId, state: j.state })) }, EXIT.ok);
  } else throw new EngineError('usage', EXIT.input, `unknown command ${cmd}`);
} catch (e) {
  if (e instanceof EngineError) out({ schemaVersion: 1, status: 'error', code: e.code, message: e.message, details: e.details }, e.exit);
  else {
    out({ schemaVersion: 1, status: 'error', code: 'internal', message: String(e?.code || e?.message) }, 1);
  }
}
