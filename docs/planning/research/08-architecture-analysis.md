# 08. Clean Architecture・DDD・静的解析・グラフ生成 調査報告

- 調査日: 2026-12-09（npm registry / 公式サイトの確認はすべて同日）
- 担当: 領域8（依存規則の機械検査、決定的Analyzer、グラフ契約とUI）
- 凡例: **[確認]** = 一次資料で今回確認、**[推測]** = 調査者の推論、**[学習知識]** = 今回一次資料で再確認していない知識（未検証扱い）
- 実行したもの: `npm view`、`npm pack`（tarball取得と `.d.ts`/`package.json` の読取のみ。パッケージのコードは実行していない）、WebFetch/WebSearch、clone済み `repos/videoq` の読取。

---

## 1. 確認した事実

### 1.1 TypeScript 7（native）とCompiler API

| # | 事実 | 根拠 |
|---|---|---|
| T1 | npm `typescript` の `latest` は **7.0.2**（2026-07-08公開）。`rc` = 7.1.1-rc（2026-12-04公開）、`beta` = 7.1.0-beta（2026-10-20）、`next` = 7.2.0-dev。6系は 6.0.2（2026-03-23）/ 6.0.3（2026-04-16）が最終。 | `npm view typescript dist-tags time` |
| T2 | **`typescript@7.0.2` のルートexportは `./lib/version.cjs`（`version` と `versionMajorMinor` のみ）**。`ts.createProgram` / `TypeChecker` / `createSourceFile` 等の従来API（Strada API）は存在しない。APIは `./unstable/sync`, `./unstable/async`, `./unstable/ast`, `./unstable/fs`, `./unstable/proto` として「unstable」名前空間でのみ同梱。 | `npm view typescript@7.0.2 exports`、tarball `package/lib/version.cjs`、`package/dist/api/sync/api.d.ts`（528行） |
| T3 | 公式ブログ（7.0発表）: "While TypeScript 7.0 is here, it does not ship with an API." / "We expect TypeScript 7.1 to ship with a new (and different) API"。互換パッケージ `@typescript/typescript6`（bin は `tsc6`）が6.0 APIを再exportし、`"typescript": "npm:@typescript/typescript6@^6.0.2"` と `"@typescript/native": "npm:typescript@^7.0.2"` の**2つのnpm aliasを併用する構成が公式推奨**。typescript-eslintがこの構成の理由として名指しされている。 | https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ |
| T4 | `@typescript/native` という名前のnpmパッケージは**存在しない**（E404）。VideoQ/設計書26.4の `@typescript/native` は公式ブログが示した**alias名**であり実体は `typescript@7.x`。`@typescript/typescript6@6.0.2` の実体は `@typescript/old: npm:typescript@^6` への薄いラッパ（unpacked 10KB）。 | `npm view @typescript/native`（404）、`npm view @typescript/typescript6 dependencies` |
| T5 | `@typescript/native-preview` の `latest` は `7.0.0-dev.20260707.2`（2026-07-07で更新停止）。7.0安定版公開後は `typescript` 本体へ移行済みで、新規に依存する対象ではない。 | `npm view @typescript/native-preview` |
| T6 | **`typescript@7.1.1-rc` では exports が `./sync`, `./async`, `./ast`, `./ast/is`, `./ast/factory`, `./ast/visitor`, `./fs`, `./path`, `./wasm`, `./vscode` 等に改名（`unstable/` が外れる）**。ルート `.` は引き続き `version.cjs` のみで、`import ts from "typescript"` による従来APIは7.1でも復活しない。 | `npm view typescript@7.1.1-rc exports` |
| T7 | 7.1 RCの `typescript/sync` は `API` / `Snapshot` / `Project` / `Program` / `Checker` / `ModuleResolver` / `LanguageService` / `Symbol` / `Signature` / `NodeHandle` を持つ（`api.d.ts` 1554行）。Checkerに `getSymbolAtLocation`, `getAliasedSymbol`, `getImmediateAliasedSymbol`, `getExportsOfModule`, `getTypeAtLocation`, `getTypeOfSymbol`, `getDeclaredTypeOfSymbol`, `getPropertiesOfType`, `getPropertyOfType`, `getSignaturesOfType`, `getResolvedSignature`, `getReturnTypeOfSignature`, `getJsDocTagsOfSymbol`, `getFullyQualifiedName`, `typeToString`、Programに `getResolvedModule`, `getResolvedModuleFromModuleSpecifier`, `getSourceFile`, 各種Diagnostics が存在。**7.0.2の unstable API には `getResolvedModule` 系と `ModuleResolver` が無い**（7.0→7.1で大幅に拡充）。 | tarball `typescript-7.1.1-rc/package/dist/api/sync/api.d.ts`、`typescript-7.0.2/package/dist/api/sync/api.d.ts` |
| T8 | 新APIは**in-processではなく、同梱のnativeバイナリ（`tsc`）を子プロセスとして起動し、stdin/stdoutパイプ上のMessagePackで通信するクライアント**。オプションに `tsserverPath`（既定は同梱バイナリ）、`fs`（仮想FSコールバック）、`pipe`（既存LSPセッションへ接続）、**`runExternalCode`（"Allow trusted projects to execute configured external content mapper processes"）** がある。`typescript/wasm` は `@experimental`。 | tarball `dist/api/options.d.ts`、`dist/api/syncChannel.d.ts`、`dist/wasm/index.d.ts` |
| T9 | 7.1 beta/RCブログ: エントリポイント表（`typescript/sync`=同期クライアント、`typescript/async`=Promise版、`typescript/fs`=仮想/レイヤFS、`typescript/ast`）。`API`/`Program` は Disposable（"we can't just let the garbage collector deal with them or else we'll leak on the Go side"）。Snapshot（`api.createSnapshot` / `snapshot.update()`、`fileNotifications` でファイル変更を通知。"file watching currently needs to be done separately"）。RC記事は安定版を "in the next two weeks" と記載（＝2026-12中旬見込み、**調査時点で未リリース**）。 | https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/ 、https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/ |
| T10 | 7.0の挙動差: `strict` 既定true、`stableTypeOrdering` 既定trueで無効化不可、`rootDir` 既定 `./`、`types` 既定 `[]`、`baseUrl`/`target: es5`/`moduleResolution: classic` はハードエラー。"In rare cases, varying the number of `--checkers` may surface order-dependent results." | https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ |
| T11 | **typescript-eslint 8.75.0（latest）の peer は `typescript: ">=4.8.4 <6.1.0"`**。TS7は未対応。追跡Issue #10940 はopen（2026-09-29のメンテナ発言: TS 7.1対応PR #12803 が内部レビュー段階、"this initial IPC-based version" は TS6比で大幅には速くならない見込み、時期未定）。#12518 は "there is no TS 7 API at this time" として重複クローズ。 | `npm view typescript-eslint peerDependencies`、https://github.com/typescript-eslint/typescript-eslint/issues/10940 、.../issues/12518 |
| T12 | `@typescript-eslint/typescript-estree@8.73.0` 以降は **optional peer `@typescript/native: "npm:typescript@>=7.1.0-dev.20261009.1 \|\| >=7.1.0-beta <7.1.0-dev"`** を宣言（8.70.0には無い）。つまりエコシステムは alias名 `@typescript/native` を「TS 7.1以降」の意味で使い始めている。 | `npm view @typescript-eslint/typescript-estree@8.75.0 peerDependencies peerDependenciesMeta`、同 `@8.73.0`、`@8.70.0` |
| T13 | ts-morph `latest` = **28.0.0（2026-04-12公開、以後更新なし）**。`@ts-morph/common@0.29.1` が **TypeScript 6.0.2 を `dist/typescript.js` として同梱**（`versionMajorMinor = "6.0"`）。TS7 APIには非対応。 | `npm view ts-morph`、tarball `@ts-morph/common/dist/typescript.js` |
| T14 | oxc-parser 0.162.0（MIT、2026-12-07）: 構文のみ。`EcmaScriptModule { staticImports, staticExports, dynamicImports }` を返し、import/export エントリに `isType` を持つ。wasm（wasip1 / workerd）ビルド同梱。oxc-resolver 11.25.0（MIT）: `tsconfig: 'auto' \| 'auto-strict' \| TsconfigOptions`（paths / references 対応）。 | tarball `oxc-parser/src-js/index.d.ts:72-89,286,342`、`oxc-resolver/index.d.ts:101-112` |
| T15 | **knip 6.53.0 は依存に `typescript` を持たず、`oxc-parser ^0.161.0` + `oxc-resolver 11.25.0` で動作**（大手解析ツールがTS Compiler APIから離脱した実例）。 | `npm view knip dependencies` |
| T16 | @swc/core 1.16.30（Apache-2.0）。tree-sitter 0.25.1 / web-tree-sitter 0.27.2 / **tree-sitter-typescript 0.23.2 は2024-11以降更新なし（peer `tree-sitter ^0.21.0`）**。 | `npm view` |
| T17 | VideoQ（固定commit）: ルート `devDependencies` に `"typescript": "npm:@typescript/typescript6@^6.0.2"`、`"@typescript/native": "npm:typescript@^7.0.2"`、`overrides.typescript = "$typescript"`。lockの解決版は `node_modules/typescript` = `@typescript/typescript6@6.0.2`、`node_modules/@typescript/old` = `typescript@6.0.3`、`node_modules/@typescript/native` = `typescript@7.0.2`。型検査は `tsc`（=TS7 native）、ESLintはTS6 API（"TypeScript's native `tsc` is used for checking; ESLint imports the TS 6 API."）。 | `videoq@65e242ef:package.json:64,76,78`、`package-lock.json:17287-17290,17323-17326,35158-35161`、`eslint.shared.mjs:7`、`apps/api/package.json:9` |

### 1.2 依存規則検査ツール（現行版）

| ツール | 版 / License | 確認した事実 | 根拠 |
|---|---|---|---|
| dependency-cruiser | 18.9.0 / MIT（2026-11-22） | **対応TS範囲は `>=2.0.0 <7.0.0 \|\| >=7.1.0 <8.0.0`（7.0.x は非対応）**。`typescript-facade.mjs` がclassic（<7）と native（>=7.1、`typescript/sync`+`typescript/ast`、別プロセス）を抽象化。依存種別に `type-only`, `type-import`, `dynamic-import`, `export`（re-export）, `import-equals`, `triple-slash-*`, `jsdoc*`, `pre-compilation-only`, `aliased-tsconfig-paths`, `aliased-workspace`, `aliased-subpath-import`, `exotic-require` を持つ。JSON結果スキーマあり。swcパーサは deprecated。type-only を残すには `tsPreCompilationDeps: true\|"specify"` が必要（既定off）。`tsConfig` は `compilerOptions`（paths, extends）だけ読む。**barrelを越えてシンボルの実定義元まで辿る機能は公式optionsに記載なし**（ファイル→ファイルの辺）。Node `^22\|\|^24\|\|>=26`。 | tarball `src/meta.cjs`、`src/utl/typescript-facade.mjs`、`src/schema/cruise-result.validate.mjs`、https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md |
| eslint-plugin-boundaries | 7.4.5 / MIT（2026-11-25） | `boundaries/elements`（type/pattern/capture）で分類、`boundaries/dependencies` の `policies`（from/to/allow/disallow、後勝ち）。`dependency.kind` = `value` / `type` / `typeof` で **type-only区別可**。**既定では unknown な宛先・外部・内部依存はスキップ**（`checkUnknownLocals`, `checkAllOrigins`, `checkInternals` は既定false）。`no-unknown-files` / `no-unknown-dependencies` ルールあり。`entry-point` / `external` は deprecated。ESLint上で動くためファイル単位・循環検出なし。 | https://www.jsboundaries.dev/docs/rules/dependencies/ 、`npm view eslint-plugin-boundaries` |
| eslint-plugin-import | 2.32.0 / MIT | peer `eslint` は `^9` まで（**ESLint 10 非対応**）。 | `npm view eslint-plugin-import peerDependencies` |
| eslint-plugin-import-x | 4.19.0 / MIT | peer `eslint ^8.57 \|\| ^9 \|\| ^10`、`@typescript-eslint/utils ^8.56.0`。`no-cycle` / `no-restricted-paths` の後継実装。 | `npm view eslint-plugin-import-x peerDependencies` |
| typescript-eslint | 8.75.0 / MIT | 1.1 T11/T12参照。typed lintingはTS6 API必須。 | 同上 |
| @nx/eslint-plugin | 24.1.1 / MIT | `enforce-module-boundaries` は**プロジェクト単位**のタグ＋`depConstraints`。Nxのproject設定（tags）に依存。peer `typescript ^5.8 \|\| ^6`。Oxlint版はexperimental。 | https://nx.dev/docs/features/enforce-module-boundaries 、`npm view @nx/eslint-plugin` |
| knip | 6.53.0 / ISC | 未使用export/依存検出が目的。レイヤー規則の表現機能は無い。 | `npm view knip` |
| madge | 8.0.0 / MIT | **2024-08以降更新なし**、peer `typescript ^5.4.4`。 | `npm view madge` |
| skott | 0.35.12 / MIT | 2026-09更新。依存に `typescript ^5.9.3`, `@typescript-eslint/typescript-estree`, `effect ^3`, `fp-ts`。pre-1.0。 | `npm view skott dependencies` |
| ArchUnitTS（npm `archunit`） | 2.5.5 / MIT | 依存に `typescript ^5.9.3`、`plantuml-parser`。テスト内でルールを宣言する方式。 | `npm view archunit` |
| tsarch | 5.4.1 / MIT | 2024-12以降更新なし。 | `npm view tsarch` |
| arch-unit-ts | 1.0.14 / Apache-2.0 | 2026-11更新（別系統）。詳細未調査。 | `npm view arch-unit-ts` |
| @softarc/sheriff-core | 0.20.1 / MIT | peer `typescript >=4.8 <7`。 | `npm view @softarc/sheriff-core` |
| Biome | 2.6.10 / MIT OR Apache-2.0 | `project` ドメインに `noImportCycles`, `noPrivateImports`（recommended）, `noUnresolvedImports`, `noUndeclaredDependencies` 等。プロジェクト全体スキャンが必要で性能影響あり。**GritQLプラグインは "cannot use information such as the semantic model or the path of the file"**（＝パス基準のレイヤー規則は書けない）。JSプラグインは Developer Preview。 | https://biomejs.dev/linter/domains/ 、https://biomejs.dev/linter/plugins/ |
| oxlint | 1.97.0 / MIT | JSプラグイン（ESLint v9+互換API）は **alpha**。JSプラグイン内で型認識ルール不可。型認識は別パッケージ `oxlint-tsgolint 7.0.2009`（typescript-goベース）。eslint-plugin-boundaries の動作可否は公式リストに無し。 | https://oxc.rs/docs/guide/usage/linter/js-plugins 、`npm view oxlint peerDependencies` |
| VideoQの実方式 | — | ツール追加なしで **ESLint `no-restricted-imports`（regex patterns）＋ `no-restricted-syntax`（`TSImportType`・`ImportExpression`・`require`・`new Date()` 禁止）をディレクトリ別 `files` に適用**。加えて `apps/api/test/domain-contexts.test.ts` がコンテキスト間依存をテストで検査。boundaries / dependency-cruiser / knip / madge は不使用。 | `videoq@65e242ef:apps/api/eslint.config.mjs:27-141`、`docs/architecture/domain-model.md:25`、`apps/api/test/domain-contexts.test.ts` |

### 1.3 tRPC / React Router / Hono

| # | 事実 | 根拠 |
|---|---|---|
| R1 | @trpc/server・@trpc/client・@trpc/tanstack-react-query の latest は **11.36.8**（peer `typescript >=5.7.2`、`@tanstack/react-query ^5.106.0`）。VideoQは `^11.32.2`（webの tanstack-react-query は `11.32.2` 固定）。 | `npm view`、`videoq@65e242ef:apps/web/package.json:42-44` |
| R2 | v11クライアントの呼出形: `useQuery(trpc.user.byId.queryOptions({id}))`, `useMutation(trpc.user.update.mutationOptions())`, `infiniteQueryOptions`, `queryKey()`, `pathKey()`, `queryFilter()`, `subscriptionOptions()`。プロキシは `createTRPCContext` → `useTRPC()`、またはサーバ/loader用 `createTRPCOptionsProxy`。 | https://trpc.io/docs/client/tanstack-react-query/usage |
| R3 | VideoQのrouter定義: `packages/trpc/src/router.ts` に `export const appRouter = t.router({ qa: qaRouter, account: accountRouter, ... })`、`export type AppRouter = typeof appRouter`。サブrouterは `t.router({ ...: proc.input(...).query(({ctx,input}) => ctx.call('qa.list', input)) })`。**procedureは文字列キー `ctx.call('qa.list', input)` でuse-caseへディスパッチ**し、実体は `apps/api/src/trpc/handlers/qa.ts` の `HandlersFor<'qa'>` オブジェクト（`'qa.list': async input => ...`）と `application/use-case-bus.ts` の `createUseCaseBus(handlers)`（`registry[name]` で動的呼出）。 | `videoq@65e242ef:packages/trpc/src/router.ts:15-28`、`packages/trpc/src/routers/qa.ts:4-24`、`apps/api/src/trpc/handlers/qa.ts:7-30`、`apps/api/src/application/use-case-bus.ts:16-29` |
| R4 | VideoQのweb側呼出: `useQuery(trpc.billing.plans.queryOptions(...))`、`useMutation(trpc.qa.ask.mutationOptions())` 等（R2の形）。 | `videoq@65e242ef:apps/web/src/components/video/qa/CourseQaPanel.tsx:119-127` |
| R5 | react-router latest = **8.5.3**（8.0.0は2026-06-17、peer `react >=19.2.7`）。VideoQは `8.5.3` 固定で **Declarative mode（`<Routes>/<Route>` + `lazy(() => import('@/pages/X'))`）**。ルート要素に `isOnprem ? lazy(...) : null` の条件分岐あり。 | `npm view react-router`、`videoq@65e242ef:apps/web/package.json:59`、`apps/web/src/App.tsx:2-29` |
| R6 | React Routerの3モード: Declarative（`<BrowserRouter>` + `<Routes>`）、Data（`createBrowserRouter([{ path, Component, loader }])`）、Framework（Viteプラグイン + `routes.ts`。`route()/index()/layout()/prefix()/relative()`、`flatRoutes()` from `@react-router/fs-routes`）。`@react-router/dev@8.5.3` peer は `typescript ^5.1 \|\| ^6 \|\| ^7`、`vite ^7 \|\| ^8`。 | https://reactrouter.com/start/modes 、https://reactrouter.com/api/framework-conventions/routes.ts 、`npm view @react-router/dev` |
| R7 | **hono latest = 5.0.0（2026-12-08公開＝調査前日）**。4系最終は 4.13.24。VideoQは `^4.13.19`。`@hono/trpc-server 0.4.2` の peer は `hono >=4.0.0`、`@hono/zod-openapi 1.6.4` の peer は `hono >=4.10.0`, `zod ^4`。VideoQのHono定義は `const app = new Hono<AppEnv>()`、`app.route("/", healthRoutes)`、`app.get("/literal", handler)`。 | `npm view hono time dist-tags`、`videoq@65e242ef:apps/api/src/app.ts:44-115` |

### 1.4 ドメインモデル関連ライブラリ / Koyuki

| # | 事実 | 根拠 |
|---|---|---|
| D1 | **「Koyuki」は実在する**。npm `koyuki@1.1.0`（MIT、`latest`）。初版作成 2026-11-24、`1.0.0` は 2026-12-02、`1.1.0` は 2026-12-04（alpha 14本→rc→1.0→1.1 を約10日で公開）。description: "Declarative, functional business workflows for TypeScript"。リポジトリ `github.com/yukiharada1228/koyuki`。 | `npm view koyuki`、https://github.com/yukiharada1228/koyuki |
| D2 | Koyukiの依存: `effect: 4.1.7`（exact pin）、`react-reconciler: 0.34.0`（exact pin）、`@standard-schema/spec: 1.1.0`、peer `react ^19.3.0`。ESM only、exports は `.`, `./core`, `./react-server`, `./testing`。READMEは Node.js 26以上、`typescript@7.0.2` を前提手順に記載。 | tarball `koyuki-1.1.0/package/package.json`、`README.md` |
| D3 | Koyuki core API（README）: `import { workflow, ok, err } from 'koyuki/core'`、`workflow('validate-amount', fn).then('submit', fn)`、`.through()`、`.effect()`、`koyuki/react-server` の `createServerRoot` / `defineServerOperation`（JSXで業務操作の受付を登録）。READMEは `react-reconciler` を不安定APIと明記し版固定。**静的解析・図抽出に関する記述は無い**。 | https://github.com/yukiharada1228/koyuki （README）、tarball README |
| D4 | VideoQ（固定commit）は koyuki / neverthrow / effect / ts-pattern を **package.json に持たない**（全workspaceのpackage.jsonをgrepして該当なし）。 | `videoq@65e242ef:package.json`、`apps/*/package.json`、`packages/*/package.json` |
| D5 | neverthrow latest = **8.2.0（最終公開 2025-02-21、約22か月更新なし）**。effect latest = 4.2.1（3系は `prev` = 3.22.6）。ts-pattern 5.9.2。zod 4.6.7。 | `npm view` |

### 1.5 Python / OpenAPI / TSクライアント生成

| # | 事実 | 根拠 |
|---|---|---|
| P1 | FastAPI latest = 0.165.2（MIT、`requires_python >=3.11`）。 | https://pypi.org/pypi/fastapi/json |
| P2 | openapi-typescript 7.13.0（MIT、**peer `typescript ^5.x`**、最終公開 2026-06-15）。openapi-fetch 0.17.0。 | `npm view openapi-typescript peerDependencies` |
| P3 | @hey-api/openapi-ts 0.99.0（MIT、peer `typescript >=5.5.3 \|\| >=6.0.0 \|\| 6.0.1-rc`、最終公開 2026-09-30）。公式は "in initial development"、exact version pin を推奨。 | `npm view @hey-api/openapi-ts`、https://heyapi.dev/openapi-ts/get-started |
| P4 | orval 8.52.0（MIT、2026-12-05）。 | `npm view orval` |
| P5 | VideoQにはPython実装 `apps/worker/worker_python/use_cases/*.py` とテストが存在（別調査者担当。存在のみ確認）。 | `videoq@65e242ef:docs/architecture/clean-architecture-migration.json`（`completed_changes[0].evidence`） |

### 1.6 グラフUI

| # | 事実 | 根拠 |
|---|---|---|
| G1 | **@xyflow/react latest = 13.0.3（MIT）。13.0.0 は 2026-11-16公開（調査時点で約3週間）**、12系最終は 12.12.1（2026-11-02）。peer `react >=18`。依存 `zustand ^5`, `@xyflow/system 1.0.1`, `react-compiler-runtime ^1`, `classcat`。旧名 `reactflow` は 11.11.4（2024-06）で停止。 | `npm view @xyflow/react`、`npm view reactflow` |
| G2 | React Flow本体はMIT（公式: "will be forever"）。Proは**有料サブスクリプション（Starter $169/月、Professional $289/月、Enterprise見積）で、Pro Examples・優先Issue対応・サポートを提供**するもの。ライブラリ機能自体の有料ロックではない。 | https://reactflow.dev/pro |
| G3 | 公式性能ガイド（v13）: React Flow 13はReact Compilerでコンパイル済み。カスタムnode/edgeは `React.memo` またはコンポーネント外定義、`nodes`/`edges` 全体をコンポーネントで購読しない、大きな木は `hidden` で折りたたむ、影・アニメーション等のCSSを減らす。**具体的なノード数の閾値は公式に記載なし**。 | https://reactflow.dev/learn/advanced-use/performance |
| G4 | 公式レイアウト比較: dagre（動的サイズ○、sub-flow△、edge routing×、約40KB）、d3-hierarchy、d3-force、**elkjs（動的サイズ○、sub-flow○、edge routing○、約1.45MB、非同期、"most configurable / most complex"、公式は複雑さゆえ積極推奨せず）**。 | https://reactflow.dev/learn/layouting/layouting |
| G5 | elkjs latest = 0.12.2（2026-11-25）。**npm上のlicenseは `EPL-2.0 OR GPL-3.0-or-later`**。unpacked 8.2MB。`workerUrl`（`elk-worker.min.js`）指定でWeb Worker実行、`workerFactory` 対応、`layout()` は Promise。Nodeでworkerを使うには別途 `web-worker` が必要。`elk-worker.js` はJava ELKのGWT生成物。 | `npm view elkjs license dist.unpackedSize`、https://github.com/kieler/elkjs |
| G6 | @dagrejs/dagre 3.1.4（MIT、2026-11-24）。mermaid 12.4.1（MIT）、`@mermaid-js/layout-elk 1.0.2`。cytoscape 3.35.0、@antv/x6 3.1.8（いずれもMIT）。 | `npm view` |

### 1.7 watch / その他

| # | 事実 | 根拠 |
|---|---|---|
| W1 | chokidar 6.0.0（MIT、2026-10-19）。@parcel/watcher 2.6.0（MIT、2026-07-20、nativeアドオン）。 | `npm view` |
| W2 | dependency-cruiser のキャッシュ戦略は `metadata`（git利用）と `content`（ファイルhash）の2種。 | https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md |
| W3 | drizzle-orm latest 0.45.4、drizzle-kit latest 0.31.11（1.0.0-beta系のdist-tagが多数）。詳細は別調査者。 | `npm view` |

### 1.8 モジュール単位CA vs レイヤー単位（事実整理）

| # | 事実 | 根拠 |
|---|---|---|
| M1 | VideoQの実構造（`apps/api/src`）は**レイヤー先行＋一部コンテキスト分割のハイブリッド**: `domain/<context>/`（billing, conversation, identity, learning, lms, media, operations, qa, search の9コンテキスト）、`application/`（フラットなファイル群＋`identity/`）、`features/<feature>/`（25機能、例 `features/courses/service.ts`）、`persistence/{d1,postgres,memory,contracts}`、`repositories/`、`integrations/`、`trpc/handlers/`。`packages/` は `domain`（shared kernel）と `trpc`（router＋契約）の**2つだけ**。設計書5節の `packages/domain/<context>`・`packages/application/<context>`・`packages/adapters`・`packages/infrastructure` という分割も、29.9の `packages/modules/<domain>/{domain,application,adapters}` も、VideoQには存在しない。 | `videoq@65e242ef:apps/api/src/`（ディレクトリ一覧）、`packages/`、`docs/architecture/domain-model.md:7-19` |
| M2 | VideoQはコンテキスト間の許可依存を文書で列挙し（identity→billing/signup-quota 等5件）、テストで検査している。 | `videoq@65e242ef:docs/architecture/domain-model.md:25-33` |
| M3 | Modular Monolith with DDD（kgrzybek）: 各モジュールが Application / Domain / Infrastructure / IntegrationEvents の4アセンブリを持つ（"Each module has Clean Architecture"）。モジュール間は IntegrationEvents（公開契約）のみ参照可、直接メソッド呼出禁止。境界はアーキテクチャ単体テスト（NetArchTest）でCI検査。各モジュールが自前のcomposition rootを持つ。 | https://github.com/kgrzybek/modular-monolith-with-ddd |
| M4 | Vertical Slice Architecture（J. Bogard, 2018-04-19）: "Minimize coupling between slices, and maximize coupling in a slice."。レイヤード/オニオン/クリーンの一律抽象化を批判し、スライスごとに単純な実装から始める立場。 | https://www.jimmybogard.com/vertical-slice-architecture/ |
| M5 | 機械検査の観点で確認できた事実: Nxはプロジェクト（=package）単位タグ、eslint-plugin-boundaries は pattern+capture（例: `modules/<module>/<layer>` の2軸キャプチャ）で要素分類、Biomeは `noPrivateImports` を標準提供。**package.json `exports` を持つworkspace packageにすると、非公開パスへのimportはモジュール解決自体が失敗する**（[学習知識] Node/TSの `exports` 解決仕様。今回の一次確認は oxc-resolver / TS7 `ModuleResolver` の存在のみ）。 | 1.2の各根拠 |

---

## 2. 根拠となる公式資料（すべて 2026-12-09 確認）

- TypeScript 7.0発表: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/
- TypeScript 7.1 Beta: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/
- TypeScript 7.1 RC: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/
- npm registry（`npm view` / `npm pack`）: typescript@7.0.2, typescript@7.1.1-rc, @typescript/typescript6@6.0.2, @typescript/native-preview, ts-morph@28.0.0, @ts-morph/common@0.29.1, oxc-parser@0.162.0, oxc-resolver@11.25.0, @swc/core, tree-sitter 系, dependency-cruiser@18.9.0, eslint-plugin-boundaries@7.4.5, eslint-plugin-import@2.32.0, eslint-plugin-import-x@4.19.0, typescript-eslint@8.75.0, @typescript-eslint/typescript-estree@8.70.0/8.73.0/8.75.0, eslint@10.16.0, @nx/eslint-plugin@24.1.1, knip@6.53.0, madge@8.0.0, skott@0.35.12, archunit@2.5.5, tsarch@5.4.1, arch-unit-ts, @softarc/sheriff-core, @biomejs/biome@2.6.10, oxlint@1.97.0, oxlint-tsgolint, @trpc/*@11.36.8, react-router@8.5.3, @react-router/dev@8.5.3, hono@5.0.0, @hono/trpc-server, @hono/zod-openapi, neverthrow@8.2.0, effect@4.2.1, koyuki@1.1.0, @xyflow/react@13.0.3, reactflow, elkjs@0.12.2, @dagrejs/dagre, mermaid, chokidar@6.0.0, @parcel/watcher@2.6.0, openapi-typescript@7.13.0, @hey-api/openapi-ts@0.99.0, orval, drizzle-orm, drizzle-kit
- typescript-eslint Issue: https://github.com/typescript-eslint/typescript-eslint/issues/10940 、https://github.com/typescript-eslint/typescript-eslint/issues/12518
- dependency-cruiser options: https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md
- JS Boundaries: https://www.jsboundaries.dev/docs/rules/dependencies/
- Nx: https://nx.dev/docs/features/enforce-module-boundaries
- Biome: https://biomejs.dev/linter/domains/ 、https://biomejs.dev/linter/plugins/
- Oxlint JS plugins: https://oxc.rs/docs/guide/usage/linter/js-plugins
- tRPC: https://trpc.io/docs/client/tanstack-react-query/usage
- React Router: https://reactrouter.com/start/modes 、https://reactrouter.com/api/framework-conventions/routes.ts
- React Flow: https://reactflow.dev/pro 、https://reactflow.dev/learn/advanced-use/performance 、https://reactflow.dev/learn/layouting/layouting
- elkjs: https://github.com/kieler/elkjs
- FastAPI（PyPI JSON）: https://pypi.org/pypi/fastapi/json
- hey-api: https://heyapi.dev/openapi-ts/get-started
- Koyuki: https://github.com/yukiharada1228/koyuki 、npm tarball koyuki-1.1.0
- 文献: https://github.com/kgrzybek/modular-monolith-with-ddd 、https://www.jimmybogard.com/vertical-slice-architecture/
- 二次情報（参考のみ、事実の根拠には使っていない）: dev.to / InfoQ のTS7エコシステム記事

---

## 3. 参照したリポジトリのcommit SHA

| repo | 完全SHA | ブランチ | commit日時 | 備考 |
|---|---|---|---|---|
| videoq（`scratchpad/repos/videoq`、既存clone再利用、読取のみ） | `65e242ef48c6c46226ec3aea920aedfa115fe52d` | main（shallow / grafted、tag `onprem-65e242ef...-47778681033-1`） | 2026-12-07T02:52:55Z | LICENSEは PolyForm Noncommercial 1.0.0（`LICENSE:1`）。抽出範囲・ライセンス判断は別調査者 |

npm tarball（リポジトリではないが読取対象）: typescript-7.0.2.tgz、typescript-7.1.1-rc.tgz、koyuki-1.1.0.tgz、ts-morph-28.0.0.tgz、ts-morph-common-0.29.1.tgz、dependency-cruiser-18.9.0.tgz、eslint-plugin-boundaries-7.4.5.tgz、oxc-parser-0.162.0.tgz、oxc-resolver-11.25.0.tgz（`scratchpad/scratch/r08/` に展開）。Koyuki等のGitHubリポジトリはcloneしていない（Web閲覧のみ、SHA未取得）。

---

## 4. 技術的な制約

1. **「TS compiler API」は現行latestのTypeScriptに存在しない**（T2, T6）。`typescript@7.x` を import しても `createProgram` は得られない。従来APIが必要なら 6.0.x を明示的に別依存として持つしかない。
2. **TS 7.1の新APIは未安定**（RC、2026-12-04）。7.0.2の `unstable/*` と7.1の `./sync` はimportパスもAPI面も異なる（T6, T7）。`^7.0.2` というrange（VideoQ/設計書26.4）は7.1安定版公開と同時に7.1.xへ解決されうるため、**lockfileなしのインストールでexport mapが変わる**。
3. 新APIは**nativeバイナリの子プロセス起動が前提**（T8）。Analyzerを動かす環境（Sandboxコンテナ、Verification Sandbox、CI）でプラットフォーム別optional dependency（`@typescript/typescript-linux-x64` 等）が入ること、プロセス起動が許可されていることが必要。Workers（workerd）上では動かない（wasm版は `@experimental`）。
4. 新APIの `runExternalCode`（content mapperの外部プロセス実行）は「対象コードを実行しない」原則（10節）に抵触しうるため、**明示的にfalseで固定**する必要がある（既定値は未確認→5節）。
5. typescript-eslint（typed linting）はTS6 APIに固定（T11）。したがって生成アプリには当面TS6とTS7の2系統が同居し、**Analyzerがどちらを使ってもlint/型検査のどちらか一方とは「別のTS実装」になる**。
6. 既製ツール単独では設計書の要件を満たせない:
   - dependency-cruiser: ファイル辺のみ（シンボル単位のbarrel貫通なし）、type-onlyは既定で落ちる、TS 7.0.x非対応、設定ファイルは通常JS（＝読むとコード実行）。
   - eslint-plugin-boundaries: 既定でunknownをスキップ（ARC-02「未解決を合格扱いしない」と逆の既定）、循環検出なし、JSONグラフ出力なし、ESLint設定（利用者編集可能なJS）に依存。
   - Nx: project単位でファイル/レイヤー粒度に届かない。Biome GritQL: パス情報なし。oxlint JSプラグイン: alpha。
   - いずれも「allowlist例外に理由と期限」「SourceRef付きGraphEnvelope」「信頼された別経路で固定版ルールを適用」（24.5）を直接は提供しない。
7. tRPC: router/procedureは実行時に組み立てられる値。静的抽出できるのは**リテラルなオブジェクト記法と識別子参照で書かれた範囲だけ**。スプレッド、関数で生成したrouter、`mergeRouters`、計算プロパティは unknown にせざるを得ない。
8. VideoQ型の `ctx.call('qa.list', input)` + ハンドラ登録表は**文字列キーによる動的ディスパッチ**（R3）。型上はリテラルキーで対応付けられるが、29.10の「dynamic dispatchはunknown」と「明示的登録から抽出」のどちらに当たるかは規約で決めないと解析結果が定まらない。
9. React Router: Declarative modeのJSXは条件分岐・変数経由の要素（VideoQの `isOnprem ? ... : null`）を含みうるため完全な静的抽出は不可。Framework modeの `routes.ts` はビルド時に**実行される**設定で、`flatRoutes()` はファイル名規約の再実装が必要。
10. FastAPIのOpenAPIはアプリをimportして `app.openapi()` を呼ぶ＝**Pythonコード実行が必要**。「実行しない」Analyzerが使えるのはリポジトリにコミットされたOpenAPI JSONだけ。
11. Python `ast` を使うにはAnalyzer実行環境にPythonランタイムが必要（`ast.parse` 自体は対象コードを実行しない [学習知識]）。TS実装のAnalyzerと別プロセス・別言語になる。
12. elkjs は EPL-2.0（またはGPL-3.0-or-later）で、他の候補（MIT）とライセンス系統が異なる。約1.45MBのバンドル増。
13. @xyflow/react 13 は公開3週間のメジャー。React Compiler runtime依存が追加されている。
14. Koyukiは1.0公開から1週間、`react-reconciler`（不安定API）とeffectをexact pin、Node 26+前提。生成アプリのWorkersランタイム・React版・effect版と版が衝突しうる。
15. Hono 5.0.0 が調査前日に公開。`^4` 指定の生成物は影響を受けないが、「latest追従」の方針だとHono/`@hono/trpc-server`（peer `>=4.0.0`）の互換確認が未了。

---

## 5. 未検証事項

- TS 7.1安定版の公開日と、RCから安定版でのAPI変更有無。安定性保証（semver上の扱い）は公式記事に記載なし。
- TS 7.1 APIの `runExternalCode` の既定値、プラグイン（`PluginImport` 型が存在）がtsconfig経由で外部コードを読み込む条件。
- TS 7.1 API経由で、tRPCクライアントプロキシ（mapped type）上のプロパティアクセスからサーバ側procedure宣言の `declarations` まで辿れるか（TS6 APIでは「定義へ移動」が効く [学習知識]。どちらも今回未実測）。
- TS6 API と TS7 API で同一ソースに対する解決結果（`getAliasedSymbol`、モジュール解決、union構成要素の順序、`typeToString`）が一致するか。
- `@typescript/native` = 7.0.2 と `@typescript-eslint/typescript-estree@8.73+` の optional peer（`>=7.1.0-beta`）の組合せで、lockfileなしの `npm install` が ERESOLVE になるか（VideoQのlockは 8.73.0 + 7.0.2 で成立している事実のみ確認）。
- dependency-cruiser がTS 7.1 native経路で出すJSONが classic経路と一致するか。barrel越えのシンボル解決が本当に無いか（options referenceに記載が無いことのみ確認）。
- eslint-plugin-boundaries の resolver が ESLint 10 + workspace + tsconfig paths でどこまで解決するか、`no-unknown-files` / `no-unknown-dependencies` の正確な挙動。
- oxlint上で eslint-plugin-boundaries が動くか。Biome JSプラグインが他ファイル参照・import解決を扱えるか。
- React Flowのattribution表示を外す条件（公式ページから回答部分を取得できず）。v13での `onlyRenderVisibleElements` の扱い。
- 大規模グラフの性能実測値（React Flow・ELKとも公式に数値閾値なし）。ELKの同一入力に対する出力の決定性（公式READMEに記載なし）。
- elkjsのライセンス表記（npmは `EPL-2.0 OR GPL-3.0-or-later`）のLICENSE.md原文確認。
- Koyukiの内部実装（`workflow().then()` が静的に辿れる形か、Workers互換の実態、APIの安定度）。READMEとpackage.jsonのみ確認、ソース未読。
- Python 3.14の `ast` で FastAPI デコレータ（`@router.get("/x")`）とPydanticモデルを十分に拾えるか。VideoQのPython側構造（別調査者）。
- openapi-typescript 7.13.0 が TS6（peerは `^5.x`）で動くか。@hey-api/openapi-ts の設定ファイルがTS実行を要するか。
- Hono 5.0.0 の破壊的変更内容（リリースノート未読）。
- arch-unit-ts / skott / sheriff の機能詳細（版とpeerのみ確認）。
- chokidar 6 / @parcel/watcher 2.6 のSandboxコンテナ内（overlayfs等）での挙動。

---

## 6. 設計書v0.10との矛盾

| # | 箇所 | 内容 |
|---|---|---|
| C1 | 5節 `packages/analyzer-ts/ # TS compiler API`、10.3節・24.5節「TS compiler API等でimport/export・alias・workspace packageを解決」 | 現行 `typescript@latest`（7.0.2）には従来のCompiler APIが無い（T2）。「どのTS実装のどのAPIか」を特定しないと実装不能。 |
| C2 | 26.4節「Native TypeScript（@typescript/native: npm:typescript@^7.0.2）とESLint互換用TypeScript（npm:@typescript/typescript6@^6.0.2）の併用を調査・継承」 | (a) `@typescript/native` は実在パッケージではなくalias名（T4）。(b) `^7.0.2` は7.1安定版で別のexport mapへ解決されうる（T6）。(c) typescript-estree 8.73+ は同じalias名に `>=7.1.0-beta` を要求（T12）。「版の違いを勝手に解消しない」（26.4）と「再現可能なclean install」を両立するには、range継承ではなくexact pinの判断が必要。Analyzerがどちらに依存するかは設計書に記載なし。 |
| C3 | 10節 `SourceRef` / `GraphEdge` 型 vs 29.10節（規範）「nodeId/edgeId/sourceRevision/evidence(path,range,symbol,kind)/resolutionStatus」 | 10節のschemaVersion 1 には `evidence.symbol`・`evidence.kind`・`resolutionStatus` が無い。29節が規範なので、E13-01のschemaは10節のままでは不足。 |
| C4 | 10節 `status: 'complete'\|'partial'\|'failed'` vs 29.10・AN-09「編集中のpartial結果は最新の独立検証済みrevisionと別表示」「stale」 | 解析の完全性（complete/partial/failed）、鮮度（fresh/stale）、検証経路（local/verified）は別軸。1フィールドでは表現できない。 |
| C5 | 6節の許可表（レイヤーのみ）vs 29.9・ARC-05（モジュール×レイヤー、public API、private import禁止は未確定） | `architecture/rules.json` のスキーマが1軸（layer）前提だとARC-05採択後に作り直しになる。ARC-02/E16-01/E36-01 は E10-01（ADR）の結論に依存するが、計画上 E16-01 の依存は E10-02, E13-01 のみ。 |
| C6 | 5節「architecture/rules.json 明示的な分類・依存ルール（コードとともに管理）」vs 24.5節「利用者が編集できる…rules.json…だけを信頼しない。固定版の検査ルールと検証器を信頼された別の実行経路で」 | プロジェクト内rules.jsonと固定版ルールの優先関係（プロジェクト側は厳格化のみ可か、例外allowlistはどちらに置き誰が承認するか）が未定義。 |
| C7 | 10.3節「Pythonはast.Import/ImportFrom等を解析」「OpenAPIの明示契約」vs 10節「利用者コードのimportやevalでスキーマを実行しない」 | FastAPIのOpenAPIは実行しないと得られない（制約10）。コミット済みOpenAPIファイルを正本とする規約と、その鮮度検証（実行を伴う）をどの経路で行うかが未記載。AN-05はP1だが E16-02 に受入条件として必要。 |
| C8 | 29.10・AN-08「procedureとuse-case…を型・AST・明示的登録から抽出」「dynamic dispatch…はunknown」vs 継承元VideoQの実装 | VideoQは procedure→use-case を文字列キーのbus（`ctx.call('qa.list')`）で結ぶ（R3）。そのまま継承するとAN-08の主要な辺がunknownになるか、「文字列リテラル登録表」を明示的登録として認める規約が要る。 |
| C9 | 29.10「アプリのroute/componentとtRPC呼出」vs 継承元VideoQの `<Routes>`＋条件付き `lazy` | VideoQ形のroute定義は静的抽出でpartialになる（R5, 制約9）。テンプレート側でroute定義形を規約化しないとAN-08のroute起点が安定しない。 |
| C10 | 10.2節・17節ADR-007「Koyuki採用は必須ではなく互換性Spike後に判断」 | 矛盾ではないが前提の更新が必要: Koyukiは実在し1.1.0が公開済み（D1）。ただし1.0から1週間、Node 26+・react-reconciler exact pin（D2）。VideoQは未採用（D4）。Spikeの評価対象版と評価軸（Workers互換、静的抽出性、版衝突）を明記すべき。 |
| C11 | 計画JSON: E42-01（AN-08/09）は `depends_on: [E20-01, E36-02]` | route/tRPC/use-case/port-adapter/schema参照の**抽出器**を実装するIssueが無い。E16-01の受入は「alias・cycle・不明分類の負例」（import辺のみ）。AN-08の辺を誰が作るかが計画上の空白。 |
| C12 | 計画JSON: E13-01（R1）、E15-01・E16-01（R2） | TSエンジン選定（C1）と規約ADR（E10-01）が先に決まらないと、schema・ID・golden fixtureが確定しない。E13-01 の依存は E03-01 のみ。 |
| C13 | ARC-02「未解決を合格扱いしない」 | eslint-plugin-boundaries の既定（unknownスキップ）、dependency-cruiserの既定（type-only除外）はこの要求と逆。既製ツールを「そのまま」採用すると要求違反になる。 |
| C14 | 5節 `packages/graph-ui/ # React Flow、ELK.js` | パッケージ名は `@xyflow/react`（`reactflow` は停止、G1）。elkjsはEPL-2.0系でライセンス確認が未了（G5）。18節のライセンス調査対象に追加が必要。 |
| C15 | 10.4節 fixture 一覧 | re-export/barrel、未分類ファイル、allowlist期限切れ、tRPC動的router、route条件分岐、OS差（大文字小文字・改行・Unicode正規化）が無い（24.5・ARC-02・29.10では要求されている）。 |

---

## 7. 推奨する解決方法

以下はすべて調査者の**推奨（推測を含む）**。確定にはSpike（8節）とADR承認（9節）が必要。

### 7.1 AnalyzerのTSエンジン: 「Analyzer自身が固定版を同梱」し、ポート越しに使う

- **原則**: Analyzerは解析対象プロジェクトの `node_modules/typescript` を**使わない**。Analyzerパッケージ自身のdependencyとしてexact pinしたエンジンを同梱する。理由: (1) 24.5の「固定版の検証器を信頼された別経路で」に合う、(2) 対象プロジェクトの依存を読み込む＝利用者管理コードの実行を避けられる、(3) `analyzerVersion` にエンジン版を含めれば決定性の単位が明確。
- **2層構成**:
  - **構文層（import/export辺、route/Hono/tRPCのAST形、Drizzle宣言）**: `oxc-parser`（`staticImports/dynamicImports/isType`）+ `oxc-resolver`（tsconfig paths / workspace / `exports`）。in-process・高速でwatch向き。knipが同構成（T15）。
  - **型層（barrel越えのシンボル解決、tRPCクライアント→procedure、Port↔Adapterの `implements`/`satisfies`、ドメインの型関係）**: P0は **classic Compiler API（`typescript@6.0.3` をexact pinでAnalyzerに同梱）**。in-processで追加バイナリ不要、APIが安定、typescript-eslintと同系統。
- 型層は `TypeEnginePort`（必要操作だけの狭いインターフェース: resolveModule / getAliasedSymbol / getExportsOfModule / getTypeAtLocation / getPropertiesOfType / getDeclarations / getJsDocTags）で隠し、**TS 7.1 `typescript/sync` アダプタを後から差し替え可能**にする。T7のとおり必要メソッドは7.1 RCに存在するが、安定版未公開・parity未検証のためP0の既定にはしない。
- `@typescript/native`（7.0.x unstable API）・`@typescript/native-preview`・ts-morph（2026-04で停止、TS6.0.2同梱の追加ラッパ）・tree-sitter-typescript（2024-11で停止）・swc（型情報なし）は採用しない。
- 「VideoQの併用のどちらに依存すべきか」への回答: **どちらのaliasにも依存しない**。生成アプリ側の併用（tsc=7、ESLint=6）は品質基盤として別途継承判断し、Analyzerは自前pin（P0は6.0.x API）とする。TS6 APIでTS7向けtsconfigを読むことの差分はSpike S1で確認する。

### 7.2 依存規則検査: 自作の薄いコア＋既製ツールは「差分オラクル」と「エディタ内フィードバック」

- **正本は自作**（`analyzer-ts` の辺抽出 + `rules` 評価器）。理由は制約6（シンボル単位のbarrel解決、type-only/runtimeの別種記録、unknownを不合格にする既定、期限付きallowlist、SourceRef付き診断、設定ファイルを実行しない信頼経路）を単一の既製ツールが満たさないため。実装量は「辺の抽出」と「分類×許可表の評価」に限定され、解決器とパーサは既製（oxc / TS）を使う。
- 辺のモデル（すべて別kind・別edgeとして記録し、架空の辺を作らない）:
  - `imports`（記述どおりのファイル→ファイル。属性 `importKind: runtime | type-only | dynamic | re-export | require`、`specifier`、`resolution: resolved | external | unresolved`）
  - `resolvesTo`（barrel/re-exportを辿った先のシンボル定義ファイル。型層で得られた場合のみ。`resolutionStatus` 付き）
  - 非リテラルの `import(expr)` / `require(expr)` は宛先なしの `diagnostics`（`unresolved-dynamic-import`）としunknown計上。
- 分類: `rules.json` の `elements`（pathパターン + capture: `layer`, `module`/`context`）。どの要素にも一致しない解析対象ファイルは `unclassified` として**警告ではなく不合格**（ARC-02）。
- 例外: `allow[]` に `{ from, to, edgeKind, ruleId, reason, approvedBy, expiresOn }` を必須化。期限切れ・理由欠落・未使用の例外は診断。
- **既製ツールの位置付け**:
  - dependency-cruiser（JSON出力、`tsPreCompilationDeps: "specify"`）: テストでのみ使い、同一fixtureに対するファイル辺集合が自作Analyzerと一致することを検査する**差分オラクル**。本番経路には入れない。
  - ESLint `no-restricted-imports` / `no-restricted-syntax`（VideoQ方式）または eslint-plugin-boundaries: エディタ・Hook内の**即時フィードバック用**。設定は `rules.json` から生成し、手書きの二重管理をしない。合否の根拠にはしない（24.5: 利用者編集可能な設定を信頼しない）。
  - eslint-plugin-import（ESLint 10非対応）、madge、tsarch、Nx、Biome/oxlintカスタムルールは不採用。
- `rules.json` スキーマは最初から2軸（module × layer）と `publicApi`（公開エントリ）を表現可能にし、レイヤー単位案は「module軸が1個」の特殊形として扱う（C5回避）。

### 7.3 AN-08の関連抽出: 「規約に合う形だけ辺にする」

| 辺 | 抽出方法（推奨） | unknownにする条件 |
|---|---|---|
| route → component | テンプレートのroute定義を**1ファイルの静的route表**に規約化（Data modeのroute object配列、リテラル `path` と識別子/`lazy(() => import('literal'))`）。ASTで抽出。 | 条件式・スプレッド・変数経由・JSX `<Route>` の動的生成 |
| component → tRPC procedure | 型層で、プロパティアクセス連鎖の根がAppRouterのプロキシ型であることを確認し、`queryOptions/mutationOptions/...`（R2の既知メソッド集合）直前までのパス `a.b.c` を取り出してrouter木と突合。可能なら型層でprocedure宣言まで辿り、パス突合と一致することを二重確認。 | `trpc[x]`、プロキシの別名受け渡しで根の型が追えない場合 |
| router木 | `t.router({ key: <識別子 or procedure連鎖> })` のオブジェクトリテラルを再帰解決。procedureは `.query/.mutation/.subscription` 終端の連鎖。 | スプレッド、計算キー、関数生成router |
| procedure → use-case | **テンプレート規約でprocedure本体からuse-case関数を直接呼ぶ形**にするのが最も確実（呼出式の解決済みシンボル）。VideoQ型のbusを継承する場合は「リテラルキーの登録オブジェクト」を明示的登録として扱う専用抽出器が必要で、辺に `via: registry` を記録。 | 非リテラルキー、登録表が複数箇所で合成される場合 |
| use-case → port | use-caseの引数/依存オブジェクト型に現れる、`ports` 規約ディレクトリで宣言されたinterface/type。 | — |
| port ⇢ adapter（implements） | adapter側の `implements Port` / `satisfies Port` / 戻り値型注釈 `: Port`（明示宣言のみ）。構造的互換だけでは辺にしない。 | 注釈なしの構造的適合 |
| adapter → schema | Drizzle table定義シンボルへの参照（import解決済み識別子）。 | 動的SQL、文字列テーブル名 |
| Hono route | `app.get/post/...('literal', ...)`、`app.route('literal', sub)` のAST。 | 非リテラルパス |

### 7.4 ドメインモデル抽出規約

| 方式 | 利点 | 誤検出/運用リスク |
|---|---|---|
| ディレクトリ規約のみ（`domain/<context>/{entities,values,operations,errors,states}`） | 追加記法ゼロ、生成CLIと相性良 | ファイルに補助型を置くと全部entity扱いになる過検出。置き場所を間違えると無言で未分類 |
| JSDocタグ（`/** @kata entity */`） | 宣言単位で明示、型層で取得可（`getJsDocTagsOfSymbol`） | コメントは型検査されず、タグと実体の不一致を検出できない |
| `satisfies` / 型マーカー（型専用kit: `Entity<'Reservation', {...}>`、`Brand<string,'ReservationId'>`） | 型検査が効く、宣言元シンボルの同一性で判定でき誤検出が少ない | kitへの型依存が生じる（domainの「純粋な共有型のみ」許可に明示登録が必要） |
| 明示登録ファイル（`domain/<context>/model.ts` で列挙） | 一覧性、Bounded Contextの明示 | 登録漏れ＝図に出ない（ただし「未登録export」を診断すれば検出可） |
| 形からの推定（`kind`付きunionなら状態、`Result`返却なら操作） | 記法不要 | 設計書10.2「一般的なexport関数を業務ルールと断定しない」に反する。不採用 |

- **推奨**: 「ディレクトリ規約（どのcontextか・どの種別か）」＋「型マーカー（宣言元シンボルの同一性で判定）」の併用。規約ディレクトリ内でマーカーの無いexportは `unclassified` 診断。
- 状態遷移候補: **明示的な型注釈を持つ**operation関数（引数型と戻り値型が、状態unionとして宣言された判別可能unionのメンバーを参照）からのみ導出し、辺に `derivation: 'declared-signature'` を付ける。戻り値を推論に任せた関数は候補にしない（TS版差で結果が変わるため。lintで戻り値注釈を必須化）。
- Result: テンプレート同梱の最小Result（依存ゼロ）を既定とし、**宣言元モジュールの同一性**で認識。neverthrow（22か月更新なし）・effect・Koyukiは認識対象を後から追加できる「Resultアダプタ表」で扱う。
- Koyuki: ADR-007のSpike対象として、`workflow('name', fn).then('name', fn)` のリテラル名連鎖が静的に取れるか、Workers/Node版/React版/effect版の衝突を評価してから採否を決める。P0の規約はKoyuki非依存で成立させる。

### 7.5 Pythonと跨言語契約（AN-05、P1）

- import抽出は `ast`（Python標準）を**固定版Pythonで別プロセス実行**し、JSONをAnalyzerへ返す。対象コードはimportしない。
- OpenAPIは `apps/python/openapi.json` を**コミットされた正本**とし、Analyzerはこのファイルだけを読む。鮮度（実装との一致）は実行を伴うため、Verification Sandboxの検査項目とし、Analyzerの静的結果とは別の診断として表示。
- 跨言語の辺: OpenAPI `operationId`（path+method）⇔ 生成TSクライアントの関数/型 ⇔ それをimportするHTTP adapter。Python側は `@router.<method>("literal")` デコレータをASTで拾いOpenAPIのpath+methodと突合、不一致は `contract-mismatch` 診断。
- TSクライアント生成器は @hey-api/openapi-ts（TS6対応のpeer、exact pin）を第一候補、openapi-typescript（peer `^5.x`）は要確認。

### 7.6 グラフ契約とUI

- schemaVersionを上げ、29.10の項目を必須化: edge/nodeに `evidence[] { path, range{startLine,startCol,endLine,endCol}, symbol?, kind }` と `resolutionStatus: 'resolved' | 'partial' | 'unresolved'`。Envelopeは `completeness`（complete/partial/failed）、`sourceRevision { kind: 'worktree' | 'commit', contentHash, commit? }`、`provenance: 'local' | 'verified'` を別フィールドに分離。staleはUI側が「表示中revision ≠ 最新revision」から導出。
- **レイアウト座標はグラフ契約に含めない**（goldenを安定させるため）。UIで計算。
- レンダリング: `@xyflow/react`（MIT）。**v13は公開3週間のため、12.12.1固定か13.0.x固定かをSpikeで判断**。Pro契約は不要（機能ロックではない）。
- レイアウト: 同心円（レイヤー）表示は自前の決定的配置（レイヤー順・ID順で角度割当）。モジュールグラフ/ERは elkjs（`layered`、Web Worker）を第一候補、ライセンスが通らなければ `@dagrejs/dagre`（MIT、edge routingなし）。入力のnodes/edgesはID昇順に整列してから渡す。
- ER図: React Flowのカスタムnode（テーブル=node、列=行＋列単位handle、FK=edge）。Mermaid `erDiagram` はソースジャンプ・列単位選択が弱いため不採用。
- 規模: 既定はモジュール単位に集約し、ファイルグラフは選択モジュールの詳細としてのみ展開（公式ガイドの `hidden` 折りたたみ方針に一致）。上限値はSpike S5で実測して決める。

### 7.7 インクリメンタル解析・revision

- watcher: chokidar 6（純JS寄りで導入容易）を既定、Sandbox内で取りこぼしがあれば @parcel/watcher。watcherは「変更の合図」にのみ使い、**解析対象集合は毎回 列挙→整列→hash で確定**（イベント順に依存しない）。
- revision: 作業ツリーは Git tree hash では未コミット変更を表せないため、**`sha256(整列済み [相対POSIXパス, sha256(内容)] の列)` のコンテンツhash**を `contentHash` とする。独立検証済み結果は `commit SHA` + 同じ `contentHash` を併記し、ローカル結果と検証済み結果が同一入力かをhash一致で判定。
- 世代照合: 解析開始時のcontentHashを結果に刻み、書込み時に最新と不一致なら破棄（10節の「古い結果の上書き拒否」）。
- Drizzle: 構文層で `sqliteTable('literal', { ... })` 等のリテラル宣言のみ抽出、ヘルパ関数・スプレッド・条件分岐で組み立てた列は unsupported 診断（詳細は別調査者）。

### 7.8 決定性の落とし穴とgolden test

| 落とし穴 | 対策 |
|---|---|
| ファイル列挙順（readdir順はOS/FS依存） | 相対POSIXパスをコードポイント順でソート（`localeCompare` 不使用） |
| 絶対パス・ホームディレクトリの混入 | ID/SourceRef/diagnosticsはすべてリポジトリ相対。goldenを**異なる絶対パス**に置いた2回実行で比較 |
| 大文字小文字非区別FS（macOS）とLinux | 実ファイル名の大文字小文字とimport指定の不一致を診断。CIはLinuxとmacOSの両方でgolden一致 |
| 改行（CRLF）・BOM・Unicode正規化（NFC/NFD） | 行番号は `\n`/`\r\n` 両対応、hashは生バイト、パスはNFCで比較し差異を診断 |
| symlink・リポジトリ外参照 | realpathがルート外なら拒否（10節のパストラバーサル拒否）。symlinkは辿らず診断 |
| Map/Set・並列処理の順序 | 出力直前にnodes/edges/diagnosticsをID順に正規化、JSONはキー順固定の正規化シリアライズ |
| TS版差（union順、`typeToString`、推論結果） | エンジンexact pin＋`analyzerVersion` に版を含める。IDに型文字列を使わない。表示用の型は宣言のソーステキスト由来。checkerが返す集合は宣言位置でソート。TS7使用時は `--checkers` 相当を1に固定（T10） |
| 時刻・乱数・環境変数 | 出力に含めない。`generatedAt` はEnvelope外 |
| レイアウト座標 | 契約外（7.6） |

golden test設計: (1) fixtureごとに正規化JSONのバイト一致、(2) 同一入力2回実行、(3) ファイル作成順をシャッフルした別ディレクトリでの実行、(4) Linux/macOSマトリクス、(5) エンジン版更新時はgolden再生成を別PRで人間レビュー、(6) dependency-cruiser JSONとのファイル辺差分テスト、(7) 負例（違反・unclassified・unresolved・期限切れ例外）が**不合格として**出ることの検査。

### 7.9 ARC-05（モジュール単位 vs レイヤー単位）の機械検査観点

| 観点 | レイヤー単位（5節案） | モジュール単位（29.9案） |
|---|---|---|
| 規則の形 | layer×layerの1表。単純 | (module, layer)の2軸＋モジュール間は公開契約のみ。表現力が必要 |
| 分類の根拠 | `packages/<layer>/<context>/` | `packages/modules/<module>/<layer>/` |
| コンテキスト間参照の検出 | 同一layer package内の別contextへの参照は**package境界では止まらない**（パス規則が別途必要） | モジュールをworkspace packageにすれば `exports` で非公開importが解決不能になり、コンパイル時に止まる [推測: Spikeで確認] |
| public API | 明示しにくい | `index.ts` / `exports` で明示、Analyzerは「公開エントリ以外への参照」を1規則で検査可 |
| 変更局所性 | 1機能の追加が複数packageにまたがる | 1モジュール配下で完結 |
| 可視化 | 同心円が自然 | モジュールグラフが自然、同心円はモジュール内表示 |
| 実例 | VideoQはレイヤー先行＋domainのみcontext分割（M1） | kgrzybekの各モジュール4層（M3） |

事実として言えるのは「VideoQはどちらの案とも一致しない」（M1）こと。比較fixture（予約＋決済）ではVideoQの実形（`apps/api/src` 内ハイブリッド）を第3の比較対象に含めるのが妥当。

---

## 8. 必要なSpike

### S1: 型エンジン選定（TS6 classic API vs TS 7.1 `typescript/sync`）
- **目的**: AnalyzerのP0型エンジンを確定し、TS7 APIへの移行可能性を測る。
- **手順概要**: 同一fixture（alias、barrel 2段、`export type`、workspace package `exports`、tRPCクライアント呼出）に対し、`TypeEnginePort` の2実装（typescript@6.0.3 / typescript@7.1.x sync）で、モジュール解決結果・aliased symbolの宣言位置・型の構成要素を正規化JSONで出力し差分を取る。起動時間、常駐メモリ、Sandboxコンテナ（linux-x64）での子プロセス起動可否、`runExternalCode` 既定値も記録。
- **合否基準**: (a) TS6実装でfixtureの期待辺を100%再現、(b) 2実装の差分が0または全件説明可能、(c) TS7実装が対象コード・外部プロセスを実行しない設定で動く。
- **ブロックする設計判断**: C1/C2、ADR（Analyzerの型エンジンとpin方針）、E13-01のanalyzerVersion定義、E16-01着手。

### S2: 依存辺抽出の正確性と既製ツール差分
- **目的**: 自作抽出（oxc-parser+oxc-resolver）がARC-02のfixtureを満たし、dependency-cruiserと整合するか確認。
- **手順概要**: fixture（type-only、`import type`/inline `type`、動的import（リテラル/非リテラル）、re-export、循環、未解決alias、未分類ファイル、期限切れallowlist）を作り、自作抽出とdependency-cruiser JSON（`tsPreCompilationDeps:"specify"`）のファイル辺を比較。eslint-plugin-boundaries を `rules.json` 生成設定で動かしunknownの扱いを確認。
- **合否基準**: ファイル辺集合が一致（差分は理由付きで列挙）、負例がすべて不合格、同一入力2回・別OSでバイト一致。
- **ブロックする設計判断**: 「自作コア＋オラクル」方式の採否、E16-01/E36-01の受入条件。

### S3: tRPC・route・use-caseの関連抽出
- **目的**: AN-08の辺が型・AST・明示的登録だけで決定的に取れる規約を確定。
- **手順概要**: (a) `trpc.a.b.queryOptions()` からprocedure宣言へ、型層のシンボル解決とパス突合の両方で到達できるか（TS6、可能ならTS7.1）。(b) procedure→use-caseを「直接呼出」規約と「リテラルキー登録表（VideoQ型bus）」規約の2形で抽出し、unknown率と実装量を比較。(c) route定義をDeclarative JSX / Data mode route object / Framework `routes.ts` の3形で抽出し、静的に取れる範囲を比較。
- **合否基準**: 採用する規約形でfixtureの全辺が `resolved`、規約外の書き方は架空の辺を出さず `unresolved` 診断になる。
- **ブロックする設計判断**: C8/C9、テンプレート（E35-01）のrouter/route/use-case生成形、E42-01の実現性。

### S4: ドメイン抽出規約とKoyuki互換性（ADR-007）
- **目的**: 抽出規約（ディレクトリ＋型マーカー）の誤検出率と、Koyukiの採否材料を得る。
- **手順概要**: 予約ドメインfixtureを (i) 規約のみ、(ii) koyuki@1.1.0 の `workflow` を使う形で書き、entity/value/operation/error/遷移候補の抽出結果を比較。「曖昧な関数」「マーカー無しexport」「推論戻り値」の負例を含める。Koyukiは Workers（workerd）・Node版・React 19.x・effect版の同居を lockfile 解決だけで確認（実行は隔離環境）。
- **合否基準**: 規約fixtureで過検出0・未分類が診断として列挙される。Koyukiは「静的に名前付きstep連鎖が取れる／取れない」「版衝突の有無」を事実として記録。
- **ブロックする設計判断**: ADR-007、E15-01の受入条件、domain用型kitを置くか。

### S5: グラフUIの規模・決定性・ライセンス
- **目的**: @xyflow/react の版（12.12.1 / 13.0.x）とレイアウトエンジン（elkjs / dagre）を確定。
- **手順概要**: 合成グラフ（100/500/2000 node、ERは50テーブル×20列）で初回描画・パン/ズーム・レイアウト時間を計測。elkjsをWeb Workerで実行し、同一入力10回の座標一致を確認。バンドルサイズ増分を記録。
- **合否基準**: 目標規模（要決定、例: モジュールグラフ500 node）で操作が実用的、レイアウトが同一入力で同一、ライセンス（EPL-2.0）が承認されるか代替（dagre）で要件を満たす。
- **ブロックする設計判断**: C14、E20-01の技術選定、上限値（10節「上限を設ける」）。

### S6: revision hashとwatchの競合
- **目的**: contentHash方式と世代照合がAN-09（古い結果で合格を偽装しない）を満たすか確認。
- **手順概要**: 500ms debounce下で連続保存・削除・rename・解析中の変更を発生させ、古い世代の結果が破棄されること、hash計算時間（数千ファイル）、Sandbox FS上のwatcher取りこぼしを計測。
- **合否基準**: 不一致世代の書込み0件、hash計算が目標時間内、取りこぼし時も次回フル列挙で回復。
- **ブロックする設計判断**: E17-01、SourceRef.revisionの定義（E13-01）。

### S7: Python AST＋コミット済みOpenAPIの跨言語辺（P1）
- **目的**: 実行なしで取れる範囲と、鮮度検証を別経路に切り出せるか確認。
- **手順概要**: FastAPI fixtureで `ast` によるimport/デコレータ抽出、コミット済み `openapi.json` と生成TSクライアント（hey-api / openapi-typescript）の突合、意図的な不一致の検出。
- **合否基準**: 不一致fixtureが `contract-mismatch` として出る。Analyzer経路でPythonコードをimportしない。
- **ブロックする設計判断**: C7、E16-02、E11-01のOpenAPI成果物配置。

---

## 9. 人間の承認が必要な事項

1. **Analyzerの型エンジン方針**（P0は typescript 6.0.x classic APIを自前pin、TS 7.1 APIは安定版＋Spike後に移行判断）— 設計書5/10.3/24.5の文言修正を伴う。
2. **生成アプリのTS版pin方針**: VideoQの `^7.0.2` / `^6.0.2` range をそのまま継承するか、exact pinにするか（7.1安定版が近く、rangeだと解決版が変わる）。
3. **依存規則検査を自作コアにすること**（既製ツールは補助）と、その保守責任。
4. **ARC-05のADR**（レイヤー単位 / モジュール単位 / VideoQ実形）— 29.9で承認後確定と明記済み。比較対象にVideoQ実形を加えるか。
5. **procedure→use-caseの規約**: 直接呼出にするか、VideoQ型の文字列キーbusを「明示的登録」として認めるか。
6. **route定義の規約**（Data modeの静的route表に寄せるか、VideoQのDeclarative形を継承するか）。
7. **Koyukiの採否**（ADR-007）: 公開直後の版であること、依存（effect / react-reconciler exact pin、Node 26+）を踏まえた判断。
8. **elkjsのライセンス（EPL-2.0 OR GPL-3.0-or-later）受容可否**と、@xyflow/react のメジャー版選択（12 / 13）。
9. **rules.jsonの信頼モデル**: 固定版ベースラインとプロジェクト内ルールの優先関係、例外allowlistの承認者・期限の上限。
10. **グラフ契約のschema変更**（10節のschemaVersion 1 を29.10準拠に拡張）。
11. **解析規模の上限値**（ファイル数・node数・時間・メモリ）。
12. Hono 5.0.0 への追従可否（公開翌日。生成物は4系固定が安全側だが判断が必要）。

---

## 10. Issue計画への具体的提案

### 既存Sub-issueへの修正

| ID | 提案 |
|---|---|
| **E10-01**（レイヤー別とドメイン別構成の比較ADR） | 比較対象を2案→**3案**（VideoQ実形 `apps/api/src/{domain/<context>,application,features,persistence}` を追加）。受入条件に「各案の rules.json（2軸スキーマ）でfixtureの違反が検出できること」「public API/private importの機械検査方法」を追加。**E16-01・E36-01・E35-01 をこのIssueに依存**させる。 |
| **E13-01**（解析共通schema・revision・ID） | 受入条件に 29.10の `evidence(path,range,symbol,kind)` / `resolutionStatus`、`completeness`・`sourceRevision{kind,contentHash,commit}`・`provenance` の分離、正規化JSONシリアライズ、レイアウト座標を含めないこと、`analyzerVersion` にエンジン版を含めることを追加。依存に **新規 SPK-08-01（型エンジン）** を追加。 |
| **E16-01**（実importとレイヤー分類解析） | 範囲を「ファイル辺（imports）＋シンボル解決辺（resolvesTo）＋分類＋規則評価」と明記。受入条件を「alias・cycle・不明分類の負例」から、type-only/runtime/dynamic/re-export の別種記録、非リテラル動的importのunknown計上、unclassified不合格、期限付きallowlist（理由・期限欠落/期限切れの負例）、dependency-cruiserとのファイル辺差分0、Linux/macOSバイト一致、へ拡張。依存に E10-01、SPK-08-01、SPK-08-02 を追加。大きいので **E16-01a（辺抽出）/ E16-01b（分類・規則評価・allowlist）** への分割を推奨。 |
| **E15-01**（Domain型・操作・状態契約解析） | 受入条件に「ディレクトリ規約＋型マーカー（宣言元同一性）」「推論戻り値は遷移候補にしない」「マーカー無しexportは未分類診断」「Result認識は宣言元同一性」を明記。依存に SPK-08-04 と ADR-007 を追加。 |
| **E14-01**（Drizzle ER図） | 構文層（リテラル宣言のみ、動的構成はunsupported診断）で実装する旨と、SPK-08-01の結果（型層が必要か）への依存を追加。詳細は担当調査者の提案を優先。 |
| **E17-01**（watch/debounce/revision） | revisionを contentHash 方式と明記、世代不一致の書込み拒否、watcherイベント順に依存しないフル列挙、を受入条件に追加。依存に SPK-08-06。 |
| **E20-01**（ER/Domain/Architecture・ソース移動） | 技術選定（@xyflow/react の版、elkjs/dagre、ERカスタムnode、規模上限）を SPK-08-05 の結果に依存させる。ライセンス承認（elkjs）を前提条件に追加。 |
| **E36-01**（依存規則のgolden/negative fixture） | fixture一覧に barrel 2段、`export type` re-export、未分類、期限切れ例外、workspace `exports` 違反、OS差（大文字小文字・CRLF・NFC/NFD）、シャッフル列挙、別絶対パス実行を追加。依存に E10-01。 |
| **E36-02**（kata check/graph診断契約） | 診断フィールド（24.5: ruleId, severity, sourcePath, sourceRange, targetPath, edgeKind, revision, message, status）に `resolutionStatus` と `exception{reason,expiresOn}` を追加。 |
| **E36-03**（独立証跡・公開ゲート接続） | 「検証経路ではプロジェクト内の rules.json / ESLint設定 / dependency-cruiser設定(JS) を実行・信頼しない。固定版Analyzer＋固定版ベースラインルールを適用し、プロジェクト側ルールは厳格化のみ有効」を受入条件に追加。 |
| **E42-01**（根拠付き画面間探索） | `depends_on` に新規 **E16-03（関連抽出器）** を追加（現状は抽出器の実装Issueが無い）。 |
| **E35-01**（生成規約・テンプレート契約） | route定義形・router/procedure記法・use-case呼出形・Port/Adapterの明示注釈（`implements`/`satisfies`）・operation関数の戻り値注釈必須を「解析可能な規約」として定義。依存に SPK-08-03、E10-01。 |
| **E16-02**（Python AST/OpenAPI、P1） | 「OpenAPIはコミット済みファイルのみを読む」「鮮度検証は隔離実行経路の別診断」「Python ASTは固定版Pythonの別プロセス、対象コードをimportしない」を受入条件に追加。依存に SPK-08-07、E11-01（openapi.json配置）。 |
| **E11-01**（Python/uv/FastAPI） | 成果物に「`openapi.json` をリポジトリへコミットする標準コマンドと差分検査」を追加。 |

### 新規Issue案

| 仮ID | タイトル | 範囲 | 受入条件 | 依存 |
|---|---|---|---|---|
| SPK-08-01 | Spike: Analyzer型エンジン選定（TS6 classic API / TS 7.1 sync API） | 8節 S1 | S1の合否基準。結果をADR化（エンジン、pin、`TypeEnginePort`、移行条件） | なし（R0/R1で最優先）。ブロック: E13-01, E16-01, E15-01, E16-03 |
| SPK-08-02 | Spike: 依存辺抽出（oxc）と既製ツール差分 | 8節 S2 | S2の合否基準 | SPK-08-01 |
| SPK-08-03 | Spike: tRPC/route/use-case関連抽出の規約確定 | 8節 S3 | S3の合否基準。採用規約をADR化 | SPK-08-01 |
| SPK-08-04 | Spike: ドメイン抽出規約とKoyuki互換性（ADR-007） | 8節 S4 | S4の合否基準。Koyuki採否の判断材料を記録 | SPK-08-01 |
| SPK-08-05 | Spike: グラフUI規模・レイアウト決定性・ライセンス | 8節 S5 | S5の合否基準。elkjsライセンス判断を記録 | なし |
| SPK-08-06 | Spike: contentHash revisionとwatch競合 | 8節 S6 | S6の合否基準 | なし |
| SPK-08-07 | Spike（P1）: Python AST＋コミット済みOpenAPIの跨言語辺 | 8節 S7 | S7の合否基準 | E11-01の雛形 |
| E16-03 | 関連抽出器（route→component→tRPC→use-case→port⇢adapter→schema、Hono route） | 7.3の表。規約に合う形のみ辺にし、他は `unresolved` 診断 | 規約fixtureで全辺 `resolved`、動的router/条件付きroute/非リテラルキー/構造的適合のみのadapterで架空の辺0・診断あり、各辺にevidence（path,range,symbol,kind）、golden一致 | E13-01, E16-01, E35-01, SPK-08-03 |
| E13-02 | 決定性ハーネス（正規化JSON、2回実行、シャッフル、別絶対パス、Linux/macOSマトリクス、エンジン版更新時のgolden再生成手順） | 7.8 | 全Analyzer fixtureがハーネスを通過、意図的な非決定要因（列挙順依存）を入れた負例が失敗する | E13-01 |
| E36-05 | rules.jsonスキーマv1（2軸: module×layer、publicApi、期限付きallowlist）と設定生成（ESLint向け） | 7.2 | スキーマ検証、理由/期限欠落・期限切れ・未使用例外の負例、rules.json→ESLint設定の生成が決定的、手書きESLint境界ルールとの二重管理なし | E10-01 |
| ADR-新規 | TS版pin方針（生成アプリ: tsc=7.x / ESLint=6.x、Analyzer: 自前pin） | 6節 C2 | exact pinかrangeか、7.1安定版への移行条件、typescript-eslintのTS7対応時の再評価条件を記載 | SPK-08-01 |

### 依存の変更案（要約）

- `SPK-08-01 → E13-01 → {E16-01, E15-01, E14-01, E17-01}`
- `E10-01 → {E16-01, E36-01, E36-05, E35-01}`
- `SPK-08-03 → E35-01 → E16-03 → E42-01`
- `SPK-08-05 → E20-01`、`SPK-08-06 → E17-01`、`SPK-08-04 → E15-01`、`SPK-08-07 → E16-02`
