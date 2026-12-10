// Developer commands for the Studio management DB migrations (run with Node 26, which strips the types):
//
//   node src/db/cli.ts manifest [--write]          print (or write) migrations/manifest.json from the folder
//   node src/db/cli.ts check                       verify the migration set (exit 1 on any problem)
//   node src/db/cli.ts status  --data-dir <dir>    applied / pending / problems of <dir>/management.sqlite
//   node src/db/cli.ts migrate --data-dir <dir>    apply the pending migrations to <dir>/management.sqlite
//
// `migrate` is the explicit operation (design §9.1.1: no DDL at start-up). How Studio offers it to the user
// (including a restore point first, E27-02 / E41-01) is decided with the Studio local server (E19-01, E04-03).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildManifest, MANIFEST_FILE, MIGRATIONS_DIR, readManifest, readMigrations, serializeManifest, verifyMigrations } from './migrations.ts';
import { applyMigrations, migrationStatus } from './migrator.ts';
import { openManagementDb } from './open.ts';

function dataDirArg(args: string[]): string {
  const i = args.indexOf('--data-dir');
  const dir = i >= 0 ? args[i + 1] : undefined;
  if (!dir) throw new Error('--data-dir <dir> is required');
  return dir;
}

export function main(args: string[]): number {
  const [command, ...rest] = args;
  switch (command) {
    case 'manifest': {
      const { files, problems } = readMigrations();
      if (problems.length) {
        console.error(problems.join('\n'));
        return 1;
      }
      const text = serializeManifest(buildManifest(files));
      if (rest.includes('--write')) writeFileSync(join(MIGRATIONS_DIR, MANIFEST_FILE), text);
      else process.stdout.write(text);
      return 0;
    }
    case 'check': {
      const { files, problems } = readMigrations();
      const all = [...problems, ...verifyMigrations(files, readManifest())];
      if (all.length) {
        console.error(all.join('\n'));
        return 1;
      }
      console.log(`management DB migrations: ${files.length} verified`);
      return 0;
    }
    case 'status':
    case 'migrate': {
      const m = openManagementDb(dataDirArg(rest));
      try {
        if (command === 'status') {
          const s = migrationStatus(m.client);
          console.log(JSON.stringify(s, null, 2));
          return s.problems.length ? 1 : 0;
        }
        const r = applyMigrations(m.client);
        console.log(JSON.stringify(r, null, 2));
        return 0;
      } finally {
        m.close();
      }
    }
    default:
      console.error('usage: node src/db/cli.ts manifest [--write] | check | status --data-dir <dir> | migrate --data-dir <dir>');
      return 2;
  }
}

if (import.meta.main) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  }
}
