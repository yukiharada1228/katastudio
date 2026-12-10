# VideoQ → starter 抽出対応表（E09-02: API基盤、E09-05: D1永続化基盤）

- Issue: E09-02（GitHub #95）。E09-05（GitHub #102）の追記は第10節
- 実施日: 2026-12-10
- 抽出元: `videoq-jp/videoq@65e242ef48c6c46226ec3aea920aedfa115fe52d`（https://github.com/videoq-jp/videoq/tree/65e242ef48c6c46226ec3aea920aedfa115fe52d 、2026-12-10にcloneした作業ツリーの外の読み取り専用コピー。変更・pushしていない）
- 抽出先: `packages/starter`（MIT、LICENSING.md・ADR-049）。配置は ADR-041（B: `packages/modules/<context>/…`、`packages/platform`、`packages/shared`、`apps/api/src/{router,composition}.ts`）
- 参照ADR: ADR-005（D1経路のみ、複製条件(1)・新規実装(2)・inventory修正(3)）、ADR-041、ADR-049、ADR-031（依存の許可リスト）、ADR-050（ローカル実行）
- 機械可読の由来記録: `docs/framework/starter-provenance.json`（`scripts/framework/starter_provenance.py` が生成。CIでは `tests/framework/starter-extraction.test.ts` が照合）
- 実行記録: `docs/framework/starter-extraction-transcript.log`（AT01のclean copy、秘密・個人のパスは除去済み）

凡例: 【実測】= 本Issueで実行して確認、【確認】= ソース・一次資料で確認、【推測】= 未検証の推論。

## 1. 結論

- API基盤（Hono＋tRPCのWorkers entry、Zodの入力検証、エラー契約、composition root、D1接続）を、VideoQ本体なしで install・typecheck・lint・test・build できる形で `packages/starter` に置いた（受入試験の結果は第7節）。
- VideoQから複製したのは8ファイル（無変更4・分割4、計191行）。残り（Workers entry、Honoの組立、router、composition root、bindings、HTTPのエラー契約、例示モジュール、設定、試験）は新規に書いた。ADR-005 条件(2)が新規実装を求めるファイルは1つも複製していない。
- 文字列キーのuse-case bus（VideoQの `ctx.call('<name>')`）は継承していない。procedureはuse-caseを直接呼ぶ（ADR-041、AN-08）。VideoQがbusの中で行っていた application error → tRPC error の写像は、tRPCのmiddleware（`publicProcedure`）に移した。
- `packages/starter` はルートのnpm workspaceにしない（第2節）。

## 2. starter とルートのnpm workspaceの関係（判断）

**判断: starter は独立したnpmプロジェクト（自前の `package.json`・`package-lock.json`・`.npmrc`）とし、ルートの workspaces から `!packages/starter` で外す。**

理由:

1. starter は生成アプリのテンプレートで、利用者のPCに展開されてから単独で `npm ci` される（AT01、E32の生成CLI、release-gatesの「モノレポ外のクリーンなディレクトリで配布物のみで `npm ci`」）。workspaceにすると依存はルートの lockfile に入り、starter の lockfile は作られない（npmはworkspace内のlockfileを無視する）。
2. starter の依存（wrangler・miniflare・workerd・@cloudflare/vitest-plugin 等、閉包220件）は ADR-031 の許可リストで版が決まっており、Studio本体（ルート）の依存方針・版（例: ルートは vitest 5.1.2、starter の契約は 5.0.5）と独立に保つ必要がある。
3. ライセンス境界: starter は MIT、ルートは PolyForm。lockfileを分けると、starter の依存閉包にルートのパッケージが混ざらない。

実装:

| 変更 | 内容 |
|---|---|
| ルート `package.json` | `"workspaces": ["apps/*", "packages/*", "!packages/starter"]`。npm（`@npmcli/map-workspaces`）は否定パターンを、先に一致したパターンから除く形で扱う【確認: npm 11.20.0 同梱の map-workspaces のソース】。`npm install --ignore-scripts` 後、ルートの lockfile に `packages/starter` は入らず、`packages/starter` で `npm install` すると独自の lockfile ができた【実測】 |
| `scripts/ci/workspaces.ts` | `!<dir>/<name>`（先行する `<dir>/*` を狭める否定）を受け付ける `parseWorkspacePatterns` を追加。他の形は従来どおり拒否する（`tests/ci/golden.test.ts`） |
| `scripts/ci/check-lockfile.ts` | lockfile だけの変更の検査で、否定したディレクトリの `package.json` はルート lockfile の manifest に数えない（`tests/ci/check-lockfile.test.ts`）。starter の lockfile も従来どおり registry・integrity の検査対象（追跡中の全 lockfile が対象） |
| ルート `eslint.config.js` | `packages/starter/**` を除外（starter は自分の依存と ESLint 設定を持つ） |
| `.github/workflows/ci.yml` | job `starter` を追加: `packages/starter` で `npm ci --ignore-scripts` → `typecheck` → `lint` → `test`（workerd）→ `build`（`wrangler deploy --dry-run`）。Action は既存と同じSHA固定 |
| `tests/framework/starter-extraction.test.ts` | ルートの `npm test` で、starter の依存なしに検査できること（由来、除外依存、秘密、許可リスト、ライセンス）を検査する（第7節） |

workspace から外すと、workspace を列挙する検査（`listWorkspaces()`）とルートの lockfile だけを読む検査から starter が抜ける。レビューで、starter の `package.json` に `@anthropic-ai/sdk`・`ai` を入れ、`license` を PolyForm にし、lockfile に禁止依存と `hasInstallScript` を足しても `check:forbidden-deps`・`check:license`・`check:install-scripts` が通ることが指摘された（ADR-031 規則(3) は推移的依存を ADR-048 の検査に任せ、ADR-050 はテンプレートに LLM SDK を入れない）。このため、ルートの workspaces で否定したディレクトリを「別プロジェクト」として列挙する `listSeparateProjects()`・`listLockfileProjects()`（`scripts/ci/workspaces.ts`）を足し、ADR-048 の検査を次のように starter にも広げた。

| 検査 | starter に対して見るもの |
|---|---|
| `check:forbidden-deps` | starter の `package.json`（全依存種別、`npm:` 別名）と `packages/starter/package-lock.json`（推移的依存）。ソースの走査は従来から `packages/` 全体 |
| `check:license` | starter を workspace と同じく表の区分（MIT）、`license`、`LICENSE` と、MIT から PolyForm への依存で検査する |
| `check:install-scripts` | starter の lockfile の `hasInstallScript` を共通の許可リストで照合し、`packages/starter/.npmrc` の `ignore-scripts=true` と starter の `package.json` の lifecycle／pre・post も検査する。許可リストに `esbuild`・`workerd` を `run: false` で追加した（理由は `scripts/ci/dependency-policy.json`） |
| `check:sbom` | starter の lockfile からも SBOM を生成・検証する。CI は `sbom-starter.cdx.json` を `sbom.cdx.json` と同じ成果物に保存する |
| `audit-deps`（CI の `supply-chain`） | `node scripts/ci/audit-deps.ts --prefix packages/starter` を追加（`npm audit` は lockfile だけで動き、インストール不要） |
| `check:lockfile` | 従来どおり（追跡中の全 lockfile が対象） |

【実測、2026-12-10】レビューと同じ改変（starter の `package.json` に `@anthropic-ai/sdk`・`ai`、`license` を PolyForm、lockfile に `hasInstallScript` 付きの `@anthropic-ai/sdk` の推移的依存）を作業ツリーで一時的に加えると、`check-forbidden-deps.ts`（3件）・`check-license-boundary.ts`（1件）・`check-install-scripts.ts`（1件）が exit 1 で失敗した（改変は元に戻した）。同じ形を一時ディレクトリの試験として `tests/ci/*.test.ts` に固定した。現状の starter では4検査とも通る。`npm audit`（starter）は critical 0・high 0・moderate 0・low 0・info 0。starter の lockfile で install script を持つのは `esbuild` 0.28.2・`fsevents` 2.3.3・`workerd`（1.20261119.1 と 1.20261123.1）で、`esbuild`・`workerd` の `install.js` は、lockfile の任意依存として入るプラットフォーム別パッケージ（`@esbuild/<platform>`、`@cloudflare/workerd-<platform>`）の確認・欠けていれば lockfile 外での registry からの取得・JS shim のバイナリ置換を行う。`.npmrc` の `ignore-scripts=true` で実行せずに typecheck・test（workerd）・build が通った【実測】。

残る差: `npm audit signatures` は starter に広げていない。starter で実行すると `https://registry.npmjs.org/-/npm/v1/attestations/wrangler@4.167.0` が HTTP 200・`text/plain`・本文 `OK` を返し、npm が `FETCH_ERROR`（invalid json）で止まる【実測、2026-12-10、npm 11.20.0】。registry 側の応答が直るまで、starter の registry 署名は CI で検証していない（取得元と integrity は `check:lockfile` が見る）。

## 3. 対応表（複製したファイル）

ADR-005 条件(1)（`spikes/e09-03/tools/provenance.py` と同じ条件）: inventory（`tests/fixtures/videoq-inventory.json`）で core／optional、作者以外のcommit・残存行が無い、AIツールの Co-authored-by も無い。`scripts/framework/starter_provenance.py` が固定commitのcloneに対して検査し、1つでも外れれば終了コード1で止まる。

| VideoQのパス | 抽出先 | 区分 | inventory | VideoQ側のsha256 |
|---|---|---|---|---|
| `apps/api/src/application/errors.ts` | `packages/starter/packages/shared/application-errors.ts` | 無変更 | core／whole | `c9e7c479ef9a72dad7ab9c90155b021b755e1f2ee5a60faed15fac59778e86cd` |
| `packages/domain/src/text-value.ts` | `packages/starter/packages/shared/text-value.ts` | 無変更 | core／whole | `78a42d240e9e96e12aec83a3b530d3b7937aad651c855adc6778174c6bb3a7bd` |
| `apps/api/src/db/d1/connection.ts` | `packages/starter/packages/platform/db/d1-connection.ts`（E09-05 で削除。第10.3節） | 無変更 | core／whole | `94ba39cb2703a797d6f39df71cda4397d68e27fc708e5675a73367e6fd13f60e` |
| `packages/trpc/src/transport-limits.ts` | `packages/starter/packages/platform/trpc/transport-limits.ts` | 無変更 | core／whole | `a3ff393e64cde4ef587b39b3b4c6a24263096fa2db99381ad49b68db897e9a0e` |
| `packages/trpc/src/init.ts` | `packages/starter/packages/platform/trpc/init.ts` | 分割 | core／whole | `1c40ab8329d31b5df8834967f0545d6f415513726745878525391908bfd900e3` |
| `packages/trpc/src/context.ts` | `packages/starter/packages/platform/trpc/context.ts` | 分割 | core／split | `b924a20471d6cb5ac0d6857e65c15ba619de075a5e1d06a9007ef8b623263e16` |
| `apps/api/src/trpc/handlers/shared.ts` | `packages/starter/packages/platform/trpc/error-mapping.ts` | 分割 | core／split | `e998bc17cd1aa73dd02487fe44ea5cac6bd7bbc98053091d0c4e4621385db20c` |
| `packages/trpc/src/text-value.ts` | `packages/starter/packages/platform/validation/text-value.ts` | 分割 | core／whole | `1028e7a7e089b0c52f6b554afffa15d164004898428837807f445002cd859829` |

分割で除いた・変えた部分（`starter-provenance.json` の `changes` と同じ）:

| 抽出先 | 除いた部分 | 変えた・加えた部分 |
|---|---|---|
| `platform/trpc/init.ts` | `adminProcedure`（admin module、optional。`ctx.assertAdmin` は starter の context に無い） | `publicProcedure`（と、その上の `protectedProcedure`）に application error を写す middleware を付けた（VideoQ は use-case bus の中で写していた）。`errorFormatter` は無変更 |
| `platform/trpc/context.ts` | `call: RpcCaller`（use-case bus。ADR-041）、`assertAdmin`（admin module）と `./contracts` の import | なし（`userId` だけが残る） |
| `platform/trpc/error-mapping.ts` | `HandlersFor`・`createRpcCaller`（use-case bus）、better-auth の `isAPIError` 分岐（auth module、E33-01） | `asApiError` を新規の `../http/errors` の `toHttpError` に置換（VideoQ の `shared/errors.ts` は複製不可のため）。`toTrpcFailure`（失敗した procedure の cause に `normalizeError` を適用）を追加。`normalizeError` は `expose: false` の `details` を渡さない（VideoQ は常に渡していた。HTTP 側の `error-handler.ts` と揃えた、レビュー指摘） |
| `platform/validation/text-value.ts` | なし | import を `@videoq/domain/text-value` から相対パス `../../shared/text-value` へ（scope の「`@videoq/*` の改名」。starter はモノレポ内パッケージを持たないため、名前ではなく相対パスにした） |

Drizzle 1.0.0-rc.6（ADR-016）との差: 本Issueで使う `drizzle-orm/d1` の `drizzle(database)` は無変更でtypecheck・testが通った【実測】。E09-03 で記録した `query-builders.ts` の変更（`SQLiteSyncDialect`→`SQLiteDialect`、`T["$inferInsert"]`→`InferInsertModel<T>`）・drizzle-kit 設定の `strict` 削除・migration 読込の変更は、それらのファイルを持ち込む E09-05 で適用する（本Issueでは該当ファイルを抽出していない）。E09-05 ではこれらのファイルを抽出しなかった（第10.2節）。

## 4. 新規に書いたファイル

| 抽出先（`packages/starter/`） | 役割 | VideoQ の対応物を複製しなかった理由 |
|---|---|---|
| `apps/api/src/index.ts` | Workers entry（`fetch` のみ） | `apps/api/src/index.ts` は Co-authored-by（Claude Opus 5、Cursor）。Queue・scheduled・DO・Workflow の export も対象外 |
| `apps/api/src/app.ts` | Hono の組立: `/health`、`/api/trpc/*`（4 MiB の body 上限、batch 上限10）、`onError`・`notFound` | `apps/api/src/app.ts` は作者以外の行あり（ADR-005 条件(2)） |
| `apps/api/src/router.ts` | 全モジュールの router の集約と `AppRouter` 型 | `packages/trpc/src/router.ts` は作者以外の行あり（条件(2)） |
| `apps/api/src/composition.ts` | composition root: D1 binding → `createD1Connection`（E09-05 で `drizzle(env.DB)` に変更）、時計。binding 注入のみで query を実行しない | VideoQ の `trpc/context.ts`（作者以外の行あり）・`integrations/*`（業務） |
| `apps/api/src/bindings.ts` | Workers binding の型（`DB` のみ） | `types/bindings.ts` は作者以外の行あり（条件(2)）。pg・LTI・RAG の binding も対象外 |
| `packages/platform/http/errors.ts` | HTTP のエラー契約（`{ error: { code, message, details? } }`、FailureKind → status、`HttpError`、`toHttpError`） | `shared/errors.ts` は Co-authored-by（Cursor）（E09-03 の安全側の条件） |
| `packages/platform/http/error-handler.ts` | Hono の `onError`・`notFound`、内部エラーのログ（名前だけ。message・stack を出さない） | `middleware/error-handler.ts` は Co-authored-by（Claude Opus 5、Cursor） |
| `packages/platform/db/db.ts` | `Db` 型（Drizzle の D1 database） | 対応物なし |
| `packages/modules/system/{contracts.ts,application/echo.ts,adapters/router.ts,index.ts}` | 最小の型付き procedure `system.echo`（Zod 入出力、時計の Port、application error `BLANK_TEXT`）。ADR-041 のモジュール配置の例 | VideoQ の `features/health/routes.ts` は excluded（`features/`）、業務手続きは対象外 |
| `package.json`、`.npmrc`、`.gitignore`、`tsconfig{,.test,.node}.json`、`eslint.config.js`、`vitest.config.ts`、`wrangler.jsonc`、`README.md`、`LICENSE` | 最小の設定（E09-04・E38-03 が拡張する） | `apps/api/package.json`・`wrangler.jsonc`・`vitest.workers.config.ts` は作者以外の行あり、`tsconfig.json`・`vitest.config.ts` は Co-authored-by。`LICENSE` はルートの `LICENSE-MIT` の写し |
| `test/{api,error-contract,composition}.test.ts`、`test/helpers.ts`、`test/env.d.ts` | workerd 上の試験（第7節） | VideoQ の試験は業務・PostgreSQL に依存 |

複製していないことの確認（未記録の複製の検出）: `starter_provenance.py` は、新規ファイルの各行（前後の空白を除いて25文字以上）が VideoQ の固定commitのテキストファイル（.ts・.tsx・.js・.mjs・.cjs・.json・.jsonc）のどこかに同じ形で現れるかを数え、`lines_also_in_videoq` に記録する。【実測】28の新規ファイルのうち15ファイル・56行が一致した。内容は import 文（`import { trpcServer } from "@hono/trpc-server";` 等）、ライブラリAPIの定型（`maxBatchSize: TRPC_MAX_BATCH_SIZE,`、`wrangler: { configPath: "./wrangler.jsonc" },`、`} satisfies ExportedHandler<Bindings>;`）、試験の定型（`const text = await res.text();` 等）、`package.json` の依存行で、関数本体・コメントの一致は無い。最初の版では VideoQ の複製不可ファイル（`vitest.workers.config.ts` のコメント1行、`shared/errors.ts` の `ApiError`・`asApiError` の宣言行、`app.ts` の `onError` の分岐と型キャストの行）と同じ行があったため、書き直した（名前は `HttpError`・`toHttpError` に変えた）。

## 5. 抽出しなかったもの（後続Issue・除外）

| VideoQ | 扱い |
|---|---|
| `application/use-case-bus.ts`（core）、`packages/trpc/src/contracts.ts` | 継承しない（ADR-041: procedure は use-case を直接呼ぶ）。contracts.ts は inventory を修正（第6節） |
| `db/d1/query-builders.ts`、`db/materialized-cte.ts`、`db/schema/sqlite/{columns,mutation-receipts,index}.ts`、`drizzle.d1.config.ts`、`test/persistence/d1-fixture.ts` | E09-05（D1 永続化と CRUD fixture）。複製したのは `mutation-receipts.ts`（分割）だけで、他は理由つきで抽出していない（第10節） |
| `lib/auth.ts`、`middleware/auth.ts`、`persistence/d1/auth.ts`、`db/schema/sqlite/better-auth.ts`、better-auth 系の依存 | E33-01（auth module）。`protectedProcedure` と `TrpcContext.userId` は形だけ残し、starter の既定では常に匿名（`userId: null`） |
| `middleware/{request-id,logger,cors,security-headers}.ts` | 本Issueでは持ち込まない（どれも Co-authored-by があり、書くなら新規）。CORS・Host 許可は E09-04（脅威モデル T-28） |
| `packages/trpc/src/{resource-id,schema}.ts` | 使う手続きが無いため持ち込まない（schema.ts は大半が業務 schema） |
| `apps/api/eslint.config.mjs`、`tsconfig.application.json`、`tsconfig.eslint.json`、`vitest.config.ts` | E38-03（品質基盤）。本Issueの設定は最小のもの |
| `apps/api/src/db/errors.ts` | 抽出しない（PostgreSQL のエラーコード専用。inventory を excluded に修正） |
| `apps/web/` 一式 | E38-02・E09-04 |

## 6. inventory の修正（E09-03 の NOTE、ADR-005 条件(3)）

| パス | 修正前 | 修正後 | 根拠 |
|---|---|---|---|
| `packages/trpc/src/contracts.ts` | excluded（`packages/trpc/` の行） | core／split（自身の行） | core の `packages/trpc/src/context.ts`・`apps/api/src/trpc/handlers/shared.ts` がその型（`RpcCaller`・`ProcedureHandlers`）に依存する（E09-03 第5節） |
| `apps/api/src/db/errors.ts` | core／whole | excluded | `isUniqueViolation` は PostgreSQL のエラーコード `23505` だけを見る。利用箇所は `persistence/postgres/` の3ファイルだけ【確認】 |

【実測】修正後、固定commitの clone（履歴あり）で `python3 -I scripts/framework/check_videoq_inventory.py <clone>` → `333 inventory paths … 235 core/optional files, 78 whole-extracted source files import-checked … OK`（git log・blame を含む全項目）。2ファイルはどちらも作者以外のcommit・残存行・Co-authored-by が無い。`docs/framework/videoq-inventory.md` の要約・表・第2節を同じ内容に直した。

この修正で、許可リストの `import_files_extracted`（抽出対象ファイルのうちそのパッケージを import する数）が drizzle-orm 17→16、zod 13→14 に変わるため、`packages/starter/dependency-allowlist.json` の2か所を直した。【実測】`python3 -I scripts/framework/check_starter_allowlist.py <clone>` は、この2件の不一致が消え、残りは `peer @astryxdesign/* …: None != …` の4件だった。この4件は修正前の inventory（origin/develop）でも同じく出る（VideoQ の lockfile に Astryx が無いための既存の不一致。本Issueの範囲外。第9節）。

## 7. 受入試験と試験計画の結果

環境: macOS 26.5（arm64）、Node.js v26.13.1、npm 11.20.0。starter の版: hono 4.13.21、@trpc/server 11.32.2、@hono/trpc-server 0.4.2、zod 4.6.7、drizzle-orm 1.0.0-rc.6、wrangler 4.167.0、@cloudflare/vitest-plugin 1.9.0（miniflare 5.20261119.0-beta・workerd 1.20261119.1）、@cloudflare/workers-types 5.20261129.1、vitest 5.0.5、@typescript/native 7.0.2、typescript（TS6 alias）6.0.2、eslint 10.15.0、typescript-eslint 8.73.0。

| ID | 実行した内容 | 結果 |
|---|---|---|
| AT01 | starter を node_modules・VideoQ なしで作業ツリーの外へ複製し、空の npm cache で `npm ci --ignore-scripts` → `npm run typecheck` → `npm run lint` → `npm test` → `npm run build` | 【実測】全て終了コード0（220 packages、Tests 40 passed、bundle 1186.26 KiB）。記録は `starter-extraction-transcript.log`。CI でも job `starter` が同じ手順を Linux で実行する |
| AT02 | 抽出物（starter の全テキストファイル。許可リスト自体は除外名を列挙するため除く）と starter の lockfile の全パッケージ名で、langchain・openai・mediabunny・pg・whisper とデジタル庁DS由来のパス（`digital-agency`・`digital-go-jp`・`components/ui/`）を検索 | 【実測】0件（`tests/framework/starter-extraction.test.ts`）。負例: system モジュールに `mediabunny` を含む行を一時的に足すと失敗した |
| AT03 | workerd 上で `/health` と `system.echo` を呼ぶ | 【実測】health 200、正しい入力で 200 と検証済みの出力。空文字・201文字・NUL・型違い・項目欠落・入力なしは HTTP 400（`data.code: BAD_REQUEST`、`applicationCode: VALIDATION_ERROR`、項目ごとの `details`）。試験が workerd 内で動いていることは `navigator.userAgent === "Cloudflare-Workers"` で確認 |
| AT04 | 複製した8ファイルを inventory の寄与者確認結果（`contributors`）と照合 | 【実測】8件とも core、作者以外の commit・残存行なし、Co-authored-by なし（`starter_provenance.py` が clone で検査し、`starter-extraction.test.ts` が clone なしで inventory と再照合）。負例: 由来記録の1件の抽出元を `apps/api/src/shared/errors.ts` に書き換えると「Co-authored-by」と「条件(2)」の試験が失敗した |

試験計画:

| 分類 | 内容 | 結果 |
|---|---|---|
| Normal | API基盤の統合試験が workerd 上で成功する | 【実測】`test/api.test.ts`（実際の Worker entry を `cloudflare:workers` の `exports.default.fetch` で呼ぶ）・`test/composition.test.ts`・`test/error-contract.test.ts`、計40件成功 |
| Edge | 未定義の procedure | 【実測】`system.nope`・`nope.echo`・`system` は HTTP 404（`NOT_FOUND`、stack なし）。未定義の HTTP パスは 404 の JSON 封筒。query への POST は 405、mutation への GET は 405（副作用を GET で実行しない）。4 MiB 超の body は 413、batch 11件は 400 |
| Failure | 内部例外が定義済みのエラー契約へ変換される | 【実測】接続文字列と秘密を含む `Error`、出力検証の失敗は HTTP 500・`"An internal server error occurred."`・stack／details／applicationCode なしで、応答とログ（`console.error`）に秘密が出ない。application error は種類ごとに 400／401／403／404／409／413（unavailable は 500 と `applicationCode: SERVICE_UNAVAILABLE`）、`expose: false` は文言を置換し `details` を返さない（秘密を入れた `details` が応答に出ないことを workerd で確認。修正前のコードではこの試験が失敗した）。Hono の route の例外も同じ封筒。負例: application error の middleware を無効にすると10件が失敗した |
| Security | VideoQ の秘密・環境固有値・本番URLが無い | 【実測】`starter-extraction.test.ts`: `videoq` の文字列、メールアドレス、UUID、canary、Anthropic・Claude の資格情報の参照、`workers.dev`・`account_id`・`database_id`・`routes`、localhost 以外のURLが0件。`wrangler.jsonc` はローカル D1 だけで ID を持たない |
| Regression | 既存 CI の全ジョブが成功し、golden が変わらない | 【実測】ルートの `npm run check` が成功（PR 作成前）。golden（`tests/fixtures/golden/`）は変更していない |

composition root: `createPlatform(env).db.$client === env.DB`（D1 binding から Drizzle を作る）、注入した時計が use-case に届く、compose と1リクエストの処理の間に D1 binding のメソッド呼出しが0回（Proxy で記録）、リクエストごとにその環境の binding で組み立てる、を workerd 上で確認した【実測】。

## 8. エラー契約（starter の既定）

| 経路 | 応答 |
|---|---|
| tRPC、入力検証の失敗 | 400、`error.message` は最初の issue、`error.data.applicationCode = "VALIDATION_ERROR"`、`error.data.details = { <項目>: [message…] }` |
| tRPC、application error（`packages/shared/application-errors.ts`） | validation 400、unauthorized 401、forbidden 403、not_found 404、conflict 409、too_large 413、unavailable 500（VideoQ と同じく 503 は tRPC の `INTERNAL_SERVER_ERROR` に写す）。`applicationCode` に error の code、`expose: false` なら文言は `"Request failed"` で `details` は返さない |
| tRPC、その他の例外・出力検証の失敗 | 500、`"An internal server error occurred."`、`applicationCode`・`details`・`stack` なし。ログは procedure 名・code・例外の名前だけ |
| tRPC、未定義の procedure／メソッド違い | 404 `NOT_FOUND`／405 |
| Hono の route | `{ "error": { "code", "message", "details"? } }`。application error は上と同じ status（unavailable は 503）、5xx と `expose: false` は固定文言。未定義のパスは 404 `NOT_FOUND` |

## 9. 残余リスク・未検証事項・後続

- 【未検証】starter の依存閉包には workerd が2版ある（@cloudflare/vitest-plugin 1.9.0 が miniflare 5.20261119.0-beta を完全一致で要求、wrangler 4.167.0 は miniflare 5.20261123.0-beta）。試験は 1.20261119.1、build は wrangler の版で動く。許可リストの miniflare 5.20261123.0-beta は直接依存にしていない（使っていないため）。
- 【実測】`npm run build`（`wrangler deploy --dry-run`）は wrangler の更新確認で npm registry に問い合わせた（出力に `update available 4.172.1`）。upload・ログインは無い。`send_metrics: false` は設定済み。完全にオフラインにする設定は E09-04 で決める。
- 【実測】ws 8.21.0（miniflare 経由）に既知の脆弱性（GHSA-37g9-w4hg-h9qr、high）があったため、許可リストが VideoQ から継承する override `ws@8 = 8.23.0` を入れた（`npm audit` 0件）。他の継承 override（`miniflare > sharp`、`undici@7`、`glob`、`minimatch`、`ws@7` 等）は対象のパッケージが閉包に無いか版が既に満たすため入れていない。`zod`・`typescript`・`vitest` は直接依存と同じ版に揃える `$<name>` 形式にした（npm は直接依存への override に同じ指定か `$` 参照を要求する）。
- 新規ファイルと VideoQ の一致行（第4節）は25文字以上の行の完全一致だけを見ており、言い換えた複製は検出しない。
- `scripts/framework/check_starter_allowlist.py` の Astryx の peer 4件の不一致は本Issue以前からある（E39-01 で Astryx を許可リストに入れた時点で、VideoQ の lockfile に Astryx が無いため照合できない）。別Issueで照合方法を直す必要がある【確認: origin/develop の inventory で同じ4件】。
- starter が生成アプリとして使う ESLint の層規則（ADR-041 の `arch/*`）は E10-03、境界の型検査は E10-02。本Issueのモジュール `system` は例示で、E09-04 で最小構成に合わせて見直してよい。
- Issue の expected_files は旧構成（`packages/starter/packages/{domain,application,adapters,infrastructure}`）を書いているが、ADR-041（accepted）の配置に従った。
- VideoQ の後続commitは反映しない（固定commit `65e242ef`）。
- 由来の再生成: `python3 -I scripts/framework/starter_provenance.py <固定commitのclone>`（`--check` で照合のみ）。複製したファイルを変えた場合は `COPIED` の変更内容を直して再生成する（CI の試験が sha256 の食い違いで止まる）。

## 10. E38-03: 品質基盤（TypeScript二本立て・ESLint・Vitest・Testing Library・Storybook）

- Issue: E38-03（GitHub #105）、実施日 2026-12-10。参照: ADR-031（固定版契約、許可リスト）、ADR-032 DEC (12)〜(14)（E39-06: PostCSS経路、レイヤ順の検査、tsconfig の分割）、ADR-005、ADR-050。
- 環境【実測】: macOS 26.5 arm64、Node 26.13.1、npm 11.20.0、Playwright 1.65.1 の Chromium（revision 1255、159.0.8154.6）。CI は ubuntu-24.04（`.github/workflows/ci.yml` の job `starter`）。
- 抽出元は VideoQ 固定commit `65e242ef48c6c46226ec3aea920aedfa115fe52d` の `apps/web` の設定（https://codeload.github.com/videoq-jp/videoq/tar.gz/65e242ef48c6c46226ec3aea920aedfa115fe52d を作業ツリーの外へ展開、2026-12-10取得、読み取りのみ）。

### 10.1 由来（複製したファイルは無い）

VideoQ のファイルは1つも複製していない。下表の VideoQ のファイルは構成（使うツール・addon・tsconfig の分け方・browser provider）を確かめるために読み、starter のファイルは新規に書いた。区分・作者以外の行・Co-authored-by は E09-01 の inventory（`tests/fixtures/videoq-inventory.json`）による。

| VideoQ のファイル（inventory 区分） | 複製の可否（ADR-005 条件(1)） | starter の対応（新規） |
|---|---|---|
| `apps/web/eslint.config.js`（core） | 不可（Co-authored-by） | `eslint.config.js` の web 用ブロック（react-hooks、react-refresh、browser globals） |
| `eslint.shared.mjs`（core） | 可 | 同上（型付き typescript-eslint は E09-02 から） |
| `apps/web/vitest.config.ts`（core） | 不可（Co-authored-by） | `vitest.config.ts` の project `web`・`quality` |
| `apps/web/vitest.unit.config.ts`（core） | 可 | 同上（jsdom、`@vitejs/plugin-react-swc`） |
| `apps/web/vitest.setup.ts`（core） | 不可（Co-authored-by） | `test/web/setup.ts`、`test/web/jest-dom.d.ts`（業務のmock・provider は持ち込まない） |
| `apps/web/vitest.storybook.config.ts`（core） | 不可（作者以外の行） | `vitest.storybook.config.ts`（Storybook のソースの解析と本Issueの実測から書いた。下記10.3） |
| `apps/web/.storybook/main.ts`（core） | 可 | `.storybook/main.ts`（msw-storybook-addon は E38-06） |
| `apps/web/.storybook/preview.tsx`、`.storybook/vite.config.ts`（core） | 不可（作者以外の行） | `.storybook/preview.ts`、`.storybook/vite.config.ts` |
| `apps/web/tsconfig.{app,storybook,node}.json`（core） | 可 | `tsconfig.web.json`、`tsconfig.web-test.json`、`tsconfig.storybook.json`（ADR-032 (14) の分割） |
| `apps/web/postcss.config.mjs`（core） | 可 | `postcss.config.mjs` |
| ルート `package.json`（core） | 不可（作者以外の行・Co-authored-by） | `package.json` の依存・scripts（版は許可リスト） |

複製していないことの確認【実測】: 第4節と同じ規則（前後の空白を除いて25文字以上の行が VideoQ の .ts・.tsx・.js・.mjs・.cjs・.json・.jsonc・.css に同じ形で現れるか）で、本Issueで新規に書いた・変えた21ファイルを数えると34行が一致した。いずれも import 文、`export default defineConfig({`、`const config: StorybookConfig = {`、`"@tailwindcss/postcss": {},`、tsconfig の compilerOptions の1行、`const user = userEvent.setup();` 等の定型で、関数本体・コメントの一致は無い。

### 10.2 追加した依存と設定

- 直接依存（すべて許可リストの版、追加・版の変更なし）: dependencies に `react`・`react-dom` 19.3.1、devDependencies に `@storybook/{addon-a11y,addon-docs,addon-vitest,react-vite}`・`storybook` 10.6.9、`@tailwindcss/postcss`・`tailwindcss` 4.3.5、`@testing-library/jest-dom` 7.0.1・`react` 16.3.3・`user-event` 14.6.13、`@types/react`・`@types/react-dom` 19.3.0、`@vitejs/plugin-react-swc` 4.3.3、`@vitest/browser`・`@vitest/browser-playwright` 5.0.5、`eslint-plugin-react-hooks` 7.1.1、`eslint-plugin-react-refresh` 0.5.8、`globals` 17.14.0、`jsdom` 31.0.1、`playwright` 1.65.1、`vite` 8.3.8。
- overrides: 許可リストが VideoQ から継承するものから `@vitest/browser`（`$@vitest/browser`）、`glob`（`^14.0.6`）、`minimatch`（`^11.0.7`）を足した。glob・minimatch は Storybook（`@joshwooding/vite-plugin-react-docgen-typescript`）経由で入った glob 13.0.7 に npm audit の moderate 2件があったため【実測】。override 後は 0件。
- scripts: `typecheck` に `tsconfig.web.json`・`tsconfig.web-test.json`・`tsconfig.storybook.json` を追加。`test:storybook`、`build-storybook`、`storybook` を追加。`npm test` はブラウザ不要のまま（project `web`・`quality` を追加）。
- 使っていない許可リストの品質系: `@vitest/coverage-v8`（workerd の project では V8 の coverage を取れず、閾値の決め方が未定のため入れていない）、`@vitest/ui`（optional、devtools）、`msw`・`msw-storybook-addon`（E38-06）。

### 10.3 判断（ADR-031 DEC (11)〜(13)、ADR-032 DEC (16)・(17) に記録）

1. Storybook の Story 試験は `vitest.config.ts` の projects に入れず `vitest.storybook.config.ts` に分けた。`npm test` をブラウザなしで動かすため。
2. Storybook 10.6.9 の Story 試験は、非ASCIIの文字を含むパスで全件失敗する【実測: 作業ツリーの外の `…/日本語 フォルダ/starter` へ複写して `npm ci --ignore-scripts` 後に実行。plugin なしでは `Error: No test suite found in file …/Counter.stories.tsx`、終了コード1】。原因は Storybook が Story ファイルに生成する比較（`convertToFilePath(import.meta.url).includes(…)`、`storybook/dist/_node-chunks/chunk-UYJTTYWU.js` の `createTestGuardDeclaration`）で、`convertToFilePath`（`@storybook/addon-vitest/dist/vitest-plugin/test-utils.js`）が `%20` だけを復号するため。比較の前に URL 全体を `decodeURI` する Vite plugin を置き、同じ場所で3件とも通った。利用者のPCのパス（日本語のユーザー名・フォルダ名）で動く必要があるため入れた（ADR-050）。
3. `@testing-library/jest-dom/vitest` の型は Vitest 5 の `Assertion` と型引数が違い、`skipLibCheck: false` で TS2428 になる【実測】。matchers を `expect.extend` で登録し、型は Vitest の `Matchers<R, T>` に宣言した（`test/web/jest-dom.d.ts`）。存在しない matcher は型エラーになる（`test/quality/failures.test.ts`）。
4. `tsconfig.node.json` は `skipLibCheck: true` のまま（ADR-032 DEC (16)）。`--skipLibCheck false` では `@cloudflare/vitest-plugin` と `@vitest/browser` の型定義で失敗する【実測】。
5. CSS のレイヤ順の検査（ADR-032 (13)）はアプリの CSS エントリと Astryx の層が入る E39-02・E39-04 で入れる。本Issueでは PostCSS 経路の設定と、試験用の部品（`test/web/probe/`）で Tailwind のユーティリティが実ブラウザで効くことの検査まで。

### 10.4 実行したコマンドと結果【実測、2026-12-10、ローカル】

`packages/starter` で:

| コマンド | 結果 |
|---|---|
| `npm install --ignore-scripts`（依存追加後の lockfile 再生成） | 成功。`npm audit` 0件（glob・minimatch の override 後） |
| `npm run typecheck` | 成功（7つの tsconfig、TypeScript 7.0.2） |
| `npm run lint` | 成功（警告0） |
| `npm test` | 成功。11ファイル・138件（workers、unit、boundaries、quality 42件、web 3件） |
| `npm run build` | 成功（`wrangler deploy --dry-run`） |
| `npm run build-storybook` | 成功。`storybook-static/index.json` に試験用の部品の4件（docs と Story 3件）。Tailwind の `.font-bold` が出力CSSにある。Node の net・dns・fetch を遮断・記録する `spikes/e39-06/net-guard.mjs` を `NODE_OPTIONS=--import=…` で読ませて実行し、外部通信の試行0件（`dev` と `test:storybook` は下の計測） |
| `npm run test:storybook` | 成功。3件（Chromium、headless） |

外部通信の計測【実測、2026-12-10、macOS 26.5 arm64、Node 26.13.1】: `spikes/e38-03/net-guard-local.mjs`（Node の net connect・dns.lookup・fetch を記録し、loopback・未指定アドレス・このPCのインターフェースのアドレス以外を遮断）を `NODE_OPTIONS=--import=…` で読ませ、`CI` を外して `sh spikes/e38-03/measure.sh <出力先>` で実行した。外部宛ての試行の件数:

| コマンド | 外部宛ての試行 |
|---|---|
| `storybook dev --port 6006 --host 127.0.0.1 --no-open --smoke-test`（`--no-version-updates` なし、修正前の script） | 1件: fetch `https://storybook.js.org/versions.json?current=10.6.9` |
| `npm run storybook -- --smoke-test`（`--no-version-updates` あり） | 0件（ローカルの試行4件のみ） |
| `npm run build-storybook` | 0件 |
| `npm run test:storybook` | 0件（3件成功。起動した Chromium のプロセスは計測対象外） |

Storybook 10.6.9 の `storybook dev` は、`CI` が無く `--no-version-updates` が無いと、1日1回まで（キャッシュ `lastUpdateCheck`）上の URL を取得する（`storybook/dist/core-server/index.js` の `updateCheck`。`--no-version-updates` は `storybook/dist/bin/core.js` の option）。`core.disableTelemetry` はこれを止めない。starter の `storybook` script に `--no-version-updates` を付け、`test/quality/toolchain.test.ts` で script とインストール済みの Storybook の分岐を検査する。

負例【実測】:

| 負例 | 結果 |
|---|---|
| 型エラー4件（web の prop の型違い、web コードでの Node API、存在しない jest-dom matcher、Story の args の型違い） | `tsc -p` がそれぞれ失敗（`test/quality/failures.test.ts`、CI で実行） |
| lint エラー4件（条件付きの hook、effect の依存漏れ、fast refresh を壊す export、`.tsx` の floating promise） | ESLint が各規則で報告し終了コード1（同上） |
| 名前の無い `button` と `alt` の無い `img` の Story | `test:storybook` が a11y（`test: "error"`）で失敗、終了コード1（手動、作業ツリー外の複写で実行） |
| play の期待違い | `test:storybook` が失敗、終了コード1（同上） |
| `postcss.config.mjs` を外す | `TailwindThroughPostcss` が `expected '400' to be '700'` で失敗、終了コード1（同上） |
| 非ASCIIパスで decode の plugin なし | 上の10.3の2 |

ルートでは `npm ci --ignore-scripts` 後に `npm run check` が成功。`@swc/core` 1.16.30 の postinstall を `scripts/ci/dependency-policy.json` に `run: false` で記録した（`check:install-scripts` が新しい install script を検出したため）。

### 10.5 残余リスク・未検証事項・後続

- 【未検証】Windows・Linux のローカル環境（CI の ubuntu-24.04 は除く）、Firefox・WebKit での Story 試験。
- 【実測】`@swc/core` は lockfile で 1.16.30（2026-12-05公開、npm view、2026-12-10取得）に解決した。VideoQ の lockfile は 1.16.13、許可リストの `@swc/core-linux-*`（optional）は 1.16.22 で、starter は linux 用の binary を直接依存にしていない（`@swc/core` の optionalDependencies として lockfile に 1.16.30 が入る）。推移的な依存の版は ADR-031 規則(3) により ADR-048 の検査で扱う。公開から2週間未満。
- 【実測】TypeScript 6 の alias `@typescript/typescript6` 6.0.2 は `@typescript/old`（`npm:typescript@^6`、lockfile では 6.0.3）を読み込むだけの包みで、ESLint が使う TypeScript API は 6.0.3。VideoQ の lockfile も同じ。
- 【実測】Storybook 10.6.9 の `storybook` コマンドは、`dev`・`build`・`index`・`ai`・`tools`・`skills` 以外（`--version`、`add`、`upgrade`、`init` 等）を `@storybook/cli`・`create-storybook` のnpxでの取得・実行に回す（`storybook/dist/bin/dispatcher.js`）。CI で `storybook --version` を実行したところ lockfile 外のパッケージを取得した（`npm warn deprecated inflight@1.0.6` 等）。starter の scripts は `dev`・`build` だけを使い、README に記した。
- 【実測】`storybook build` は Vite の chunk size の警告（500 kB 超）を出す。Storybook 本体の chunk で、アプリの build ではない。
- `apps/web/src` はまだ無い（E38-02）。Storybook は `apps/web/src/**/*.stories.@(ts|tsx)` に一致が無いと警告する（失敗しない）。E38-02 の部品・Story・試験は、本Issueの tsconfig・ESLint・Vitest の project・Storybook の対象に入る。
- Storybook の `msw-storybook-addon`・unit の MSW と Playwright E2E は E38-06、`@vitest/coverage-v8` の閾値は未定。
- Story 試験のための Chromium は `npx playwright install` で Playwright の配布元から取得する（npm の lockfile の外）。CI は `--with-deps` で OS のパッケージも入れる。

## 11. E09-05: D1永続化基盤とCRUD fixture（schema・Repository）

- Issue: E09-05（GitHub #102）。実施日: 2026-12-10。抽出元は同じ固定commit（`65e242ef48c6c46226ec3aea920aedfa115fe52d`、作業ツリーの外の読み取り専用clone）
- 参照ADR: ADR-005（D1経路のみ、条件(1)〜(5)）、ADR-019（許容するsqlの形、禁止API。`db.transaction` は【不可】、複数文の原子性は `db.batch`）、ADR-016（drizzle-orm 1.0.0-rc.6、起動時DDL・自動適用の再構築migrationなし）、ADR-041（配置）、ADR-049（MIT）
- 配置（ADR-041）: Issue の expected_files（`packages/starter/packages/infrastructure/database/`、`tests/fixtures/crud-booking/`）は旧構成のため、次のとおり置いた。platform の部品は `packages/starter/packages/platform/db/`、モジュールの表は `packages/modules/<ctx>/adapters/schema.ts`、表の列挙は `apps/api/src/db-schema.ts`
- **CRUD fixture の置き場所（判断）: E10-02 の `packages/starter/test/fixtures/booking/` を拡張した。`tests/fixtures/crud-booking/` は作らない。** 理由: 同じ例示モジュールで境界（E10-02）と永続化（E09-05）の両方を示せば、例示業務が1つで済み、生成アプリの形（`apps/api/src`・`packages/modules/booking`）も1つで済む。starter の外（ルートの `tests/fixtures/`）に置くと、starter の依存（drizzle-orm・workerd）なしでは型検査も試験もできない

### 11.1 複製したファイル（ADR-005 条件(1)）

| VideoQのパス | 抽出先 | 区分 | inventory | VideoQ側のsha256 |
|---|---|---|---|---|
| `apps/api/src/db/schema/sqlite/mutation-receipts.ts` | `packages/starter/packages/platform/db/mutation-receipts.ts` | 分割 | optional／split | `53ab19df36cc936a863999c7a1b9fb2896ce63a735ce6c6a61956c3599580450` |

作者以外のcommit・残存行・Co-authored-by なし（`starter_provenance.py` が clone で検査、`starter-extraction.test.ts` が inventory と再照合）。変えた部分: 表 `mutationReceipts` を列の関数 `mutationReceiptColumns()` にした（`sqliteTable` の import を除いた）。ADR-041 では `apps/api/src/db-schema.ts` がモジュールの `index.ts` からだけ表を列挙するため（architecture/rules.json の `db-schema` は `module-public` だけに依存できる）、受領記録の表は使うモジュールが `sqliteTable("<module>_mutation_receipts", mutationReceiptColumns())` で自分の schema に宣言する。これで starter 本体は表を持たない（AT03）。`resource_id` を integer から text にした（生成アプリのIDは text）。コメントと他の列は無変更。`starter-provenance.json` を再生成した（`updated_by: ["E09-05"]`。E10-02 の fixture を含む全ファイルが入った）。

### 11.2 抽出しなかったもの（理由）

| VideoQ | inventory | 理由 |
|---|---|---|
| `db/d1/query-builders.ts` の `prepareD1Query`・`runD1Batch` | core／whole | D1 binding の `prepare`・`batch` を直接呼ぶ。ADR-019 D-2(a)【不可】。Drizzle の `db.batch` で同じことができる |
| 同 `withMaterialized`・`withMaterializedCtes`、`db/materialized-cte.ts` | core／whole | `sql.join`・`sql.identifier`・`.getSQL()` を使う。ADR-019 D-2(c) で禁止（MATERIALIZED CTE は E09-03 の「置換困難」。必要になれば例外レジストリ） |
| 同 `insertSelectFields`・`insertSelectValues` | core／whole | 2点で不要・不適合と判断した。(1) VideoQ（drizzle-orm 0.45）では INSERT…SELECT の列リストが表の全列になるため全列の射影が要った。1.0.0-rc.6 は選んだキーだけを列リストにする（`node_modules/drizzle-orm/sqlite-core/dialect.js` の `buildInsertQuery`、`getSelectedFields()` のキー）【確認】。省いた列は SQL の DEFAULT になる【実測: `booking-repository.test.ts` が `insert into "booking_mutation_receipts" ("token", "kind", "resource_id") select …` を確認し、`effect_applied` は DEFAULT false で入る】。(2) 本体が Column・SQL・Param を `sql` タグで包む。E29-07 の試作検査器はこれを `db-policy/sql-replaceable` として3件報告した【実測: 最初の版で `packages/platform/db/query-builders.ts` 25・31・49行】。JSだけの `$defaultFn` を INSERT…SELECT で埋める用途は残るが、starter にその列は無い |
| `db/schema/sqlite/columns.ts`（`isoDate`） | core／whole | Better Auth 用。auth module（E33-01）で扱う |
| `db/schema/sqlite/index.ts` | core／split | VideoQ の表の集約。ADR-041 では `apps/api/src/db-schema.ts`（モジュールの公開入口から列挙）が代わる |
| `drizzle.d1.config.ts` | core／whole | drizzle-kit の設定。starter はまだ drizzle-kit を依存に持たず、migration の生成は E26-02（`db:generate`）、初期migrationは E09-04。E09-03 の記録（rc.6 では `strict` 削除）はそこで適用する |
| `test/persistence/d1-fixture.ts` | core／split | Node から Miniflare を起動して migration を適用する試験補助。starter の試験は `@cloudflare/vitest-plugin` で workerd 内のローカルD1を使い、migration はまだ無い（E09-04） |
| `persistence/d1/*` の業務Repository | excluded | VideoQ業務。受領記録で条件付けた batch の形は、VideoQ のコードを複製せず新規に書いた（11.3） |

### 11.3 新規に書いたもの

| 抽出先（`packages/starter/`） | 内容 |
|---|---|
| `packages/platform/db/d1-binding.ts` | `MissingD1BindingError`（name が `MissingD1BindingError`、message が `"DB"` と `wrangler.jsonc` を示す） |
| `apps/api/src/composition.ts`（変更） | `env.DB` が無ければ `MissingD1BindingError` を投げる。D1 binding を `drizzle()`（`drizzle-orm/d1`）へ直接渡す。E09-02 の `createD1Connection(env.DB)` は、試作検査器が `db-policy/d1-binding-escape`（ADR-019 D-2(a)【不可】: binding を渡せるのは composition root の `drizzle()` だけ）と報告する【実測: `starter_db_policy.sh --negative`】。|
| `packages/platform/db/d1-connection.ts`（削除）、`db.ts`（変更） | E09-02 の `createD1Connection(database)`（VideoQ の無変更の複製）を削除した。binding を受ける helper を残すと、アプリのコードがそれを binding で呼ぶたびに `d1-binding-escape`（D-2(a)【不可】、例外不可）になり、ファイル自体も `drizzle-orm/d1` を composition root の外で読み込む（D-2(e)）。検査器の設定と AT02 の検索から、このファイルを composition root 扱いする免除も外した。`Db` は `drizzle-orm/sqlite-core` の `SQLiteAsyncDatabase<"async", unknown>` に `batch` を足した interface にした（`DrizzleD1Database` は `drizzle-orm/d1` にしか無いため。`$client` を持たない）。composition root の `Platform.db: Db` が `drizzle(env.DB)` の代入可能性を型検査する【実測: typecheck 成功】。試作検査器はこの `Db` の値も Drizzle DB として扱う（`SQLiteAsyncDatabase` を基底に持つため。負例の `db.transaction`・`db.run`・`db.$client` を報告）【実測】。fixture の shim `test/fixtures/booking/packages/platform/db/d1-connection.ts` も削除し、モジュールの試験は `drizzle(env.DB)` を直接使う（試験コードは永続化層のソースではない）。`starter-provenance.json` を再生成した（無変更3・分割5・新規73） |
| `test/fixtures/booking/…`（拡張） | domain `rescheduleActiveBooking`、use-case `listBookings`・`updateBooking`・`deleteBooking`、Port `list`・`reschedule`・`remove`、Drizzle とインメモリの実装、tRPC `booking.list`・`booking.update`・`booking.delete`、Zod 契約、表 `booking_changes`（`bookings` への FK）・`booking_mutation_receipts` |
| `test/crud-fixture.test.ts` | AT01（型付き caller と HTTP の両方）、入力不正、空DB、最大長、binding 未設定 |
| `test/fixtures/booking/packages/modules/booking/test/{crud-scenario.ts,crud.unit.test.ts}`、`booking-repository.test.ts`（拡張） | CRUDシナリオを両 adapter で同じ結果にする試験、batch の原子性・前提不成立・並行・FK、試験用DDLと Drizzle schema の列ごとの照合 |
| `tests/framework/starter-persistence.test.ts`（ルート） | AT02・AT03 の検索（負例つき）。starter の依存なしで動く |
| `scripts/framework/starter_db_policy.sh` | E29-07 の試作検査器（型情報つき）を starter と fixture に当てる。結果は `docs/framework/starter-db-policy-run.txt` |

受領記録で条件付けた batch（`reschedule`、ADR-005 条件(5)）: 1つの `db.batch` に (1) `INSERT INTO booking_mutation_receipts … SELECT … FROM bookings WHERE id = ? AND status = 'active'`（前提が成り立つときだけ受領記録を作る）、(2) 受領記録が指す行だけの `UPDATE bookings`（`inArray(bookings.id, <受領記録のselect>)`）、(3) 受領記録から作る `INSERT INTO booking_changes … SELECT`、(4) 受領記録の `DELETE … RETURNING` を入れる。(4) が1行を返せば適用、0行なら前提不成立で、全文が0行の変更になる（エラーにしない）。途中の文が失敗すると batch 全体が無効になる。`db.transaction` は使わない。定数は ADR-019 D-3 の形K（primitive の補間1つ）に別名を付けて select に入れ、ブランド型の値は string・number にしてから渡す（試作検査器はブランド型の補間を `sql-interpolation` と報告した【実測、最初の版】）。

### 11.4 受入試験と試験計画の結果

環境: macOS 26.5（arm64）、Node.js v26.13.1、npm 11.20.0。starter の版は第7節と同じ（drizzle-orm 1.0.0-rc.6、wrangler 4.167.0、@cloudflare/vitest-plugin 1.9.0・workerd 1.20261119.1、vitest 5.0.5）。試作検査器は `spikes/e29-07`（typescript = @typescript/typescript6@6.0.2）。

| ID | 実行した内容 | 結果 |
|---|---|---|
| AT01 | workerd 内のローカルD1に対し、fixture の tRPC router を `createCaller`（型検査される）と HTTP（starter の Hono app、`/api/trpc`）で create → list → update → delete | 【実測】どちらも成功し、行がD1に入り・消えることを SQL で確認。入力型は Zod 契約から推論される（`expectTypeOf`）。入力不正（項目欠落・型違い・65文字のID・17文字以上のslot・空ID・limit 0／101／1.5／文字列）は HTTP 400・`applicationCode: VALIDATION_ERROR`、domain 規則違反は 400 `INVALID_SLOT`／`INVALID_PARTY_SIZE`、取消済みの更新は 409、未知のIDは 404。caller では `BAD_REQUEST` |
| AT02 | 永続化層のソース（starter と fixture の `apps/api/src`・`packages`、モジュールの `test/` を除く）で `db.transaction`・`sql.raw`・D1 binding の直接呼出を検索 | 【実測】0件（`tests/framework/starter-persistence.test.ts`。ほかに `sql.identifier/join/empty/fromList/comment`・`.getSQL()`・`.append()`・`db.run/all/get/values`・`$client`・driver import・層外の `sql` タグ・D1型・`drizzle-orm/d1` の位置も0件。負例13件で各規則が反応し、E09-02 の `createD1Connection` を `packages/platform/db/` に置くと D1型と `drizzle-orm/d1` の2件を報告する。starter に `d1-connection.ts` は無い）。型情報つきの試作検査器でも所見0件・exit 0（composition root は `apps/api/src/composition.ts` だけ）。負例（`db.transaction`・`db.run(sql.raw())`・`d1.prepare().run()`・`db.$client`、`packages/platform/db/d1-connection.ts` に置いた `createD1Connection` と composition root からの `createD1Connection(env.DB)`）を足すと9件・exit 1（`d1-binding-escape` 2件・`driver-import` 1件を含む。`docs/framework/starter-db-policy-run.txt`） |
| AT03 | starter 本体（`test/` の外）で例示業務テーブルと seed データを検索 | 【実測】0件（同じ試験。`sqliteTable(`・`CREATE TABLE`・`INSERT INTO`・`.insert(`・seed／fixture／migration／`.sql` ファイル・例示業務名。負例6件で反応する）。表と行は `test/fixtures/booking` だけにある |

| 分類 | 内容 | 結果 |
|---|---|---|
| Normal | CRUD fixture の統合試験が workerd 上で成功する | 【実測】starter の `npm test`: 10ファイル 141件成功（workers・unit・boundaries）。CRUDシナリオ（18手順）はインメモリと Drizzle で同じ結果 |
| Edge | 空DB・0件・最大長入力 | 【実測】空DBの list（input なし・`limit` あり）は `[]`、全件削除後も `[]`。101件から `limit 100` で100件（slot・id 順）。64文字のIDの保存・読込・削除、16文字の slot、party 8 を受け付け、65文字・17文字以上・9 は 400 |
| Failure | D1 binding 未設定時に起動時エラーが明示される | 【実測】`createPlatform`・`compose`（starter・fixture）が `MissingD1BindingError`（message に `"DB"` と `wrangler.jsonc`）を投げる。HTTP では固定の 500 で、ログは `"errorName":"MissingD1BindingError"`、応答に設定の詳細を出さない。batch の途中失敗（change ID の重複）で booking の更新も受領記録も残らない、前提不成立（取消済み・不在）は `stale` で何も変わらない、FK 違反は拒否、取消と2件の更新の並行実行で「updated」1件につき change 1行。負例: batch を順次の await に変えると3件、前提条件を外すと1件の試験が失敗した（作業ツリーで一時的に改変し、戻した） |
| Security | canary と個人情報が成果物・ログ・コミット・PR本文に含まれない | 【実測】adapter の例外（canary を含む）は use-case の値・応答に出ない（`crud.unit.test.ts`）。`starter-extraction.test.ts`（VideoQ の名前・メールアドレス・UUID・canary 接頭辞・資格情報・非ローカルURL）が全テキストファイルで0件。ルートの `check:secrets` が成功 |
| Regression | 既存CIの全ジョブが成功し、既存 fixture の golden が意図せず変わらない | 【実測】ルートの `npm run check` 成功、starter の typecheck・lint・test・build（`wrangler deploy --dry-run`）成功。E10-02 のシナリオ（`booking-scenario.ts` の期待値）は変更せず、CRUD は別のシナリオにした。E10-02 の試験で変えたのは、Port のメソッド一覧（composition の試験）と、Port を手で書く試験の3メソッドの追加だけ |

### 11.5 残余リスク・後続

- AT02・AT03 のルートの試験は文字列の検索で、別名・計算されたメンバー等は見ない（それは試作検査器の範囲）。試作検査器は spike の依存を使うため CI では動かしていない。本番の検査器は E29-02（ESLint 規則）、`db:policy` は E29-05。
- 試験用の表は手書きのDDL（`test/d1-table.ts`）。列名・主キー・NOT NULL は Drizzle schema と照合するが、型・DEFAULT・FK は照合しない。migration の生成（E26-02）と初期migration（E09-04）の後は、`applyD1Migrations` で生成したSQLを使う形に替えるのがよい。
- Workers には env を受け取る起動時フックが無いため、binding の検査はリクエストごとの composition で行う。最初のリクエストが 500 になる。`/health` は router を組み立てないので binding が無くても 200 を返す（health の意味は E09-04 で決める）。
- ローカルD1の並行試験は同じ isolate 内の逐次実行に近く、本番の並行性を示すものではない（D1 は1つのDBへの書込を直列化する【確認: E09-03 の記録】）。
- 受領記録の表はモジュールごとに作る（表名の衝突を避けるため）。複数モジュールにまたがる batch で受領記録を共有する形は、使う場面が出た時に決める（E29-01 の標準Repository）。
- `starter-provenance.json` は全ファイルの sha256 を持つため、並行して starter を変える PR（E38-02・E38-03）と衝突しやすい。衝突時は `starter_provenance.py` で再生成する。
- drizzle-orm は rc 版（ADR-016 条件(5)）。INSERT…SELECT の列リストの挙動は rc.6 のソースと試験で確認したもので、版を上げるときは `booking-repository.test.ts` の SQL の試験が変化を検出する。

再現: `cd packages/starter && npm ci --ignore-scripts && npm run typecheck && npm run lint && npm test && npm run build`、ルートで `npx vitest run tests/framework`、`(cd spikes/e29-07 && npm ci --ignore-scripts) && sh scripts/framework/starter_db_policy.sh [--negative]`、由来は `python3 -I scripts/framework/starter_provenance.py <clone> --check`。
