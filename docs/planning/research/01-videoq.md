# 01. VideoQ のアーキテクチャ・依存ライブラリ・抽出対象

調査日: 2026-12-09。対象: https://github.com/videoq-jp/videoq を `git clone --depth 1` したもの（読み取りのみ。npm install・テスト・スクリプトは未実行）。
参照表記: `videoq@65e242e:<path>:<line>`（65e242e = 下記の固定commitの短縮形）。

凡例: 【確認】= ソース/設定/lockfileを直接読んで確認。【推測】= 読んだ事実からの推論。未実行の動作は全て「未検証」。

---

## 1. 確認した事実

### 1.1 リポジトリ全体

- 【確認】追跡ファイル 4,670。内訳上位: `apps/api` 1,770、`apps/web` 625、`.github/scripts` 369、`docs/*` 約550、`apps/worker`(Python) 174、`apps/inference` 73、`apps/demo-video` 73、`apps/docs` 70、`packages/trpc` 50、`packages/domain` 25、`infra/*`、`charts/*`。
- 【確認】npm workspaces: `apps/api`, `apps/docs`, `apps/demo-video`, `apps/web`, `packages/*`（`videoq@65e242e:package.json:5-11`）。`apps/worker`・`apps/inference` はPythonでworkspace外。
- 【確認】パッケージマネージャ `npm@12.2.3`、lockfileは `package-lock.json`（lockfileVersion 3、2,527 packages、1.35MB）。pnpm/yarn/bun lockは無い。Node `26.14.0`（`.node-version`/`.nvmrc`）、Python `3.14.10`（`.python-version`）。
- 【確認】git submodule `whisper.cpp`（`.gitmodules`）。
- 【確認】設計書26.1記載の blob SHA 4件は固定commitのblobと全て一致（web 8cf1a7a2…, api 16ced628…, trpc b1cbf861…, root 6a340c15…）。`packages/domain/package.json` は f786868b…（設計書に未記載）。

### 1.2 ライセンス・NOTICE・商標

- 【確認】ルート `LICENSE` は **PolyForm Noncommercial License 1.0.0**（`videoq@65e242e:LICENSE:1`）。`apps/worker/LICENSE` も同一内容。
  - 非商用目的のみ許諾（Noncommercial Purposes / Personal Uses / Noncommercial Organizations）。配布・改変・派生物作成は「permitted purpose」に限る。sublicense不可（No Other Rights）。
  - 配布時義務: 条文またはURLと `Required Notice:` 行の同梱。LICENSE内の該当行は `Required Notice: Copyright (c) 2026 Yuki Harada`（`LICENSE:21`。PolyFormの例示ブロック位置に書かれている）。
  - README の License 節は LICENSE を参照するのみ（`README.md:410-412`）。
- 【確認】`apps/web/NOTICE` と `apps/web/THIRD_PARTY_LICENSES.md`: UI部品は非公式レジストリ `videoq-jp/shadcn-digital-agency-jp` から同期したもので、`digital-go-jp/design-system-example-components-react`（MIT, Copyright (c) 2025 デジタル庁）に由来/着想。デジタル庁公式製品ではない旨を明記。
- 【確認】商標/資産: `assets/brand/`（icon.svg、各PNG、README）。VideoQロゴ・ソーシャルカード、`apps/web/public` のアイコン/OG画像、`videoq.jp` ドメイン、本番リソースID（D1 database_id、R2エンドポイントのアカウントID等が `apps/api/wrangler.jsonc:150-175` に平文）が存在。商標登録の有無はリポジトリからは判定不可。
- 【確認】依存のライセンス分布（lockfileの`license`欄集計）: MIT 2,039 / Apache-2.0 131 / ISC 103 / MIT-0 65 / BSD系 70 / MPL-2.0 18 / `SEE LICENSE IN LICENSE.md` 17（全て `@remotion/*` = apps/demo-video）/ LGPL-3.0-or-later 10（全て `@img/sharp-libvips-*`）/ EPL-2.0 1（elkjs）/ MPL-1.1 1（lunr-languages）。
  - 抽出候補のうち非MIT系: `mediabunny` MPL-2.0（動画固有、除外）、`class-variance-authority` Apache-2.0、`drizzle-orm` Apache-2.0、`typescript`(6/7) Apache-2.0、`playwright` Apache-2.0、`openai` Apache-2.0、`lucide-react` ISC、`wrangler`/`@cloudflare/workers-types` MIT OR Apache-2.0。

### 1.3 DB: 設計書の前提と異なる（最重要）

- 【確認】**VideoQクラウド本番は既にD1**。`apps/api/wrangler.jsonc:131` `"PERSISTENCE_BACKEND": "d1"`、`:168-175` に `d1_databases`（binding `DB`、`migrations_dir: "drizzle-d1"`）、`:176` Vectorize。ファイル冒頭コメント「クラウド本番は D1 / Vectorize、ローカルは PostgreSQL」。
- 【確認】`docs/operations/d1-production-readiness.md:3-8`「現行リポジトリの本番設定はD1・768次元Vectorize・Workers AIを選択する。オンプレミスはPostgreSQL/pgvectorを維持する」「『Neonを継続』という過去の記述を現在の配備指示として使わない」。ただし同文書自身が「実リソースのライブ照合は未実施」と注記。
- 【確認】**二重バックエンド構成**。`apps/api/src/persistence/backend.ts`: `cloud`→D1、`onprem`/Node→PostgreSQL。edition未指定は移行期間の互換でPostgreSQL（＝`wrangler dev` のトップレベル設定は Hyperdrive + ローカルPostgreSQL、`wrangler.jsonc:74`）。
- 【確認】Drizzle schema は方言別に2系統:
  - PostgreSQL: `apps/api/src/db/schema/{modern,better-auth,lms,agent-skills,youtube-recovery}.ts`（`pgTable` 61定義）、設定 `drizzle.config.ts`（dialect postgresql, out `./drizzle`, 72 SQLファイル、snapshot 0070まで）。
  - SQLite/D1: `apps/api/src/db/schema/sqlite/*.ts`（14ファイル、`sqliteTable` 73定義、1,353行）、設定 `drizzle.d1.config.ts`（dialect sqlite, out `./drizzle-d1`, 0000〜0025 の26 migration + meta）。
- 【確認】migration方式: PG は `scripts/db-migrate.sh`（baseline stamp → `scripts/migrate-database.ts` → 後処理）、`drizzle-kit push` 禁止のコメント（`drizzle.config.ts`）。D1 は `drizzle-kit generate --config drizzle.d1.config.ts` + wranglerの `migrations_dir`。CIで `db:check` / `db:d1:check` / `db:d1:manifest:check` / `db:verify`（`.github/workflows/ci.yml:638-641`）。
- 【確認】pg固有機能（PG schema内の出現数）: `vector(` 2、`jsonb(` 23、`.array()` 17、`uuid(` 27、`timestamp(` 71、`bigint(` 58、`pgEnum` 0、`check(` 59。SQLite schema側は `customType` 2（`sqlite/columns.ts`）、`check(` 67。D1データ規約は `docs/design/d1-persistence-migration.md`「D1データ規約」（UUID=TEXT、JSON=TEXT、Boolean=0/1、日時=UTC ISO8601、pgvector 2テーブルはD1に作らずVectorizeへ）。
- 【確認】生SQL（Drizzle `sql` タグ）使用数（`apps/api/src`、テスト除く）: **1,910箇所 / 144ファイル**。内訳: `persistence/d1` 1,243（58/77ファイル）、`persistence/postgres` 490（50/64）、`persistence/*-policy-sql.ts` 等 73、`db/` 99、`runtime/` 5。`features/`・`domain/`・`application/`・`integrations/`・`lib/`・`repositories/`・`middleware/` は **0**。`sql.raw(` 3。D1側で `json_each/json_extract/json_object/json_group_array` 179、`RETURNING/.returning(` 63。
- 【確認】トランザクション: `.transaction(` 63箇所/32ファイル（`persistence/postgres` 28ファイル、他 onprem-accounts・auth-security・postgres-rate-limit）。生 `BEGIN/COMMIT/ROLLBACK` 24箇所/6ファイル（全て `persistence/postgres`）。行ロック `.for('update'|'share')` 99、`FOR UPDATE/SHARE` 文字列 4、advisory lock 6。**D1側は `.transaction(` 0**、代わりに Drizzle `db.batch([...])` 40箇所/16ファイル（全て `persistence/d1`、ヘルパ `runD1Batch` = `db/d1/query-builders.ts:54`）。直接 `.prepare(` は17箇所/11ファイル（`persistence/factory.ts` の ping、search-index、background-jobs 等）。
- 【確認】D1での原子性は「単一batch内の条件付きupsert/update + 冪等性レコード + Outbox」で実現（`docs/design/d1-persistence-migration.md` の各「続行実装」節）。PG側の `FOR UPDATE`/advisory lock と同じ業務契約を、共通契約テスト（`apps/api/test/persistence/` 194ファイル、`*.d1.integration.test.ts` と `*.postgres.integration.test.ts` の対）で両DBに課している。
- 【確認】接続: D1 = `drizzle(database)`（`db/d1/connection.ts`、relational API不使用のコメント）。PG = `pg.Client` をリクエスト毎に生成し `drizzle-orm/node-postgres`（`db/pool.ts`）。`@neondatabase/*` は依存に無い（ESLintの禁止リストに名前だけ残存）。

### 1.4 バックエンドのレイヤー構造（ARC-05用の事実）

- 【確認】`apps/api/src` 直下は**レイヤー単位のトップレベル + 各レイヤー内でコンテキスト/機能単位**のハイブリッド。`packages/modules/<domain>/{domain,application,adapters}` 形式ではない。

  | ディレクトリ | ファイル数 | 役割 |
  |---|---|---|
  | `domain/<context>/` | 92 | 純粋な業務ルール。context = billing, conversation, identity, learning, lms, media, operations, qa, search（9） |
  | `application/` | 34 | ユースケース部品、`errors.ts`（`ApplicationError` + `FailureKind`）、`use-case-bus.ts`、`scenario.ts` |
  | `features/<feature>/` | 170 | 26機能。`routes.ts`（Hono raw HTTP）、`service.ts`、`core.ts`、`ports.ts`、`use-cases/` が機能毎に混在 |
  | `persistence/contracts/` | 65 | Repository Port（TypeScript `interface`/型、例 `course-repository.ts` の `CourseRepository`） |
  | `persistence/{d1,postgres,memory}/` | 77/64/1 | Port実装（Adapter）。`*-policy-sql.ts` は domain policy を SQL式へ写す共有部品 |
  | `persistence/factory.ts` | 571行 | backend判定 + 動的importでAdapter生成（永続化のcomposition） |
  | `integrations/` | 56 | 外側の組立（production/stub composition、`generated/registry.ts`、`prototype/`） |
  | `repositories/` | 23 | 旧Repository層の残存（mapping等を persistence から参照） |
  | `db/` | 29 | Drizzle schema、接続、方言別query builder |
  | `trpc/` | 10 | `context.ts` が handler を束ねて `TrpcContext.call` に注入 |
  | `lib/` 62, `middleware/` 7, `runtime/` 9, `shared/` 23, `tools/` 12, `durable-objects/` 3, `workflows/` 1 | | 実行基盤・外部SDK・MCPツール等 |

- 【確認】composition root は単一ではなく分散: `src/index.ts`（Workers entry）、`src/app.ts` `createApp()`（Hono組立）、`src/trpc/context.ts`（リクエスト毎のhandler束ね）、`src/persistence/factory.ts`、`src/integrations/*`、`src/runtime/{node,prototype}.ts`（オンプレ/プロトタイプ entry）。DIコンテナ不使用、関数ファクトリ + 動的import。
- 【確認】Portの定義方法: `persistence/contracts/*.ts` の `interface XxxRepository`、および `features/*/ports.ts`。戻り値は例外ではなく**判別可能ユニオン**が多い（例 `Promise<{notFound:true}|{course:CourseDetail}>`、`{ok:true;…}|{idempotencyConflict:true}`）。汎用 `Result<T,E>` 型・neverthrow・fp-ts・Effect は**不使用**（grep 0件）。アプリ層の失敗は `ApplicationError(kind, code, …)` を throw し、tRPC `errorFormatter`（`packages/trpc/src/init.ts`）で `applicationCode` に変換。
- 【確認】DDD要素: bounded context 単位の `domain/<context>`、policy関数中心（`export class` は domain 11 / application 4 のみ）、Brand型 0、Entity/Aggregateクラスは基本的に無く「純粋関数 + 判別ユニオン + policy を SQL/boolean 両方に解釈する tagless 風の抽象」（例 `domain/learning/invitation-lifecycle.ts` の `InvitationChoice<Predicate, Value>`）。`Date.now()`/`new Date()` を domain/application で禁止し時刻注入。Outbox・冪等性レコード・lease/fencing token あり。
- 【確認】境界の機械的強制: `apps/api/eslint.config.mjs` の `no-restricted-imports`（正規表現allowlist）/`no-restricted-syntax`（動的import・`import type()`・require 禁止）で、domain→自context+公開policy+`@videoq/domain/*` のみ、application/contracts→application+domain のみ、features/lib/middleware/trpc 等→DB SDK・schema・adapter禁止。加えて `tsconfig.application.json`（`lib: ["ESNext"]`, `types: []` のDOM/Node無しグラフで内側だけ型検査）、`test/architecture-boundaries.test.ts`、`docs/architecture/domain-rule-ownership.json`（27ルールの所有先・consumer・契約テスト対応）、`clean-architecture-migration.json`（`status: complete`、6要求）。
- 【確認】`application/use-case-bus.ts`（29行）: 型付きレジストリ dispatch。`scripts/scaffold-use-case.mjs`（`npm run use-case:new`）が contracts/service/production・stub composition/JSON fixture/回帰テストを生成し `integrations/generated/registry.ts` に登録。`npm run dev:prototype` でDB・binding無しに全tRPC手続きを in-memory/JSONシナリオで起動（`docs/architecture/video-clean-architecture-adoption.md`）。→ 設計書24節（生成CLI）・ARC系に直接流用可能な前例。
- 【確認】tRPC契約の置き場: `packages/trpc`（`@videoq/trpc`）が **router本体・入力/出力Zod schema・`TrpcContext` 型**を所有し、各 procedure は `.input().output().query(({ctx,input}) => ctx.call("courses.list", input))` で handler へ委譲（`packages/trpc/src/routers/courses.ts`）。実装は `apps/api/src/trpc/handlers/*` が `ProcedureHandlers` を満たして注入。web は `import type { AppRouter } from '@videoq/trpc'`。`packages/trpc` の runtime依存は `@trpc/server`・`zod`・`@videoq/domain` のみ。全JSON APIはtRPC（82手続き、文書記載）、raw HTTPは billing webhook/upload/chat SSE/MCP/LTI 等に限定（`app.ts`）。
- 【確認】`packages/domain`（`@videoq/domain`）は依存ゼロの共有カーネル（17ファイル）。大半が動画/講座固有（chat, transcript, youtube, video-upload, course-*）。汎用寄りは `text-value.ts`、`deployment.ts`、`share-slug.ts`、`billing-catalog.ts`。

### 1.5 認証（Better Auth）

- 【確認】`apps/api/src/lib/auth.ts`（417行）`createAuthWithPersistence(env, persistence, profile)`: `betterAuth({ database: persistence.adapter, basePath: "/api/auth", … })`。プラグイン: `admin`, `jwt`, `magicLink`（cloudのみ）, `username`（`better-auth/plugins`）、`apiKey`（`@better-auth/api-key`）、`oauthProvider`（`@better-auth/oauth-provider`、MCP用OAuth AS）。Google social login は `features(env).googleLogin` かつ client id/secret 設定時のみ。email/password は onprem のみ有効、cloudは magic link + Google。
- 【確認】Drizzle adapter: `@better-auth/drizzle-adapter`。D1 = `provider: "sqlite", transaction: false`（`persistence/d1/auth.ts:16`、コメント「D1 does not support interactive SQL transactions… Better Auth must not issue BEGIN here」）、原子性が必要な OAuth grant 削除は `OAuthGrantRepository`（D1 batch）で上書き。PG = `provider: "pg", transaction: true`（`persistence/postgres/auth.ts:13`）。テーブルは `users`（複数形にマップ）/session/account/verification/apikey/jwks/oauth* の13。
- 【確認】`persistence/auth.ts` `withAuth(env, op, profile)` がリクエスト毎に auth インスタンスを生成（"full"/"browser" プロファイル）。
- 【確認】web側: `better-auth/react` `createAuthClient` + `magicLinkClient, usernameClient, apiKeyClient, oauthProviderClient`（`apps/web/src/lib/auth-client.ts`）。

### 1.6 フロントエンド

- 【確認】React Router `8.5.3` を **declarative mode** で使用: `main.tsx:3,9` で `BrowserRouter`、`App.tsx:132` `<Routes>`、ページは `React.lazy`。`createBrowserRouter`/loader/action/`@react-router/dev`（framework mode）は不使用。SSRではなく、ビルド後 `scripts/prerender.mjs` + `entry-prerender.tsx`/`entry-public-document.tsx`（`StaticRouter`）で公開ページのみ静的プリレンダ。
- 【確認】TanStack Query + tRPC: `@trpc/tanstack-react-query` の **`createTRPCOptionsProxy<AppRouter>({ client, queryClient: () => appQueryClient })`**（`lib/trpc.ts:91`）。`TRPCProvider`/`useTRPC` のContext方式ではなくモジュールsingleton。リンクは `unauthorizedLink`（401→イベント）+ `splitLink`（`independentLoading` contextで非batch）+ `httpBatchLink`、`credentials: 'include'`、`Accept-Language` ヘッダ。使用箇所（テスト/stories除く）: `useQuery`系 31、`useMutation` 47、`.queryOptions(`/`.infiniteQueryOptions(` 25、`.mutationOptions(` 27、`.queryFilter/pathFilter/queryKey` 67、`appTrpcClient.` 直接呼出 25。
- 【確認】セッション切替時のキャッシュ破棄: `queryClient.ts:17` `export let appQueryClient` を `replaceAppQueryClient()` で**丸ごと差し替え**、`AuthProvider.tsx:35,72` が `QueryClientProvider` を張り替える。既定 `retry:false, refetchOnWindowFocus:false`。キャッシュ更新規約は `lib/cacheInvalidation.ts`（`cancelQueries`→`invalidateQueries` の `refreshQuery`）。
- 【確認】非RPC通信の例外: 生 `fetch(` 10箇所（Moodle/Teaching/LMS pairing の raw HTTP、sign-out、landing analytics、`lib/api.ts`/`jsonFetch.ts` ラッパ）、SSE は `eventsource-parser`（1箇所）、multipart upload。
- 【確認】状態管理: グローバルストア無し（zustand/redux/jotai 依存無し）。`createContext` は3箇所（Feedback, Dialog portal, MessageBody inline。認証状態は Better Auth client + `AuthProvider` の QueryClient 張り替えで扱う）、`useReducer` 0、`useSyncExternalStore` 2。
- 【確認】フォーム: フォームライブラリ無し。`useState` + `FormData` + `useMutation`（`hooks/useAuthForm.ts`）。`<form` 11箇所。**web から zod の直接importは0**（検証はサーバのtRPC入力schema、エラーは `applicationCode`/`details` を表示）。React 19 の `useActionState`/`useFormStatus`/`useOptimistic` は0。
- 【確認】i18n: `i18next` + `react-i18next`、`src/i18n/config.ts`、リソースは静的import（`locales/{ja,en}/*.json`、ja既定、`/en` パスで英語）。言語検出プラグイン・遅延ロード無し。
- 【確認】ディレクトリ: `src/{pages, components/{ui,common,layout,auth,chat,video,…}, hooks, lib, application, i18n, styles, content}`（技術種別単位。feature単位ではない）。`src/application/*.ts`（25ファイル）は React/RPC非依存の純粋workflowで、ESLintで `@videoq/domain/` と相対importのみ許可（`apps/web/eslint.config.js`）、`tsconfig.application.json` でDOM無し型検査。
- 【確認】デジタル庁DS由来（除去対象）:
  - `src/components/ui/*`（27部品 + `__tests__`、計31ファイル）— shadcn形式、`scripts/sync-digital-agency-ui.mjs`（registry `videoq-jp/shadcn-digital-agency-jp`、last synced v0.8.6、`npx shadcn@latest add`）で同期
  - `src/lib/digital-agency/cn.ts`（`extendTailwindMerge`）、`components.json`（shadcn設定）
  - `src/styles/digital-agency.css`（485行）、`digital-agency.tokens.json`（712行）、`digital-site.css`、`VideoQTheme.stories.tsx`
  - `NOTICE`、`THIRD_PARTY_LICENSES.md`、npm script `ui:sync`/`ui:check`、`scripts/check-design.mjs`
  - `digital-agency` 文字列を含む src ファイルは48
- 【確認】Radix直接importは `components/ui` 内のみ: `@radix-ui/react-slot`（6ファイル）、`react-checkbox`（1）、`react-select`（1）。`class-variance-authority` も `components/ui` 内のみ（18ファイル）、`tailwind-merge` は `lib/digital-agency/cn.ts` のみ。→ ui除去でこの5依存は全て不要化。
- 【確認】optional依存のimport箇所: `lucide-react` 31、`@dnd-kit/*` 9、`recharts` 2、`react-markdown` 1、`katex` 1、`eventsource-parser` 1、`mediabunny` 1。
- 【確認】Vite設定 `apps/web/vite.config.ts`: `@vitejs/plugin-react-swc`、`/api`・`/health`・`/ready` を `127.0.0.1:8787` へproxy、`build.rolldownOptions.output.manualChunks`（Vite 8 = Rolldown）、onprem用HTML差替プラグイン、`deploymentAliases`。Tailwind 4 は `@tailwindcss/postcss`（`postcss.config.mjs`）。`javascript-budgets.json` でバンドル予算検査。
- 【確認】配信: `apps/web/wrangler.jsonc` = Workers Static Assets + `worker/index.ts`（`run_worker_first` でSEO/legal等を処理）。オンプレは nginx。

### 1.7 品質基盤

- 【確認】TypeScript二本立ての実態（`package.json:64,76,78`、lockfile）:
  - `typescript` という名前には **`@typescript/typescript6@6.0.2`**（JS実装、bin は `tsc6` のみ）を alias。ESLint/typescript-eslint/Storybook等が `require('typescript')` するAPI用。
  - `@typescript/native` という名前には **`typescript@7.0.2`**（native、bin `tsc`、プラットフォーム別 optionalDependencies 20種）。npm script の `tsc` はこちら。
  - root `overrides: { "typescript": "$typescript" }` で全依存のtypescriptをTS6 aliasへ強制。
  - `scripts/test-eslint.mjs`（`npm run test:lint`）が「`tsc --version` が native の版」「`require('typescript').createProgram` が関数」「型情報lintルール（no-floating-promises 等）が実際に発火」をprobeファイルで検証。
  - npm registry確認: `typescript@latest = 7.0.2`、`typescript-eslint@8.73.0` の peer は `typescript >=4.8.4 <6.1.0`（＝TS7を直接は受け付けないためaliasが必要）。
- 【確認】ESLint: flat config、root `eslint.shared.mjs` `workspaceConfig()`（`@eslint/js` recommended + `tseslint.configs.recommendedTypeChecked` + react-hooks flat recommended、テスト/stories向け緩和）。各workspaceが `tsconfig.eslint.json` を持つ。
- 【確認】Vitest 5: web = `vitest.config.ts` の `projects: [unit, storybook]`、unit は jsdom + Testing Library + `vitest.setup.ts`、coverage v8（閾値50%）。storybook project = `@storybook/addon-vitest` + `@vitest/browser-playwright`（chromium headless）。api = `vitest.config.ts`（Node）+ `vitest.workers.config.ts`（`@cloudflare/vitest-plugin`、workerd/Miniflare、D1実migration適用）+ `vitest.ownership.config.ts`。テスト数: api `test/**/*.test.ts` 549、web test 143、stories 65。
- 【確認】**MSW は Storybook 専用**: `msw` を import するのは `.storybook/preview.tsx`、`.storybook/mocks/*`、一部 `*.stories.tsx`（28ファイル）。`vitest.setup.ts` に msw 無し。unitテストは `createAppTrpcClient({ fetchFn })` 等の注入で代替。`msw-storybook-addon`、`mockServiceWorker.js` は `.storybook/public`。
- 【確認】**Playwright のE2Eスイートは存在しない**: `playwright.config.*` 無し、`@playwright/test` 依存無し。`playwright` パッケージは (a) Vitest browser provider、(b) `.github/moodle-cpu`・`.github/onprem-lab` 等の運用スクリプト、(c) api devDependency として使用。
- 【確認】Storybook 10.6.9: `@storybook/react-vite`、addons = docs / a11y / vitest / msw-storybook-addon、telemetry無効（`.storybook/main.ts`）。
- 【確認】CI `.github/workflows/ci.yml`（35 workflow中の主CI）: `npm ci --ignore-scripts`（workspace絞り込み）、`audit:signatures`、job = supply-chain / workflow-security / hono-test（lint, typecheck, db:check, db:d1:check, db:verify, test:unit, test:workers, build:node）/ worker-test(Python) / frontend-lint / frontend-test / frontend-coverage / frontend-build（build, JS予算, cf-typegen, worker test, CSP）/ frontend-storybook（build + browser test）/ docs-build / container / terraform 等。`.github/dependabot.yml`、CodeQL あり。

### 1.8 宣言版と lockfile 解決版の照合（設計書 26.2 / 26.4 / 26.5）

**宣言版**: 設計書の表・本文に書かれた宣言値は、固定commitのmanifestと**全件一致**（差異0）。
**解決版が宣言の下限と異なるもの（全件）**:

| パッケージ | 設計書の宣言版 | lockfile解決版 | 備考 |
|---|---|---|---|
| better-auth（web） | ^1.7.7 | **1.7.29** | api側 ^1.7.25 も 1.7.29。単一コピー |
| better-auth（api） | ^1.7.25 | **1.7.29** | |
| @better-auth/drizzle-adapter | ^1.7.18 | **1.7.29** | peer: `drizzle-orm ^0.45.2 \|\| >=1.0.0-rc.1 <2`、`@better-auth/core ^1.7.29` |
| @radix-ui/react-slot | ^1.2.3 | **1.5.0** | excluded対象 |
| tailwindcss | ^4.1.18 | **4.3.5** | `@tailwindcss/postcss` 4.3.5 と揃う |
| storybook | ^10.6.1 | **10.6.9** | addons ^10.6.9 と揃う |
| msw | ^3.0.6 | **3.0.8** | |
| @testing-library/user-event | ^14.6.12 | **14.6.13** | |
| hono | ^4.13.19 | **4.13.21** | |
| zod（packages/trpc） | ^4.6.5 | **4.6.7** | root override `^4.6.5`、単一コピー 4.6.7 |
| @types/react | ^19.2.5 | 19.3.0 | 設計書に記載無し（参考） |
| @hono/node-server | ^2.1.8 | 2.1.11 | 設計書に記載無し（オンプレ用） |
| @cloudflare/workers-types（api） | ^5.20261123.1 | 5.20261129.1 | web は 5.20261129.1 固定 |
| @langchain/langgraph-checkpoint-postgres | ^1.1.3 | 1.1.4 | 除外対象 |

**同一パッケージの複数版（lockfile内）**:

| パッケージ | 版 | 意味 |
|---|---|---|
| wrangler | 4.166.0（hoist、api）/ 4.169.1（apps/web ローカル） | 設計書26.5の記載どおり2版が共存 |
| vite | 8.3.8（api・web各ローカル）/ **8.3.4**（hoistされた別コピー） | `vite.config.ts` に「plugin-react-swc は hoist された vite を解決し Plugin 型が異なる」ためのキャストあり。設計書に未記載 |
| miniflare | 5.20261101.0-beta / 5.20261119.0-beta / 5.20261127.1-beta | wrangler 2版 + api直接依存 |
| playwright / playwright-core | 1.65.1 / 1.64.0 | |
| esbuild | 0.28.2 / 0.28.1 / 0.25.12 | override `@esbuild-kit/core-utils → ^0.25.0` |
| undici | 8.13.1 / 7.30.2 / 7.30.1 | override `undici@7` |
| katex | 0.19.1（web）/ 0.18.10（mermaid経由、override） | |
| react-router | 8.5.3（web）/ 5.3.4（Docusaurus経由） | docs除外で解消 |

単一コピーで宣言＝解決: react/react-dom 19.3.1、react-router 8.5.3（web）、@tanstack/react-query 5.108.3、@trpc/* 11.32.2、drizzle-orm 0.45.4、drizzle-kit 0.31.11、vitest 5.0.5（override `^5.0.3` と矛盾なし）、eslint 10.15.0、typescript-eslint 8.73.0、@vitejs/plugin-react-swc 4.3.3、i18next 27.2.4、react-i18next 18.0.3、lucide-react 1.77.0、stripe 23.2.0、zod 4.6.7。

**設計書に書かれていないが manifest に存在する汎用依存**: `@tanstack/react-query-devtools ^5.108.3`、`@vitest/ui`、`jose ^6.2.18`、`@hono/node-server`、`@cloudflare/vitest-plugin ^1.9.0`、`miniflare`、`tsx`、`esbuild`、`dotenv`、`globals`、`@eslint/js`、`@types/*`、web `optionalDependencies`（linux向け native binary 18件を版固定: esbuild/rollup/swc/tailwind oxide/lightningcss）、root overrides（`serialize-javascript`, `postcss-selector-parser`, `fast-uri`, `qs`, `minimatch`, `glob`, `ws@7/8`, `websocket-driver` 等のセキュリティ固定）。

### 1.9 Python

- 【確認】`apps/worker`（`videoq-worker`、SQS/Lambda worker、`pyproject.toml` + `uv.lock`）: 依存 `psycopg[binary]`, `openai`, `boto3`, `cryptography`, `numpy`。**DBアクセスあり**: `worker_python/{db.py, video_sql.py, transcription_checkpoints.py, job_diagnostics.py}` が psycopg で直接SQL（オンプレ/PostgreSQL時）。クラウド(D1)時は `internal_api.py` の署名付き内部API（`PERSISTENCE_BACKEND` 判定、`WORKER_INTERNAL_API_ORIGIN/SECRET`）経由で API に永続化を委譲。
- 【確認】`apps/inference/{whisper,whispercpp,llamacpp,vllm}`: whisper は `fastapi==0.165.0` + uvicorn。DBアクセスは確認範囲では無し（推論専用）。
- 全て動画/RAG固有で除外対象。ただし「Pythonは内部API経由でのみ永続化」という cloud 側の形は設計書 9.1（Python DBアクセス禁止）の前例になる。

### 1.10 抽出 inventory 案（core / optional / excluded）

**core（汎用基盤として抽出）**

| 対象 | 抽出内容 | 注意 |
|---|---|---|
| root `package.json` の devDependencies・`overrides`（typescript alias含む）、`eslint.shared.mjs`、`scripts/test-eslint.mjs`、`.node-version` | そのまま型として継承 | override のうち docusaurus/mermaid/sockjs/serve-handler 由来は不要 |
| `apps/api/src/app.ts` の骨格、`middleware/{request-id,logger,cors,security-headers,error-handler}.ts`、`shared/errors.ts`、`features/health` | Hono組立・共通middleware | 動画route・MCP/LTI metadata を除去 |
| `apps/api/src/application/{errors,use-case-bus,scenario}.ts` | エラー分類・typed bus | |
| `apps/api/src/persistence/{backend.ts, factory.ts の形, contracts の形}`、`db/d1/{connection,query-builders}.ts`、`db/schema/sqlite/{columns,better-auth}.ts` | **D1側のみ**抽出 | PG側（`persistence/postgres`, `db/pool.ts`, `db/schema/*.ts`, `drizzle/`）は抽出しない |
| `apps/api/src/lib/auth.ts` + `persistence/{auth.ts,d1/auth.ts,d1/oauth-grant-repository.ts}` | Better Auth + Drizzle(sqlite) + `transaction:false` | プラグインは Google social のみへ縮小（magicLink/username/apiKey/oauthProvider/admin/jwt は optional） |
| `apps/api/{drizzle.d1.config.ts, wrangler.jsonc の構造, vitest.config.ts, vitest.workers.config.ts, eslint.config.mjs の境界規則, tsconfig*.json}` | 設定の型 | 本番ID・route・queue・DO は除去 |
| `packages/trpc/src/{init,context,router の形,schema,text-value,resource-id,transport-limits}.ts` | 契約パッケージの構造（router+Zod in/out+`ctx.call`） | 手続き定義は全てVideoQ業務なので中身は作り直し |
| `apps/web/src/{main.tsx, AppRoot.tsx, App.tsx の route/lazy 構成}`、`lib/{trpc,queryClient,cacheInvalidation,jsonFetch,api-error,apiConfig,auth-client,authSession,session-events}.ts`、`components/auth/AuthProvider.tsx`、`components/common/FeedbackProvider`、`i18n/config.ts`、`hooks/{useAuth,useAuthForm,useInfiniteScroll}.ts` | Router/Query/tRPC/認証/i18n の統合方式 | UI表現は Astryx で再構築 |
| `apps/web/{vite.config.ts の proxy/chunk, vitest.*.config.ts, vitest.setup.ts, .storybook/{main.ts,preview.tsx,vite.config.ts}, eslint.config.js, tsconfig*.json}` | 品質基盤設定 | onprem分岐・SEO prerender は除去 |
| `.github/workflows/ci.yml` の frontend-* / hono-test job の手順 | CI手順の型 | |

**optional**

| 対象 | 理由 |
|---|---|
| `scripts/scaffold-use-case.mjs`、`integrations/{generated,prototype}`、`runtime/prototype*.ts`、`apps/api/prototype/` | 生成CLI(24節)・DB無しprototype の前例。KataStudio CLIへ再設計して取り込む価値あり |
| `features/billing/*`、`domain/billing/*`、`stripe`、`packages/domain/src/billing-catalog.ts` | billing module |
| Better Auth plugins（magicLink, username, apiKey, oauthProvider, admin, jwt）、`@hono/mcp`、`@modelcontextprotocol/sdk`、`jose` | auth/MCP module |
| `durable-objects/rate-limiter.ts`、`lib/rate-limit.ts` | レート制限 module |
| recharts、@dnd-kit/*、react-markdown/remark-*、katex、eventsource-parser、`@tanstack/react-query-devtools` | 設計書26.2どおり |
| `apps/web/worker/`、`scripts/{csp-audit,javascript-budget}.mjs`、`javascript-budgets.json` | 配信Worker・CSP・バンドル予算 |
| `lib/mail.ts`、`lib/secret-encryption.ts`、`shared/datetime.ts` | 汎用ユーティリティ |

**excluded**

| 対象 | 理由 |
|---|---|
| `apps/worker`、`apps/inference`、`apps/security`、`whisper.cpp` submodule | 動画処理・推論（Python/C++） |
| `apps/docs`（Docusaurus）、`apps/demo-video`（Remotion: 独自ライセンス） | サイト/動画制作 |
| api: `features/{videos,chat,media,lti,lms,classroom,teaching,courses,course-*,evidence,qa,tags,material-management,mcp,worker-internal,maintenance}`、`domain/{media,search,conversation,lms,learning,qa}`、`tools/`、`workflows/`、`lib/{rag*,llm,embeddings,conversation*,youtube,…}`、`durable-objects/{chat-execution,task-scheduler}` | 動画/RAG/LMS固有 |
| api依存: `@langchain/*`、`langchain`、`langsmith`、`openai`、`js-tiktoken`、`@videoq-jp/langchainjs-*`、`pg`/`@types/pg`、`aws4fetch`、`@hono/node-server`（オンプレ） | 設計書26.5どおり + PG/オンプレ |
| `apps/api/src/persistence/postgres`、`db/postgres`、`db/pool.ts`、`db/schema/{modern,lms,…}.ts`、`drizzle/`（72 migration）、`scripts/d1-*.ts`（PG→D1移行ツール）、`.github/scripts/{cutover-*,d1-resource-*,backup-*}` | PG系・移行運用 |
| web: `components/ui/*`、`lib/digital-agency/`、`styles/digital-*`、`components.json`、`scripts/sync-digital-agency-ui.mjs`、`NOTICE`、`THIRD_PARTY_LICENSES.md`、`@radix-ui/*`、`class-variance-authority`、`tailwind-merge`、`clsx` | デジタル庁DS/shadcn由来 |
| web: `components/{video,chat,landing,seo,dashboard,home}`、`lib/{video*,chat*,transcript,multipartUpload,landing*,seo,…}`、`mediabunny`、prerender/SEO scripts | 動画/マーケ固有 |
| `infra/`、`charts/`、`artifacts/`、`docs/`、`assets/brand`、`.github/` の運用系、`Caddyfile.dev`、`docker-compose.yml` | VideoQ運用・商標資産 |
| 平文の本番識別子（D1 database_id、R2 account endpoint、route、bucket名） | テンプレートへ混入禁止 |

---

## 2. 根拠となる公式資料（確認日 2026-12-09）

| 資料 | URL / コマンド | 確認内容 |
|---|---|---|
| VideoQ リポジトリ（固定commit） | https://github.com/videoq-jp/videoq/tree/65e242ef48c6c46226ec3aea920aedfa115fe52d | 全項目 |
| PolyForm Noncommercial 1.0.0 | https://polyformproject.org/licenses/noncommercial/1.0.0 （LICENSE内に条文全文。サイト自体は未取得） | ライセンス条件はリポジトリ内条文で確認 |
| npm registry | `npm view <pkg>@<ver> version license` | react@19.3.1, react-router@8.5.3, typescript@7.0.2, @typescript/typescript6@6.0.2, vite@8.3.8, drizzle-orm@0.45.4, better-auth@1.7.29, @better-auth/drizzle-adapter@1.7.29, @trpc/tanstack-react-query@11.32.2, vitest@5.0.5, msw@3.0.8, storybook@10.6.9, zod@4.6.7, hono@4.13.21, wrangler@4.169.1, mediabunny@1.66.2 が実在しlicenseがlockfileと一致 |
| npm registry | `npm view typescript dist-tags` | latest 7.0.2 / beta 7.1.0-beta / rc 7.1.1-rc |
| npm registry | `npm view typescript-eslint@8.73.0 peerDependencies` | `typescript >=4.8.4 <6.1.0` |
| npm registry | `npm view @trpc/tanstack-react-query@11.32.2 peerDependencies` | react >=18.2.0, typescript >=5.7.2, @trpc/client・server 11.32.2 厳密, @tanstack/react-query ^5.106.0 |
| npm registry | `npm view @better-auth/drizzle-adapter@1.7.29 peerDependencies` | drizzle-orm `^0.45.2 \|\| >=1.0.0-rc.1 <2.0.0` |
| npm registry | `npm view drizzle-orm dist-tags` | 1.0.0-beta 系タグが多数存在（0.45系の後継が進行中） |

Cloudflare D1 / Better Auth / Drizzle の公式docsは本調査では取得していない（VideoQ文書内のリンク参照のみ）。該当主張は「未検証」に記載。

---

## 3. 参照したリポジトリの commit SHA

| 項目 | 値 |
|---|---|
| リポジトリ | https://github.com/videoq-jp/videoq |
| 完全SHA | `65e242ef48c6c46226ec3aea920aedfa115fe52d` |
| ブランチ | `main`（デフォルトブランチ、shallow clone depth 1） |
| commit日時 | 2026-12-07T02:52:55Z（author/committer同一） |
| commit件名 | Merge pull request #1951 from videoq-jp/dependabot/npm_and_yarn/npm-security-41d2db31bb |
| clone先 | `<scratch>/repos/videoq` |

---

## 4. 技術的な制約

1. **ライセンス**: PolyForm Noncommercial 1.0.0 は商用利用・sublicense を許さない。KataStudio 本体または生成テンプレートへ VideoQ のコードを複製して OSS（MIT等）として配布する、あるいは商用イベント/有償提供で使う場合、現ライセンスのままでは不可。ライセンサー本人による別ライセンス付与（dual license / 抽出部分の再許諾）が必要。
2. **D1は対話的トランザクション不可**（VideoQのコードコメントと設計文書の記載。Cloudflare公式docsでの再確認は未実施）。VideoQは Drizzle `db.batch` + 条件付きDML + 冪等性レコード + Outbox で代替。Better Auth は `transaction:false` 必須で、複数行の原子性は別Repositoryで補う必要がある。
3. **生SQL比率が高い**: D1 Adapter 77ファイル中58ファイルが `sql` タグを使用（1,243箇所）。設計書 DB-08〜13 の「sqlタグ原則禁止」をそのまま適用すると、VideoQのD1 Repository実装はほぼ流用できない。
4. **TypeScript二本立て必須**: typescript-eslint 8.73 の peer は `<6.1.0`。native TS7 を型検査に使うには alias + override の構成が必要で、`npm` 以外のパッケージマネージャでの再現性は未検証。native TS7 は platform別 optionalDependencies に依存（Sandboxイメージのarchと一致が必要）。
5. **npm workspaces の hoist 起因の型不一致**: vite が 8.3.8/8.3.4 の2コピーになり `as unknown as PluginOption` キャストが必要になっている。web の `optionalDependencies` で linux native binary を版固定している（CI/コンテナでの `npm ci --ignore-scripts` 対策と推測）。
6. **tRPC router が共有パッケージ側**にあり handler を `ctx.call` で注入する方式のため、web は `@trpc/server` を型のために依存に持つ（設計書26.2「ブラウザへサーバ実装をbundleしない」は type import で満たしている。バンドル検査は未検証）。
7. **React Router は declarative mode**。data router の loader/action・framework mode の規約は VideoQ に前例が無い。
8. **MSW は Storybook 専用、Playwright E2E は無い**。FE-03 の「MSW・Playwrightを固定依存で実行」は VideoQ からの「移植」ではなく新規設計になる。
9. VideoQ の汎用部分と業務部分はファイル単位で混在（例 `lib/auth.ts` が `domain/lms/resource-access` を import、`AuthProvider`・`trpc.ts` は汎用だが `packages/trpc` の手続きは全て業務固有）。機械的コピーでは独立ビルドできず、最小CRUDを書き起こす必要がある。

---

## 5. 未検証事項

- clone内のコードは一切実行していない: clean install、typecheck、lint、test、build、Storybook build、`dev:prototype` の起動可否は全て未検証。
- lockfile の `license` 欄は package.json 申告値の転記であり、各パッケージの同梱LICENSE全文・NOTICE義務は未確認。
- PolyForm Noncommercial の「教育機関のイベント」「OSS公開」「生成テンプレートへの複製配布」への適用可否の法的評価。ライセンサー（LICENSEの Required Notice の名義人）以外のコントリビュータ著作権の有無（shallow clone のため履歴未確認）。
- VideoQ 商標登録の有無、ロゴ等資産の権利関係。
- Cloudflare D1 の現行仕様（batchの原子性、対話的transaction非対応、サイズ/行数制限）、Better Auth 1.7 の D1/sqlite adapter 公式サポート範囲、Drizzle 0.45 の D1 batch 型付けの公式docsによる確認。
- 本番が実際にD1で稼働しているか（リポジトリの設定と運用文書の記載のみ。ライブ照合なし）。
- `@typescript/native` (TS 7.0.2) と Vite 8 / Storybook 10 / Vitest 5 の組合せが Cloudflare Sandbox コンテナ（linux arm64/x64）で動作するか。
- `@astryxdesign/*` と Tailwind 4 / `@vitejs/plugin-react-swc` / StyleX の共存（VideoQに前例なし。担当外）。
- web バンドルに `@trpc/server` のサーバ実装が含まれないこと（`javascript-budgets.json` の中身は未精査）。
- `apps/api/src/repositories/`（23ファイル）の現在の役割の詳細、`features/` 各ファイルの汎用度の全件分類（ディレクトリ単位の分類に留めた）。
- `apps/docs`・`apps/demo-video` の manifest 詳細（除外対象のため版照合を省略）。

---

## 6. 設計書 v0.10 との矛盾

| # | 節 / 要求ID | 設計書の記述 | 実際（固定commit） |
|---|---|---|---|
| C1 | 5節（248行）、26.5、ADR-005、E09「D1移植」、DB-02 | 「VideoQ…Neon PostgreSQL…であり、D1化は別途移植が必要」「PostgreSQLからD1への移植は既存の決定を維持」 | VideoQ は**既に D1 実装を持ち本番設定も D1**。SQLite用 Drizzle schema（73テーブル）、`drizzle-d1/`（26 migration）、D1 Repository 77ファイル、Better Auth sqlite adapter、workerd上のD1契約テストが存在。「移植」ではなく「D1側の抽出」が正しい作業定義 |
| C2 | 9.1.1 DB-08〜13 | 生SQL（sqlタグ・raw）、`db.prepare/batch/exec` をアプリコードで原則禁止。Query Builder/Relational Query API を使用 | VideoQ の D1 Adapter は `sql` タグ 1,243箇所、`.prepare(` 17箇所、Relational Query API は意図的に不使用（`db/d1/connection.ts` コメント）。ただし生SQLは persistence/db 層に完全に閉じており（features/domain/application は0）、Drizzle `db.batch` は「型付きbatch」として許容範囲。**VideoQの永続化実装は DB-10 に不適合であり、そのままでは継承不可** |
| C3 | 26.4、FE-03、E38-03 | 「Vitest…MSW ^3.0.6…Playwright ^1.65.1…を基準」「native TS/ESLint/Vitest/MSW/Testing Library/Storybook/Playwright の実行証跡」「ブラウザE2Eを再現」 | MSW は Storybook 内でのみ使用（unitテストでは未使用）。Playwright は Vitest browser provider としてのみ使用、**E2Eスイート・`@playwright/test`・playwright.config は存在しない**。「移植」対象が無い |
| C4 | 26.2 最終段 | 「フォームは既存VideoQの実装を調査し、ReactとZodを基本にする」 | web は zod を直接 import していない（0件）。フォームは `useState` + `FormData` + `useMutation`、検証はサーバ側tRPC入力schema。クライアント側Zod検証の前例は無い |
| C5 | 26.3 | 「tRPCのqueryOptions/mutationOptionsと既存VideoQの統合方式を継承」 | 統合方式は `createTRPCOptionsProxy` + モジュールsingleton `appQueryClient` の差し替え（Context/`useTRPC` 方式ではない）。矛盾ではないが「継承」する具体形として明記が必要。生成アプリで複数QueryClient/テスト分離を行う際に singleton が制約になる |
| C6 | 29.9 ARC-05 | 「現行のレイヤー単位構造」対「`packages/modules/<domain>/{domain,application,adapters}`」の2案比較 | VideoQ はどちらでもない**第3の形**: 単一 `apps/api/src` 内で、トップレベルはレイヤー（domain/application/features/persistence/integrations）、各レイヤー内は context/feature 単位。workspace package 分割（`packages/domain/<context>` 等、設計書5節の生成プロジェクト案）は行っておらず、境界は ESLint allowlist + 別tsconfig + 境界テストで強制。比較ADRの選択肢に追加すべき |
| C7 | 5節 生成プロジェクト案、6節 | `packages/domain/<context>`, `packages/application/<context>`, `packages/adapters`, `packages/infrastructure`, `packages/contracts` | VideoQ の packages は `domain`（共有カーネル）と `trpc`（契約+router）の2つのみ。Application/Adapter/Infrastructure は `apps/api/src` 内。「VideoQの既存の汎用構成を優先」（26.3）と5節の構成案は両立しない |
| C8 | 1.2 / LEG-01 / 30節（1175行） | KataStudio を「open-source」と紹介する案、VideoQから汎用基盤を抽出（ST-01） | VideoQ は PolyForm **Noncommercial**。OSS（OSI準拠）でも商用可でもない。抽出コードを含む成果物の公開ライセンスと衝突 |
| C9 | 26.2 表 | Radix 3種を「excluded」、cva/clsx/tailwind-merge を「optional」 | 実importは cva・tailwind-merge・Radix とも `components/ui` と `lib/digital-agency/cn.ts` に限定。旧UI除去後は参照ゼロになるため cva/tailwind-merge も実質 excluded（clsx は cn 経由のみ） |
| C10 | 26.1 | 「blob SHAであり…実装前に単一commitで再取得」 | 再取得済み。4 blob とも一致。宣言版の差異0。解決版差異は 1.8 の表のとおり（better-auth 1.7.29、tailwindcss 4.3.5 等） |
| C11 | 26.5 | 「Wrangler ^4.166.0（web 4.169.1）」のみ言及 | 加えて vite 8.3.4/8.3.8、miniflare 3版、playwright 2版が共存。hoist起因の型キャストあり |
| C12 | 9.1 / PY-01 | Python は業務DBを操作しない | VideoQ の Python worker は psycopg で直接DBアクセスする経路を持つ（オンプレ）。除外対象なので要求とは衝突しないが、「VideoQ由来」としてPython部分を参照してはならない |

---

## 7. 推奨する解決方法

1. **C1**: 5節248行・26.5・ADR-005・E09 の文言を「VideoQ は D1/PostgreSQL 二重バックエンド。KataStudio は D1 側（`db/schema/sqlite`, `persistence/d1`, `db/d1`, `drizzle.d1.config.ts`, `vitest.workers.config.ts`）のみを抽出し、PostgreSQL 側は抽出しない」へ修正。E09-02 から「D1移植」を外し「D1側抽出 + 最小CRUD書き起こし」に再定義。工数・リスクは下がる。
2. **C2**: ADRで二択を明示して人間が決定。
   - 案A（推奨）: DB-10 を維持。VideoQ からは**構造（contracts / d1 adapter / factory / batchによる原子性 / 契約テスト）だけ**を継承し、Repository 実装は Drizzle Query Builder で新規に書く。`sql` タグは集計式等の限定例外として承認制。
   - 案B: DB-10 を「persistence adapter 内の `sql` タグ（パラメータ化済みテンプレート）は許容、`sql.raw`・文字列SQL・adapter外は禁止」に緩和し VideoQ 実装を流用可能にする。
   いずれでも VideoQ の ESLint 境界規則（DB SDK importを persistence/db に限定）は `npm run db:policy` の土台として流用できる。
3. **C3**: FE-03/E38-03 を「VideoQ から継承するもの（native TS + TS6 alias、ESLint shared config、test-eslint probe、Vitest unit(jsdom)+Testing Library、Storybook + addon-vitest + browser-playwright + msw-storybook-addon、workerd Vitest）」と「KataStudio で新設するもの（Playwright E2E、unitでのMSW利用の要否）」に分割。新設分は ADR-031 に「VideoQに前例なし」と記録。
4. **C4**: フォーム規約を「入力検証の正本は `contracts` の Zod schema。クライアントは同じ schema を type import ではなく値importして検証するか否か」を ADR で決める。VideoQ 方式（サーバ検証 + `applicationCode`/`details` 表示）を既定とし、クライアントZodは optional とするのが前例に忠実。
5. **C5**: `createTRPCOptionsProxy` + `replaceAppQueryClient` 方式を starter に採用するか、`TRPCProvider`/`useTRPC` 方式に変えるかを E38-02 の最初に決定（後者は VideoQ の前例から外れるため ADR 必須）。
6. **C6/C7**: ARC-05 の比較を3案に拡張: (a) レイヤー単位 packages、(b) `packages/modules/<domain>/…`、(c) VideoQ 実形（単一app内 layer×context + lint/tsconfig/テストで強制）。評価軸に「VideoQ からの抽出コスト」「境界強制手段（package境界 vs lint）」を入れる。5節の生成プロジェクト構成は ARC-05 決着まで「案」と明記。
7. **C8**: 実装着手前に、ライセンサーが抽出対象ファイル群を KataStudio 向けに別ライセンス（例 MIT/Apache-2.0）で提供する旨を文書化（E01-02 の成果物）。それまでは「読んで構造を学び独自に書く」範囲に留め、ファイル複製をしない。デジタル庁DS由来部分は除外するので MIT 表示義務は発生しない（除外が完全であることをCI負例で確認）。
8. **C9**: 26.2 表の cva / tailwind-merge / clsx を excluded に変更（Astryx 側で必要になれば ADR-032 で再導入）。
9. **C10/C11**: ADR-031 に本書 1.8 の表を解決版の正として転記し、starter は VideoQ の解決版（better-auth 1.7.29、tailwindcss 4.3.5、storybook 10.6.9、msw 3.0.8、hono 4.13.21、zod 4.6.7）で `package-lock.json` を固定。wrangler は 1 版（4.169.1）に統一、vite の重複コピーを避ける構成を Spike で確認。
10. 1.10 の inventory を E09-01 の初版とし、ファイル単位の最終分類は Spike S1 の独立ビルドで確定する。

---

## 8. 必要な Spike

### S1. D1側のみの最小抽出で独立ビルド・CRUD
- 目的: VideoQ の D1 経路（Hono + tRPC契約パッケージ + D1 Drizzle + Better Auth sqlite）だけで、動画/RAG/PG 依存ゼロの最小アプリが成立するか。
- 手順概要: 空リポジトリに 1.10 core を再構成 → `todo` 1テーブルの schema/contract/d1 adapter/handler/router を書き起こし → `drizzle-kit generate`（sqlite）→ `wrangler dev`（ローカルD1）→ `@cloudflare/vitest-plugin` で契約テスト → web から `createTRPCOptionsProxy` で一覧/作成/更新/削除。
- 合否基準: clean install・typecheck（native tsc）・lint・unit・workers test・build が通る。依存に `pg`/`@langchain/*`/`openai`/`mediabunny`/`@radix-ui/*` が無い。mutation後のcache更新とログイン切替時のQueryClient差し替えが試験で確認できる。
- ブロックする設計判断: ADR-005（抽出範囲）、E09-02 の再定義、ARC-05。

### S2. Better Auth（Google）× D1 × `transaction:false`
- 目的: Google social login のみの最小構成が D1 で一貫動作するか、原子性が必要な箇所はどこか。
- 手順概要: Better Auth 1.7.29 + `@better-auth/drizzle-adapter`（sqlite, transaction false）+ 最小schema（user/session/account/verification）。sign-in → session → sign-out、同時callback、account linking を workerd で試験。公式docsで D1 サポートと既知制約を確認。
- 合否基準: 部分書込みが残る失敗ケースが無い、または特定して補償手段（batch Repository）を定義できる。
- ブロックする設計判断: E05-G01/G02、DB-08（未対応トランザクションを仮定しない）。

### S3. ORM強制（DB-10）と VideoQ D1 Repository の両立性
- 目的: 案A（Query Builder で書き直し）のコストと表現力不足の有無を測る。
- 手順概要: VideoQ の D1 Repository から代表3種（条件付きupsert+冪等性、集計+ページング、複数文batch）を選び、`sql` タグ無しの Drizzle Query Builder で再実装を試みる。不可能な構文を列挙。
- 合否基準: 3種とも `sql` タグ0で同等の契約テストを通る → 案A採用。通らない構文があれば例外カタログ化（案Aの限定例外）または案B。
- ブロックする設計判断: DB-08〜13 の最終文言、`npm run db:policy` の規則、E09-02。

### S4. TS7 native + TS6 alias の Sandbox 再現
- 目的: alias/override 構成が Cloudflare Sandbox イメージ（linux x64/arm64）と code-server の TS language service で破綻しないか。
- 手順概要: S1 成果物を固定イメージで `npm ci --ignore-scripts` → `tsc`（native）/ `eslint`（TS6 API）/ `scripts/test-eslint.mjs` 相当のprobe → エディタの型表示が TS6/7 どちらを使うか確認。
- 合否基準: probe全通過、platform optionalDependency が解決、IDE診断とCI診断に食い違いが無い（または差分を文書化）。
- ブロックする設計判断: 26.4 の継承可否、E38-03、Sandboxイメージ固定。

### S5. ARC-05 三案比較 fixture
- 目的: (a) layer packages、(b) modules/<domain>、(c) VideoQ実形 を予約＋決済fixtureで比較。
- 手順概要: 同一ユースケース2コンテキストを3構成で実装し、変更局所性（機能追加時の変更ファイル数/ディレクトリ数）、循環、public API、境界違反検出（lint/package境界/Analyzer）、生成CLIテンプレートの複雑さ、VideoQ抽出差分量を計測。
- 合否基準: 評価表が埋まり、Analyzer が3構成とも未解析0で分類できる。
- ブロックする設計判断: ARC-05 ADR、5節の生成プロジェクト構成、24節 CLI。

### S6. E2E/MSW の新設方針
- 目的: VideoQ に無い Playwright E2E と unit での MSW を KataStudio starter に入れる最小形を決める。
- 手順概要: S1 成果物に `@playwright/test` を追加し wrangler dev + vite に対する1シナリオ、MSW を unit で使う場合と `fetchFn` 注入（VideoQ方式）の比較。
- 合否基準: CIで安定して再現（3連続成功）、追加依存が ADR-031 に記録される。
- ブロックする設計判断: FE-03 の受入条件、E38-03/E38-05。

---

## 9. 人間の承認が必要な事項

1. **VideoQ コードの再許諾**: PolyForm Noncommercial のままでは KataStudio（OSS公開案・イベント提供）へ複製不可の可能性が高い。ライセンサーによる抽出部分の別ライセンス付与、または「複製せず構造のみ参照して新規実装」のどちらで進めるか。
2. **KataStudio 自体と生成テンプレートの公開ライセンス**（30節の "open-source" 表記の確定）。
3. **DB-10 の扱い**（案A: 維持して Repository を書き直す / 案B: adapter内 `sql` タグを許容）。
4. **ARC-05** の比較対象に VideoQ 実形（第3案）を加えること、および最終採択。
5. **FE-03 の範囲変更**（Playwright E2E・unit MSW は「継承」ではなく「新設」）。
6. **フォーム規約**（クライアントZod検証を標準にするか、VideoQ方式のサーバ検証既定か）。
7. Better Auth プラグインの初期範囲（Google social のみ / magicLink・apiKey・oauthProvider を module 化）。
8. VideoQ の名称・ロゴ・ドメイン・本番識別子を KataStudio の文書/テンプレート/証跡に一切含めない方針の確認（`@videoq/*` パッケージ名の改名を含む）。
9. starter の版固定を「VideoQ lockfile 解決版」に合わせること（宣言下限ではなく）。

---

## 10. Issue計画への具体的提案

### 既存 Sub-issue の修正

| ID | 提案 |
|---|---|
| **E01-02** | 受入条件に追加: 「VideoQ = PolyForm Noncommercial 1.0.0（Required Notice 行あり）を記録」「抽出方式（再許諾 or 構造参照のみ）の人間承認」「デジタル庁DS由来ファイル一覧（本書1.6）を除外物として記録」「Remotion/sharp-libvips 等は除外対象のため非該当と記録」。**E09-01/E09-02/E38-02 の blocker** として依存を明示（現在 E09-01 のみ依存）。 |
| **E09-01** | 固定commitを `65e242ef48c6c46226ec3aea920aedfa115fe52d` と明記。成果物に本書 1.10 の inventory、1.3 のDB計測値（sqlタグ1,910/transaction 63/batch 40）、1.8 の解決版表を含める。受入条件に「PostgreSQL側を excluded と明記」「本番識別子の混入0」を追加。 |
| **E09-02** | タイトルを「VideoQ D1経路の抽出と独立CRUD」へ変更（"D1移植" を削除）。範囲: `db/schema/sqlite` の形、`persistence/{contracts,d1,factory}` の形、`drizzle.d1.config.ts`、`vitest.workers.config.ts`、Better Auth sqlite adapter。受入条件に「依存に pg / @langchain / openai が無い」「workerd上のD1契約テスト」「DB-10 決定（S3）に適合」を追加。依存に **新規 E09-S1, E09-S3, E01-02** を追加。 |
| **E38-01** | 受入条件に「解決版差異表（better-auth 1.7.29 等10件）と複数版共存（wrangler/vite/miniflare/playwright）を ADR-031 に記録」「cva/tailwind-merge/clsx を excluded に再分類」「設計書未記載の採用依存（query-devtools, @cloudflare/vitest-plugin, jose 等）の採否」を追加。 |
| **E38-02** | 受入条件を具体化: 「React Router declarative mode（BrowserRouter + Routes + lazy）」「`createTRPCOptionsProxy` 方式 or 代替のADR」「ログイン主体変更で QueryClient を破棄」「非RPC通信（auth, SSE, upload）の例外一覧」。 |
| **E38-03** | 2分割を提案: **E38-03a**「VideoQ品質基盤の継承（native TS+TS6 alias、shared ESLint、test-eslint probe、Vitest unit、Storybook+addon-vitest+browser-playwright+msw-storybook-addon、workerd Vitest）」と **E38-03b**「VideoQに前例の無い基盤の新設（Playwright E2E、必要ならunit MSW）」。03b は ADR-031 追記と S6 に依存。 |
| **E38-05** | 受入条件に「旧UI（components/ui, digital-agency.*, @radix-ui 直接依存, NOTICE）の再導入を検出する負例」を追加（E39 と重複する場合は参照のみ）。 |
| **E05-G02** | 受入条件に「D1 では drizzleAdapter `transaction:false`、原子性が必要な操作は batch Repository で補う（S2 の結果に従う）」を追加。依存に E09-S2。 |

### 新規 Issue 案

| 案ID | タイトル | 範囲 | 受入条件 | 依存 |
|---|---|---|---|---|
| E09-S1 | Spike: VideoQ D1経路の最小抽出 | 本書 S1 | S1 合否基準。結果を ADR-005 に反映 | E01-02（複製する場合）, E03-01 |
| E09-S2 | Spike: Better Auth × D1（transaction:false）の整合性 | 本書 S2 | 失敗時の部分書込み有無と補償方針を記録 | E09-S1 |
| E09-S3 | Spike: ORM強制と D1 Repository の両立性（DB-10 決定） | 本書 S3 | 案A/案Bの採否ADR、例外カタログ、`db:policy` 規則案 | E09-S1 |
| E38-S4 | Spike: TS7 native + TS6 alias の Sandbox/IDE 再現 | 本書 S4 | probe通過と差分文書 | E09-S1, Sandboxイメージ固定のIssue |
| ARC-05-S5（所属Epicは ARC 系の既存Epicへ） | Spike: 構成3案比較 fixture（VideoQ実形を含む） | 本書 S5 | 評価表・Analyzer分類結果・ADR草案 | E09-01 |
| E09-03 | 設計書改訂: VideoQ の DB 前提（Neon→D1/PG二重）と関連節の修正 | 5節248行、26.5、ADR-005、E09説明、17節の未決事項 | 矛盾 C1・C6・C7・C9 が設計書と planning JSON で解消、validate-plan.py 通過 | E09-01 |
| E09-04 | 生成CLI前例の評価: `scaffold-use-case` / prototype runtime / use-case bus | optional 分類の3要素を 24節 CLI・ARC系へ取り込むか評価 | 採否と理由を ADR に記録。採用時は再許諾範囲に含める | E09-01, E01-02 |

### 依存の変更

- `E09-02`, `E38-02`, `E38-03a` → `E01-02` を直接依存に追加（ライセンス未決のままコード複製に進まないため）。
- `E09-02` → `E09-S1`, `E09-S3`。`E05-G02` → `E09-S2`。`E38-03b` → `E38-03a`。
- ARC-05 を扱う Issue → `E09-01`（VideoQ実形の事実）に依存。循環は発生しない（E09-01 は E01-02, E03-01 のみに依存）。
