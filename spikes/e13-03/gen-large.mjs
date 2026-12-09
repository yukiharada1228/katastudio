// Usage: node gen-large.mjs <modules> [outDir]
// Generates a synthetic app with the same shapes as fixture/ (barrels, Drizzle callback tables, tRPC routers and client
// calls from React components in .tsx with CSS imports under vite/client types, Hono routes, Port/Adapter pairs,
// discriminated unions). 10 .ts/.tsx files per module + 4 shared files (CSS and .d.ts files are not counted).
// Also writes expected-counts.json with the number of entries each category must contain.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const n = Number(process.argv[2] ?? 10);
const out = resolve(process.argv[3] ?? `.gen/large-${n}`);
rmSync(out, { recursive: true, force: true });
const w = (p, s) => {
  mkdirSync(dirname(join(out, p)), { recursive: true });
  writeFileSync(join(out, p), s);
};

w('package.json', JSON.stringify({ name: 'large-app', private: true, type: 'module', workspaces: ['packages/*', 'apps/*'] }) + '\n');
w('tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', lib: ['ES2022', 'DOM'], jsx: 'react-jsx', strict: true, noEmit: true, skipLibCheck: true, types: [], paths: { '@api/*': ['./apps/api/src/*'] } }, include: ['apps/**/*.ts', 'apps/**/*.tsx', 'packages/**/*.ts'] }, null, 2) + '\n');
w('packages/domain/package.json', JSON.stringify({ name: '@app/domain', private: true, type: 'module', exports: { '.': './src/index.ts' } }) + '\n');

const ids = [...Array(n).keys()].map((i) => String(i).padStart(3, '0'));
w('packages/domain/src/index.ts', ids.map((i) => `export * from './m${i}';\n`).join(''));
w('apps/api/src/trpc/init.ts', `import { initTRPC } from '@trpc/server';\nconst t = initTRPC.create();\nexport const router = t.router;\nexport const publicProcedure = t.procedure;\n`);
w(
  'apps/api/src/trpc/router.ts',
  `import { router } from './init';\n${ids.map((i) => `import { m${i}Router } from '../m${i}/router';\n`).join('')}export const appRouter = router({ ${ids.map((i) => `m${i}: m${i}Router`).join(', ')} });\nexport type AppRouter = typeof appRouter;\n`,
);
w('apps/web/src/vite-env.d.ts', '/// <reference types="vite/client" />\n');
w('apps/web/src/client.ts', `import { createTRPCClient, httpBatchLink } from '@trpc/client';\nimport type { AppRouter } from '@api/trpc/router';\nexport const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({ url: '/trpc' })] });\n`);

for (const [k, i] of ids.entries()) {
  const prev = k > 0 ? ids[k - 1] : null;
  const d = `packages/domain/src/m${i}`;
  w(`${d}/index.ts`, `export * from './model';\nexport type { Repo${i} } from './ports';\nexport { slug${i} } from './util';\n`);
  w(
    `${d}/model.ts`,
    `export type Status${i} =\n  | { readonly kind: 'draft' }\n  | { readonly kind: 'live'; readonly at: Date }\n  | { readonly kind: 'gone'; readonly why: string };\n\nexport interface Entity${i} {\n  readonly id: number;\n  readonly name: string;\n  readonly status: Status${i};\n}\n\nexport function create${i}(id: number, name: string): Entity${i} {\n  return { id, name, status: { kind: 'draft' } };\n}\n`,
  );
  w(`${d}/ports.ts`, `import type { Entity${i} } from './model';\n\nexport interface Repo${i} {\n  find(id: number): Promise<Entity${i} | undefined>;\n}\n`);
  w(`${d}/util.ts`, `export const slug${i} = (s: string): string => s.toLowerCase().replace(/\\s+/g, '-');\n`);
  const a = `apps/api/src/m${i}`;
  w(
    `${a}/schema.ts`,
    `import { sqliteTable } from 'drizzle-orm/sqlite-core';\n\nexport const t${i} = sqliteTable('t${i}', (t) => ({\n  id: t.integer().primaryKey(),\n  name: t.text().notNull(),\n  status: t.text().notNull(),\n}));\n`,
  );
  w(
    `${a}/adapter.ts`,
    `import type { Repo${i}, Entity${i} } from '@app/domain';\nimport { t${i} } from './schema';\n\nexport class Drizzle${i} implements Repo${i} {\n  readonly table = t${i};\n  async find(_id: number): Promise<Entity${i} | undefined> {\n    return undefined;\n  }\n}\n`,
  );
  w(
    `${a}/router.ts`,
    `import { z } from 'zod';\nimport { create${i} } from '@app/domain';\nimport { publicProcedure, router } from '../trpc/init';\n\nexport const m${i}Router = router({\n  list: publicProcedure.query(() => [] as string[]),\n  create: publicProcedure.input(z.object({ name: z.string() })).mutation(({ input }) => create${i}(1, input.name)),\n});\n`,
  );
  w(
    `${a}/routes.ts`,
    `import { Hono } from 'hono';\nimport { Drizzle${i} } from './adapter';\n\nexport const r${i} = new Hono();\nr${i}.get('/m${i}', (c) => c.json([]));\nr${i}.post('/m${i}', async (c) => c.json(await new Drizzle${i}().find(1)));\n`,
  );
  w(
    `${a}/service.ts`,
    `import { create${i}, slug${i}, type Status${i} } from '@app/domain';\nimport { t${i} } from './schema';\n${prev ? `import { run${prev} } from '../m${prev}/service';\n` : ''}\nexport function run${i}(s: Status${i}): string {\n  ${prev ? `run${prev}({ kind: 'draft' });\n  ` : ''}return slug${i}(create${i}(1, String(t${i}) + s.kind).name);\n}\n`,
  );
  w(`apps/web/src/m${i}.css`, `.m${i} {\n  margin: 0;\n}\n`);
  w(
    `apps/web/src/m${i}.tsx`,
    `import './m${i}.css';\nimport { useState } from 'react';\nimport { client } from './client';\n\nexport function View${i}() {\n  const [n, setN] = useState(0);\n  const load = async () => {\n    const list = await client.m${i}.list.query();\n    const made = await client.m${i}.create.mutate({ name: 'x' });\n    setN(list.length + made.id);\n  };\n  return (\n    <button className="m${i}" onClick={() => void load()}>\n      {n}\n    </button>\n  );\n}\n`,
  );
}
const counts = { files: 4 + 10 * n, trpcCalls: 2 * n, tables: n, unions: n, routes: 2 * n, portsAdapters: n, signatures: n };
w('expected-counts.json', JSON.stringify(counts) + '\n');
console.log(JSON.stringify({ out, ...counts }));
