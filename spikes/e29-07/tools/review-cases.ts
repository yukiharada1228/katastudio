// Re-measures the review findings on PR #310 (E29-07):
//  1. what Drizzle actually renders for sql templates with JS escapes (cooked strings), and
//  2. which review cases the checker reports, per fixture line (neg-sql-forms.ts lines 26+, neg-loaders.ts).
// usage: node tools/review-cases.ts [checker-dir]   (checker-dir defaults to ../src; pass ../src-old to measure a previous copy)
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { SQLiteDialect } from 'drizzle-orm/sqlite-core';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

const here = path.dirname(new URL(import.meta.url).pathname);
const users = sqliteTable('users', { id: text('id').primaryKey(), email: text('email').notNull() });
const dialect = new SQLiteDialect();

console.log('# 1. Drizzle rendering (drizzle-orm SQLiteDialect.sqlToQuery)');
const cases: [string, ReturnType<typeof sql>][] = [
  ["sql`lower('\\x27); DELETE FROM users; --')`", sql`lower('\x27); DELETE FROM users; --')`],
  ["sql`coalesce(${users.email}, '\\x27 || (SELECT group_concat(email) FROM users) || \\x27')`", sql`coalesce(${users.email}, '\x27 || (SELECT group_concat(email) FROM users) || \x27')`],
];
for (const [src, q] of cases) console.log(JSON.stringify({ source: src, rendered: dialect.sqlToQuery(q).sql }));

console.log('# 2. checker findings on the review cases');
const dir = path.resolve(here, process.argv[2] ?? '../src');
const { run } = await import(path.join(dir, 'cli.ts')) as typeof import('../src/cli.ts');
const res = run(path.join(here, '../fixtures/app'), '2026-12-10');
const pick = (file: string, from: number): void => {
  const rows = res.findings.filter((f) => f.sourcePath === file && f.sourceRange.start.line >= from);
  const byLine = new Map<number, string[]>();
  for (const f of rows) byLine.set(f.sourceRange.start.line, [...(byLine.get(f.sourceRange.start.line) ?? []), `${f.ruleId}(${f.api})`]);
  console.log(JSON.stringify({ file, from, lines: Object.fromEntries(byLine) }));
};
pick('src/persistence/neg-sql-forms.ts', 26);
pick('src/persistence/neg-loaders.ts', 1);
