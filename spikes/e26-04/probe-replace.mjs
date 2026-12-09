// E26-04 follow-up probe (review finding): does a REPLACE conflict on an FK parent run ON DELETE actions on
// Wrangler local D1, inside a migration and in `d1 execute`? Writes results/replace-probe.json.
//   node probe-replace.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createScenario, SPIKE_DIR } from './lib/d1local.mjs';
import { detect, fksFromCreateTableSql } from './lib/detect.mjs';

const BP = '\n--> statement-breakpoint\n';
const INIT = [
  'CREATE TABLE `users_c` (`id` integer PRIMARY KEY, `email` text NOT NULL UNIQUE);',
  'CREATE TABLE `posts_c` (`id` integer PRIMARY KEY, `user_id` integer NOT NULL REFERENCES `users_c`(`id`) ON DELETE CASCADE);',
  "INSERT INTO `users_c` VALUES (1, 'a@example.test'), (2, 'b@example.test');",
  'INSERT INTO `posts_c` VALUES (1, 1), (2, 1), (3, 2);',
].join(BP);
const FKS = fksFromCreateTableSql(INIT);

const CASES = {
  'insert-or-replace': "INSERT OR REPLACE INTO `users_c` VALUES (1, 'a2@example.test');",
  'replace-into': "REPLACE INTO `users_c` VALUES (1, 'a3@example.test');",
  'replace-unique-conflict': "REPLACE INTO `users_c` VALUES (3, 'b@example.test');",
  'update-or-replace': 'UPDATE OR REPLACE `users_c` SET `id` = 1 WHERE `id` = 2;',
  'qualified-drop': 'DROP TABLE main.users_c;',
  'qualified-delete': 'DELETE FROM main.users_c;',
  'cte-delete': 'WITH x AS (SELECT 1) DELETE FROM users_c;',
  'upsert-do-update': "INSERT INTO `users_c` VALUES (1, 'a4@example.test') ON CONFLICT(`id`) DO UPDATE SET `email` = excluded.`email`;",
};

const results = [];
for (const [id, stmt] of Object.entries(CASES)) {
  const s = createScenario(`probe-${id}`);
  s.addMigration('init', INIT);
  const a0 = await s.apply();
  s.addMigration(id, stmt);
  const a1 = await s.apply();
  const count = async (sql) => {
    const q = await s.query(sql);
    return q.ok ? q.results[0][0].n : `error: ${q.error.slice(0, 120)}`;
  };
  const d = detect(stmt, { fks: FKS });
  results.push({
    id,
    statement: stmt,
    initExit: a0.code,
    applyExit: a1.code,
    applyError: a1.code === 0 ? null : a1.out.split('\n').filter((l) => /ERROR|error/i.test(l)).slice(0, 2).join(' | '),
    postsBefore: 3,
    postsAfter: await count('SELECT count(*) AS n FROM posts_c;'),
    usersAfter: await count('SELECT count(*) AS n FROM users_c;'),
    fkCheck: await count('SELECT count(*) AS n FROM pragma_foreign_key_check;'),
    detector: { classification: d.classification, codes: d.findings.map((f) => f.code) },
  });
  console.log(JSON.stringify(results.at(-1)));
}
writeFileSync(join(SPIKE_DIR, 'results', 'replace-probe.json'), JSON.stringify({ wrangler: '4.167.0', results }, null, 2) + '\n');
