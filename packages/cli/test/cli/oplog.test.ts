// E37-06: the kata operation log (src/oplog.ts, ADR-030).
// AT01 one line per command with operationId, command, exit code and time; AT02 no canary secret in the log;
// AT03 rotation keeps the log under its size limit; AT04 the invoker (hook, Claude Code, terminal) is recorded.
// Test plan: normal (dry-run and apply get different operationIds), edge (concurrent writers do not corrupt lines),
// failure (a log that cannot be written leaves the result unchanged and warns on stderr), security (canaries,
// personal details, permissions 0600/0700, symlinks, no network).
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  appendOperation,
  defaultSafeValues,
  detectInvoker,
  OPLOG_DIR,
  OPLOG_FILE,
  OPLOG_MAX_BYTES,
  OPLOG_ROTATED_FILE,
  OperationRecordSchema,
  readRecentOperations,
  redactArgs,
  REDACTED,
  scrubSecrets,
  UNKNOWN_OPTION,
  type OperationRecord,
} from '../../src/oplog.ts';
import { CANARY } from '../helpers.ts';
import { buildRegistry, kata, makeProject, tempDir } from './helpers.ts';

const registry = buildRegistry(tempDir('oplog-registry'));
const PACKAGE = fileURLToPath(new URL('../../', import.meta.url));
const BIN = join(PACKAGE, 'src', 'bin.ts');
// src/bin.ts runs from source: `--conditions=source` resolves the workspace dependency @katastudio/module-engine
// (E32-02) to its TypeScript source, as in bin.test.ts; the published package runs dist/ without it.
const FROM_SOURCE = '--conditions=source';
const OPLOG_MODULE = pathToFileURL(join(PACKAGE, 'src', 'oplog.ts')).href;

const logPath = (project: string, file = OPLOG_FILE) => join(project, ...OPLOG_DIR.split('/'), file);

function readLog(project: string, file = OPLOG_FILE): OperationRecord[] {
  if (!existsSync(logPath(project, file))) return [];
  return readFileSync(logPath(project, file), 'utf8')
    .split('\n')
    .filter((l) => l !== '')
    .map((l) => OperationRecordSchema.parse(JSON.parse(l)));
}

/** Everything under .studio/logs, concatenated. */
function allLogText(project: string): string {
  const dir = join(project, ...OPLOG_DIR.split('/'));
  return existsSync(dir) ? readdirSync(dir).map((n) => readFileSync(join(dir, n), 'utf8')).join('\n') : '';
}

/** The parent's environment without Claude Code's, Anthropic's and kata's own markers, for child processes. */
function cleanEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env))
    if (v !== undefined && !/^(?:ANTHROPIC_|CLAUDE)/i.test(k) && k !== 'KATA_INVOKER') env[k] = v;
  return { ...env, ...extra };
}

function record(overrides: Partial<OperationRecord> = {}): OperationRecord {
  return {
    v: 1,
    ts: '2026-12-10T00:00:00.000Z',
    operationId: 'op-00000000',
    command: 'list',
    args: ['list', '--json'],
    status: 'ok',
    exitCode: 0,
    dryRun: false,
    planDigest: null,
    durationMs: 3,
    invoker: { kind: 'non-interactive', tty: false, claudeSessionId: null },
    ...overrides,
  };
}

describe('AT01: every kata command appends one line', () => {
  it('list, search, a command this version does not implement and an input error each add one record', async () => {
    const project = makeProject(tempDir('oplog-at01'));
    const cases: [string[], number, string][] = [
      [['list', '--json'], 0, 'list'],
      [['search', 'auth'], 0, 'search'],
      [['add', 'auth', '--dry-run', '--json'], 2, 'add'],
      [['list', '--nope'], 2, 'list'],
    ];
    for (const [i, [argv, code, command]] of cases.entries()) {
      const before = Date.now();
      const r = await kata(argv, { cwd: project, registry, randomOperationId: true, env: {} });
      expect(r.code).toBe(code);
      const log = readLog(project);
      expect(log).toHaveLength(i + 1);
      const last = log.at(-1)!;
      expect(last.command).toBe(command);
      expect(last.exitCode).toBe(code);
      expect(last.operationId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
      expect(Date.parse(last.ts)).toBeGreaterThanOrEqual(before - 1000);
      expect(Date.parse(last.ts)).toBeLessThanOrEqual(Date.now());
      if (argv.includes('--json')) expect(JSON.parse(r.stdout)).toMatchObject({ operationId: last.operationId, exitCode: code });
    }
    expect(readLog(project).map((r) => r.args)).toEqual([['list', '--json'], ['search', 'auth'], ['add', 'auth', '--dry-run', '--json'], ['list', UNKNOWN_OPTION]]);
  });

  it('help, an unknown command name and a command outside a project write no log', async () => {
    const project = makeProject(tempDir('oplog-nolog'));
    for (const argv of [['--help'], ['list', '--help'], ['frobnicate']]) await kata(argv, { cwd: project, registry, env: {} });
    expect(existsSync(join(project, '.studio'))).toBe(false);
    const outside = tempDir('oplog-outside');
    expect((await kata(['list', '--json'], { cwd: outside, registry, env: {} })).code).toBe(2);
    expect(readdirSync(outside)).toEqual([]);
  });

  it('the real executable appends the same record as its --json output', () => {
    const project = makeProject(tempDir('oplog-bin'));
    const r = spawnSync(process.execPath, [FROM_SOURCE, BIN, 'list', '--json'], { cwd: project, encoding: 'utf8', timeout: 30_000, env: cleanEnv() });
    expect(r.status).toBe(0);
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout) as { operationId: string };
    expect(readLog(project)).toMatchObject([{ operationId: out.operationId, command: 'list', exitCode: 0, status: 'ok', invoker: { kind: 'non-interactive', tty: false } }]);
  });
});

describe('test plan normal: dry-run and apply are separate operations', () => {
  it('two runs of the same command line get different operationIds; dryRun and planDigest are recorded as output', async () => {
    const project = makeProject(tempDir('oplog-ids'));
    await kata(['add', 'auth', '--dry-run'], { cwd: project, registry, randomOperationId: true, env: {} });
    await kata(['add', 'auth'], { cwd: project, registry, randomOperationId: true, env: {} });
    const [dry, apply] = readLog(project);
    expect(dry!.operationId).not.toBe(apply!.operationId);
    // kata add --dry-run (E32-02) reports dryRun true; this project has no module lock, so the plan is refused
    // (incompatible, no planDigest). Applying is not available yet (invalid-input, dryRun false).
    expect([dry!.command, dry!.status, dry!.dryRun, dry!.planDigest]).toEqual(['add', 'incompatible', true, null]);
    expect([apply!.command, apply!.status, apply!.dryRun, apply!.planDigest]).toEqual(['add', 'invalid-input', false, null]);
    // The record keeps what the output reported; a planning command's record carries its dryRun and planDigest.
    const digest = 'a'.repeat(64);
    const root = tempDir('oplog-plan');
    expect(appendOperation(root, record({ command: 'add', status: 'planned', dryRun: true, planDigest: digest, operationId: 'op-dry-0001' })).ok).toBe(true);
    expect(appendOperation(root, record({ command: 'add', status: 'ok', dryRun: false, planDigest: digest, operationId: 'op-apply-001' })).ok).toBe(true);
    expect(readLog(root).map((r) => [r.operationId, r.dryRun, r.planDigest])).toEqual([
      ['op-dry-0001', true, digest],
      ['op-apply-001', false, digest],
    ]);
  });
});

describe('AT02 / security: no canary secret or personal detail in the log', () => {
  it('secrets in arguments and environment variables never reach the log, stdout or stderr', async () => {
    const project = makeProject(tempDir('oplog-canary'));
    const env = {
      GITHUB_TOKEN: CANARY,
      MY_SERVICE_API_KEY: `${CANARY}-key`,
      DATABASE_URL: `postgres://admin:${CANARY}@db.invalid/app`,
      KATA_TEST_CANARY: CANARY,
    };
    // Hex-shaped canaries: classic GitHub tokens, many API keys and HMAC secrets are 40 or 64 hex characters, the
    // same shape as a Git commit or SHA-256 digest.
    const hex40 = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
    const hex64 = `${'f0e1d2c3b4a59687'.repeat(4)}`;
    const argvs = [
      ['search', CANARY],
      ['search', hex40],
      ['search', '--token', hex40],
      ['list', '--api-key', hex64],
      ['list', `--api-key=${hex64}`],
      ['add', '--dry-run', hex64],
      ['search', `${CANARY}-key`],
      ['list', `--token=${CANARY}`],
      ['list', '--token', CANARY],
      ['search', `https://user:${CANARY}@example.invalid/repo.git`],
      ['search', `ghp_${CANARY.replaceAll('-', '')}`],
      ['search', `sk-ant-${CANARY}`],
      ['search', `API_KEY=${CANARY}`],
      ['add', 'auth', `--secret=${CANARY}`, '--json'],
      ['search', '--', CANARY],
      ['search', project],
      ['search', join(homedir(), 'private', 'notes.txt')],
    ];
    for (const argv of argvs) {
      const r = await kata(argv, { cwd: project, registry, env });
      // stdout may echo a query the user typed (E32-05's contract); the log and the warnings never do.
      expect(r.stderr).not.toContain(CANARY);
    }
    const text = allLogText(project);
    expect(readLog(project)).toHaveLength(argvs.length);
    expect(text).not.toContain(CANARY);
    expect(text).not.toContain(CANARY.replaceAll('-', ''));
    expect(text).not.toContain(hex40);
    expect(text).not.toContain(hex64);
    expect(text).not.toContain(project);
    expect(text).not.toContain(homedir());
    // Environment variable names and values are not recorded at all.
    for (const name of Object.keys(env)) expect(text).not.toContain(name);
    expect(text).not.toContain('db.invalid');
    expect(text).not.toContain('example.invalid');
  });

  it('redactArgs keeps declared option names, command and module names, and digests only as digest-typed option values', () => {
    const spec = {
      options: {
        json: { type: 'boolean' as const },
        help: { type: 'boolean' as const, short: 'h' },
        'dry-run': { type: 'boolean' as const },
        name: { type: 'string' as const },
        'plan-digest': { type: 'string' as const, valueKind: 'digest' as const },
      },
      safeValues: defaultSafeValues(),
    };
    const sha = 'b'.repeat(64);
    const commit = 'c'.repeat(40);
    // A hex string is not kept as a positional, after a string option that is not digest-typed, or after an unknown option.
    expect(redactArgs(['add', 'auth', '--dry-run', '--json', '-h', sha], spec, {})).toEqual(['add', 'auth', '--dry-run', '--json', '-h', REDACTED]);
    expect(redactArgs(['search', commit], spec, {})).toEqual(['search', REDACTED]);
    expect(redactArgs(['generate', '--name', sha, `--name=${commit}`], spec, {})).toEqual(['generate', '--name', REDACTED, '--name=[redacted]']);
    expect(redactArgs(['search', '--token', commit], spec, {})).toEqual(['search', UNKNOWN_OPTION, REDACTED]);
    expect(redactArgs(['list', '--api-key', sha, '--json'], spec, {})).toEqual(['list', UNKNOWN_OPTION, REDACTED, '--json']);
    // The token after an unknown option is redacted even when it is otherwise safe; a following option is still parsed.
    expect(redactArgs(['add', '-x', 'auth', '-y', '--dry-run'], spec, {})).toEqual(['add', UNKNOWN_OPTION, REDACTED, UNKNOWN_OPTION, '--dry-run']);
    // Only an option declared with valueKind 'digest' keeps a digest, and only a digest.
    expect(redactArgs(['add', '--plan-digest', sha, `--plan-digest=${commit}`, '--plan-digest', 'not-a-digest'], spec, {})).toEqual(['add', '--plan-digest', sha, `--plan-digest=${commit}`, '--plan-digest', REDACTED]);
    expect(redactArgs(['generate', '--name', 'booking', '--name=auth'], spec, {})).toEqual(['generate', '--name', REDACTED, '--name=auth']);
    expect(redactArgs(['search', 'my query', '-x', '--password=hunter2', '--', '--json'], spec, {})).toEqual(['search', REDACTED, UNKNOWN_OPTION, UNKNOWN_OPTION, REDACTED, '--', REDACTED]);
    expect(redactArgs(Array.from({ length: 100 }, () => 'list'), spec, {})).toHaveLength(65);
  });

  it('scrubSecrets removes secret-looking environment values and token patterns, and never reads ANTHROPIC_/CLAUDE_ values', () => {
    expect(scrubSecrets(`x${CANARY}y`, { GITHUB_TOKEN: CANARY })).toBe(REDACTED);
    expect(scrubSecrets(`x${CANARY}y`, { HOME_DIR: CANARY })).toBe(`x${CANARY}y`);
    for (const s of [`https://u:${CANARY}@h.invalid`, `ghp_${'a'.repeat(30)}`, `xoxb-${'1'.repeat(20)}`, `AKIA${'A'.repeat(16)}`, 'Bearer abc', `eyJ${'a'.repeat(10)}.${'b'.repeat(10)}`])
      expect(scrubSecrets(s, {})).toBe(REDACTED);
    expect(scrubSecrets('auth', {})).toBe('auth');
    // The values of ANTHROPIC_/CLAUDE_ variables are not used (kata does not read Claude Code's credentials).
    expect(scrubSecrets(`x${CANARY}y`, { ANTHROPIC_EXAMPLE_SECRET: CANARY, CLAUDE_EXAMPLE_TOKEN: CANARY })).toBe(`x${CANARY}y`);
    // detectInvoker reads exactly its three variables by name.
    const invokerReads: string[] = [];
    detectInvoker(new Proxy({}, { get: (_t, k) => (invokerReads.push(String(k)), undefined) }), false);
    expect(invokerReads.sort()).toEqual(['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'KATA_INVOKER']);
  });

  it('the log is 0600 in a 0700 directory, ignored by Git; wider permissions on an existing log are narrowed', async () => {
    const project = makeProject(tempDir('oplog-perm'));
    await kata(['list'], { cwd: project, registry, env: {} });
    const dir = join(project, ...OPLOG_DIR.split('/'));
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(logPath(project)).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dir, '.gitignore'), 'utf8')).toMatch(/^\*$/m);
    chmodSync(logPath(project), 0o644);
    await kata(['list'], { cwd: project, registry, env: {} });
    expect(statSync(logPath(project)).mode & 0o777).toBe(0o600);
    const git = spawnSync('git', ['init', '-q'], { cwd: project });
    if (git.status === 0) {
      const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: project, encoding: 'utf8' });
      expect(status.stdout).not.toContain('.studio/logs');
    }
  });

  it('a symlinked .studio or log file is not followed: nothing is written through it and the result is unchanged', async () => {
    for (const variant of ['studio', 'file'] as const) {
      const project = makeProject(tempDir(`oplog-link-${variant}`));
      const elsewhere = tempDir('oplog-elsewhere');
      if (variant === 'studio') symlinkSync(elsewhere, join(project, '.studio'));
      else {
        mkdirSync(join(project, '.studio', 'logs'), { recursive: true });
        writeFileSync(join(elsewhere, 'target.jsonl'), '');
        symlinkSync(join(elsewhere, 'target.jsonl'), logPath(project));
      }
      const r = await kata(['list', '--json'], { cwd: project, registry, env: {} });
      // A symlinked .studio is also a lock kata list refuses to read (E32-05: recovery-required); the log changes nothing.
      expect(r.code).toBe(variant === 'studio' ? 5 : 0);
      expect(r.stderr).toMatch(/warning: the operation log .* was not written \(unsafe-path\)/);
      expect(r.stderr).not.toContain(project);
      expect(readdirSync(elsewhere).filter((n) => n !== 'target.jsonl')).toEqual([]);
      if (variant === 'file') expect(readFileSync(join(elsewhere, 'target.jsonl'), 'utf8')).toBe('');
    }
  });

  it('src/oplog.ts has no network code', () => {
    const src = readFileSync(join(PACKAGE, 'src', 'oplog.ts'), 'utf8');
    expect(src).not.toMatch(/node:(?:http|https|net|dgram|tls|dns)\b|\bfetch\s*\(|WebSocket/);
  });
});

describe('AT03: rotation keeps the log under the size limit', () => {
  it('a full log is rotated before the next line; neither file exceeds the limit', async () => {
    const project = makeProject(tempDir('oplog-rotate'));
    await kata(['list'], { cwd: project, registry, env: {} });
    const filler = `${JSON.stringify(record({ operationId: 'op-filler-1' }))}\n`;
    const body = filler.repeat(Math.floor((OPLOG_MAX_BYTES - 10) / filler.length));
    // Pad to 10 bytes below the limit with a line that is not a record (readers skip it).
    writeFileSync(logPath(project), `${body}${'x'.repeat(OPLOG_MAX_BYTES - 10 - body.length - 1)}\n`);
    const sizeBefore = statSync(logPath(project)).size;
    expect(sizeBefore).toBe(OPLOG_MAX_BYTES - 10);
    await kata(['list', '--json'], { cwd: project, registry, env: {} });
    expect(statSync(logPath(project, OPLOG_ROTATED_FILE)).size).toBe(sizeBefore);
    expect(readLog(project)).toHaveLength(1);
    expect(readRecentOperations(project, 5).operations[0]!.command).toBe('list');
    for (const f of [OPLOG_FILE, OPLOG_ROTATED_FILE]) expect(statSync(logPath(project, f)).size).toBeLessThanOrEqual(OPLOG_MAX_BYTES);
  });

  it('with a small limit, 300 appends never let either file exceed it, and only one generation is kept', () => {
    const root = tempDir('oplog-small');
    const maxBytes = 2000;
    let rotations = 0;
    for (let i = 0; i < 300; i++) {
      const r = appendOperation(root, record({ operationId: `op-${String(i).padStart(8, '0')}` }), { maxBytes });
      expect(r.ok).toBe(true);
      if (r.ok && r.rotated) rotations++;
      for (const f of [OPLOG_FILE, OPLOG_ROTATED_FILE]) if (existsSync(logPath(root, f))) expect(statSync(logPath(root, f)).size).toBeLessThanOrEqual(maxBytes);
    }
    expect(rotations).toBeGreaterThan(10);
    expect(readdirSync(join(root, ...OPLOG_DIR.split('/'))).sort()).toEqual(['.gitignore', OPLOG_ROTATED_FILE, OPLOG_FILE].sort());
    expect(readRecentOperations(root, 1).operations[0]!.operationId).toBe('op-00000299');
  });
});

describe('AT04: the invoker is recorded', () => {
  it('hook, Claude Code, interactive terminal and non-interactive runs are told apart', async () => {
    const project = makeProject(tempDir('oplog-invoker'));
    const session = '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0';
    await kata(['list'], { cwd: project, registry, env: { KATA_INVOKER: 'hook', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: session }, stdinIsTTY: false });
    await kata(['list'], { cwd: project, registry, env: { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: session }, stdinIsTTY: false });
    await kata(['list'], { cwd: project, registry, env: {}, stdinIsTTY: true });
    await kata(['list'], { cwd: project, registry, env: {}, stdinIsTTY: false });
    await kata(['list'], { cwd: project, registry, env: { KATA_INVOKER: 'human', CLAUDE_CODE_SESSION_ID: '../../etc' }, stdinIsTTY: false });
    expect(readLog(project).map((r) => r.invoker)).toEqual([
      { kind: 'hook', tty: false, claudeSessionId: session },
      { kind: 'claude-code', tty: false, claudeSessionId: session },
      { kind: 'terminal', tty: true, claudeSessionId: null },
      { kind: 'non-interactive', tty: false, claudeSessionId: null },
      { kind: 'non-interactive', tty: false, claudeSessionId: null },
    ]);
  });

  it('the real executable: a hook run and a run on a real terminal (pseudo-terminal via script(1))', () => {
    const project = makeProject(tempDir('oplog-invoker-bin'));
    const hook = spawnSync(process.execPath, [FROM_SOURCE, BIN, 'list'], { cwd: project, encoding: 'utf8', timeout: 30_000, env: cleanEnv({ KATA_INVOKER: 'hook' }) });
    expect(hook.status).toBe(0);
    // script(1) gives the child a pseudo-terminal; BSD/macOS and util-linux take different arguments.
    const args = process.platform === 'darwin' ? ['-q', '/dev/null', process.execPath, FROM_SOURCE, BIN, 'list'] : ['-q', '-e', '-c', `"${process.execPath}" ${FROM_SOURCE} "${BIN}" list`, '/dev/null'];
    const tty = spawnSync('script', args, { cwd: project, encoding: 'utf8', timeout: 30_000, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    const kinds = readLog(project).map((r) => r.invoker.kind);
    expect(kinds[0]).toBe('hook');
    if (tty.error === undefined && tty.status === 0 && kinds.length === 2) expect(kinds[1]).toBe('terminal');
    else console.warn(`script(1) could not provide a terminal here (status ${String(tty.status)}); the terminal case is covered in-process`);
  });
});

describe('test plan edge: concurrent writers', () => {
  it('8 processes x 100 appends (with rotation) leave only whole, valid lines', async () => {
    const root = tempDir('oplog-concurrent');
    const script = `
      import { appendOperation } from ${JSON.stringify(OPLOG_MODULE)};
      const [root, worker, maxBytes] = process.argv.slice(2);
      for (let i = 0; i < 100; i++) {
        const r = appendOperation(root, { v: 1, ts: new Date().toISOString(), operationId: 'w' + worker + '-' + String(i).padStart(6, '0'), command: 'list', args: ['list', '--json'], status: 'ok', exitCode: 0, dryRun: false, planDigest: null, durationMs: 1, invoker: { kind: 'non-interactive', tty: false, claudeSessionId: null } }, { maxBytes: Number(maxBytes) });
        if (!r.ok) { console.error(r.reason); process.exit(3); }
      }`;
    const scriptDir = tempDir('oplog-concurrent-script');
    writeFileSync(join(scriptDir, 'writer.mjs'), script);
    for (const maxBytes of [OPLOG_MAX_BYTES, 20_000]) {
      const target = join(root, String(maxBytes));
      mkdirSync(target);
      const codes = await Promise.all(
        Array.from({ length: 8 }, (_, w) => new Promise<number | null>((resolve) => spawn(process.execPath, [join(scriptDir, 'writer.mjs'), target, String(w), String(maxBytes)], { stdio: 'inherit', env: cleanEnv() }).on('close', resolve))),
      );
      expect(codes).toEqual(Array(8).fill(0));
      const lines = [OPLOG_ROTATED_FILE, OPLOG_FILE].flatMap((f) => (existsSync(logPath(target, f)) ? readFileSync(logPath(target, f), 'utf8').split('\n').filter((l) => l !== '') : []));
      for (const l of lines) expect(OperationRecordSchema.safeParse(JSON.parse(l)).success).toBe(true);
      if (maxBytes === OPLOG_MAX_BYTES) expect(new Set(lines.map((l) => (JSON.parse(l) as OperationRecord).operationId)).size).toBe(800);
      expect(readRecentOperations(target, 1000).skippedLines).toBe(0);
    }
  }, 60_000);
});

describe('test plan failure: a log that cannot be written does not change the result', () => {
  it('the exit code and stdout are the same as with a working log; a warning goes to stderr', async () => {
    const good = makeProject(tempDir('oplog-good'));
    const ok = await kata(['list', '--json'], { cwd: good, registry, env: {} });
    const blockedFile = makeProject(tempDir('oplog-blocked'));
    mkdirSync(join(blockedFile, '.studio'));
    writeFileSync(join(blockedFile, '.studio', 'logs'), 'not a directory');
    const variants = [blockedFile];
    if (process.getuid?.() !== 0) {
      const readOnly = makeProject(tempDir('oplog-readonly'));
      mkdirSync(join(readOnly, '.studio', 'logs'), { recursive: true, mode: 0o700 });
      writeFileSync(join(readOnly, '.studio', 'logs', '.gitignore'), '*\n');
      chmodSync(join(readOnly, '.studio', 'logs'), 0o500);
      variants.push(readOnly);
    }
    for (const project of variants) {
      for (const argv of [['list', '--json'], ['list']]) {
        const r = await kata(argv, { cwd: project, registry, env: {} });
        expect(r.code).toBe(0);
        if (argv.includes('--json')) expect(r.stdout).toBe(ok.stdout);
        expect(r.stderr).toMatch(/^kata: warning: the operation log \(\.studio\/logs\) was not written \((unsafe-path|EACCES|EPERM)\); the result above is unchanged\n$/);
      }
    }
    chmodSync(join(variants.at(-1)!, '.studio', 'logs'), 0o700);
  });
});

describe('recent operations (for kata inspect, E32-08)', () => {
  it('newest first across the rotated and the current file; damaged lines are skipped, not shown', () => {
    const root = tempDir('oplog-recent');
    expect(readRecentOperations(root)).toEqual({ operations: [], skippedLines: 0 });
    for (let i = 0; i < 5; i++) appendOperation(root, record({ operationId: `op-recent-${i}` }), { maxBytes: 700 });
    writeFileSync(logPath(root), `${readFileSync(logPath(root), 'utf8')}{"v":1,"broken"\nnot json ${CANARY}\n`);
    const recent = readRecentOperations(root, 3);
    expect(recent.operations.map((o) => o.operationId)).toEqual(['op-recent-4', 'op-recent-3', 'op-recent-2']);
    expect(recent.skippedLines).toBe(2);
    expect(JSON.stringify(recent)).not.toContain(CANARY);
  });
});
