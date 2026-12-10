// Fixture project for the spike: a git repository with a composition root, package.json, a local
// SQLite file standing in for the local D1 database, and a secret canary file.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { ANCHOR } from '../modules/registry.mjs';

export const DB_PATH = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/spike.sqlite';
const GIT = ['-c', 'user.name=e3212-spike', '-c', 'user.email=spike@example.invalid', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false'];

export function git(root, ...args) {
  return execFileSync('git', ['-C', root, ...GIT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function createFixture(root, { canary = `E3212_CANARY_${randomBytes(12).toString('hex')}`, gitInit = true } = {}) {
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), `${JSON.stringify({ name: 'fixture-app', private: true, dependencies: { hono: '4.0.0' } }, null, 2)}\n`);
  fs.writeFileSync(path.join(root, 'src/composition.ts'), `import { registry } from './registry.ts';\n\n${ANCHOR}\n\nexport default registry;\n`);
  fs.writeFileSync(path.join(root, 'src/registry.ts'), 'export const registry = { register(_n: string, _f: () => unknown) {} };\n');
  fs.writeFileSync(path.join(root, '.gitignore'), '.wrangler/\n.dev.vars\n.studio/txn/\n.studio/apply.mutex\n');
  fs.writeFileSync(path.join(root, '.dev.vars'), `SESSION_SECRET=${canary}\n`);
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude/settings.json'), '{}\n');
  fs.mkdirSync(path.join(root, path.dirname(DB_PATH)), { recursive: true });
  const db = new DatabaseSync(path.join(root, DB_PATH));
  db.exec('PRAGMA journal_mode=DELETE; CREATE TABLE notes(id INTEGER PRIMARY KEY, body TEXT); INSERT INTO notes(body) VALUES (\'a\'), (\'b\');');
  db.close();
  if (gitInit) {
    execFileSync('git', ['init', '-q', '-b', 'main', root]);
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'fixture');
  }
  return { root, canary };
}
