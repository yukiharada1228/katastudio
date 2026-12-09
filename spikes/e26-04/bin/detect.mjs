#!/usr/bin/env node
// Checks every migration in a drizzle-kit 1.0 migrations folder (<ts>_<name>/migration.sql + snapshot.json).
// Each migration is judged against the FK graph of the PREVIOUS folder's snapshot.json (the schema it is applied to).
//   node bin/detect.mjs <migrations_dir> [--json]
// Exit code: 0 when every migration is safe, 1 when any is dangerous / unknown / requires_trial, 2 on usage error.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { detect, fksFromDrizzleSnapshot } from '../lib/detect.mjs';

const [dir, flag] = process.argv.slice(2);
if (!dir || !existsSync(dir)) {
  console.error('usage: node bin/detect.mjs <migrations_dir> [--json]');
  process.exit(2);
}
const folders = readdirSync(dir).filter((d) => statSync(join(dir, d)).isDirectory() && existsSync(join(dir, d, 'migration.sql'))).sort();
let prevFks = [];
const report = [];
for (const f of folders) {
  const sql = readFileSync(join(dir, f, 'migration.sql'), 'utf8');
  const r = detect(sql, { fks: prevFks });
  report.push({ migration: f, ...r });
  const snap = join(dir, f, 'snapshot.json');
  prevFks = existsSync(snap) ? fksFromDrizzleSnapshot(JSON.parse(readFileSync(snap, 'utf8'))) : null;
}
if (flag === '--json') console.log(JSON.stringify(report, null, 2));
else for (const r of report) {
  console.log(`${r.classification.padEnd(15)} ${r.migration}`);
  for (const f of r.findings) console.log(`  [${f.severity}] ${f.code}${f.table ? ` ${f.table}` : ''}${f.children ? ` <- ${f.children.map((c) => `${c.table} (${c.onDelete})`).join(', ')}` : ''}`);
}
process.exit(report.every((r) => r.classification === 'safe') ? 0 : 1);
