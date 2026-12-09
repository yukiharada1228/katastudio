// Runs an npm script in every workspace. A workspace must define each standard script (typecheck, lint, test,
// build) or opt out explicitly with a reason in package.json: { "kata": { "skipScripts": { "test": "<reason>" } } }.
// A missing script without an opt-out fails, so that a new package cannot silently escape CI.
// With no workspaces at all (early monorepo) it succeeds with a notice.
import { spawnSync } from 'node:child_process';
import { listWorkspaces, type Workspace } from './workspaces.ts';

export const STANDARD_SCRIPTS = ['typecheck', 'lint', 'test', 'build'] as const;

export function plan(workspaces: Workspace[], script: string): { run: Workspace[]; errors: string[]; skipped: string[] } {
  const run: Workspace[] = [], errors: string[] = [], skipped: string[] = [];
  for (const w of workspaces) {
    if (w.manifest.scripts?.[script]) { run.push(w); continue; }
    const reason = w.manifest.kata?.skipScripts?.[script];
    if (typeof reason === 'string' && reason.trim()) skipped.push(`${w.dir} (${reason.trim()})`);
    else if ((STANDARD_SCRIPTS as readonly string[]).includes(script))
      errors.push(`${w.dir}: no "${script}" script and no "kata.skipScripts.${script}" reason in package.json`);
  }
  return { run, errors, skipped };
}

if (import.meta.main) {
  const script = process.argv[2];
  if (!script) {
    console.error('usage: node scripts/ci/run-workspaces.ts <script>');
    process.exit(2);
  }
  const workspaces = listWorkspaces(process.cwd());
  if (workspaces.length === 0) {
    console.log(`run-workspaces: no workspaces yet (nothing to run for "${script}")`);
    process.exit(0);
  }
  const { run, errors, skipped } = plan(workspaces, script);
  for (const s of skipped) console.log(`run-workspaces: skip ${s}`);
  if (errors.length) {
    for (const e of errors) console.error(`run-workspaces: ${e}`);
    process.exit(1);
  }
  for (const w of run) {
    console.log(`run-workspaces: ${w.dir} -> npm run ${script}`);
    const r = spawnSync('npm', ['run', script, '--workspace', w.dir], { stdio: 'inherit' });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
}
