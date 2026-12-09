// Runs an npm script in every workspace that defines it. Succeeds (with a notice) when no workspace defines it,
// because `npm run <script> --workspaces` fails when the monorepo has no packages yet.
import { spawnSync } from 'node:child_process';
import { listWorkspaces } from './workspaces.ts';

const script = process.argv[2];
if (!script) {
  console.error('usage: node scripts/ci/run-workspaces.ts <script>');
  process.exit(2);
}
const targets = listWorkspaces(process.cwd()).filter((w) => w.manifest.scripts?.[script]);
if (targets.length === 0) {
  console.log(`run-workspaces: no workspace defines "${script}" (nothing to run)`);
  process.exit(0);
}
for (const w of targets) {
  console.log(`run-workspaces: ${w.dir} -> npm run ${script}`);
  const r = spawnSync('npm', ['run', script, '--workspace', w.dir], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
