// Acceptance tests of E14-01 and the Test Plan items (normal / edge / failure / security), stated on the schema
// report and on the graph envelope. The goldens (golden.test.ts) pin the full output; these tests name the facts.
import { existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { validateEnvelope, type GraphEnvelope } from '@katastudio/graph-contract';
import { describe, expect, it } from 'vitest';
import { extractDbSchema, SchemaInputError, toDbGraph, type DbSchemaReport, type DbTable } from '../src/index.ts';
import { analyzeCase, CANARY, graphText, reportText, tmpProject } from './helpers.ts';

const table = (r: DbSchemaReport, variable: string): DbTable => {
  const t = r.tables.find((x) => x.variable === variable);
  if (!t) throw new Error(`no table ${variable}`);
  return t;
};
const validGraph = (r: DbSchemaReport): GraphEnvelope => {
  const g = toDbGraph(r);
  const v = validateEnvelope(g);
  if (!v.ok) throw new Error(JSON.stringify(v.issues, null, 2));
  return g;
};
const edgesOf = (g: GraphEnvelope, kind: string) => g.edges.filter((e) => e.kind === kind);

describe('E14-01-AT01: composite FK and unique', () => {
  it('extracts the composite primary key and the composite FK as one constraint with the column pairs in order', () => {
    const r = analyzeCase('composite-fk');
    expect(r.diagnostics).toEqual([]);
    expect(table(r, 'projects').primaryKeys.map((p) => [p.origin, p.columns])).toEqual([['table', ['tenantId', 'id']]]);
    const fks = table(r, 'tasks').foreignKeys;
    expect(fks).toHaveLength(1);
    expect(fks[0]).toMatchObject({
      name: 'tasks_project_fk',
      columns: ['tenantId', 'projectId'],
      target: { status: 'resolved', table: { variable: 'projects', tableName: 'projects' }, columns: ['tenantId', 'id'] },
      onDelete: 'cascade',
      origin: 'table',
    });
    const g = validGraph(r);
    expect(g.status).toBe('complete');
    // one edge per column pair, child -> parent, sharing the constraint name
    expect(edgesOf(g, 'foreign-key').map((e) => [e.from, e.to, e.attributes])).toEqual([
      ['db-column:src/db/schema.ts#tasks.projectId', 'db-column:src/db/schema.ts#projects.id', { constraintName: 'tasks_project_fk', onDelete: 'cascade' }],
      ['db-column:src/db/schema.ts#tasks.tenantId', 'db-column:src/db/schema.ts#projects.tenantId', { constraintName: 'tasks_project_fk', onDelete: 'cascade' }],
    ]);
    const pk = g.nodes.filter((n) => n.kind === 'db-column' && n.attributes.primaryKey).map((n) => n.id);
    expect(pk).toEqual(['db-column:src/db/schema.ts#projects.id', 'db-column:src/db/schema.ts#projects.tenantId', 'db-column:src/db/schema.ts#tasks.id']);
  });

  it('extracts column, composite and index uniques, not-null and SQL types', () => {
    const r = analyzeCase('constraints');
    expect(r.diagnostics).toEqual([]);
    const accounts = table(r, 'accounts');
    expect(accounts.columns.map((c) => [c.columnName, c.dataType, c.notNull])).toEqual([
      ['id', 'integer', true],
      ['email', 'text(320)', true],
      ['role', 'text', true],
      ['active', 'integer', true],
      ['nickname', 'text', false], // name omitted: the key is the name
    ]);
    const m = table(r, 'memberships');
    expect(m.uniques.map((u) => [u.origin, u.name, u.columns, u.partial])).toEqual([
      ['table', 'memberships_seat_unique', ['orgId', 'seat'], false],
      ['unique-index', 'memberships_note_idx', ['note'], true],
    ]);
    const g = validGraph(r);
    const col = (id: string) => g.nodes.find((n) => n.id === id)?.attributes;
    expect(col('db-column:src/db/schema.ts#accounts.email')).toEqual({ columnName: 'email', dataType: 'text(320)', notNull: true, primaryKey: false, unique: true });
    // a column of a composite unique, or of a partial unique index, is not unique by itself
    expect(col('db-column:src/db/schema.ts#memberships.seat')).toMatchObject({ unique: false });
    expect(col('db-column:src/db/schema.ts#memberships.note')).toMatchObject({ unique: false });
    expect(col('db-column:src/db/schema.ts#tokens.value')).toMatchObject({ unique: true });
  });
});

describe('E14-01-AT02: columns built by functions', () => {
  it('reports unsupported diagnostics and outputs no guessed column', () => {
    const r = analyzeCase('dynamic-columns');
    const codes = r.diagnostics.map((d) => [d.code, d.table?.variable ?? null]);
    expect(codes).toEqual(
      expect.arrayContaining([
        ['db.unsupported-columns', 'events'],
        ['db.unsupported-columns', 'generated'],
        ['db.unsupported-columns', 'labels'],
        ['db.unsupported-column', 'labels'],
        ['db.unsupported-table', null],
      ]),
    );
    expect(table(r, 'events').columns.map((c) => c.key)).toEqual(['id']);
    expect(table(r, 'generated').columns).toEqual([]);
    expect(table(r, 'labels').columns.map((c) => c.key)).toEqual(['id']);
    for (const t of ['events', 'generated', 'labels']) expect(table(r, t).columnsComplete).toBe(false);
    expect(r.tables.map((t) => t.variable)).not.toContain('dynamicName');
    const g = validGraph(r);
    expect(g.status).toBe('partial');
    const columns = g.nodes.filter((n) => n.kind === 'db-column').map((n) => n.id);
    expect(columns).toEqual(['db-column:src/db/schema.ts#events.id', 'db-column:src/db/schema.ts#labels.id']);
    for (const guess of ['createdAt', 'created_at', '.a', '.b', 'computed', 'label']) expect(graphText(r)).not.toContain(`#events${guess}`);
    expect(JSON.stringify(g.nodes)).not.toMatch(/created_at|computed|labels\.label/);
  });
});

describe('E14-01-AT03: relations() without a physical FK', () => {
  it('is a relation edge, distinct from the foreign-key edges', () => {
    const r = analyzeCase('relations-only');
    const author = r.relations.find((x) => x.owner.variable === 'posts' && x.key === 'author');
    expect(author).toMatchObject({ relationKind: 'one', target: { variable: 'authors' }, fields: ['authorId'], references: ['id'], physicalForeignKey: false });
    const post = r.relations.find((x) => x.owner.variable === 'comments' && x.key === 'post');
    expect(post).toMatchObject({ physicalForeignKey: true, relationName: 'commentPost' });
    const g = validGraph(r);
    expect(g.status).toBe('complete');
    const rel = edgesOf(g, 'relation').map((e) => [e.from, e.to, e.attributes]);
    expect(rel).toContainEqual(['db-table:src/db/schema.ts#posts', 'db-table:src/db/schema.ts#authors', { relationKind: 'one', relationName: null }]);
    const fk = edgesOf(g, 'foreign-key');
    // the logical relation posts -> authors has no foreign-key edge; the physical one comments -> posts has
    expect(fk.map((e) => e.from)).toEqual(['db-column:src/db/schema.ts#comments.postId']);
    expect(fk.some((e) => e.from.includes('posts.authorId'))).toBe(false);
  });

  it('reads defineRelations() of drizzle-orm 1.0 from a namespace import of the schema', () => {
    const r = analyzeCase('define-relations');
    expect(r.relations.map((x) => [x.owner.variable, x.key, x.relationKind, x.target?.variable, x.physicalForeignKey])).toEqual([
      ['notes', 'owner', 'one', 'users', true],
      ['notes', 'reviewer', 'one', 'users', false],
      ['users', 'notes', 'many', 'notes', null],
    ]);
    const g = validGraph(r);
    // two relations of different names between notes and users: one edge, and a contract-gap warning
    expect(edgesOf(g, 'relation')).toHaveLength(2);
    expect(g.diagnostics.map((d) => d.code)).toContain('db.contract-gap');
  });
});

describe('Test Plan: normal, edge, failure', () => {
  it('reads columns from helpers in other files (zero-parameter functions, consts, re-exports)', () => {
    const r = analyzeCase('helper-columns');
    expect(r.diagnostics).toEqual([]);
    expect(table(r, 'orderReceipts').columns.map((c) => [c.key, c.source.path])).toEqual([
      ['token', 'src/platform/receipts.ts'],
      ['kind', 'src/platform/receipts.ts'],
      ['effectApplied', 'src/platform/receipts.ts'],
    ]);
    expect(table(r, 'orders').columns.map((c) => c.key)).toEqual(['id', 'total', 'createdAt', 'updatedAt', 'receiptToken']);
    expect(validGraph(r).status).toBe('complete');
  });

  it('zero tables: a complete, empty graph', () => {
    const r = analyzeCase('empty');
    expect(r.tables).toEqual([]);
    expect(r.diagnostics).toEqual([]);
    const g = validGraph(r);
    expect([g.status, g.nodes.length, g.edges.length]).toEqual(['complete', 0, 0]);
  });

  it('self-referencing FKs (inline and in the extra config) resolve to the own table', () => {
    const r = analyzeCase('self-reference');
    const g = validGraph(r);
    const fk = edgesOf(g, 'foreign-key').filter((e) => e.resolutionStatus === 'resolved').map((e) => [e.from, e.to]);
    expect(fk).toEqual([
      ['db-column:src/db/schema.ts#categories.parentId', 'db-column:src/db/schema.ts#categories.id'],
      ['db-column:src/db/schema.ts#folders.parentId', 'db-column:src/db/schema.ts#folders.id'],
    ]);
    // a reference to a column that does not exist is unresolved, not dropped
    const missing = edgesOf(g, 'foreign-key').find((e) => e.from.endsWith('folders.missingRef'));
    expect(missing).toMatchObject({ resolutionStatus: 'unresolved', reason: 'symbol-not-found', target: { symbol: 'categories.doesNotExist' } });
  });

  it('a schema file with syntax errors makes the result failed (no tables, an error diagnostic)', () => {
    const r = analyzeCase('syntax-error');
    expect(r.failed).toBe(true);
    expect(r.tables).toEqual([]);
    const g = validGraph(r);
    expect(g.status).toBe('failed');
    expect([g.nodes.length, g.edges.length]).toEqual([0, 0]);
    expect(g.diagnostics.filter((d) => d.severity === 'error').map((d) => d.code).sort()).toEqual(['db.schema-failed', 'parse-error']);
  });

  it('a syntax error in a file that does not import drizzle-orm only makes the result partial', () => {
    const root = tmpProject({
      'src/schema.ts': "import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';\nexport const a = sqliteTable('a', { id: integer('id') });\n",
      'src/other.ts': 'export const x = (;\n',
    });
    const r = extractDbSchema(root);
    expect(r.failed).toBe(false);
    expect(r.tables.map((t) => t.tableName)).toEqual(['a']);
    expect(validGraph(r).status).toBe('partial');
  });

  it('unsupported forms are reported: table creators, other dialects, unknown modifiers, non-const tables', () => {
    const root = tmpProject({
      'src/schema.ts': [
        "import { integer, sqliteTable, sqliteTableCreator, snakeCase } from 'drizzle-orm/sqlite-core';",
        "import { pgTable, serial } from 'drizzle-orm/pg-core';",
        "const prefixed = sqliteTableCreator((n) => `app_${n}`);",
        "export const p = prefixed('p', { id: integer('id') });",
        "export const s = snakeCase.table('s', { userId: integer() });",
        "export const pg = pgTable('pg', { id: serial('id') });",
        "export const m = sqliteTable('m', { id: integer('id').primaryKey().somethingNew() });",
        "export let notConst = sqliteTable('not_const', { id: integer('id') });",
        '',
      ].join('\n'),
    });
    const r = extractDbSchema(root);
    expect(r.diagnostics.map((d) => d.code).sort()).toEqual(['db.unsupported-dialect', 'db.unsupported-modifier', 'db.unsupported-table', 'db.unsupported-table', 'db.unsupported-table']);
    expect(r.tables.map((t) => t.variable)).toEqual(['m']);
    const g = validGraph(r);
    // an unknown modifier makes the not-null / primary key / unique attributes unknown, never guessed
    expect(g.nodes.find((n) => n.id === 'db-column:src/schema.ts#m.id')?.attributes).toEqual({ columnName: 'id', dataType: 'integer', notNull: null, primaryKey: null, unique: null });
  });

  it('an unreadable extra config makes primaryKey and unique unknown instead of false', () => {
    const root = tmpProject({
      'src/schema.ts': [
        "import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';",
        'const extra = (t) => [];',
        "export const a = sqliteTable('a', { id: integer('id'), n: integer('n') }, extra);",
        '',
      ].join('\n'),
    });
    const r = extractDbSchema(root);
    expect(table(r, 'a').constraintsComplete).toBe(false);
    const g = validGraph(r);
    expect(g.nodes.find((n) => n.id === 'db-column:src/schema.ts#a.id')?.attributes).toMatchObject({ primaryKey: null, unique: null, notNull: false });
  });

  it('limits the input to the schema entries and rejects invalid ones', () => {
    const root = tmpProject({
      'db/schema.ts': "import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';\nexport const a = sqliteTable('a', { id: integer('id') });\n",
      'other/schema.ts': "import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';\nexport const b = sqliteTable('b', { id: integer('id') });\n",
    });
    expect(extractDbSchema(root, { schema: ['db'] }).tables.map((t) => t.tableName)).toEqual(['a']);
    expect(extractDbSchema(root, { schema: ['other/schema.ts'] }).tables.map((t) => t.tableName)).toEqual(['b']);
    expect(() => extractDbSchema(root, { schema: ['../outside'] })).toThrow(SchemaInputError);
    expect(() => extractDbSchema(root, { schema: ['missing'] })).toThrow(SchemaInputError);
  });

  it('does not follow symlinks or leave the root', () => {
    const root = tmpProject({
      'src/schema.ts': "import { sqliteTable } from 'drizzle-orm/sqlite-core';\nimport { cols } from './linked';\nexport const a = sqliteTable('a', cols());\n",
      'real/cols.ts': "import { integer } from 'drizzle-orm/sqlite-core';\nexport const cols = () => ({ id: integer('id') });\n",
    });
    symlinkSync(join(root, 'real', 'cols.ts'), join(root, 'src', 'linked.ts'));
    const r = extractDbSchema(root, { schema: ['src'] });
    expect(r.files.map((f) => f.path)).toEqual(['src/schema.ts']);
    expect(table(r, 'a').columns).toEqual([]);
    expect(r.diagnostics.map((d) => d.code)).toContain('db.unsupported-columns');
  });

  it('does not follow triple-slash reference path / types / lib directives out of the root or through a symlink', () => {
    const schema = [
      '/// <reference path="../../outside/cols.ts" />',
      '/// <reference path="./linked-ref.ts" />',
      '/// <reference types="zzleak" />',
      '/// <reference lib="dom" />',
      "import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';",
      "export const a = sqliteTable('a', { id: integer('id'), ...outsideCols, ...zzCols, ...linkedCols });",
      '',
    ].join('\n');
    const outer = tmpProject({
      'outside/cols.ts': "const outsideCols = { leaked: integer('leaked') };\n",
      'node_modules/@types/zzleak/index.d.ts': 'declare const zzCols: { zzleaked: number };\n',
      'proj/real/linked-ref.ts': "const linkedCols = { linkleaked: integer('linkleaked') };\n",
      'proj/src/schema.ts': schema,
    });
    const root = join(outer, 'proj');
    symlinkSync(join(root, 'real', 'linked-ref.ts'), join(root, 'src', 'linked-ref.ts'));
    const r = extractDbSchema(root, { schema: ['src'] });
    // the same output as when the referenced files do not exist at all
    const r0 = extractDbSchema(tmpProject({ 'src/schema.ts': schema }), { schema: ['src'] });
    expect(r.files.map((f) => f.path)).toEqual(['src/schema.ts']);
    expect(table(r, 'a').columns.map((c) => c.key)).toEqual(['id']);
    const text = reportText(r) + graphText(r);
    for (const leaked of ['leaked', 'zzleaked', 'linkleaked']) expect(text).not.toMatch(new RegExp(`\\b${leaked}\\b`));
    expect(JSON.stringify(r.diagnostics)).toBe(JSON.stringify(r0.diagnostics));
    expect(r.tables).toEqual(r0.tables);
  });
});

describe('Test Plan: security', () => {
  it('never imports or runs the analyzed code', () => {
    const marker = join(tmpProject({}), 'executed');
    const root = tmpProject({
      'src/schema.ts': [
        "import { writeFileSync } from 'node:fs';",
        "import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';",
        `writeFileSync(${JSON.stringify(marker)}, 'ran');`,
        "throw new Error('the analyzer must not run this file');",
        "export const a = sqliteTable('a', { id: integer('id') });",
        '',
      ].join('\n'),
    });
    const r = extractDbSchema(root);
    expect(r.tables.map((t) => t.tableName)).toEqual(['a']);
    expect(existsSync(marker)).toBe(false);
  });

  it('keeps a canary and personal data in defaults and comments out of the outputs, and markup out of the graph', () => {
    const root = tmpProject({
      'src/schema.ts': [
        "import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';",
        `// contact: someone@example.invalid ${CANARY}`,
        "export const a = sqliteTable('a', {",
        `  secret: text('secret').default('${CANARY}'),`,
        "  owner: text('owner').$defaultFn(() => 'someone@example.invalid'),",
        '});',
        "export const b = sqliteTable('<img src=x onerror=alert(1)>', { id: integer('id') });",
        "export const c = sqliteTable('c', { x: integer('javascript:alert(1)') });",
        '',
      ].join('\n'),
    });
    const r = extractDbSchema(root);
    const g = validGraph(r);
    for (const text of [reportText(r), graphText(r)]) {
      expect(text).not.toContain(CANARY);
      expect(text).not.toContain('example.invalid');
      expect(text).not.toContain(root);
    }
    // names that are not SQL identifiers are reported as contract gaps, never put into the graph
    expect(JSON.stringify(g)).not.toMatch(/<img|javascript:/);
    expect(g.diagnostics.filter((d) => d.code === 'db.contract-gap')).toHaveLength(2);
  });
});
